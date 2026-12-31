/**
 * The registry as S-expressions.
 *
 * Same records as the YAML path, same checks, same version — a consumer cannot
 * tell which format the SSOT was written in. That equivalence is the migration's
 * acceptance criterion: the two readers must agree, not merely both work.
 *
 * @module @astra-lab-group/astra-dsh-constellation/registry-scm
 */

import { head, readAll, textOf, type Raw } from '@astra-lab-group/astra-dsh-util-sexp'
import type { AgentRecord } from './types.ts'
import { RegistryError } from './types.ts'

/** Alias kept for callers that want to distinguish the S-expression path;
 *  the class is the same so a caller catching RegistryError still works. */
export const RegistryScmError = RegistryError

/** Convert one node to a plain value: symbol → string, list → array or object. */
function toValue(node: Raw): unknown {
  if (Array.isArray(node)) {
    // A list whose first element is a symbol is a field; otherwise it is a vector.
    const key = head(node)
    if (key !== undefined && node.length === 2) return toValue(node[1] as Raw)
    if (key !== undefined) return { [key]: toValue(node.slice(1) as Raw[]) }
    return node.map(toValue)
  }
  if (typeof node === 'object' && node !== null && 'kind' in node) return node.value
  return node
}

/**
 * Convert a field list into a record.
 *
 * Repeated keys accumulate into an array; that is how `(patches)` and a list of
 * cards express themselves without a separate list syntax.
 */
function fields(node: Raw, context: string): Record<string, unknown> {
  if (!Array.isArray(node)) throw new RegistryScmError(`constellation: ${context} must be a list`)
  const record: Record<string, unknown> = {}
  for (const item of node) {
    if (!Array.isArray(item)) continue
    const key = head(item)
    if (key === undefined) continue
    const rest = item.slice(1) as Raw[]
    let value: unknown
    if (rest.length === 0) value = []
    else if (rest.length === 1) {
      const [only] = rest
      value = only !== undefined && Array.isArray(only) && head(only) === undefined
        ? only.map(toValue)
        : toValue(only as Raw)
    } else {
      value = rest.map(toValue)
    }
    if (key in record) {
      const existing = record[key]
      record[key] = Array.isArray(existing) ? [...existing, value] : [existing, value]
    } else {
      record[key] = value
    }
  }
  return record
}

/** Find the first child list whose head is `name`. */
function field(node: Raw, name: string): Raw | undefined {
  if (!Array.isArray(node)) return undefined
  return node.find(child => Array.isArray(child) && head(child) === name)
}

/** Whether the text looks like an S-expression registry, not YAML. */
export function looksLikeScheme(body: string): boolean {
  // Skip blank lines and comment lines: a Scheme file usually opens with a
  // header explaining the field semantics, as this registry does.
  for (const line of body.split('\n')) {
    const trimmed = line.trim()
    // Both `;` and `#` are used as comment openers in this repository: `;` is
    // Scheme's, and `#` survives from the YAML original the file came from.
    if (trimmed === '' || trimmed.startsWith(';') || trimmed.startsWith('#')) continue
    return trimmed.startsWith('(')
  }
  return false
}

/**
 * Parse an S-expression registry.
 *
 * @param body - the document text.
 * @param source - where it came from, for error messages.
 * @returns records and the registry version, shaped exactly like the YAML path.
 */
export function parseRegistrySexp(body: string, source: string): {
  readonly records: AgentRecord[]
  readonly registryVersion: string | undefined
} {
  let forms: Raw[]
  try {
    forms = readAll(body)
  } catch (error) {
    throw new RegistryScmError(`constellation: ${source} is not readable S-expressions: ${(error as Error).message}`)
  }
  // Exactly one top-level form. Searching for the root among many is what let a
  // document with a `#`-commented header — 245 top-level symbols, not one form —
  // parse anyway; a registry is one `(registry …)` and anything else in the file
  // is a mistake worth naming rather than skipping.
  if (forms.length !== 1) {
    throw new RegistryScmError(
      `constellation: ${source} must contain exactly one top-level form, found ${String(forms.length)}`,
    )
  }
  const root = forms[0] as Raw
  if (head(root) !== 'registry') {
    throw new RegistryScmError(`constellation: ${source} must contain a (registry …) form`)
  }
  const meta = field(root, 'meta')
  const agents = field(root, 'agents')
  if (agents === undefined) {
    throw new RegistryScmError(`constellation: ${source} must carry an (agents …) list`)
  }
  const versionNode = meta === undefined ? undefined : field(meta, 'registry-version')
  const firstValue = Array.isArray(versionNode) ? versionNode[1] : undefined
  const version = firstValue === undefined ? undefined : textOf(firstValue)

  const list = Array.isArray(agents) ? agents.slice(1) : []
  const records: AgentRecord[] = []
  const seen = new Set<string>()
  for (const entry of list) {
    if (head(entry) !== 'agent') continue
    const record = fields(entry.slice(1) as Raw[], `${source} agent`) as AgentRecord
    if (typeof record.name !== 'string' || record.name.length === 0) {
      throw new RegistryScmError(`constellation: ${source} has an agent entry without a name`)
    }
    if (seen.has(record.name)) {
      throw new RegistryScmError(`constellation: ${source} has duplicate agent name: ${record.name}`)
    }
    seen.add(record.name)
    records.push(record)
  }
  return { records, registryVersion: version }
}
