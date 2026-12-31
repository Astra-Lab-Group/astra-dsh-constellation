/** The constellation plugin: mount semantics, the service surface, and the
 * honesty rules (a failed load must never read as an empty roster). */

import { afterAll, describe, expect, it, vi } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply, createReloader, ConstellationService, loadRegistrySync, RegistryError, renderSnapshot, SystemPromptSurface, type HarnessContext } from '../src/index.ts'

const TEAM = `(registry
  (meta
    (constellation astra-agent-constellation)
    (registry-version "1.2.0"))
  (agents
    (agent
      (name "angelia")
      (role orchestrator)
      (host "home-centre")
      (model standard)
      (owner "tyche")
      (version "0.2.2-rc.3"))
    (agent
      (name "executor-1")
      (role executor)
      (host "learn-node")
      (model light)
      (owner "angelia")
      (version "0.2.2-rc.3"))))
`

const dirs: string[] = []
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true })
})

function tempRegistry(body: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'constellation-'))
  dirs.push(dir)
  const file = join(dir, 'registry.scm')
  writeFileSync(file, body)
  return file
}

function ctx(): HarnessContext & { provided: Map<string, unknown> } {
  const provided = new Map<string, unknown>()
  return {
    provided,
    provide(name, value) { provided.set(name, value) },
  }
}

/** Captures the plugin's stderr diagnostics (its only logging channel). */
function captureStderr(): { lines: string[]; restore: () => void } {
  const lines: string[] = []
  const spy = vi.spyOn(process.stderr, 'write').mockImplementation(((chunk: string | Uint8Array) => {
    lines.push(String(chunk))
    return true
  }) as typeof process.stderr.write)
  return { lines, restore: () => spy.mockRestore() }
}

describe('path mode', () => {
  it('loads before publishing: the provided service is the returned contract', async () => {
    const file = tempRegistry(TEAM)
    const harness = ctx()
    const contract = apply(harness, { path: file })

    expect(harness.provided.get('constellation')).toBe(contract)
    await contract.ready()
    expect(contract.list().map(r => r.name)).toEqual(['angelia', 'executor-1'])
    expect(contract.get('angelia')?.role).toBe('orchestrator')
    expect(contract.get('nonexistent')).toBeUndefined()
    expect(contract.registryVersion()).toBe('1.2.0')
  })

  it('fails the mount on a malformed registry instead of starting empty', () => {
    const file = tempRegistry('(registry (meta) (agents')
    const harness = ctx()
    expect(() => apply(harness, { path: file })).toThrow(RegistryError)
    expect(harness.provided.has('constellation')).toBe(false)
  })

  it('fails the mount when the file is missing', () => {
    const harness = ctx()
    expect(() => apply(harness, { path: '/nonexistent/registry.scm' })).toThrow(RegistryError)
  })

  it('rejects duplicate agent names', () => {
    const file = tempRegistry(TEAM.replace('(name "executor-1")', '(name "angelia")'))
    const harness = ctx()
    expect(() => apply(harness, { path: file })).toThrow(/duplicate agent name: angelia/)
  })

  it('mounts an empty roster when neither path nor url is configured', () => {
    // Fail-open: a bundle can carry this row without a registry source, and
    // the operator points it at a roster later. An empty roster renders no
    // prompt section, so a misconfigured mount is quiet, not loud.
    const harness = ctx()
    const contract = apply(harness, {})
    expect(contract.list()).toEqual([])
    expect(harness.provided.get('constellation')).toBe(contract)
  })
})

describe('registry reload', () => {
  it('reloads new records and keeps the last good registry when a change is malformed', () => {
    const file = tempRegistry(TEAM)
    const service = new ConstellationService(
      (() => {
        const harness = ctx()
        const contract = apply(harness, { path: file })
        return contract.list()
      })(),
      '1.2.0',
    )
    const reload = createReloader(service, file, ctx())
    expect(service.list()).toHaveLength(2)

    writeFileSync(file, `${TEAM.replace('(name "executor-1")', '(name "executor-2")')}`)
    reload()
    expect(service.list().map(r => r.name)).toContain('executor-2')

    writeFileSync(file, '(registry (meta) (agents')
    const harness = ctx()
    const stderr = captureStderr()
    const warnReload = createReloader(service, file, harness)
    warnReload()
    stderr.restore()
    // The malformed change must not wipe the roster.
    expect(service.list().map(r => r.name)).toContain('executor-2')
    expect(stderr.lines.some(l => l.includes('reload failed'))).toBe(true)
  })
})

