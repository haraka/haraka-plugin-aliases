import assert from 'node:assert/strict'
import { beforeEach, describe, it } from 'node:test'

import { DENYSOFT, OK } from '@haraka/constants'
import { Address } from '@haraka/email-address'
import { makeConnection, makePlugin } from '@haraka/test-fixtures'

let plugin, connection

// a connection from a Haraka that checks the targets of next(OK, [Address])
const newConnection = () => {
  const conn = makeConnection({ withTxn: true, stubLogs: true })
  conn.rcpt_expand = () => {}
  return conn
}

const setUp = () => {
  plugin = makePlugin('aliases', { configDir: 'test' })

  connection = newConnection()
}

// as Haraka core does: the recipient is the last of rcpt_to when the hook runs
const rcpt = async (addr) => {
  const params = [new Address(addr)]
  connection.transaction.rcpt_to.push(params[0])
  const [rc, msg] = await new Promise((resolve) =>
    plugin.aliases((...args) => resolve(args), connection, params),
  )
  return { rc, msg, params }
}

const recipients = () =>
  connection.transaction.rcpt_to.map((address) => address.address)

const assertMapsTo = async (from, ...to) => {
  const { rc, msg } = await rcpt(from)
  assert.equal(rc, OK)
  assert.deepEqual(
    msg.map((a) => a.address),
    to,
  )
  assert.equal(connection.transaction.notes.discard, undefined)
}

const assertDropped = async (addr) => {
  await rcpt(addr)
  assert.equal(connection.transaction.notes.discard, true)
}

describe('aliases', () => {
  beforeEach(setUp)

  it('registers on rcpt only', () => {
    assert.deepEqual(plugin.hooks.rcpt, ['aliases'])
    assert.equal(plugin.hooks.data, undefined)
  })

  it('answers a drop or a recipient with no alias with no code', async () => {
    plugin.cfg = { test1: { action: 'drop' } }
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

  it('expands test14@example.net to alice and bob', async () => {
    await assertMapsTo(
      '<test14@example.net>',
      'alice@success.com',
      'bob@success.com',
    )
  })

  it('maps * to test15-works@success.com', async () => {
    await assertMapsTo('<test15@example.com>', 'test15-works@success.com')
  })

  it('leaves the recipients and params to Haraka', async () => {
    const { params } = await rcpt('<test14@example.net>')
    assert.equal(params[0].address, 'test14@example.net')
    assert.deepEqual(recipients(), ['test14@example.net'])
  })

  it('defers on a Haraka that would accept the alias as itself', async () => {
    delete connection.rcpt_expand
    const { rc } = await rcpt('<test5@example.com>')
    assert.equal(rc, DENYSOFT)
    assert.equal(
      connection.logerror.args[1],
      'aliases 3 requires Haraka 3.5.3 or later',
    )
  })

  it('an IDN key matches its recipient', async () => {
    await assertDropped('<user@bücher.de>')
    connection = newConnection()
    await assertMapsTo('<x@bücher.example>', 'idn-works@success.com')
  })

  it('a domain matches whatever its case, in the recipient or the key', async () => {
    await assertMapsTo('<test13@EXAMPLE.net>', 'test13-works@success.com')
    connection = newConnection()
    await assertMapsTo('<test16@example.com>', 'test16-works@success.com')
  })

  for (const user of ['constructor', 'toString', '__proto__']) {
    it(`${user} is not an alias, so * applies`, async () => {
      await assertMapsTo(`<${user}@example.com>`, 'test15-works@success.com')
    })
  }

  it('a list target without @ is at the recipient domain', async () => {
    await assertMapsTo(
      '<test17@example.com>',
      'test17-a@example.com',
      'test17-b@success.com',
    )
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

  // an outbound mark here made queue/lmtp and smtp_forward skip the message (#25)
  it('leaves queue.wants to the queue plugins', async () => {
    for (const addr of [
      '<test3@example.com>',
      '<test5@example.com>',
      '<test17@example.com>',
    ]) {
      await rcpt(addr)
    }
    assert.equal(connection.transaction.notes.get('queue.wants'), undefined)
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
