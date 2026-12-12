/** The constellation contract: one read-only service over the team SSOT.
 *
 * Records pass through verbatim — reference fields (`host`, `model`,
 * `channel`, `owner`) stay references; the service never resolves them.
 * See `astra-harness/docs/design/constellation-service.md`.
 */

/** One registry entry, verbatim from the SSOT. Known fields are typed for
 * consumers; unknown fields pass through untouched. */
export interface AgentRecord {
  readonly name: string
  readonly role?: string
  readonly host?: string
  readonly model?: string
  readonly channel?: string
  readonly owner?: string
  readonly version?: string
  /** Interaction tier: `primary` (the one main user surface), `secondary`
   *  (has a UI, lower frequency), `relay` (hand-offs only, no user). Absent on
   *  agents that take no part in tier routing, typically executors. */
  readonly tier?: 'primary' | 'secondary' | 'relay'
  /** Interaction kinds this agent accepts; absent means no restriction. */
  readonly accepts?: readonly string[]
  readonly [key: string]: unknown
}

export interface ConstellationContract {
  /** Resolves when the registry is loaded; rejects if the initial load failed. */
  ready(): Promise<void>
  /** Every registered agent, in file order. */
  list(): AgentRecord[]
  /** The named agent, or `undefined` — never a synthesised entry. */
  get(name: string): AgentRecord | undefined
  /** The SSOT's shape version (`meta.registry_version`). */
  registryVersion(): string | undefined
  /** The single agent at the given tier, if the registry has one. */
  atTier(tier: string): AgentRecord | undefined
  /** Where an interaction of this kind should go; answers only "who". */
  route(kind: 'dispatch' | 'handoff' | 'rsi-request', from?: string): string | undefined
}

export interface ConstellationPluginOptions {
  /** Local registry file. */
  path?: string
  /** Remote registry file, fetched once at mount. */
  url?: string
  /** Environment variable holding the bearer token for the URL fetch. */
  tokenEnv?: string
  /** Re-read a local registry when it changes (default true). */
  reloadOnChange?: boolean
  /** Render the roster snapshot into the system prompt (default true). */
  exposeSnapshot?: boolean
  /** Re-fetch period for a URL registry, in milliseconds (default 300000;
   * 0 disables the periodic refresh). */
  refreshIntervalMs?: number
  /** Where the last-known-good registry body is cached. A failed URL mount
   * serves this copy with a warning instead of rejecting `ready()`. */
  cachePath?: string
  /** Injectable URL fetcher (tests, alternative transports); defaults to
   * global fetch. */
  fetchText?: (url: string, token: string | undefined) => Promise<string>
  /** Operator drop-in directory: every `*.md` file inside, sorted by name,
   * is appended to the roster snapshot and re-read at every assembly —
   * adding a file enables it, renaming it out disables it. Optional. */
  dropInDir?: string
}

/** The harness surface this plugin consumes, described structurally and
 * provided by the host process at runtime. */
export interface HarnessContext {
  /** Publish a service under a name (cordis `ctx.provide`). */
  provide?(name: string, value: unknown): void
  /** Register a disposal callback on plugin teardown. */
  effect?(dispose: () => void, label?: string): void
  /** The system-prompt registry (layer 1 — always-aware injection). */
  systemPrompt?: SystemPromptSurface
}

/** The registry file failed to parse or violated the minimal shape. */
export class RegistryError extends Error {}

/** The system-prompt surface this plugin consumes, described structurally and
 * provided by the host process (`dsh-system-prompt`). Only the slice this
 * plugin needs is declared. */
export interface SystemPromptSurface {
  /** Register one section of the system prompt (duplicate names throw). */
  section(spec: {
    readonly name: string
    readonly order: number
    readonly text: string | ((context: unknown) => string)
    readonly interpolate?: boolean
  }): void
  /** The registered order constant for a known section name. */
  getSectionOrder(name: string): number
}