describe('layer 1 — prompt snapshot', () => {
  interface StubPrompt {
    sections: Array<{ name: string; order: number; text: (context: unknown) => string }>
  }
  function stubPrompt(): SystemPromptSurface & StubPrompt {
    const sections: StubPrompt['sections'] = []
    return {
      sections,
      section(spec) { sections.push({ name: spec.name, order: spec.order, text: spec.text as (c: unknown) => string }) },
      getSectionOrder: (name: string) => (name === 'TEAM_POLICY' ? 600 : 0),
    }
  }

  it('registers one section at the team-policy order and renders the roster', async () => {
    const file = tempRegistry(TEAM)
    const harness = ctx()
    const prompt = stubPrompt()
    const harnessWithPrompt = Object.assign(harness, { systemPrompt: prompt })
    const contract = apply(harnessWithPrompt, { path: file })
    await contract.ready()

    expect(prompt.sections).toHaveLength(1)
    expect(prompt.sections[0]?.name).toBe('constellation:roster')
    expect(prompt.sections[0]?.order).toBe(600)
    const text = prompt.sections[0]?.text({}) ?? ''
    expect(text).toContain('- angelia — orchestrator on home-centre: A2A peer')
    expect(text).toContain('- executor-1 — executor on learn-node: receives dispatched tasks over ACP')
    expect(text).toContain('registry 1.2.0')
    expect(text).toContain('Delegation trigger')
  })

  it('renders nothing for an empty roster (fail-open)', async () => {
    const file = tempRegistry('(registry (meta (registry-version "1.2.0")) (agents))')
    const harness = ctx()
    const prompt = stubPrompt()
    const harnessWithPrompt = Object.assign(harness, { systemPrompt: prompt })
    const contract = apply(harnessWithPrompt, { path: file })
    await contract.ready()
    expect(prompt.sections[0]?.text({})).toBe('')
  })

  it('the snapshot follows registry reloads (text is evaluated per assembly)', () => {
    const file = tempRegistry(TEAM)
    const harness = ctx()
    const prompt = stubPrompt()
    const service = new ConstellationService([], undefined)
    // The exact shape apply() registers: the text callback reads the service's
    // current records, so replace() is visible to the next assembly.
    prompt.section({
      name: 'constellation:roster',
      order: prompt.getSectionOrder('TEAM_POLICY'),
      text: () => renderSnapshot(service.list(), service.registryVersion()),
    })
    expect(prompt.sections[0]?.text({})).toBe('')

    writeFileSync(file, TEAM)
    const loaded = loadRegistrySync({ path: file })
    service.replace(loaded.records, loaded.registryVersion)
    const after = prompt.sections[0]?.text({})
    expect(after).toContain('- angelia — orchestrator on home-centre: A2A peer')
    expect(after).toContain('- executor-1 — executor on learn-node: receives dispatched tasks over ACP')
    void harness
  })

  it('appends operator drop-in files, sorted, re-read at every assembly', () => {
    const dir = mkdtempSync(join(tmpdir(), 'constellation-'))
    dirs.push(dir)
    const dropInDir = join(dir, 'inject.d')
    mkdirSync(dropInDir, { recursive: true })
    writeFileSync(join(dropInDir, '10-routing.md'), 'Operator rule: prefer the executor on the same host.')
    writeFileSync(join(dropInDir, '05-notice.md'), 'Operator notice: maintenance window on Fridays.')

    const file = tempRegistry(TEAM)
    const harness = ctx()
    const prompt = stubPrompt()
    const harnessWithPrompt = Object.assign(harness, { systemPrompt: prompt })
    const contract = apply(harnessWithPrompt, { path: file, dropInDir })
    void contract

    const text = prompt.sections[0]?.text({}) ?? ''
    expect(text).toContain('- angelia — orchestrator on home-centre: A2A peer')
    // Sorted by file name: the notice lands before the routing rule.
    expect(text.indexOf('Operator notice')).toBeLessThan(text.indexOf('Operator rule'))

    // Renaming a file out disables it on the next assembly — no restart.
    writeFileSync(join(dropInDir, '99-routing.md'), 'Operator rule: prefer the executor on the same host.')
    rmSync(join(dropInDir, '10-routing.md'))
    const next = prompt.sections[0]?.text({})
    expect(next).toContain('prefer the executor on the same host')
    expect(next).not.toContain('10-routing')
  })

  it('fails open when the drop-in directory is missing', async () => {
    const file = tempRegistry(TEAM)
    const harness = ctx()
    const prompt = stubPrompt()
    const harnessWithPrompt = Object.assign(harness, { systemPrompt: prompt })
    const contract = apply(harnessWithPrompt, { path: file, dropInDir: '/nonexistent/inject.d' })
    await contract.ready()
    const stderr = captureStderr()
    const text = prompt.sections[0]?.text({}) ?? ''
    stderr.restore()
    expect(text).toContain('- angelia — orchestrator on home-centre: A2A peer')
    expect(stderr.lines.some(l => l.includes('drop-in directory'))).toBe(true)
  })
})

