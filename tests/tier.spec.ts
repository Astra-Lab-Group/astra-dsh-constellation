import assert from 'node:assert/strict'
import { describe, it } from 'vitest'
import {
  assertRegistryShape, ConstellationService, RegistryShapeError,
} from '../src/service.ts'
import type { AgentRecord } from '../src/types.ts'

const roster: AgentRecord[] = [
  { name: 'primary-a', role: 'orchestrator', tier: 'primary' },
  { name: 'secondary-b', role: 'orchestrator', tier: 'secondary', owner: 'primary-a' },
  { name: 'relay-c', role: 'orchestrator', tier: 'relay', owner: 'primary-a' },
  { name: 'exec-d', role: 'executor', owner: 'secondary-b' },
]

describe('registry shape', () => {
  it('accepts a roster with exactly one primary', () => {
    assert.doesNotThrow(() => { assertRegistryShape(roster) })
  })

  it('accepts a roster that declares no tier at all', () => {
    assert.doesNotThrow(() => { assertRegistryShape([{ name: 'a', role: 'executor' }]) })
  })

  it('refuses two primaries', () => {
    const two = [...roster, { name: 'primary-b', role: 'orchestrator', tier: 'primary' } as AgentRecord]
    assert.throws(() => { assertRegistryShape(two) }, RegistryShapeError)
  })

  it('refuses the duplicate through replace as well', () => {
    const service = new ConstellationService(roster, '1')
    assert.throws(
      () => { service.replace([{ name: 'x', tier: 'primary' }, { name: 'y', tier: 'primary' }], '2') },
      RegistryShapeError,
    )
    assert.equal(service.get('primary-a')?.name, 'primary-a', 'the previous roster survives')
  })
})

describe('routing', () => {
  const service = new ConstellationService(roster, '1')

  it('sends an rsi request to the primary', () => {
    assert.equal(service.route('rsi-request'), 'primary-a')
  })

  it('routes a dispatch to the requester owner', () => {
    assert.equal(service.route('dispatch', 'exec-d'), 'secondary-b')
  })

  it('routes a handoff to the requester owner', () => {
    assert.equal(service.route('handoff', 'secondary-b'), 'primary-a')
  })

  it('answers undefined when the roster cannot say', () => {
    assert.equal(service.route('dispatch'), undefined)
    assert.equal(service.route('dispatch', 'primary-a'), undefined, 'the primary has no owner')
    assert.equal(service.route('dispatch', 'nobody'), undefined)
  })

  it('exposes the single agent at a tier', () => {
    assert.equal(service.atTier('primary')?.name, 'primary-a')
    assert.equal(service.atTier('relay')?.name, 'relay-c')
    assert.equal(service.atTier('missing'), undefined)
  })
})
