// Do not run this plugin with the queue/smtp_proxy plugin.
import { domainToASCII } from 'node:url'

import { Address } from '@haraka/email-address'

/**
 * @typedef {object} Alias
 * @property {string} [action] drop or alias
 * @property {string | string[]} [to] alias targets; one without an @ is at the recipient's domain
 *
 * @typedef {Record<string, Alias>} Aliases keyed by user, user@host, @host or *
 */

/**
 * The targets after the first, held until DATA: a recipient that a later
 * plugin rejects is popped from rcpt_to, and so must be one entry.
 * @type {WeakMap<Address, Address[]>}
 */
const moreTargets = new WeakMap()

export function register() {
  this.inherits('queue/discard')

  this.load_aliases()

  this.register_hook('rcpt', 'aliases')
  this.register_hook('data', 'add_targets')
}

export function load_aliases() {
  /** @type {Aliases | undefined} */
  const cfg = this.config.get('aliases.json', 'json', () => this.load_aliases())
  this.cfg = normalizeDomains(cfg ?? {})
}

/**
 * @param {(code?: number) => void} next
 * @param {any} connection
 * @param {[Address, ...unknown[]]} params
 */
export function aliases(next, connection, params) {
  const match = findMatch(this.cfg, params[0])
  if (match) applyMatch(this, connection, match, params)
  next()
}

/**
 * @param {(code?: number) => void} next
 * @param {any} connection
 */
export function add_targets(next, connection) {
  const txn = connection?.transaction
  for (const rcpt of txn?.rcpt_to ?? []) {
    const more = moreTargets.get(rcpt)
    if (!more) continue
    moreTargets.delete(rcpt)
    txn.rcpt_to.push(...more)
  }
  next()
}

/**
 * Address.host is lowercase punycode, so the keys' domains must be too.
 * @param {Aliases} cfg
 * @returns {Aliases}
 */
function normalizeDomains(cfg) {
  /** @type {Aliases} */
  const aliases = Object.create(null)
  for (const [key, alias] of Object.entries(cfg)) {
    const at = key.lastIndexOf('@')
    if (at === -1) {
      aliases[key] = alias
      continue
    }
    const domain = key.slice(at + 1)
    const ascii = domainToASCII(domain) || domain.toLowerCase()
    aliases[key.slice(0, at + 1) + ascii] = alias
  }
  return aliases
}

/**
 * @param {Aliases} cfg
 * @param {Address} rcpt
 */
function findMatch(cfg, { user, host }) {
  const prefix = user.split(/[+-]/, 1)[0]
  const candidates = [
    `${user}@${host}`,
    user,
    `${prefix}@${host}`,
    prefix,
    `@${host}`,
    '*',
  ]
  for (const key of candidates) {
    if (Object.hasOwn(cfg, key) && cfg[key]) return { key, alias: cfg[key] }
  }
  return null
}

/**
 * @param {any} plugin
 * @param {any} connection
 * @param {{ key: string, alias: Alias }} match
 * @param {[Address, ...unknown[]]} params
 */
function applyMatch(plugin, connection, { key, alias }, params) {
  const action = String(alias.action ?? '<missing>')
  switch (action.toLowerCase()) {
    case 'drop':
      drop(plugin, connection, key, params[0])
      break
    case 'alias':
      rewrite(plugin, connection, key, alias, params)
      break
    default:
      connection.loginfo(plugin, `unknown action: ${action}`)
  }
}

/**
 * @param {any} plugin
 * @param {any} connection
 * @param {string} key
 * @param {Address} rcpt
 */
function drop(plugin, connection, key, rcpt) {
  connection.loginfo(plugin, `marking ${rcpt.address} for drop by ${key}`)
  if (!connection?.transaction?.notes) return
  connection.transaction.notes.discard = true
}

/**
 * @param {any} plugin
 * @param {any} connection
 * @param {string} key
 * @param {Alias} alias
 * @param {[Address, ...unknown[]]} params
 */
function rewrite(plugin, connection, key, alias, params) {
  const txn = connection?.transaction
  if (!txn) return

  const targets = [alias.to ?? []].flat().filter(Boolean)
  if (!targets.length) {
    connection.loginfo(
      plugin,
      `alias failed for ${key}, "to" is missing or empty`,
    )
    return
  }

  const rcpt = params[0]
  let addresses
  try {
    addresses = targets.map((to) => {
      const addr = String(to)
      return new Address(
        `<${addr.includes('@') ? addr : `${addr}@${rcpt.host}`}>`,
      )
    })
  } catch (err) {
    connection.logerror(plugin, `alias ${key}: ${err.message}`)
    return
  }

  connection.loginfo(
    plugin,
    `aliasing ${rcpt.address} to ${addresses.map((a) => a.address).join(', ')}`,
  )
  const [first, ...more] = addresses
  txn.rcpt_to.pop()
  txn.rcpt_to.push(first)
  params[0] = first
  if (more.length) moreTargets.set(first, more)

  if (
    addresses.some((a) => a.host !== rcpt.host) &&
    !txn.notes.get('queue.wants')
  ) {
    txn.notes.set('queue.wants', 'outbound')
  }

  txn.notes.forward = true
}
