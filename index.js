// Do not run this plugin with the queue/smtp_proxy plugin.
import { domainToASCII } from 'node:url'

import { DENYSOFT, OK } from '@haraka/constants'
import { Address } from '@haraka/email-address'

/**
 * @typedef {object} Alias
 * @property {string} [action] drop or alias
 * @property {string | string[]} [to] alias targets; one without an @ is at the recipient's domain
 *
 * @typedef {Record<string, Alias>} Aliases keyed by user, user@host, @host or *
 */

export function register() {
  this.inherits('queue/discard')

  this.load_aliases()

  this.register_hook('rcpt', 'aliases')
}

export function load_aliases() {
  /** @type {Aliases | undefined} */
  const cfg = this.config.get('aliases.json', 'json', () => this.load_aliases())
  this.cfg = normalizeDomains(cfg ?? {})
}

/**
 * @param {(code?: number, msg?: string | Address[]) => void} next
 * @param {any} connection
 * @param {[Address, ...unknown[]]} params
 */
export function aliases(next, connection, params) {
  const match = findMatch(this.cfg, params[0])
  if (!match) return next()
  applyMatch(this, next, connection, match, params[0])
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
 * @param {(code?: number, msg?: string | Address[]) => void} next
 * @param {any} connection
 * @param {{ key: string, alias: Alias }} match
 * @param {Address} rcpt
 */
function applyMatch(plugin, next, connection, { key, alias }, rcpt) {
  const action = String(alias.action ?? '<missing>')
  switch (action.toLowerCase()) {
    case 'drop':
      drop(plugin, connection, key, rcpt)
      return next()
    case 'alias':
      return expand(plugin, next, connection, key, alias, rcpt)
    default:
      connection.loginfo(plugin, `unknown action: ${action}`)
      next()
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
 * Haraka checks each target with every rcpt plugin, and accepts the
 * recipient only if all of them are accepted.
 * @param {any} plugin
 * @param {(code?: number, msg?: string | Address[]) => void} next
 * @param {any} connection
 * @param {string} key
 * @param {Alias} alias
 * @param {Address} rcpt
 */
function expand(plugin, next, connection, key, alias, rcpt) {
  const txn = connection?.transaction
  if (!txn) return next()

  const targets = [alias.to ?? []].flat().filter(Boolean)
  if (!targets.length) {
    connection.loginfo(
      plugin,
      `alias failed for ${key}, "to" is missing or empty`,
    )
    return next()
  }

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
    return next()
  }

  // Haraka before 3.5.3 would accept the recipient as itself, with the targets as reply text
  if (typeof connection.rcpt_expand !== 'function') {
    connection.logerror(plugin, 'aliases 3 requires Haraka 3.5.3 or later')
    return next(DENYSOFT, 'Local error with this recipient, try later')
  }

  connection.loginfo(
    plugin,
    `aliasing ${rcpt.address} to ${addresses.map((a) => a.address).join(', ')}`,
  )
  txn.notes.forward = true
  next(OK, addresses)
}
