/** The service over the loaded registry: read-only, no interpretation of
 *  reference fields, one routing answer.
 *
 * `replace()` is the reload path — the service keeps the last good registry
 * when a reload fails, because a stale roster beats a failed lookup. One
 * exception: a registry that breaks a structural rule (two primaries) is a
 * configuration error, not an unreachable source, and loading it is refused.
 */

import type { AgentRecord } from './types.ts'

/** Interaction kinds the router answers for. */
export type RouteKind = 'dispatch' | 'handoff' | 'rsi-request'

/** Why a registry was rejected. */
export class RegistryShapeError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'RegistryShapeError'
  }
}

/**
 * Check the structural rules that the registry must satisfy.
 *
 * @param records - the roster as read.
 * @throws RegistryShapeError when more than one agent claims `primary`.
 */
export function assertRegistryShape(records: readonly AgentRecord[]): void {
  const primaries = records.filter(record => record.tier === 'primary')
  if (primaries.length > 1) {
    throw new RegistryShapeError(
      `constellation: ${String(primaries.length)} agents claim tier=primary `
      + `(${primaries.map(record => record.name).join(', ')}); exactly one is allowed`,
    )
  }
}

export class ConstellationService {
  #records: readonly AgentRecord[] = []
  #version: string | undefined

  constructor(records: readonly AgentRecord[], registryVersion: string | undefined) {
    this.replace(records, registryVersion)
  }

  list(): AgentRecord[] {
    return [...this.#records]
  }

  get(name: string): AgentRecord | undefined {
    return this.#records.find(record => record.name === name)
  }

  registryVersion(): string | undefined {
    return this.#version
  }

  /** The single agent at the given tier, if the registry has one. */
  atTier(tier: string): AgentRecord | undefined {
    return this.#records.find(record => record.tier === tier)
  }

  /**
   * Where an interaction of this kind should go.
   *
   * Answers only "who"; the caller picks the transport. A self-route is
   * returned rather than suppressed, so a primary asking about a request
   * learns that it is itself the destination.
   *
   * @param kind - the interaction kind.
   * @param from - the requesting agent, when known.
   * @returns the target's name, or undefined when the roster cannot answer.
   */
  route(kind: RouteKind, from?: string): string | undefined {
    if (kind === 'rsi-request') {
      return this.atTier('primary')?.name
    }
    const requester = from === undefined ? undefined : this.get(from)
    return requester?.owner
  }

  /** Swap the underlying registry (reload path). */
  replace(records: readonly AgentRecord[], registryVersion: string | undefined): void {
    assertRegistryShape(records)
    this.#records = records
    this.#version = registryVersion
  }
}
