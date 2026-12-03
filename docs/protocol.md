# The RollRook plugin protocol

A plugin is a web bundle (HTML, CSS, JavaScript) that RollRook shows in one or more places of its stage: a tab of the dock beside Raven, RollRook's assistant, a button of the right strip opening a page in the content area, an item of the footbar, a pane in Settings, or a popover one of its views opens. Each view runs in a web view of its own and reaches RollRook only through the bridge described here, which `@rollrook-ai/sdk` wraps in typed calls (see [AGENTS.md](../AGENTS.md) for the SDK's names). Nothing of RollRook's own code is exposed: the bridge is the whole contract, and its protocol number moves only when a change breaks a plugin.

RollRook's own world clock and Token HP are plugins too, built in (`rollrook.world-clock`, `rollrook.token-hp`), each open source in a repository of its own ([rollrook-plugin-world-clock](https://github.com/rollrook-ai/rollrook-plugin-world-clock), [rollrook-plugin-token-hp](https://github.com/rollrook-ai/rollrook-plugin-token-hp)).

## The package

A plugin is a folder, or a `.rrplugin` file (a zip of that folder), with `rollrook-plugin.json` at its root:

```json
{
  "id": "octo.pomodoro",
  "name": "Pomodoro",
  "version": "1.2.0",
  "description": "A focus timer that asks Raven to sum up each session.",
  "publisher": "octo",
  "icon": "icon.svg",
  "views": [
    { "id": "panel", "slot": "dock", "entry": "index.html", "title": "Pomodoro" },
    { "id": "timer", "slot": "footbar", "entry": "timer.html", "width": 120 },
    { "id": "pick", "slot": "popover", "entry": "pick.html", "width": 300, "height": 360 }
  ],
  "settings": [
    { "key": "minutes", "type": "number", "title": "Focus minutes", "default": 25, "min": 5, "max": 120 }
  ],
  "permissions": ["raven", "agents.read", "net:api.github.com"],
  "minRollRook": "0.7.0",
  "repository": "https://github.com/octo/pomodoro"
}
```

Required: `id`, `name`, `version`, and `views` or `main`. Everything else is optional.

- `id`: two or more dot-separated parts of lowercase letters, digits and dashes, the first the publisher's; unique in the market and the name of the plugin's folders. `rollrook.` is RollRook's own.
- `version`: semantic versioning; `minRollRook` the least RollRook it runs in.
- `icon`: a square SVG or PNG for the market and Settings, and for a view that names none.
- `views`: each with an `id` (lowercase letters, digits, dashes; unique in the plugin), a `slot`, an `entry` page relative to the root, and per slot:
  - `dock`: a tab of the dock; `title`, `icon`.
  - `sidebar`: a button of the right strip, its page shown in the content area as RollRook's own pages are; `title`, `icon` (SVG drawn in the strip's ink, or PNG).
  - `footbar`: an item of the footbar, 24 points high; `width` in points, or `"fill"` to take the room left; `align` `leading` (default) or `trailing`; `order`, a number, lower first.
  - `popover`: opened only by `ui.popover` from another of the plugin's views, anchored to it; `width` and `height` in points.
  - `settings`: the plugin's own settings page, shown in Settings under Plugins below the plugin's row and the settings RollRook draws for it; `height` in points (320 when not given). At most one per plugin.
  - `background`: a page shown nowhere. While the plugin is on, RollRook keeps one instance of it loaded, hidden (`instanceId` `<viewId>@background`), so calendar moves and the assistant's tools reach the plugin when none of its views shows; its timers are not slowed while hidden. No fields. At most one per plugin.
  A plugin shows in at least one dock, sidebar or footbar view.
