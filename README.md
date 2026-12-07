# haraka-plugin-aliases

[![Test][ci-img]][ci-url] [![Cover][cov-img]][cov-url] [![Qlty][qlty-img]][qlty-url]

This plugin allows the configuration of aliases that perform an action or change the RCPT address. Aliases are specified in a JSON formatted config file, and must have an action. Syntax errors found in the JSON config will stop the server.

IMPORTANT: this plugin must appear in `config/plugins` before other plugins that run on hook_rcpt

WARNING: DO NOT USE THIS PLUGIN WITH queue/smtp_proxy.

## Configuration

### aliases.json

JSON formatted config file that contains keys to match against RCPT addresses, and values that are objects with an "action" : "<action>" property. Example:

```json
{ "test1": { "action": "drop" } }
```

In the above example the "test1" alias will drop any message that matches test1, test1-_, or test1+_ (wildcard '-' or '+', see below). Actions may have 0 or more options listed like so:

```json
{ "test3": { "action": "alias", "to": "test3-works" } }
```

In the above example the "test3" alias has an action of "alias" and a mandatory "to" field. If "to" were missing the alias would fail and an error would be emitted.

Aliases of 'user', '@host' and 'user@host' possible. Domains match whatever their case:

```json
{ "demo" : { "action" : "drop" } }
    or
{ "@example.com" : { "action" : "drop" } }
    or
{ "demo@example.com" : { "action" : "drop" } }
```

Aliases may be expanded to multiple recipients:

```json
{
  "sales@example.com": {
    "action": "alias",
    "to": ["alice@example.com", "bob@example.com"]
  }
}
```

The recipient becomes the first target, which later rcpt plugins check. The other targets join the recipients at DATA, and only if the recipient was accepted.

### wildcard notation

This plugin supports wildcard matching of aliases against the part of the local part before the first '-' or '+'. Those characters are commonly used for subaddressing, so this plugin can alias the "user" part of the address.

If the address were test2-testing@example.com (or test2+testing@example.com), the below alias would match:

```json
{ "test2": { "action": "drop" } }
```

Larger and more specific aliases match first when using wildcard '-' notation. If the above RCPT was evaluated with this alias config, it would alias:

```json
{
  "test2": { "action": "drop" },
  "test2-testing": { "action": "alias", "to": "test@foo.com" }
}
```

It also allows you to route all emails to a certain domain:

```json
{
  "*": { "action": "alias", "to": "test15-works@success.com" }
}
```

#### chaining and circuits

Alias chaining is not supported. As a side-effect, we enjoy protections against alias circuits.

- optional one line formatting

Any valid JSON will do. Please consider keeping each alias on its own line so that others that wish to grep the aliases file have an easier time finding the full configuration for an alias.

- duplicate aliases

The last of duplicate keys wins, as do keys that differ only in the case of their domain. Here, coinflip goes to tails:

```json
{
  "coinflip": { "action": "alias", "to": "heads@coin.com" },
  "coinflip": { "action": "alias", "to": "tails@coin.com" }
}
```

## action (required)

The following is a list of supported actions and their options.

- drop

  Drops a message while pretending everything was okay to the sender. This acts like an alias to /dev/null. The whole message is discarded, so other recipients of the same transaction don't get it either.

- alias

  Maps the alias key to the address specified in the "to" option. A note about matching in addition to the note about wildcard '-' above. When we match an alias, we store the hostname of the match for a shortcut substitution syntax later.
  - to (required)

  This option is the full address, or local part at matched hostname that the RCPT address will be re-written to. For an example of an alias to a full address consider the following:

  ```json
  { "test5": { "action": "alias", "to": "test5-works@foo.com" } }
  ```

  This maps RCPT matches for "test5" to "test5-works@foo.com". This would map "test5@somedomain.com" to "test5-works@foo.com" every time. Compare this notation with its shortcut counterpart, best used when the "to" address is at the same domain as the match:

  ```json
  { "test4": { "action": "alias", "to": "test4" } }
  ```

  This notation is more compact. Mail to "test4-foo@anydomain.com" will map to "test4@anydomain.com". This notation enables lots of aliases on a single domain to map to other local parts at the same domain. It works in a list of targets, too.

  If a target isn't a valid address, or "to" is empty, the recipient is left as it was and the error is logged.

## Example Configuration

```json
{
  "test1": { "action": "drop" },
  "test2": { "action": "drop" },
  "test3": { "action": "alias", "to": "test3-works" },
  "test4": { "action": "alias", "to": "test4" },
  "test5": { "action": "alias", "to": "test5-works@success.com" },
  "test6": { "action": "alias", "to": "test6-works@success.com" }
}
```

## Integration with smtp_forward

When using this plugin together with `queue/smtp_forward`, the following applies:

### Plugin ordering

`aliases` **must** appear before `smtp_forward` in `config/plugins`. This ensures that the recipient address is rewritten before `smtp_forward.check_recipient` runs and selects a delivery server.

### Cross-domain aliases route via outbound

When an alias rewrites an address to a **different domain** (e.g. `technik@domainA.de` → `test@domainB.de`), or a list alias has a target at one, the plugin sets `queue.wants = 'outbound'` on the transaction. This causes `smtp_forward` to skip delivery entirely, and Haraka's outbound queue handles the message with per-domain MX resolution — no 450 DENYSOFT to the sender, no sender-side retry.

Same-domain aliases (where the rewritten address stays on the original domain) do not change `queue.wants`, so `smtp_forward` routes them normally.

### Known limitation: mixed-recipient transactions

`queue.wants` applies to the whole message. If a single SMTP transaction contains both a cross-domain aliased recipient and a non-aliased recipient that `smtp_forward` would normally handle, the whole message, local recipients included, goes outbound. The recommended approach is to avoid this mix, or handle it with a custom queue plugin.

<!-- leave these buried at the bottom of the document -->

[ci-img]: https://github.com/haraka/haraka-plugin-aliases/actions/workflows/ci.yml/badge.svg
[ci-url]: https://github.com/haraka/haraka-plugin-aliases/actions/workflows/ci.yml
[cov-img]: https://codecov.io/github/haraka/haraka-plugin-aliases/coverage.svg
[cov-url]: https://codecov.io/github/haraka/haraka-plugin-aliases
[qlty-img]: https://qlty.sh/gh/haraka/projects/haraka-plugin-aliases/maintainability.svg
[qlty-url]: https://qlty.sh/gh/haraka/projects/haraka-plugin-aliases
