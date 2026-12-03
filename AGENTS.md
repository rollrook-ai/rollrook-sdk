# Building RollRook plugins

This file tells a code agent how to build a RollRook plugin with this SDK. The same guidance ships as a skill in [skills/rollrook-plugin/SKILL.md](skills/rollrook-plugin/SKILL.md).

To work on the SDK itself: `npm install`, `npm run build` and `npm test` at the root. `packages/sdk` is `@rollrook/sdk`, `packages/cli` is `@rollrook/plugin-cli`, `templates/basic` is what `create` copies, and `examples/` holds two plugins. Code follows snake_case names with `list_` / `map_` / `set_` prefixes for containers; the protocol's camelCase names appear only at the bridge and are mapped right behind it.

## What a plugin is

A RollRook plugin is a web page (HTML, CSS, TypeScript bundled by Vite) that RollRook shows as a tab in its dock. It runs in a web view of its own, served from `rollrook-plugin://<id>/`, and reaches RollRook only through a message bridge that `@rollrook/sdk` wraps. It cannot fetch the network itself (a content security policy limits the page to its own scheme), cannot read the disk outside its own data folder, and sees nothing of RollRook's own code. The full contract is [docs/protocol.md](https://github.com/rollrook-ai/rollrook-sdk/blob/main/docs/protocol.md).

## Workflow

1. **Create.** `npx @rollrook/plugin-cli create <dir> --id <publisher>.<name> --name "<Display Name>"`, then `cd <dir> && npm install`. The command asks nothing. The id is two or more dot-separated parts of lowercase letters, digits and dashes, the first the publisher's; without `--id` it is `local.<folder name>`.
2. **Develop with the mock host.** `npm run dev` starts Vite. In the browser, `src/main.ts` installs the mock host from `@rollrook/sdk/mock` (only under `import.meta.env.DEV`, so it never ships): storage and files live in `localStorage`, Raven answers with canned text after a delay and streams `raven.turn` events, agents and usage return sample data, and a small floating toolbar switches light and dark, shows and hides the tab, and shows the badge and toasts. The mock grants exactly the manifest's permissions, so a missing permission fails here the way it will in RollRook. Check the page in both themes and at a dock width of about 360 px.
3. **Link into RollRook.** `npm run link` (`rollrook-plugin dev`) builds into `dist/` on every change and opens `rollrook://plugins/link?path=<dist>` once. RollRook asks the user to allow the plugin's permissions, then opens its tab, and reloads it on each rebuild. This acts on the user's running RollRook: run it only when the user wants the plugin in their app.
4. **Pack.** `npm run pack` (`rollrook-plugin pack`) builds, checks the manifest and writes `<id>-<version>.rrplugin` (a zip of `dist/` with the manifest at its root). The user installs it in RollRook's Settings, under Plugins, with Install from File. `rollrook-plugin validate` checks the manifest alone; `rollrook-plugin publish` is reserved for the plugin market, which is not open yet.

A created plugin holds `rollrook-plugin.json`, `index.html` (the page; `main` in the manifest), `icon.svg`, `src/main.ts`, `src/style.css`, `vite.config.ts` (with `RollRookVite.plugin()`, which copies the manifest and icon into `dist/`) and `tsconfig.json`.

## The manifest

`rollrook-plugin.json` at the project's root:

```json
{
  "id": "octo.pomodoro",
  "name": "Pomodoro",
  "version": "1.2.0",
  "description": "A focus timer that asks Raven to sum up each session.",
  "publisher": "octo",
  "main": "index.html",
  "icon": "icon.svg",
  "permissions": ["raven", "agents.read", "net:api.github.com"],
  "minRollRook": "0.7.0",
  "repository": "https://github.com/octo/pomodoro"
}
```

- `id`, `name`, `version` (semantic versioning) and `main` are required. `main` and `icon` are paths inside the plugin; `icon` is a square PNG or an SVG.
- Bump `version` for every package you hand out.

## Permissions

Every plugin may use `context`, `storage`, `files` and `ui` without asking; do not list them, since RollRook refuses any permission it does not know. Ask only for what the plugin uses:

| Permission | Grants |
|---|---|
| `raven` | `raven.ask`, `raven.answer`, `raven.open`, and `raven.turn` events, in conversations the plugin starts or continues |
| `agents.read` | `agents.list` and `usage.list` |
| `net:<host>` | `net.fetch` to that host over https; `net:*.example.com` takes its subdomains |

The user sees the list when installing and grants it once. A call without its permission throws `PermissionError`.

## The SDK

