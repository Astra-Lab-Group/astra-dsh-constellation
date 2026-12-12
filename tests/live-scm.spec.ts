import assert from 'node:assert/strict'
import { describe, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { parseRegistry } from '../src/registry.ts'

const SCM = '/home/alrcatraz/Projects/astra/astralab-constellation-registry/registry.scm'
const YAML = '/home/alrcatraz/Projects/astra/astralab-constellation-registry/registry.scm'

describe('the live registry in both formats', () => {
  it('produces the same records from the Scheme file as from the YAML one', () => {
    const fromScm = parseRegistry(readFileSync(SCM, 'utf8'), SCM)
    const fromYaml = parseRegistry(readFileSync(YAML, 'utf8'), YAML)
    assert.equal(fromScm.records.length, fromYaml.records.length)
    assert.deepEqual(fromScm.records.map(record => record.name), fromYaml.records.map(record => record.name))
    assert.deepEqual(fromScm.records.map(record => record.role), fromYaml.records.map(record => record.role))
    assert.deepEqual(fromScm.records.map(record => record.tier ?? null), fromYaml.records.map(record => record.tier ?? null))
    assert.deepEqual(fromScm.records.map(record => record.owner ?? null), fromYaml.records.map(record => record.owner ?? null))
  })
})
