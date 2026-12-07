import * as aliases from 'haraka-plugin-aliases'

const hooks: Array<(...args: any[]) => unknown> = [
  aliases.register,
  aliases.load_aliases,
  aliases.aliases,
  aliases.add_targets,
]

// @ts-expect-error params is the rcpt hook's [Address, ...]
aliases.aliases(() => {}, {}, 'user@example.com')

export { hooks }