- `main` (older form): a page shown as one `dock` view, `id` `main`, titled with the plugin's name. Ignored when `views` is given.
- `settings`: settings RollRook draws for the plugin in Settings, under Plugins, each with a `key`, a `type` (`string`, `number`, `boolean`, `enum` with `options: [{ value, title }]`, or `json` for a value the plugin edits itself in a view of its own), a `title`, a `default`, and for numbers `min`, `max`, `step`. A `json` setting is not drawn; the others are. A setting that needs more than a field (a list to edit, a search) is a `json` setting the plugin's `settings` view edits.
- `contributes`: what the plugin adds to RollRook's own features, below under Contributions. Optional.
- `permissions`: what the plugin may call beyond the defaults (context, storage, files, settings, ui, system, plugin). Unknown permissions, and the defaults listed, refuse the install. They are shown when the plugin is installed and granted once there:
  - `raven`: ask Raven, in conversations the plugin starts or continues, shown in Raven's list as the plugin's;
  - `agents.read`: read the code agent sessions and the accounts' plan limits;
  - `audio`: read and change the mixer: the sound of each app and browser tab, and its meters;
  - `video`: show and hide a browser tab's video in the sidebar;
  - `people.read`: read the people the user set down in People (each one's id, name and addresses), so a plugin can link what it keeps to them as Raven's mentions do; their photos stay in RollRook;
  - `net:<host>`: reach that host over https and secure websockets, from the page itself (fetch, WebSocket, pictures, media, fonts, styles, frames) and through `net.fetch`; `net:*.<domain>` takes the domain's subdomains, not the domain itself; `net:*` takes every site, and is shown to the user as reaching any website.

## Contributions

```json
"contributes": {
  "calendar": { "title": "Tasks" },
  "raven": {
    "tools": [
      { "name": "add_task", "description": "Add a task.", "input": { "type": "object", "properties": { "title": { "type": "string" } }, "required": ["title"] } },
      { "name": "delete_task", "description": "Delete a task.", "input": { "type": "object" }, "confirm": true }
    ],
    "skill": "skill.md"
  }
}
```

- `calendar`: `{ title }`, 1 to 40 characters: the plugin's items show on the calendar page as a layer of that name. Opens `calendar.publish` to the plugin.
- `raven`: tools and a skill for RollRook's assistant. `tools` holds at most 40, each `{ name, description, input, confirm }`: `name` snake_case (lowercase letters and digits in words joined by single underscores, a letter first), at most 32 characters, unique in the plugin; `description` not empty; `input` a JSON Schema of an object, `{ "type": "object" }` when left out; `confirm` false by default. A plugin with tools has a `background` view. `skill` is a markdown file in the plugin, given to the assistant as a skill; front matter's `description` is kept.

### Calendar items

`calendar.publish({ items })` replaces all the plugin's items. An item is `{ id, title, start?, end?, due?, isAllDay?, isDone?, color? }`: `id` 1 to 200 characters, unique among the items; times ISO 8601 (`2026-12-03T15:00:00+08:00`, or a date alone, `2026-12-03`, taken at the start of that day on the Mac); `color` `#rrggbb`, the stage's ink when left out. At most 2000 items. An item has both `start` and `end` (a block; `end` is exclusive, so an all-day block ends at the next midnight), or neither and a `due` (a deadline). RollRook keeps the last items it was given, so the calendar shows them before the plugin loads.

A click on an item sends `calendar.open { id }` to the plugin's first dock view (else its first sidebar view, else its background view), which RollRook shows first. A drag sends `calendar.move { id, start?, end?, due? }`, the new times with the Mac's offset, to the background view (else every loaded view); RollRook shows the item at its new time at once, and the plugin updates its data and publishes again.

### The assistant's tools

The assistant sees each tool as `<prefix>_<name>`, the prefix the last part of the plugin's id (`rollrook.tasks` gives `tasks_add_task`). RollRook runs a tool in the background view by calling `await window.__rollrookTool(name, input, phase)` with the tool's own name, which the SDK defines; it returns a promise of a JSON object, within 15 seconds. `phase` is `"run"` for a tool without `confirm`. A tool with `confirm` is first called with `"preview"`: it changes nothing and returns `{ summary }`, shown to the user as a proposal with Approve, which calls it again with `"run"`. A run's result may carry `summary`, the line the conversation shows for the change, and `undo: { tool, input }`, another of the plugin's tools and the input that reverses the change, offered as Undo. It may also carry `open: { view?, state? }`, offered as Open on the change's line: Open shows that dock or sidebar view (the plugin's first dock view, else its first sidebar view, when `view` is left out) as `ui.openView` does and sends it `view.open { state }`, waiting for the page to load. `state` is any JSON of at most 4 KB, such as the id of what the tool made, so the user lands on it; a line may have Open, Undo or both. A thrown error goes back to the assistant with its message.

## Where it lives

