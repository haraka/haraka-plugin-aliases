import assert from 'node:assert/strict'
import { beforeEach, describe, it } from 'node:test'

import { Address } from '@haraka/email-address'
import { makeConnection, makePlugin } from '@haraka/test-fixtures'

let plugin, connection

const setUp = () => {
  plugin = makePlugin('aliases', { configDir: 'test' })

  connection = makeConnection({ withTxn: true, stubLogs: true })
}

// as Haraka core does: the recipient is the last of rcpt_to when the hook runs
const rcpt = async (addr) => {
  const params = [new Address(addr)]
  connection.transaction.rcpt_to.push(params[0])
  const rc = await new Promise((resolve) =>
    plugin.aliases(resolve, connection, params),
  )
  return { rc, params }
}

const data = () =>
  new Promise((resolve) => plugin.add_targets(resolve, connection))

const recipients = () =>
  connection.transaction.rcpt_to.map((address) => address.address)

const assertMapsTo = async (from, ...to) => {
  await rcpt(from)
  assert.deepEqual(recipients(), to)
  assert.equal(connection.transaction.notes.discard, undefined)
}

const assertDropped = async (addr) => {
  await rcpt(addr)
  assert.equal(connection.transaction.notes.discard, true)
}

describe('aliases', () => {
  beforeEach(setUp)

  it('registers on rcpt and data', () => {
    assert.deepEqual(plugin.hooks.rcpt, ['aliases'])
    assert.deepEqual(plugin.hooks.data, ['add_targets'])
  })

  it('always calls next() with no code', async () => {
    assert.equal((await rcpt('<test1@example.com>')).rc, undefined)
    assert.equal((await rcpt('<nobody@example.com>')).rc, undefined)
  })

  it('drops test1@example.com', async () => {
    await assertDropped('<test1@example.com>')
  })

  it('drops test2-testing@example.com', async () => {
    await assertDropped('<test2-testing@example.com>')
  })

  it('prefers test2-specific over test2', async () => {
    await assertMapsTo('<test2-specific@example.com>', 'test2@example.com')
  })

  it('maps test3@example.com to test3-works@example.com', async () => {
    await assertMapsTo('<test3@example.com>', 'test3-works@example.com')
  })

  it('maps test4-testing@example.com to test4@example.com', async () => {
    await assertMapsTo('<test4-testing@example.com>', 'test4@example.com')
  })

  it('maps test4+testing@example.com to test4@example.com', async () => {
    await assertMapsTo('<test4+testing@example.com>', 'test4@example.com')
  })

  it('maps test5@example.com to test5-works@success.com', async () => {
    await assertMapsTo('<test5@example.com>', 'test5-works@success.com')
  })

  it('maps test6-testing@example.com to test6-works@success.com', async () => {
    await assertMapsTo('<test6-testing@example.com>', 'test6-works@success.com')
  })

  it('drops by domain: @example.co', async () => {
    await assertDropped('<oc.elpmaxe@example.co>')
  })

  it('drops by address: test11@example.org', async () => {
    await assertDropped('<test11@example.org>')
  })

  it('maps @demo.com to test12-works@success.com', async () => {
    await assertMapsTo('<demo2014@demo.com>', 'test12-works@success.com')
  })

  it('maps test13@example.net to test13-works@success.com', async () => {
    await assertMapsTo('<test13@example.net>', 'test13-works@success.com')
  })

  it('maps test13+subaddress@example.net to test13-works@success.com', async () => {
    await assertMapsTo(
      '<test13+subaddress@example.net>',
      'test13-works@success.com',
    )
  })

  it('expands test14@example.net to alice, then bob at DATA', async () => {
    await assertMapsTo('<test14@example.net>', 'alice@success.com')
    await data()
    assert.deepEqual(recipients(), ['alice@success.com', 'bob@success.com'])
  })

  it('a list recipient rejected after aliasing adds no targets', async () => {
    await rcpt('<test14@example.net>')
    connection.transaction.rcpt_to.pop()
    await data()
    assert.deepEqual(recipients(), [])
  })

  it('maps * to test15-works@success.com', async () => {
    await assertMapsTo('<test15@example.com>', 'test15-works@success.com')
  })

  it('rewrites only the current recipient', async () => {
    await rcpt('<other@success.com>')
    await rcpt('<test5@example.com>')
    assert.deepEqual(recipients(), [
      'test15-works@success.com',
      'test5-works@success.com',
    ])
  })

  it('an IDN key matches its recipient', async () => {
    await assertDropped('<user@bücher.de>')
    connection = makeConnection({ withTxn: true, stubLogs: true })
    await assertMapsTo('<x@bücher.example>', 'idn-works@success.com')
  })

  it('a domain matches whatever its case, in the recipient or the key', async () => {
    await assertMapsTo('<test13@EXAMPLE.net>', 'test13-works@success.com')
    connection = makeConnection({ withTxn: true, stubLogs: true })
    await assertMapsTo('<test16@example.com>', 'test16-works@success.com')
  })

  for (const user of ['constructor', 'toString', '__proto__']) {
    it(`${user} is not an alias, so * applies`, async () => {
      await assertMapsTo(`<${user}@example.com>`, 'test15-works@success.com')
    })
  }

  it('a list target without @ is at the recipient domain', async () => {
    await assertMapsTo('<test17@example.com>', 'test17-a@example.com')
    await data()
    assert.deepEqual(recipients(), [
      'test17-a@example.com',
      'test17-b@success.com',
    ])
  })

  it('a list with any remote target sets queue.wants to outbound', async () => {
    await rcpt('<test17@example.com>')
    assert.equal(connection.transaction.notes.get('queue.wants'), 'outbound')
  })

  it('does nothing without config', async () => {
    plugin.cfg = {}
    await rcpt('<test1@example.com>')
    assert.deepEqual(recipients(), ['test1@example.com'])
    assert.equal(connection.transaction.notes.discard, undefined)
  })

  it('logs an unknown action', async () => {
    await rcpt('<test7@example.com>')
    assert.equal(connection.loginfo.args[1], 'unknown action: fail')
  })

  it('logs a missing action', async () => {
    await rcpt('<test8@example.com>')
    assert.equal(connection.loginfo.args[1], 'unknown action: <missing>')
  })

  it('logs an action that is not a string', async () => {
    await rcpt('<test20@example.com>')
    assert.equal(connection.loginfo.args[1], 'unknown action: 42')
    assert.deepEqual(recipients(), ['test20@example.com'])
  })

  for (const [user, why] of [
    ['test9', 'no to'],
    ['test18', 'an empty to'],
  ]) {
    it(`keeps the recipient on an alias with ${why}`, async () => {
      await rcpt(`<${user}@example.com>`)
      assert.equal(
        connection.loginfo.args[1],
        `alias failed for ${user}, "to" is missing or empty`,
      )
      assert.deepEqual(recipients(), [`${user}@example.com`])
    })
  }

  it('keeps the recipient when a target is not an address', async () => {
    const { rc } = await rcpt('<test19@example.com>')
    assert.equal(rc, undefined)
    assert.match(connection.logerror.args[1], /^alias test19: /)
    assert.deepEqual(recipients(), ['test19@example.com'])
  })

  it('prefers user over @domain', async () => {
    plugin.cfg = {
      '@example.com': { action: 'alias', to: 'bar@example.com' },
      foo: { action: 'alias', to: 'foo@example.com' },
    }
    await assertMapsTo('<foo-test@example.com>', 'foo@example.com')
  })

  it('a string alias replaces params[0]', async () => {
    const { params } = await rcpt('<test5@example.com>')
    assert.equal(params[0].address, 'test5-works@success.com')
  })

  it('a same-domain alias leaves queue.wants alone', async () => {
    const { params } = await rcpt('<test3@example.com>')
    assert.equal(params[0].address, 'test3-works@example.com')
    assert.equal(connection.transaction.notes.get('queue.wants'), undefined)
  })

  it('a cross-domain alias sets queue.wants to outbound', async () => {
    await rcpt('<test5@example.com>')
    assert.equal(connection.transaction.notes.get('queue.wants'), 'outbound')
  })

  it('an array alias replaces params[0] with its first target', async () => {
    const { params } = await rcpt('<test14@example.net>')
    assert.equal(params[0].address, 'alice@success.com')
    assert.equal(connection.transaction.notes.get('queue.wants'), 'outbound')
  })
})

describe('load_aliases', () => {
  it('cfg is empty when aliases.json does not exist', () => {
    const p = makePlugin('aliases', {
      register: false,
      configDir: 'test/missing',
    })
    p.load_aliases()
    assert.deepEqual({ ...p.cfg }, {})
  })

  it('reloads when the file changes', () => {
    const p = makePlugin('aliases', { register: false })
    const versions = [
      { first: { action: 'drop' } },
      { second: { action: 'drop' } },
    ]
    let reload
    p.config = {
      get(name, type, cb) {
        reload = cb
        return versions.shift()
      },
    }
    p.load_aliases()
    assert.deepEqual({ ...p.cfg }, { first: { action: 'drop' } })
    reload()
    assert.deepEqual({ ...p.cfg }, { second: { action: 'drop' } })
  })
})
