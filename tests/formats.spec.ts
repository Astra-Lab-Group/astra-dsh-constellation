import assert from 'node:assert/strict'
import { describe, it } from 'vitest'
import { parseRegistry } from '../src/registry.ts'

/**
 * The same roster in the two supported forms. The acceptance rule is equivalence,
 * not "each reader works": a consumer must not be able to tell which format the
 * SSOT was written in. Scheme is the SSOT; XML is the fallback door.
 */
const SCHEME = `;; Fleet registry — the single source of truth.
(registry
  (meta
    (registry-version "1.1.0"))
  (agents
    (agent
      (name "primary-a")
      (role orchestrator)
      (tier primary)
      (host "host-a")
      (model standard)
      (channel desktop)
      (version "1.0.0")
      (patches)
      (health-check
        (type command)
        (target "true"))
      (card
        (description "The main interlocutor")))
    (agent
      (name "exec-a")
      (role executor)
      (host "host-a")
      (model light)
      (owner "primary-a")
      (accepts dispatch))
    (agent
      (name "exec-b")
      (role executor)
      (host "host-b")
      (model light)
      (owner "primary-a"))))
`

const XML = `<?xml version="1.0" encoding="UTF-8"?>
<registry version="1.1.0">
  <agent>
    <name>primary-a</name>
    <role>orchestrator</role>
    <tier>primary</tier>
    <host>host-a</host>
    <model>standard</model>
    <channel>desktop</channel>
    <version>1.0.0</version>
    <patches></patches>
    <health-check type="command">
      <target>true</target>
    </health-check>
    <card>
      <description>The main interlocutor</description>
    </card>
  </agent>
  <agent>
    <name>exec-a</name>
    <role>executor</role>
    <host>host-a</host>
    <model>light</model>
    <owner>primary-a</owner>
    <accepts>dispatch</accepts>
  </agent>
  <agent>
    <name>exec-b</name>
    <role>executor</role>
    <host>host-b</host>
    <model>light</model>
    <owner>primary-a</owner>
  </agent>
</registry>
`

/** Compare the parts every format must agree on. */
function comparable(body: string) {
  const parsed = parseRegistry(body, '<test>')
  return {
    version: parsed.registryVersion,
    names: parsed.records.map(record => record.name),
    roles: parsed.records.map(record => record.role),
    tiers: parsed.records.map(record => record.tier ?? null),
    owners: parsed.records.map(record => record.owner ?? null),
    hosts: parsed.records.map(record => record.host),
  }
}

describe('registry format equivalence', () => {
  it('reads the same roster from Scheme and XML', () => {
    assert.deepEqual(comparable(SCHEME), comparable(XML))
  })

  it('keeps a registry with no YAML reader readable from both forms', () => {
    // The two supported forms must not merely both work; they must agree.
    const fromScheme = comparable(SCHEME)
    const fromXml = comparable(XML)
    assert.deepEqual(fromScheme.names, fromXml.names)
    assert.deepEqual(fromScheme.roles, fromXml.roles)
    assert.deepEqual(fromScheme.hosts, fromXml.hosts)
  })

  it('keeps the registry version from both formats', () => {
    assert.equal(comparable(SCHEME).version, '1.1.0')
    assert.equal(comparable(XML).version, '1.1.0')
  })

  it('rejects a duplicate name in both formats', () => {
    for (const body of [
      SCHEME.replace('(name "exec-b")', '(name "exec-a")'),
      XML.replace('<name>exec-b</name>', '<name>exec-a</name>'),
    ]) {
      assert.throws(() => { parseRegistry(body, '<dup>') }, /duplicate agent name/)
    }
  })

  it('rejects a document with no agents in both formats', () => {
    assert.throws(() => { parseRegistry('(registry (meta))', '<empty>') }, /agents/)
    assert.throws(() => { parseRegistry('<registry version="1"/>', '<empty>') }, /agent/)
  })

  it('requires exactly one top-level form, not a registry found among many', () => {
    // A `#`-commented header used to read as a run of top-level symbols and the
    // registry was then found by searching, so the file "parsed". One form is
    // the contract; anything else is a document that is not a registry.
    assert.throws(
      () => { parseRegistry('(stray)\n(registry (meta))', '<extra>') },
      /exactly one top-level form/,
    )
    assert.throws(
      () => { parseRegistry('(registry (meta)) (registry (meta))', '<two>') },
      /exactly one top-level form/,
    )
    assert.throws(
      () => { parseRegistry('(not-a-registry (meta))', '<wrong>') },
      /must contain a \(registry/,
    )
  })

  it('rejects a Scheme comment written with # rather than ;', () => {
    assert.throws(
      () => { parseRegistry('# header\n(registry (meta))', '<hash>') },
      /not readable S-expressions/,
    )
  })
})
