/**
 * The registry as XML.
 *
 * Same records as the Scheme and YAML readers, at a lower precedence: Scheme
 * is the SSOT, XML is the fallback door for a contributor who does not write
 * S-expressions, and YAML is legacy. The format is not a marker of authority —
 * a record is a record — but a derived view is never a hand-edited source.
 *
 * @module @astra-lab-group/astra-dsh-constellation/registry-xml
 */

import { XMLParser } from 'fast-xml-parser'
import type { AgentRecord } from './types.ts'
import { RegistryError } from './types.ts'

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  isArray: name => name === 'agent',
  parseTagValue: false,
  parseAttributeValue: false,
})

/** Convert one parsed element tree into a plain record. */
function toRecord(node: unknown): Record<string, unknown> {
  if (typeof node !== 'object' || node === null) return {}
  const result: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    if (key.startsWith('@')) continue
    if (Array.isArray(value)) {
      result[key] = value.map(toRecord)
      continue
    }
    if (typeof value === 'object' && value !== null) {
      const attributes = Object.entries(value as Record<string, unknown>)
        .filter(([name]) => name.startsWith('@'))
        .map(([name, attribute]) => [name.slice(1), attribute] as const)
      const nested = toRecord(value)
      result[key] = { ...nested, ...Object.fromEntries(attributes) }
      continue
    }
    result[key] = value === '' ? [] : value
  }
  return result
}

/** Whether the text looks like an XML registry. */
export function looksLikeXml(body: string): boolean {
  return body.trimStart().startsWith('<')
}

/**
 * Parse an XML registry.
 *
 * @param body - the document text.
 * @param source - where it came from, for error messages.
 * @returns records and the registry version, shaped exactly like the other readers.
 */
export function parseRegistryXml(body: string, source: string): {
  readonly records: AgentRecord[]
  readonly registryVersion: string | undefined
} {
  let parsed: unknown
  try {
    parsed = parser.parse(body)
  } catch (error) {
    throw new RegistryError(`constellation: ${source} is not valid XML: ${(error as Error).message}`)
  }
  const root = (parsed as { registry?: Record<string, unknown> }).registry
  if (root === undefined) {
    throw new RegistryError(`constellation: ${source} must carry a <registry> root`)
  }
  const agents = root.agent
  if (!Array.isArray(agents)) {
    throw new RegistryError(`constellation: ${source} must carry at least one <agent>`)
  }
  const version = root['@version']
  const records: AgentRecord[] = []
  const seen = new Set<string>()
  for (const entry of agents) {
    const record = toRecord(entry) as AgentRecord
    if (typeof record.name !== 'string' || record.name.length === 0) {
      throw new RegistryError(`constellation: ${source} has an agent entry without a name`)
    }
    if (seen.has(record.name)) {
      throw new RegistryError(`constellation: ${source} has duplicate agent name: ${record.name}`)
    }
    seen.add(record.name)
    records.push(record)
  }
  return { records, registryVersion: typeof version === 'string' ? version : undefined }
}
