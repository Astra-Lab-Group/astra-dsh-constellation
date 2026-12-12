import assert from 'node:assert/strict'
import { describe, it } from 'vitest'
import { loadRegistrySync } from '../src/registry.ts'
import { ConstellationService } from '../src/service.ts'

const REGISTRY = '/home/alrcatraz/Projects/astra/astralab-constellation-registry/registry.scm'

describe('the live fleet registry', () => {
  it('loads, has exactly one primary, and routes as the topology says', () => {
    const loaded = loadRegistrySync({ path: REGISTRY })
    const service = new ConstellationService(loaded.records, loaded.registryVersion)
    assert.ok(service.list().length > 0)
    assert.equal(service.atTier('primary')?.name, 'angelia')
    assert.equal(service.route('rsi-request'), 'angelia')
    assert.equal(service.route('dispatch', 'executor-bc01'), 'eunomia')
    assert.equal(service.route('handoff', 'iris'), 'angelia')
  })
})
