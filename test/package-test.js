import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { describe, it } from 'node:test'

const require = createRequire(import.meta.url)

describe('package entry', () => {
  it('import() exposes the plugin', async () => {
    const plugin = await import('haraka-plugin-aliases')
    assert.equal(typeof plugin.register, 'function')
    assert.equal(typeof plugin.aliases, 'function')
  })

  it('require() returns the same module, as plugin loaders do', async () => {
    const plugin = require('haraka-plugin-aliases')
    const esm = await import('haraka-plugin-aliases')
    assert.equal(plugin.aliases, esm.aliases)
  })

  it('rejects deep imports', async () => {
    await assert.rejects(import('haraka-plugin-aliases/config/aliases.json'), {
      code: 'ERR_PACKAGE_PATH_NOT_EXPORTED',
    })
  })
})