describe('url mode', () => {
  it('fetches once at mount with the bearer token and resolves ready()', async () => {
    const harness = ctx()
    const fetchMock = vi.fn(async (_url: string, _init?: { headers?: Record<string, string> }) => ({
      ok: true,
      text: async () => readFileSync(join(dirs[dirs.length - 1] ?? tmpdir(), 'registry.scm'), 'utf8'),
    }))
    vi.stubGlobal('fetch', fetchMock)
    vi.stubEnv('CONSTELLATION_TOKEN', 'secret-token')
    const file = tempRegistry(TEAM)
    const body = readFileSync(file, 'utf8')
    fetchMock.mockImplementation(async () => ({ ok: true, text: async () => body }))

    try {
      const contract = apply(harness, {
        url: 'http://constellation.internal/registry',
        tokenEnv: 'CONSTELLATION_TOKEN',
      })
      await contract.ready()
      expect(fetchMock.mock.calls[0]?.[0]).toBe('http://constellation.internal/registry')
      const init = fetchMock.mock.calls[0]?.[1] as { headers?: Record<string, string> }
      expect(init.headers?.Authorization).toBe('Bearer secret-token')
      expect(contract.list().map(r => r.name)).toEqual(['angelia', 'executor-1'])
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('surfaces a failed fetch through ready(), not through an empty roster', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404, text: async () => '' })))
    try {
      const harness = ctx()
      const contract = apply(harness, { url: 'http://constellation.internal/registry' })
      await expect(contract.ready()).rejects.toThrow(/responded 404/)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('caches the body on a successful mount and serves it when the url dies', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'constellation-'))
    dirs.push(dir)
    const cacheFile = join(dir, 'registry.cache.scm')
    const body = TEAM

    const mounted = ctx()
    const contract = apply(mounted, {
      url: 'https://registry.example/fleet',
      cachePath: cacheFile,
      refreshIntervalMs: 0,
      fetchText: async () => body,
    })
    await contract.ready()
    expect(readFileSync(cacheFile, 'utf8')).toBe(TEAM)

    // A later process finds the url dead: the cache is served with a warning.
    const restarted = ctx()
    const stderr = captureStderr()
    const stale = apply(restarted, {
      url: 'https://registry.example/fleet',
      cachePath: cacheFile,
      refreshIntervalMs: 0,
      fetchText: async () => { throw new Error('connection refused') },
    })
    await stale.ready()
    stderr.restore()
    expect(stale.list().map(r => r.name)).toEqual(['angelia', 'executor-1'])
    expect(stderr.lines.some(l => l.includes('may be stale'))).toBe(true)
  })

  it('rejects ready() when the mount fails without a cache', async () => {
    const harness = ctx()
    const contract = apply(harness, {
      url: 'https://registry.example/fleet',
      refreshIntervalMs: 0,
      fetchText: async () => { throw new Error('connection refused') },
    })
    await expect(contract.ready()).rejects.toThrow(/connection refused/)
  })

  it('re-fetches on the TTL and keeps the roster when a refresh fails', async () => {
    vi.useFakeTimers()
    const stderr = captureStderr()
    try {
      const harness = ctx()
      let body = TEAM
      const contract = apply(harness, {
        url: 'https://registry.example/fleet',
        refreshIntervalMs: 1000,
        fetchText: async () => body,
      })
      await contract.ready()
      expect(contract.list()).toHaveLength(2)

      body = `${TEAM.replace('(name "executor-1")', '(name "executor-2")')}`
      await vi.advanceTimersByTimeAsync(1000)
      expect(contract.list().map(r => r.name)).toContain('executor-2')

      body = '(registry (meta) (agents (agent'
      await vi.advanceTimersByTimeAsync(1000)
      // The malformed body must not wipe the roster.
      expect(contract.list().map(r => r.name)).toContain('executor-2')
      expect(stderr.lines.some(l => l.includes('refresh failed'))).toBe(true)
    } finally {
      stderr.restore()
      vi.useRealTimers()
    }
  })
})
