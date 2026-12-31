/** Astra Harness constellation plugin — cordis plugin entry.
 *
 * Zero build-time harness dependencies: the harness surface is described
 * structurally here and provided by the host process at runtime. The plugin
 * loads the team SSOT and publishes it as the `constellation` service;
 * adapters and tools resolve it like any harness service.
 *
 * Failure semantics (see `astra-harness/docs/design/constellation-service.md`):
 * a missing or malformed local registry fails the mount before anything is
 * published — the plugin never starts with a silently empty roster. A URL
 * registry loads asynchronously and is re-fetched on a TTL; every success
 * refreshes the last-known-good cache (`cachePath`), and a failed mount
 * serves that cache with a warning — a stale roster beats no roster, and
 * the warning says so. Without a cache the failure surfaces through
 * `ready()`, so "could not be read" never looks like "no agents" to a
 * consumer that awaits it.
 */

import { readdirSync, readFileSync, renameSync, watchFile, unwatchFile, writeFileSync } from 'node:fs'
import { loadRegistry, loadRegistrySync, RegistryError } from './registry.ts'
import { renderSnapshot } from './snapshot.ts'
import { ConstellationService } from './service.ts'
import type {
  ConstellationContract,
  ConstellationPluginOptions,
  HarnessContext,
} from './types.ts'

/** Services required by the constellation plugin. */
export const inject = ['systemPrompt']

/** Plugin diagnostics go to stderr: cordis lazy services (including a host
 * logger) throw on property access when they are not in `inject`, and a
 * zero-dependency plugin must not bet on one existing. */
function log(message: string): void {
  try {
    process.stderr.write(`[constellation] ${message}\n`)
  } catch { /* a dying stream must not take the plugin down */ }
}

/** Atomic cache write; a cache failure must never break the mount. */
function writeCache(cachePath: string, body: string): void {
  try {
    writeFileSync(`${cachePath}.tmp`, body)
    renameSync(`${cachePath}.tmp`, cachePath)
  } catch { /* cacheless operation stays supported */ }
}

function readCache(cachePath: string): string | undefined {
  try {
    return readFileSync(cachePath, 'utf8')
  } catch {
    return undefined
  }
}

/** Operator drop-in content (`dropInDir`): every `*.md` file, sorted by name,
 * read per assembly — adding a file enables it, renaming it out disables it,
 * and the content belongs to the operator wholesale. Fail-open: an unreadable
 * directory contributes nothing but a warning, never an error. */
function readDropIns(dropInDir: string): string {
  try {
    const files = readdirSync(dropInDir)
      .filter(name => name.endsWith('.md'))
      .sort()
    const blocks: string[] = []
    for (const file of files) {
      try {
        blocks.push(readFileSync(`${dropInDir}/${file}`, 'utf8').trim())
      } catch (error: unknown) {
        log(`constellation: drop-in ${file} is unreadable and was skipped (${(error as Error).message})`)
      }
    }
    return blocks.join('\n\n')
  } catch (error: unknown) {
    log(`constellation: drop-in directory ${dropInDir} is unreadable and was skipped (${(error as Error).message})`)
    return ''
  }
}

/** The reload path, extracted so tests can drive it without a real watcher. */
export function createReloader(
  service: ConstellationService,
  path: string,
  _ctx: HarnessContext,
): () => void {
  return (): void => {
    try {
      const fresh = loadRegistrySync({ path })
      service.replace(fresh.records, fresh.registryVersion)
      log(`[constellation] registry reloaded from ${path} (${fresh.records.length} agent(s))`)
    } catch (error: unknown) {
      // Keep the last good registry: a stale roster beats a failed lookup.
      log(`constellation: reload failed, keeping the previous registry (${(error as Error).message})`)
    }
  }
}