`~/Library/Application Support/RollRook/plugins/<id>/` holds `package/` (the installed files), `data/` (the plugin's files, the `files` calls' root), `storage.json` (the `storage` calls' values), `settings.json` (the settings' values) and `calendar.json` (the items it last showed on the calendar). A plugin linked from a folder for development is served from that folder and reloads, a little after the folder last changed, as it changes; its data lives in the same place as an installed one's. A built-in plugin is served from inside RollRook and can be turned off in Settings but not removed. `plugins.json` beside the folders lists the plugins, each with its source (built in, installed, or a linked folder), whether it is on, and the permissions granted.

A view's page is served from `rollrook-plugin://<id>/`, so relative links and module scripts work and nothing else on disk is reachable; RollRook's shared pictures are served from `rollrook-asset://` (below). Each plugin has its own website data store, shared by its views, so one plugin's `localStorage` and cookies are not another's. A content security policy lets pages reach the network only where their `net:` permissions reach, and never load scripts from it: every line of a plugin's code ships in its package, which is what the market checks. A page's own requests are subject to the server's CORS rules, its origin `rollrook-plugin://<id>`; `net.fetch` goes through RollRook instead, for servers that do not allow that origin.

A dock or sidebar view's page may take the whole screen with the Fullscreen API (`element.requestFullscreen()` after a click or a key, `document.exitFullscreen()`, and Escape); `document.fullscreenEnabled` is false in the other slots and in an older RollRook. A file field (`<input type="file">`) opens an open panel attached to the stage, and the page reads only the files the user picks; dropping files on the page works too.

A view is one page in one place: the stage on each display has its own dock, strip and footbar, so a footbar view on two displays runs twice, each instance with its own `instanceId`. Instances of a plugin share its storage, files and settings, and reach one another with `plugin.broadcast`. A view's page stays loaded while it is hidden, as when its tab is not the one shown; `visibility` says when it shows.

## The bridge (protocol 1)

The page calls RollRook through a `WKScriptMessageHandlerWithReply` named `rollrook`:

```js
const result = await window.webkit.messageHandlers.rollrook.postMessage({ method: "storage.get", params: { key: "streak" } });
```

Only the page's own main frame, served from `rollrook-plugin://<id>/`, may call: WebKit gives the handler to every frame of the page, so a call from a frame inside it (a sandboxed `srcdoc` frame showing generated content, or a site shown under a `net:` permission) is refused with `permission:`. Show content the plugin did not write in such a frame, `sandbox="allow-scripts"` without `allow-same-origin`: it then reaches neither the bridge nor the page.

The promise resolves with the method's result, always a JSON object, or rejects with an error whose message begins with a code: `permission:` (not granted), `invalid:` (bad parameters), `unknown:` (no such method), `failed:` (it could not be done).

Before the page's own scripts run, RollRook sets `window.__rollrook = { protocol, pluginId, pluginVersion, appVersion, viewId, slot, instanceId, theme }` and a `<style id="rollrook-theme">` on `:root` with the theme's CSS variables, which it rewrites when the theme changes. It delivers events by calling `window.__rollrookEvent(name, payload)`, which the SDK defines as it loads; RollRook sends no event before the page has loaded.

### Methods

