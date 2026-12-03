# The RollRook plugin protocol

A RollRook plugin is a web bundle (HTML, CSS, JavaScript) that RollRook shows as a tab in its dock. Each plugin runs in a web view of its own and reaches RollRook only through the bridge described here. `@rollrook/sdk` wraps the bridge in typed calls; this document is the contract underneath, for anyone who wants to know exactly what goes over the wire. The protocol number moves only when a change breaks plugins. This is protocol 1.

## The package

A plugin is a folder, or a `.rrplugin` file (a zip of that folder), with `rollrook-plugin.json` at its root:

```json
{
  "id": "octo.pomodoro",
  "name": "Pomodoro",
  "version": "1.2.0",
  "description": "A focus timer that asks Raven to sum up each session.",
  "publisher": "octo",
  "main": "index.html",
  "icon": "icon.png",
  "permissions": ["raven", "agents.read", "net:api.github.com"],
  "minRollRook": "0.7.0",
  "repository": "https://github.com/octo/pomodoro"
}
```

- `id`: two or more dot-separated parts of lowercase letters, digits and dashes, the first the publisher's. It is unique in the plugin market and names the plugin's folders.
- `version`: semantic versioning. `minRollRook` is the oldest RollRook the plugin runs in.
- `main`: the page the tab opens, relative to the root. `icon`: a square PNG or SVG shown on the tab and in the market; optional.
- `permissions`: what the plugin may call beyond the defaults (storage, files, ui, context). An unknown permission refuses the install. The permissions are shown when the plugin is installed and granted once there:
  - `raven`: ask Raven, RollRook's assistant, in conversations the plugin starts or continues; they appear in Raven's list as the plugin's.
  - `agents.read`: read the code agent sessions and the accounts' plan limits.
  - `net:<host>`: fetch from that host over https. A leading `*.` takes its subdomains.

## Where a plugin lives

`~/Library/Application Support/RollRook/plugins/<id>/` holds `package/` (the installed files), `data/` (the plugin's files, the root of the `files` calls) and `storage.json` (the values of the `storage` calls). A plugin linked from a folder for development is served from that folder and reloads as it changes; its data lives in the same place as an installed one's.

The page is served from `rollrook-plugin://<id>/`, so relative links work and nothing else on disk is reachable. Each plugin has its own website data, so one plugin's `localStorage` and cookies are not another's. Pages may not fetch the network themselves (a content security policy limits them to their own scheme); `net.fetch` goes through RollRook and its permissions.

## The bridge

The page calls RollRook through a script message handler named `rollrook` that replies:

```js
const result = await window.webkit.messageHandlers.rollrook.postMessage({
    method: "storage.get",
    params: { key: "streak" },
});
```

The promise resolves with the method's result, a JSON value, or rejects with an error whose message begins with a code:

| Code | Meaning | SDK error |
|---|---|---|
| `permission:` | the permission is not granted | `PermissionError` |
| `invalid:` | bad parameters | `InvalidParamsError` |
| `unknown:` | no such method | `UnknownMethodError` |
| `failed:` | it could not be done | `FailedError` |

Before the page's own scripts run, RollRook sets `window.__rollrook = { protocol, pluginId, pluginVersion, appVersion, theme }` and a `<style>` on `:root` with the theme's CSS variables. It delivers events later by calling `window.__rollrookEvent(name, payload)`, which the SDK defines.

| Method | Params | Result | Permission |
|---|---|---|---|
| `context.get` | | `{ protocol, pluginId, pluginVersion, appVersion, theme }` | |
| `storage.get` | `{ key }` | `{ value }`, `null` when unset | |
| `storage.set` | `{ key, value }` (any JSON) | `{}` | |
| `storage.delete` | `{ key }` | `{}` | |
| `storage.keys` | | `{ keys }` | |
| `files.read` | `{ path }` | `{ text }` | |
| `files.write` | `{ path, text }` | `{}` | |
| `files.list` | `{ path }` (`""` for the root) | `{ entries: [{ name, isDirectory, size }] }` | |
| `files.delete` | `{ path }` | `{}` | |
| `raven.ask` | `{ prompt, conversationId? }` | `{ conversationId }` | `raven` |
| `raven.answer` | `{ conversationId }` | `{ isRunning, answer }` | `raven` |
| `raven.open` | `{ conversationId }` | `{}` | `raven` |
| `agents.list` | | `{ agents: [{ id, title, harness, state, host }] }` | `agents.read` |
| `usage.list` | | `{ accounts: [{ harness, signedInAs, plan, limits: [{ title, usedPercent, resetsAt }] }] }` | `agents.read` |
| `net.fetch` | `{ url, method?, headers?, body? }` | `{ status, headers, body }` (text) | `net:<host>` |
| `ui.toast` | `{ text }` | `{}` | |
| `ui.badge` | `{ text }` (`null` clears) | `{}` | |

- `files` paths are relative to the plugin's data folder; `..`, absolute paths and links out of it are refused.
- `storage` keys are strings of at most 200 characters, and the whole store is at most 5 MB.
- `raven.ask` sends the prompt as the user would, in a new conversation, or in the one named if the plugin started it, and tells Raven it came from the plugin. `raven.answer` gives Raven's last answer in the conversation and whether a turn still runs. `raven.open` shows the conversation in Raven.
- `resetsAt` is an ISO 8601 time or `null`.

## Events

| Event | Payload |
|---|---|
| `theme` | the theme, as in `context.get`, when the user's theme changes |
| `visibility` | `{ isShown }` as the plugin's tab is shown or hidden |
| `raven.turn` | `{ conversationId, isRunning, answer }` as a conversation the plugin started changes |

## The theme

The theme is `{ isDark, colors: { background, surface, text, secondaryText, tertiaryText, separator, accent, caution } }`, each a CSS color. The same colors are set as CSS variables on `:root`:

| Color | Variable |
|---|---|
| `background` | `--rr-background` |
| `surface` | `--rr-surface` |
| `text` | `--rr-text` |
| `secondaryText` | `--rr-secondary-text` |
| `tertiaryText` | `--rr-tertiary-text` |
| `separator` | `--rr-separator` |
| `accent` | `--rr-accent` |
| `caution` | `--rr-caution` |

`--rr-font` holds the system font. `@rollrook/sdk/theme.css` styles a page with these variables.

## Linking a folder for development

`rollrook-plugin dev` builds the plugin as it changes and opens `rollrook://plugins/link?path=<absolute folder>`. RollRook shows the plugin's permissions and, once the user allows them, adds it as a linked plugin and opens its tab. RollRook's Settings, under Plugins, lists the plugins with Reload, Remove and Install from File.
