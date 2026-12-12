/** The pre-provisioned team snapshot, rendered from the registry records.
 *
 * Deterministic by contract (`astra-harness/docs/design/constellation-service.md`,
 * "Rendering rules"): agents sorted by name, one line each, no timestamps.
 * The text is evaluated at every prompt assembly, so a registry reload is
 * picked up by the next turn without any invalidation step.
 *
 * Fail-open: an empty roster renders as '' — the section disappears instead of
 * telling the model the team is empty.
 */

import type { AgentRecord } from './types.ts'

const EXCHANGE_BY_ROLE: Record<string, string> = {
  orchestrator: 'A2A peer — collaborate, or delegate maintenance',
  executor: 'receives dispatched tasks over ACP',
  guardian: 'maintenance counterpart — contact like any peer',
}

function line(record: AgentRecord): string {
  const role = typeof record.role === 'string' ? record.role : 'unknown role'
  const host = typeof record.host === 'string' ? ` on ${record.host}` : ''
  const exchange = EXCHANGE_BY_ROLE[role] ?? 'A2A peer'
  return `- ${record.name} — ${role}${host}: ${exchange}`
}

/** Render the snapshot, or '' when there is nothing to say (fail-open). */
export function renderSnapshot(
  records: readonly AgentRecord[],
  registryVersion: string | undefined,
): string {
  if (records.length === 0) return ''
  const roster = [...records]
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .map(line)
    .join('\n')
  const version = registryVersion !== undefined ? ` (registry ${registryVersion})` : ''
  return [
    `Constellation — the fleet roster${version}:`,
    '',
    roster,
    '',
    'Routing: orchestrators collaborate over A2A; task dispatch goes over ACP to the target agent\'s executor; maintenance is delegated to the guardian.',
    'Delegation trigger: when the work can be parallelised or needs another machine, dispatch over ACP instead of working alone.',
  ].join('\n')
}