| Method | Params | Result | Permission |
|---|---|---|---|
| `context.get` | | `{ protocol, pluginId, pluginVersion, appVersion, viewId, slot, instanceId, theme }` | |
| `storage.get` | `{ key }` | `{ value }`, `value` `null` when unset | |
| `storage.set` | `{ key, value }` (any JSON) | `{}` | |
| `storage.delete` | `{ key }` | `{}` | |
| `storage.keys` | | `{ keys }` | |
| `files.read` | `{ path }` | `{ text }` | |
| `files.write` | `{ path, text }`, missing folders made | `{}` | |
| `files.list` | `{ path }` (`""` for the root) | `{ entries: [{ name, isDirectory, size }] }`; `failed:` for a missing folder | |
| `files.delete` | `{ path }`, a folder with all it holds | `{}` | |
| `settings.get` | | `{ values }`, each key its value or its default | |
| `settings.set` | `{ key, value }`, checked against its type | `{}` | |
| `ui.toast` | `{ text }` | `{}` | |
| `ui.badge` | `{ text }`: the view's tab or strip button; `""` a dot, `null` clears | `{}` | |
| `ui.caption` | `{ text }`: a line under a `sidebar` view's button; `null` clears | `{}` | |
| `ui.width` | `{ width }`: a `footbar` view's width in points | `{}` | |
| `ui.height` | `{ height }`: a `settings` view's height, or a popover's, in points | `{}` | |
| `ui.context` | `{ title, detail }`, or `{ title: null }`: what a `sidebar` view's page shows, for the assistant beside it | `{}` | |
| `ui.exportPDF` | `{ fileName, width, height }`, the page size in points, from a `dock` or `sidebar` view | `{ isSaved }`, false when the user cancelled | |
| `ui.openView` | `{ viewId }`: show a `dock` or `sidebar` view | `{}` | |
| `ui.popover` | `{ viewId }`: open a `popover` view anchored to the calling view | `{}` | |
| `ui.closePopover` | | `{}` | |
| `ui.openSettings` | `{ pane }`: `plugin` (this plugin's settings) or `codeAgents` | `{}` | |
| `system.openURL` | `{ url }` (http or https), in the user's browser | `{}` | |
| `system.searchCities` | `{ query }` | `{ cities: [{ name, timeZoneId }] }`: the Mac's time zones and Apple Maps' places, up to 8 | |
| `plugin.broadcast` | `{ message }` (any JSON), to the plugin's other instances | `{}` | |
| `calendar.publish` | `{ items }`, as under Calendar items | `{}` | `contributes.calendar` |
| `raven.ask` | `{ prompt, conversationId? }` | `{ conversationId }` | `raven` |
| `raven.answer` | `{ conversationId }` | `{ isRunning, answer }`, `answer` `""` before any | `raven` |
| `raven.open` | `{ conversationId }` | `{}` | `raven` |
| `agents.list` | | `{ agents: [{ id, title, harness, state, host }] }` | `agents.read` |
| `usage.list` | | `{ accounts, isRefreshing, nextRefreshAt }` | `agents.read` |
| `usage.refresh` | | `{}` | `agents.read` |
| `audio.status` | | `{ isEnabled, isPermitted }` | `audio` |
| `audio.enable` | `{ isEnabled }`: turn the mixer on or off, as Settings does | `{}` | `audio` |
| `audio.requestPermission` | | `{ isPermitted }`, after asking the user | `audio` |
| `audio.list` | | `{ tracks }`; `failed:` while the mixer is off | `audio` |
| `audio.update` | `{ target, settings }`, `settings` any of a track's settings | `{}` | `audio` |
| `audio.reset` | `{ target }` | `{}` | `audio` |
| `audio.meters` | `{ isOn }`: send `audio.levels` while on and the view shows | `{}` | `audio` |
| `video.togglePicture` | `{ sessionId, tabId }` | `{}` | `video` |
| `people.list` | | `{ people: [{ id, name, addresses }] }`, by name; `id` stays the same while the person is kept | `people.read` |
| `net.fetch` | `{ url, method?, headers?, body? }` | `{ status, headers, body }` (text, headers lowercase) | `net:<host>` |

Values:

- `raven.ask` sends the prompt as the user would, in a new conversation or the one named if it is the plugin's own, told it came from the plugin. Right after it, `raven.answer` reports `isRunning` true until that turn has ended.
- An agent's `harness` is `claude`, `codex` or `agy`; its `state` one of `idle`, `thinking`, `working`, `needs_approval`, `needs_input`, `compacting`, `done`, `error`, `rate_limited`, `ended` (new states may come); `host` the name of the machine it runs on.
- An account is `{ harness, signedInAs, plan, isDefault, error, fetchedAt, limits: [{ id, title, usedPercent, resetsAt, severity }] }`; `signedInAs`, `plan`, `error`, `fetchedAt` and `resetsAt` may be `null`; times are ISO 8601; `severity` is `normal`, `warning` or `critical`. `nextRefreshAt` is the time of the next read, `null` while one runs.
- A track is `{ target, name, iconURL, isPlaying, isCapturing, hasVideo, settings }`, `hasVideo` only on a tab's. `target` is `{ kind: "app", bundleId }` or `{ kind: "tab", sessionId, tabId }`; `iconURL` an asset URL for an app, the page's icon for a tab, or `null`. `settings` is `{ isTakenOver, isMuted, volume (0–2), pan (−1–1), isLeftInverted, isRightInverted, isSwapped, width (0–2), isEqualizerEnabled, equalizerGains (ten, −12–12 dB, at 32, 64, 125, 250, 500, 1k, 2k, 4k, 8k, 16k Hz), reverbRoom (one of `smallRoom`, `mediumRoom`, `largeRoom`, `mediumHall`, `largeHall`, `plate`, `cathedral`), reverbMix (0–1) }`. Settings are clamped as they are taken; a name not among them is `invalid:`.
- `ui.context` lets the assistant in the dock know what a sidebar page shows: while the page shows, a chip over the assistant's box carries `title` (1 to 80 characters), and each request sent with the chip tells the assistant `detail` (at most 2000 characters), such as which document and part of it is open, with the ids the plugin's tools take. Call it again as that changes; the conversation shown stays, since a page keeps one chip. `null` takes the chip away, and the user can too.
- `ui.exportPDF` asks the user where to save a PDF in a save panel attached to the stage, suggesting `fileName` (made safe, ending in `.pdf`), then prints the page into it as its `@media print` styles lay it out, backgrounds included, each page `width` by `height` points (72 to 4000) with no margins; text and drawings stay vector, and frames on the page, sandboxed ones included, print as they show. Lay out what to print before calling (one `break-after: page` sheet per page) and hide what is only for the screen. The plugin never learns where the file went.
- `files` paths are relative to the plugin's data folder; `..`, absolute paths and links out of it are refused. `storage` keys are strings of at most 200 characters, its whole file at most 5 MB.

### Events

| Event | Payload |
|---|---|
| `theme` | the theme, as in `context.get`, when it changes |
| `visibility` | `{ isShown }` as the view is shown or hidden |
| `settings.changed` | `{ values }` when a setting changes, in Settings or by `settings.set` |
| `message` | `{ fromViewId, fromInstanceId, message }` from `plugin.broadcast` |
| `raven.turn` | `{ conversationId, isRunning, answer }` as a conversation the plugin started changes |
| `audio.tracks` | `{ tracks }` when a track comes, goes or changes (`audio`) |
| `audio.levels` | `{ levels: [{ key, left, right }] }`, about 30 times a second while meters are on and the view shows; `key` is `app:<bundleId>` or `tab:<sessionId>:<tabId>`, levels 0–1 peaks (`audio`) |
| `usage.changed` | as `usage.list`'s result, after each read (`agents.read`) |
| `calendar.open` | `{ id }` when the user clicks the plugin's item on the calendar (`contributes.calendar`) |
| `calendar.move` | `{ id, start?, end?, due? }` when the user drags the plugin's item to a new time (`contributes.calendar`) |
| `view.open` | `{ state }` when the user presses Open on a change a tool's result offered to open this view at |

`calendar.open`, `calendar.move` and `view.open` wait for the page to load rather than being lost; register their handlers as the page starts.

The theme is `{ isDark, isHighContrast, colors }`, `colors` holding `background`, `surface`, `sidebar`, `text`, `secondaryText`, `tertiaryText`, `separator`, `accent`, `onAccent`, `caution`, `segment` (a seven-segment display's lit color), each a CSS color. The same are set as `--rr-background`, `--rr-surface`, `--rr-sidebar`, `--rr-text`, `--rr-secondary-text`, `--rr-tertiary-text`, `--rr-separator`, `--rr-accent`, `--rr-on-accent`, `--rr-caution` and `--rr-segment`, with `--rr-font` the system font and `color-scheme` set.

### Assets

`rollrook-asset://` serves pictures every plugin may show:

- `rollrook-asset://harness/<claude|codex|agy>.png`: each code agent's mark, in its colors;
- `rollrook-asset://icon/<name>.svg`: RollRook's interface icons (those of Lucide's it ships, by Lucide's names), drawn in `currentColor`;
- `rollrook-asset://app-icon/<bundleId>.png`: an app's icon.

## Linking a folder for development

`rollrook-plugin dev` builds the plugin as it changes and opens `rollrook://plugins/link?path=<absolute folder>`; RollRook shows the plugin's permissions, and once the user allows them, adds it as a linked plugin and shows its first view. Settings, under Plugins, lists the plugins with their settings, Turn Off, Reload, Remove, Link Folder… and Install from File….