```ts
import "@rollrook/sdk/theme.css";
import { agents, context, events, files, net, raven, storage, theme, ui, usage } from "@rollrook/sdk";
```

| Call | Returns | Permission |
|---|---|---|
| `context.get()` | `Promise<PluginContext>`: `{ protocol, plugin_id, plugin_version, app_version, theme }` | |
| `context.current()` | `PluginContext \| undefined`, read from the page without a call | |
| `storage.get(key)` | `Promise<JsonValue \| undefined>` | |
| `storage.set(key, value)` | `Promise<void>`; keys at most 200 characters, 5 MB in all | |
| `storage.delete(key)` | `Promise<void>` | |
| `storage.keys()` | `Promise<string[]>` | |
| `files.read(path)` | `Promise<string>` | |
| `files.write(path, text)` | `Promise<void>` | |
| `files.list(path = "")` | `Promise<FileEntry[]>`: `{ name, is_directory, size }` | |
| `files.delete(path)` | `Promise<void>` | |
| `raven.ask(prompt, conversation_id?)` | `Promise<string>`, the conversation's id | `raven` |
| `raven.answer(conversation_id)` | `Promise<RavenAnswer>`: `{ is_running, answer }` | `raven` |
| `raven.wait(conversation_id, { signal?, on_progress? })` | `Promise<RavenAnswer>` once the turn finishes | `raven` |
| `raven.open(conversation_id)` | `Promise<void>`, shows the conversation in Raven | `raven` |
| `agents.list()` | `Promise<AgentSession[]>`: `{ id, title, harness, state, host }` | `agents.read` |
| `usage.list()` | `Promise<UsageAccount[]>`: `{ harness, signed_in_as, plan, list_limits: [{ title, used_percent, resets_at: Date \| undefined }] }` | `agents.read` |
| `net.fetch({ url, method?, map_headers?, body? })` | `Promise<FetchResponse>`: `{ status, map_headers, body }`, body as text | `net:<host>` |
| `ui.toast(text)` | `Promise<void>` | |
| `ui.badge(text \| undefined)` | `Promise<void>`; `undefined` clears the tab's badge | |
| `theme.follow()` | an unsubscribe; keeps `--rr-*` and `color-scheme` current | |
| `events.on(name, handler)` | an unsubscribe | |

Events: `theme` (a `Theme`, when the user switches light and dark), `visibility` (`{ is_shown }`, when the tab is shown or hidden; pause timers and polling while hidden), `raven.turn` (`{ conversation_id, is_running, answer }`, as a conversation the plugin started changes).

Paths in `files` are relative to the plugin's data folder; `..` and absolute paths throw `InvalidParamsError`. Fields are snake_case in the SDK even where the wire uses camelCase.

Errors are all `RollRookError` with a `code`: `PermissionError` (`permission`), `InvalidParamsError` (`invalid`), `UnknownMethodError` (`unknown`, the RollRook is older than the call), `FailedError` (`failed`), and `BridgeUnavailableError` (`unavailable`: not inside RollRook and no mock host). Catch them where the user can act on them, for instance by showing what is missing.

## Look and feel

- Import `@rollrook/sdk/theme.css` and call `theme.follow()` at start. Color everything with the `--rr-background`, `--rr-surface`, `--rr-text`, `--rr-secondary-text`, `--rr-tertiary-text`, `--rr-separator`, `--rr-accent` and `--rr-caution` variables and the `--rr-font` font, never with fixed colors, so both themes work.
- The stylesheet styles plain elements natively and adds helpers: `rr-section` (a grouped card), `rr-row` / `rr-stack` / `rr-grow` (layout), `rr-list` with `rr-selectable` rows, `rr-primary` / `rr-plain` / `rr-destructive` buttons, `rr-meter` (a bar with a `<span>` fill), `rr-secondary` / `rr-tertiary` / `rr-caution` text, `rr-empty`, and `rr-appear` (a short entrance animation).
- The tab is narrow, about 360 px; design for that width and let the page scroll vertically.
- Sentence case everywhere; no all-caps text. Keep transitions short and subtle.
- Bundle everything: no CDN scripts, web fonts or remote images, since the page cannot reach the network. Keep Vite's `base: "./"`.

## Checklist before handing a plugin over

- `npm run build` and `npx tsc --noEmit` pass; `rollrook-plugin validate` reports no errors.
- Every permission the code uses is in the manifest, and nothing else is.
- The page works in the mock host in light and dark, with the tab hidden and shown again, and shows a useful message when a call fails.
- `npm run pack` writes the `.rrplugin`.
