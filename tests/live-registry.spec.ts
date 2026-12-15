import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { describe, it } from 'vitest'
import { loadRegistrySync } from '../src/registry.ts'
import { ConstellationService } from '../src/service.ts'

// A live registry is private configuration and never ships with this repository.
// Point CONSTELLATION_REGISTRY at one to exercise the loader against real data;
// without it the suite skips, because there is nothing here to read.
const REGISTRY = process.env.CONSTELLATION_REGISTRY
const available = REGISTRY !== undefined && existsSync(REGISTRY)

describe.skipIf(!available)('a live registry', () => {
  it('loads, has exactly one primary, and routes as the roster says', () => {
    const loaded = loadRegistrySync({ path: REGISTRY })
    const service = new ConstellationService(loaded.records, loaded.registryVersion)
    const agents = service.list()
    assert.ok(agents.length > 0)
    const primary = service.atTier('primary')
    if (primary === undefined) throw new Error('a live roster declares exactly one primary')
    assert.equal(service.route('rsi-request'), primary.name)
    for (const agent of agents) {
      if (agent.owner !== undefined) {
        assert.equal(service.route('dispatch', agent.name), agent.owner)
        assert.equal(service.route('handoff', agent.name), agent.owner)
      }
    }
  })
})