export function apply(
  ctx: HarnessContext,
  options: ConstellationPluginOptions = {},
): ConstellationContract {
  const service = new ConstellationService([], undefined)
  let pending: Promise<void> | undefined

  if (options.path !== undefined) {
    // Local mode: load before publishing, so a failure fails the mount and
    // leaves nothing behind.
    const path = options.path
    const loaded = loadRegistrySync({ path })
    service.replace(loaded.records, loaded.registryVersion)
    log(`[constellation] registry loaded from ${loaded.source} (${loaded.records.length} agent(s))`)

    if (options.reloadOnChange ?? true) {
      const reload = createReloader(service, path, ctx)
      watchFile(path, { interval: 2000 }, reload)
      ctx.effect?.(() => { unwatchFile(path) }, 'constellation.reload-watch')
    }
  } else if (options.url !== undefined) {
    // Remote mode: fetched at mount, then re-fetched on a TTL. Every success
    // refreshes the last-known-good cache; a failed mount serves that cache
    // with a warning when it exists, and surfaces through ready() otherwise.
    const url = options.url
    const cachePath = options.cachePath
    const refetch = async (): Promise<void> => {
      const loaded = await loadRegistry({
        url,
        tokenEnv: options.tokenEnv,
        env: process.env,
        fetchText: options.fetchText ?? (async (fetchedUrl, bearer) => {
          const headers: Record<string, string> = bearer !== undefined
            ? { Authorization: `Bearer ${bearer}` }
            : {}
          const response = await fetch(fetchedUrl, { headers })
          if (!response.ok) {
            throw new RegistryError(`constellation: ${fetchedUrl} responded ${response.status}`)
          }
          return response.text()
        }),
      })
      service.replace(loaded.records, loaded.registryVersion)
      if (cachePath !== undefined) writeCache(cachePath, loaded.raw)
      log(`[constellation] registry fetched from ${loaded.source} (${loaded.records.length} agent(s))`)
    }

    pending = refetch().catch((error: unknown) => {
      const cached = cachePath !== undefined ? readCache(cachePath) : undefined
      if (cached === undefined) {
        log(`constellation: url mount failed: ${(error as Error).message}`)
        throw error
      }
      const stale = loadRegistrySync({ text: cached, source: cachePath })
      service.replace(stale.records, stale.registryVersion)
      log(`constellation: url mount failed (${(error as Error).message}); serving the last-known-good roster from ${cachePath} — it may be stale`)
    })

    const refreshIntervalMs = options.refreshIntervalMs ?? 300000
    if (refreshIntervalMs > 0) {
      const timer = setInterval(() => {
        void refetch().catch((refreshError: unknown) => {
          log(`constellation: refresh failed, keeping the previous roster (${(refreshError as Error).message})`)
        })
      }, refreshIntervalMs)
      timer.unref()
      ctx.effect?.(() => { clearInterval(timer) }, 'constellation.refresh-timer')
    }
  } else {
    // No registry source configured: publish an empty roster rather than
    // failing the mount. The design is fail-open — an empty roster renders no
    // prompt section — so a bundle can carry this row without a registry path
    // and the operator adds one when they have a roster to point at.
    log('[constellation] no path or url configured; serving an empty roster')
  }

  const contract: ConstellationContract = {
    ready: () => pending ?? Promise.resolve(),
    list: () => service.list(),
    get: name => service.get(name),
    registryVersion: () => service.registryVersion(),
    atTier: tier => service.atTier(tier),
    route: (kind, from) => service.route(kind, from),
  }
  ctx.provide?.('constellation', contract)

  // Layer 1 — always-aware: the roster snapshot lands in the prompt assembly
  // path. The text callback reads the service's current records, so a reload
  // is picked up by the next assembly without any invalidation step.
  if ((options.exposeSnapshot ?? true) && ctx.systemPrompt !== undefined) {
    ctx.systemPrompt.section({
      name: 'constellation:roster',
      order: ctx.systemPrompt.getSectionOrder('TEAM_POLICY'),
      text: () => {
        const roster = renderSnapshot(service.list(), service.registryVersion())
        if (options.dropInDir === undefined) return roster
        const operator = readDropIns(options.dropInDir)
        return operator === '' ? roster : `${roster}\n\n${operator}`
      },
    })
  }

  return contract
}

export { RegistryError } from './types.ts'
export { loadRegistry, loadRegistrySync, parseRegistry } from './registry.ts'
export { ConstellationService } from './service.ts'
export type {
  AgentRecord,
  ConstellationContract,
  ConstellationPluginOptions,
  HarnessContext,
} from './types.ts'
