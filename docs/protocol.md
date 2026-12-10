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
  - `background`: a page shown nowhere. While the plugin is on, RollRook keeps one instance of it loaded, hidden (`instanceId` `<viewId>@background`), so calendar moves and the assistant's tools reach the plugin when none of its views shows; its timers are not slowed while hidden, and it may start media without a click, so it can play sound while no view shows. No fields. At most one per plugin.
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
  - `people.write`: add people to People (`people.add`), as the user does there;
  - `calendar.read`: read the events of the calendars on the Mac, with their guests, and show one of them on RollRook's calendar page;
  - `browser`: run a Chrome of the plugin's own, apart from the user's (below, under The plugin's browser);
  - `stage:focus`: know what is in front of the stage, an app's window (its app) or one of RollRook's pages (below, under The stage's front);
  - `stage:window-titles`: with `stage:focus`, the front window's title as well;
  - `apps:list`: list the apps installed on the Mac (`apps.list`);
  - `audio:activity`: know which apps produce sound (`audio.activity`), without the rest of the mixer; `audio` grants it too;
  - `groups.read`: see the window groups and their names (`groups.list`, `groups.changed`), the group a dock or footbar view's stage shows, and the group an assistant tool's request came from; shown as "See your window groups and their names". `contributes.groupStats` and `contributes.groupTicker` need it too (below, under Window groups);
  - `camera`: capture the Mac's camera with `navigator.mediaDevices.getUserMedia({ video: true })`, shown as "Use your camera while you turn it on in the plugin". RollRook grants it to the page's main frame alone, never to a frame inside it, and never grants the microphone; macOS asks the user once whether RollRook may use the camera. Stop every track of the stream when the camera is turned off, so the camera's light goes out;
  - `models:<kind>`: use RollRook's local models of a kind (`models:speech-to-text`, `models:llm`), below under Local models;
  - `net:<host>`: reach that host over https and secure websockets, from the page itself (fetch, WebSocket, pictures, media, fonts, styles, frames) and through `net.fetch`; `net:*.<domain>` takes the domain's subdomains, not the domain itself; `net:*` takes every site, and is shown to the user as reaching any website.

## Contributions

```json
"contributes": {
  "calendar": { "title": "Tasks" },
  "mentions": { "tool": "get_task" },
  "groupStats": { "title": "Tasks" },
  "groupTicker": { "title": "Tasks" },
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
- `mentions`: `{ tool }`, the name of one of the plugin's own `raven.tools`, which reads an item by `{ id }`: the plugin's items are offered to `@` in the assistant's box. Opens `mentions.publish` to the plugin. The tool should take an `id` property and not ask for `confirm`.
- `groupStats`: `{ title }`, 1 to 40 characters: the plugin shows counts in each window group's row of the sidebar, which Settings and the install prompt describe as "Shows counts beside window groups in the sidebar". Opens `groups.publishStats` to the plugin, with the `groups.read` permission.
- `groupTicker`: `{ title }`, 1 to 40 characters: the plugin shows a ticker at the right of a window group's tab bar, described as "Shows a ticker in window groups' tab bars". Opens `groups.publishTicker` to the plugin, with the `groups.read` permission.
- `raven`: tools and a skill for RollRook's assistant. `tools` holds at most 40, each `{ name, description, input, confirm }`: `name` snake_case (lowercase letters and digits in words joined by single underscores, a letter first), at most 32 characters, unique in the plugin; `description` not empty; `input` a JSON Schema of an object, `{ "type": "object" }` when left out; `confirm` false by default. A plugin with tools has a `background` view. `skill` is a markdown file in the plugin, given to the assistant as a skill; front matter's `description` is kept.

### Calendar items

`calendar.publish({ items })` replaces all the plugin's items. An item is `{ id, title, start?, end?, due?, isAllDay?, isDone?, color? }`: `id` 1 to 200 characters, unique among the items; times ISO 8601 (`2026-12-03T15:00:00+08:00`, or a date alone, `2026-12-03`, taken at the start of that day on the Mac); `color` `#rrggbb`, the stage's ink when left out. At most 2000 items. An item has both `start` and `end` (a block; `end` is exclusive, so an all-day block ends at the next midnight), or neither and a `due` (a deadline). RollRook keeps the last items it was given, so the calendar shows them before the plugin loads.

A click on an item sends `calendar.open { id }` to the plugin's first dock view (else its first sidebar view, else its background view), which RollRook shows first. A drag sends `calendar.move { id, start?, end?, due? }`, the new times with the Mac's offset, to the background view (else every loaded view); RollRook shows the item at its new time at once, and the plugin updates its data and publishes again.

### Mention items

`mentions.publish({ items })` replaces all the items the plugin offers to `@` mentions in the assistant's box (the dock, the launcher and RollRook's Chrome panel). An item is `{ id, title, subtitle?, index?, kind, updatedAt }`: `id` 1 to 200 characters, unique among the items, the id the reading tool takes; `title` 1 to 200 characters; `subtitle` at most 200, a second line such as a date; `index` a short id the user reads and writes, stable for the item, such as `MTG-0042` (letters, digits, dashes and underscores, a letter or digit first, at most 32 characters, unique among the items, case aside); `kind` 1 to 40 characters, what the item is (`Meeting`); `updatedAt` ISO 8601, when it last changed. At most 500 items: publish the ones the user is likeliest to name, such as the most recent. RollRook keeps the last items it was given, so they are offered before the plugin loads, and offers none while the plugin is off or locked.

Typing `@` and part of an item's title, subtitle or index offers it, after the stage's windows, conversations and people, those whose title or index starts with what was typed first, then the most recently updated. Choosing one writes its mention: `@` and its index (`@MTG-0042`), or without an index the first words of its title joined by dashes (`@Weekly-sync`), numbered from 2 when another item's mention is the same. Writing the mention by hand works as well. A request that names an item tells the assistant, in a line under it, the item's kind, title, index and subtitle and the tool that reads it, as the assistant calls it, with its input (`Read it with meetings_get {"id":"m-1"}`); the assistant calls the tool for what the request needs. Nothing of the item rides in the request itself, so a large one (a transcript) is read only when asked for; the tool may take more properties than `id`, such as whether to include it.

### Window groups

The stage's windows sit in window groups, listed in the sidebar, each with a tab bar. With `groups.read`, `groups.list` gives every stage's groups, `{ id, name }`, in the sidebar's order, stage by stage, and `groups.changed` sends the same list to every loaded view whenever a group is added, removed, renamed or reordered. A group's `id` stays the same while the group is kept.

`groups.publishStats({ stats })` replaces every count the plugin showed beside groups (`contributes.groupStats`). `stats` maps a group's id to at most 3 stats, `{ id, icon, count, label, tone? }`, for at most 500 groups: `id` 1 to 40 characters, unique within its group; `icon` the name of one of RollRook's interface icons, the Lucide names `rollrook-asset://icon/<name>.svg` serves (lowercase letters, digits and dashes; a name RollRook does not ship is refused with `invalid:`); `count` an integer 0 to 99999, 0 not shown; `label` 1 to 80 characters, the stat in words, shown as its tooltip (`3 overdue`); `tone` `normal` (the default) or `caution`, drawn in the caution ink, a little heavier, for what needs attention. RollRook shows the stats after its own in the group's row, in the same style. The active group's row shows all of them; the other rows show only `caution` ones, so quiet rows stay quiet and trouble still shows.

`groups.publishTicker({ tickers })` replaces every ticker item the plugin showed (`contributes.groupTicker`). `tickers` maps a group's id to at most 20 items, `{ id, text, detail?, tone? }`, for at most 500 groups: `id` 1 to 200 characters, unique within its group; `text` 1 to 120 characters; `detail` at most 60, a second, quieter part such as `Overdue · Dec 3`; `tone` `normal` or `caution`. Items show in the order given, so put what matters most first. A group shows one plugin's ticker at a time: the one the user chose under Tab bar ticker in Settings › Plugins (offered once two plugins that are on contribute a ticker; the first in the plugins' order until then), or, in a group it has no items for, the next plugin in order that has some. A click on an item sends `ticker.open { groupId, itemId }`: RollRook shows the plugin's first tab in that group when the group holds one of its sidebar views as a tab, else its first dock view, else its first sidebar view, and delivers the event there once the page has loaded; a plugin with none of those gets it in its background view.

In both, a group id that names no group is kept rather than refused, since the plugin may know of a group RollRook has just removed.

A dock or footbar view of a plugin granted `groups.read` follows its stage: its context's `group` is the window group the stage shows, `null` while it shows none, and `view.group` comes as the stage switches group or the group is renamed. Without `groups.read` its `group` stays `null`.

### The assistant's tools

The assistant sees each tool as `<prefix>_<name>`, the prefix the last part of the plugin's id (`rollrook.tasks` gives `tasks_add_task`). RollRook runs a tool in the background view by calling `await window.__rollrookTool(name, input, phase, context)` with the tool's own name, which the SDK defines; it returns a promise of a JSON object, within 15 seconds. `phase` is `"run"` for a tool without `confirm`. A tool with `confirm` is first called with `"preview"`: it changes nothing and returns `{ summary }`, shown to the user as a proposal with Approve, which calls it again with `"run"`. A run's result may carry `summary`, the line the conversation shows for the change, and `undo: { tool, input }`, another of the plugin's tools and the input that reverses the change, offered as Undo. It may also carry `open: { view?, state? }`, offered as Open on the change's line: Open shows that dock or sidebar view (the plugin's first dock view, else its first sidebar view, when `view` is left out) as `ui.openView` does and sends it `view.open { state }`, waiting for the page to load. `state` is any JSON of at most 4 KB, such as the id of what the tool made, so the user lands on it; a line may have Open, Undo or both. A thrown error goes back to the assistant with its message.

`context` is `{ conversationId, group }`, where the request came from: `conversationId` the assistant's conversation, or `null` when RollRook runs the tool otherwise, as for an Undo; `group` `{ id, name }`, the window group the request came from (the group the stage showed when the user sent it from the dock, beside one of its windows, its board or a plugin tab of it; else the group of the conversation's window or team), or `null`, and `null` too for a plugin without `groups.read`. An older RollRook passes no `context`, which means both are `null`; the SDK hands it to a tool's `run` and `preview` as `{ conversation_id, group }`.

## Where it lives

`~/Library/Application Support/RollRook/plugins/<id>/` holds `package/` (the installed files), `data/` (the plugin's files, the `files` calls' root), `storage.json` (the `storage` calls' values), `settings.json` (the settings' values) and `calendar.json` (the items it last showed on the calendar). A plugin linked from a folder for development is served from that folder and reloads, a little after the folder last changed, as it changes; its data lives in the same place as an installed one's. A built-in plugin is served from inside RollRook and can be turned off in Settings but not removed. `plugins.json` beside the folders lists the plugins, each with its source (built in, installed, or a linked folder), whether it is on, and the permissions granted.

A view's page is served from `rollrook-plugin://<id>/`, so relative links and module scripts work and nothing else on disk is reachable; RollRook's shared pictures are served from `rollrook-asset://` (below). Each plugin has its own website data store, shared by its views, so one plugin's `localStorage` and cookies are not another's. A content security policy lets pages reach the network only where their `net:` permissions reach, and never load scripts from it: every line of a plugin's code ships in its package, which is what the market checks. A page's own requests are subject to the server's CORS rules, its origin `rollrook-plugin://<id>`; `net.fetch` goes through RollRook instead, for servers that do not allow that origin.

A dock or sidebar view's page may take the whole screen with the Fullscreen API (`element.requestFullscreen()` after a click or a key, `document.exitFullscreen()`, and Escape); `document.fullscreenEnabled` is false in the other slots and in an older RollRook. A file field (`<input type="file">`) opens an open panel attached to the stage, and the page reads only the files the user picks; dropping files on the page works too.

A view is one page in one place: the stage on each display has its own dock, strip and footbar, so a footbar view on two displays runs twice, each instance with its own `instanceId`. A sidebar view the user adds to a window group as a tab runs there as an instance of its own too, `instanceId` `<viewId>@tab-<tabId>`, and its context's `group` names the group, `{ id, name }`; the tab may move to another group and the group may be renamed, and each time RollRook updates `group` and sends `view.group`. Instances of a plugin share its storage, files and settings, and reach one another with `plugin.broadcast`. A view's page stays loaded while it is hidden, as when its tab is not the one shown; `visibility` says when it shows.

## The bridge (protocol 1)

The page calls RollRook through a `WKScriptMessageHandlerWithReply` named `rollrook`:

```js
const result = await window.webkit.messageHandlers.rollrook.postMessage({ method: "storage.get", params: { key: "streak" } });
```

Only the page's own main frame, served from `rollrook-plugin://<id>/`, may call: WebKit gives the handler to every frame of the page, so a call from a frame inside it (a sandboxed `srcdoc` frame showing generated content, or a site shown under a `net:` permission) is refused with `permission:`. Show content the plugin did not write in such a frame, `sandbox="allow-scripts"` without `allow-same-origin`: it then reaches neither the bridge nor the page.

The promise resolves with the method's result, always a JSON object, or rejects with an error whose message begins with a code: `permission:` (not granted), `invalid:` (bad parameters), `unknown:` (no such method), `failed:` (it could not be done).

Before the page's own scripts run, RollRook sets `window.__rollrook = { protocol, pluginId, pluginVersion, appVersion, viewId, slot, instanceId, theme, features, group }` and a `<style id="rollrook-theme">` on `:root` with the theme's CSS variables, which it rewrites when the theme changes. `group` is `{ id, name }`, the window group a sidebar view shows in as a tab, or, for a plugin granted `groups.read`, the one a dock or footbar view's stage shows; `null` everywhere else and while that stage shows no group; an older RollRook sends no `group`, which means `null`. `features` lists what this RollRook can do that came after protocol 1's first calls, so a page can tell before calling: `raven.pictures`, `files.bytes`, `browser`, `models`, `calendar.events`, `people.add`, `stage.focus`, `apps`, `audio.activity`, `files.pick`, `view.group`, the last for `group` and the `view.group` event, `mentions`, for `mentions.publish`, and `groups`, for the `groups` calls and events, a dock or footbar view's group and the tool context (an older RollRook lists fewer, or has no `features`). It delivers events by calling `window.__rollrookEvent(name, payload)`, which the SDK defines as it loads; RollRook sends no event before the page has loaded.

### Methods

| Method | Params | Result | Permission |
|---|---|---|---|
| `context.get` | | `{ protocol, pluginId, pluginVersion, appVersion, viewId, slot, instanceId, theme, features, group }` | |
| `storage.get` | `{ key }` | `{ value }`, `value` `null` when unset | |
| `storage.set` | `{ key, value }` (any JSON) | `{}` | |
| `storage.delete` | `{ key }` | `{}` | |
| `storage.keys` | | `{ keys }` | |
| `files.read` | `{ path }` | `{ text }` | |
| `files.write` | `{ path, text }`, missing folders made | `{}` | |
| `files.list` | `{ path }` (`""` for the root) | `{ entries: [{ name, isDirectory, size }] }`; `failed:` for a missing folder | |
| `files.delete` | `{ path }`, a folder with all it holds | `{}` | |
| `files.readBytes` | `{ path, offset?, length? }`, `length` at most 16 MB (the rest of the file, up to that, when left out) | `{ base64, size }`, `size` the whole file's | |
| `files.writeBytes` | `{ path, base64, append? }`, missing folders made | `{ size }`, the file's size after | |
| `files.stat` | `{ path }` | `{ exists, isDirectory, size, modifiedAt }`, `modifiedAt` ISO 8601 or `null` | |
| `files.pick` | `{ kind, multiple, types?, prompt? }`: below, under Picked files | `{ grants: [{ id, name, isDirectory }] }`, none when cancelled | |
| `files.grants` | | `{ grants }`, every grant the plugin holds | |
| `files.listGrant` | `{ id, path?, recursive? }` | `{ entries: [{ path, name, isDirectory, size }], isTruncated }` | |
| `files.revokeGrant` | `{ id }` | `{}` | |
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
| `ui.openSettings` | `{ pane }`: `plugin` (this plugin's settings), `codeAgents` or `models` (RollRook's local models) | `{}` | |
| `system.openURL` | `{ url }` (http or https), in the user's browser | `{}` | |
| `system.searchCities` | `{ query }` | `{ cities: [{ name, timeZoneId }] }`: the Mac's time zones and Apple Maps' places, up to 8 | |
| `plugin.broadcast` | `{ message }` (any JSON), to the plugin's other instances | `{}` | |
| `calendar.publish` | `{ items }`, as under Calendar items | `{}` | `contributes.calendar` |
| `mentions.publish` | `{ items }`, as under Mention items | `{}` | `contributes.mentions` |
| `groups.list` | | `{ groups: [{ id, name }] }`, every stage's groups, in the sidebar's order, stage by stage | `groups.read` |
| `groups.publishStats` | `{ stats: { "<groupId>": [{ id, icon, count, label, tone? }] } }`, as under Window groups | `{}` | `contributes.groupStats` and `groups.read` |
| `groups.publishTicker` | `{ tickers: { "<groupId>": [{ id, text, detail?, tone? }] } }`, as under Window groups | `{}` | `contributes.groupTicker` and `groups.read` |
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
| `audio.activity` | | `{ isPlaying, apps: [{ bundleId, name }] }`: the apps other than RollRook producing sound now | `audio:activity` or `audio` |
| `stage.focus` | | below, under The stage's front | `stage:focus` |
| `apps.list` | | `{ apps: [{ name, bundleId, path }] }`, by name | `apps:list` |
| `video.togglePicture` | `{ sessionId, tabId }` | `{}` | `video` |
| `people.list` | | `{ people: [{ id, name, addresses }] }`, by name; `id` stays the same while the person is kept | `people.read` |
| `people.add` | `{ name, addresses }` | `{ id }`, the new person's; asks nothing | `people.write` |
| `calendar.events` | `{ start, end }` (ISO 8601) | `{ events }`, by start, as under Calendar events; `failed:` when RollRook may not read the calendars | `calendar.read` |
| `calendar.openEvent` | `{ id }` | `{}`: shows RollRook's calendar page at the event, opened | `calendar.read` |
| `browser.*` | below, under The plugin's browser | | `browser` |
| `models.*` | below, under Local models | | `models:<kind>` |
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
| `audio.activity` | as `audio.activity`'s result, when an app starts or stops producing sound (`audio:activity` or `audio`) |
| `stage.focus` | as `stage.focus`'s result, when what is in front changes (`stage:focus`) |
| `usage.changed` | as `usage.list`'s result, after each read (`agents.read`) |
| `calendar.open` | `{ id }` when the user clicks the plugin's item on the calendar (`contributes.calendar`) |
| `calendar.move` | `{ id, start?, end?, due? }` when the user drags the plugin's item to a new time (`contributes.calendar`) |
| `view.open` | `{ state }` when the user presses Open on a change a tool's result offered to open this view at |
| `view.group` | `{ group }`, `{ id, name }` or `null`, when a sidebar view's tab moves to another window group or its group is renamed, and, with `groups.read`, when a dock or footbar view's stage switches group or its group is renamed; the context's `group` changes with it |
| `groups.changed` | `{ groups: [{ id, name }] }`, as `groups.list` gives them, when a window group is added, removed, renamed or reordered (`groups.read`) |
| `ticker.open` | `{ groupId, itemId }` when the user clicks the plugin's ticker item, delivered as under Window groups (`contributes.groupTicker`) |
| `browser.state`, `browser.page`, `browser.console`, `browser.binding` | below, under The plugin's browser (`browser`) |
| `models.changed`, `models.progress`, `models.policy`, `models.token`, `models.done` | below, under Local models (`models:<kind>`) |

`calendar.open`, `calendar.move`, `view.open` and `ticker.open` wait for the page to load rather than being lost; register their handlers as the page starts.

The theme is `{ isDark, isHighContrast, colors }`, `colors` holding `background`, `surface`, `sidebar`, `text`, `secondaryText`, `tertiaryText`, `separator`, `accent`, `onAccent`, `caution`, `segment` (a seven-segment display's lit color), each a CSS color. The same are set as `--rr-background`, `--rr-surface`, `--rr-sidebar`, `--rr-text`, `--rr-secondary-text`, `--rr-tertiary-text`, `--rr-separator`, `--rr-accent`, `--rr-on-accent`, `--rr-caution` and `--rr-segment`, with `--rr-font` the system font and `color-scheme` set.

### Assets

`rollrook-asset://` serves pictures every plugin may show:

- `rollrook-asset://harness/<claude|codex|agy>.png`: each code agent's mark, in its colors;
- `rollrook-asset://icon/<name>.svg`: RollRook's interface icons (those of Lucide's it ships, by Lucide's names), drawn in `currentColor`;
- `rollrook-asset://app-icon/<bundleId>.png`: an app's icon, 32 points (64 pixels) square; `?size=<points>` (16 to 256) draws it at another size, at twice that in pixels. RollRook draws each icon and size once and keeps it;
- `rollrook-asset://person/<id>.png`: the photo of a person in People, by the id `people.list` gives, to a plugin granted `people.read`; not found for a person without one.

### Files as bytes

`files.read` and `files.write` move text. `files.readBytes` and `files.writeBytes` move any bytes, base64 encoded, so a plugin can keep pictures and recordings in its data folder and read large files a piece at a time: `readBytes` gives at most 16 MB per call from `offset` (0 when left out), with the whole file's `size`, so a loop of calls reads a file of any size; `writeBytes` replaces the file, or adds to its end with `append: true`. `files.stat` tells whether a path exists, and its size and time, without reading it. A page that knows its RollRook has these sees `files.bytes` in `features`.

### Calendar events

`calendar.events({ start, end })` gives the events of every calendar on the Mac that overlap the span, as RollRook's calendar page shows them: `{ id, title, start, end, isAllDay, calendar, calendarColor, location, notes, url, organizer, attendees: [{ name, address, status }], isRecurring }`; times ISO 8601 with the Mac's offset, `calendarColor` `#rrggbb`, `status` one of `accepted`, `declined`, `tentative`, `pending`, `unknown`; at most 2000 events, a span of at most 366 days. Nothing is written. `calendar.openEvent({ id })` shows the calendar page at that event with it opened.

### The stage's front

`stage.focus()` tells a plugin granted `stage:focus` what is in front of the stage the user works in (the one whose window or page last changed or was clicked; with one stage open, that one):

- `{ kind: "window", bundleId, appName, title }`: an app's window; `bundleId` `null` for an app without one; `title` only for a plugin also granted `stage:window-titles`, left out otherwise;
- `{ kind: "page", page, agentId, pluginId, viewId }`: one of RollRook's own pages, `page` one of `rookmaster`, `mail`, `calendar`, `settings`, `mixer`, `agent` (with `agentId`) and `plugin` (a plugin's sidebar view, with `pluginId` and `viewId`); new pages may come;
- `{ kind: "stage" }`: the stage open with nothing in front of it;
- `{ kind: "none" }`: no stage open, or every stage minimized.

RollRook sends `stage.focus` with the same value to each loaded view of the plugin whenever it changes, and only then: a change the plugin cannot see (another window's title, for a plugin without `stage:window-titles`) sends nothing, and neither does going back and forth within one frame. Nothing is polled: the value follows the stage's own state.

### Installed apps and sound

`apps.list()` (`apps:list`) gives every app the Mac's Spotlight index knows, `{ name, bundleId, path }` by name, read when called and kept by RollRook for a minute; where Spotlight has none, the Applications folders are read instead. Show their icons with `rollrook-asset://app-icon/<bundleId>.png?size=<points>`, which loads only as the page shows it.

`audio.activity()` (`audio:activity`, or `audio`) gives which apps other than RollRook produce sound now, `{ isPlaying, apps: [{ bundleId, name }] }`, from Core Audio's own word that each app's output started or stopped: no meter is read, and it works whether the mixer is on or off. `audio.activity` arrives each time that changes. An app counts while its output runs, which some apps keep a few seconds past their last sound.

### Picked files

A plugin reads files outside its data folder only where the user picked them for it. `files.pick({ kind, multiple, types, prompt })` shows an open panel attached to the view's stage: `kind` `files` (the default) or `folder`; `multiple` to allow several; `types` the files offered, as type identifiers (`public.audio`) or extensions (`mp3`), every file when left out; `prompt` the panel's button. It is refused from a background view. Each item picked becomes a grant, `{ id, name, isDirectory }`, which RollRook keeps as a bookmark beside the plugin's storage (`grants.json`), so it outlasts a relaunch and follows the file when it moves; none is made when the user cancels. `files.grants()` lists them; `files.revokeGrant({ id })` lets one go.

`files.listGrant({ id, path, recursive })` lists a granted folder, or a folder inside it at `path`, going into its folders with `recursive`: `{ entries: [{ path, name, isDirectory, size }], isTruncated }`, each `path` relative to the grant, hidden files left out, at most 10,000 entries (`isTruncated` then true). A granted file lists as itself, `path` `""`.

The page reads a grant's files at `rollrook-plugin://<id>/.rollrook/grants/<grantId>/<path>` (each part percent-encoded; the grant's own address for a granted file), from its own origin, so `<audio>`, `<video>`, `<img>`, `fetch` and Web Audio take them as they take the plugin's own files. RollRook answers range requests with only the bytes asked for, so media seek and stream without the whole file being read. A path that leaves the grant, or a grant let go, is not found. `.rollrook/` is RollRook's: a plugin's own files there are not served.

## The plugin's browser

A plugin granted `browser` can run Google Chrome as a browser of its own: the user's `/Applications/Google Chrome.app` started again as a separate instance, in the background, with a profile folder RollRook keeps for the plugin, so whatever is signed in there stays signed in, and nothing of the user's own Chrome (its windows, tabs, profile or cookies) is read or touched. RollRook drives it over the Chrome DevTools protocol on the loopback; the plugin never sees the protocol, only the calls below. A plugin may run several such browsers at once, each named by a `profile` (lowercase letters, digits and dashes, at most 40 characters; `default` when left out), each with its own folder. The browser:

- shows a stand-in camera and microphone to every page: the camera shows a picture the plugin gives (a PNG in its data folder, scaled to fill 1280 × 720 and drawn as it is, so draw it the right way round), black until it does, and the microphone is silent; pages never reach the Mac's camera or microphone, and never ask for them;
- plays no sound (`--mute-audio`), and keeps pages behind other windows running at full speed;
- opens no window of its own: windows come only with the pages the plugin opens;
- can run hidden (`isHidden` at launch, or `browser.hide`), as Hide in an app's menu hides it: none of its windows shows or takes focus, and when Chrome unhides itself to open a window or tab, RollRook hides it again at once (a window may show for a frame or two). Its pages keep their timers, media and WebRTC running at full speed, but Chrome may report them hidden (`document.visibilityState`) and stop painting them, so `requestAnimationFrame` may stop. It is shown again when the plugin brings it forward (`browser.bringForward`, `browser.focus`, or `browser.open` without `isBackground`) or when the user brings it forward from the Dock or the app switcher;
- is left out of RollRook's mixer, though it shares Chrome's bundle id with the user's Chrome;
- quits when the plugin is turned off or removed and when RollRook quits.

A running instance of the profile's folder started without those flags (by hand, say) is refused rather than used, and so is a Chrome that still has the folder open under another path (one started on it before the folder moved): Chrome would hand a new instance's launch to it, and the plugin would get a window of that other browser and no browser of its own. `browser.launch` then fails with `failed:`.

| Method | Params | Result |
|---|---|---|
| `browser.status` | `{ profile? }` | `{ isInstalled, isRunning, isHidden }`; `isInstalled` false when Chrome is not in Applications |
| `browser.launch` | `{ profile?, camera?, isHidden? }`: `camera` a PNG's path in the data folder; `isHidden` to start it hidden | `{}`, once its pages can be opened; nothing more when RollRook runs it already, hidden or shown as it is |
| `browser.setCamera` | `{ profile?, camera }` | `{}`: the picture pages get from the next time they start the camera |
| `browser.stop` | `{ profile? }` | `{}`, once it has quit |
| `browser.pages` | `{ profile? }` | `{ pages: [{ pageId, url, title }] }`, its open pages |
| `browser.open` | `{ profile?, url, isBackground? }`: `url` http, https or `about:blank` | `{ pageId }`: a new window, behind the user's with `isBackground` (and out of sight while the browser is hidden), else in front with the browser brought forward |
| `browser.navigate` | `{ pageId, url }` | `{}` |
| `browser.close` | `{ pageId }` | `{}` |
| `browser.focus` | `{ pageId }` | `{}`: the page's window in front, the browser brought forward |
| `browser.bringForward` | `{ profile? }` | `{}`: the browser's windows in front of the user's, unhiding it |
| `browser.hide` | `{ profile? }` | `{}`: the browser hidden until it is brought forward; `failed:` while it does not run |
| `browser.evaluate` | `{ pageId, expression, timeout? }`, `timeout` in seconds (10 by default, at most 120) | `{ value }`: the expression's value in the page, a promise awaited, as JSON (`null` for what is not); `failed:` with the page's exception |
| `browser.addScript` | `{ pageId, source }` | `{ scriptId }`: runs before the page's own scripts in every document the page loads from then on, in every frame of it |
| `browser.addBinding` | `{ pageId, name, record?, forward? }` | `{}`: below |
| `browser.click` | `{ pageId, x, y }`, CSS pixels in the page's viewport | `{}`: a left click there, sent to that page alone, never to the Mac's pointer |
| `browser.insertText` | `{ pageId, text }` | `{}`: types into the page's focused field |
| `browser.screenshot` | `{ pageId, path, quality? }`: a JPEG at `path` in the data folder, `quality` 1–100 (60) | `{}` |
| `browser.cookies` | `{ profile?, domains? }` | `{ cookies: [{ name, domain, isSession }] }`: the cookies' names and domains, never their values; read from the running browser, every domain's, one started before RollRook last started included, or, while it does not run, from the profile's folder (lasting cookies only); only those of `domains` and their subdomains when given |
| `browser.deleteCookies` | `{ profile?, cookies: [{ name, domain }] }`, each by its name and exact domain | `{}`; `failed:` while it does not run |
| `browser.clearCookies` | `{ profile?, domains }` | `{ count }`: every cookie of those domains and their subdomains deleted; `failed:` while it does not run |

`pageId`s are the plugin's own: a page of another plugin's browser, or one that closed, is `invalid:`.

**Bindings.** `browser.addBinding({ pageId, name })` defines a function `name` (letters, digits and underscores, a letter or underscore first) on the page's `window`, in every frame of it, from the next document on: the page calls it with one string, a JSON object with a `type`. What it is called with goes where the binding says:

- `forward`: the types sent on to the plugin as `browser.binding` events, `{ pageId, name, payload }`, the payload as parsed; `["*"]` for every type; none when left out.
- `record`: `{ folder, files, otherFile?, chunks? }` keeps the calls in files under `folder` in the data folder, each as one line of JSON: a call whose type `files` maps (`{ "tiles": "dom.jsonl" }`) in that file, any other in `otherFile`, or nowhere without one. `chunks`, `{ types, field, keyField, folder, extension, format? }`, takes calls carrying data: `field` holds base64 bytes, which are appended to `<chunks.folder>/<key>.<extension>` under `folder`, `key` the call's `keyField` with every character but letters, digits, dashes and underscores made `_`; the call itself goes, without `field` and with `file` (that path, relative to `folder`), `offset` and `bytes` added, to the file `files` maps its type to. With `format: "s16le"` (16-bit little-endian samples) the chunk's `level`, its RMS from 0 to 1, is added too. A forwarded chunk is sent as recorded, never with its bytes.

Files are kept open while the page is, and closed when it closes or the browser quits; read them after.

**Events** go to every loaded view of the plugin:

| Event | Payload |
|---|---|
| `browser.state` | `{ profile, isRunning, isHidden }` as the browser starts or quits, the user's quitting it included, and as it is hidden or shown |
| `browser.page` | `{ profile, pageId, kind, url, title }`, `kind` `opened`, `changed` (its address or title) or `closed` |
| `browser.console` | `{ pageId, level, text }`: the page's console messages (`log`, `info`, `warning`, `error`) and exceptions (`error`) |
| `browser.binding` | `{ pageId, name, payload }`: a forwarded binding call |

## Local models

RollRook keeps models that run on the Mac, shared by Raven and every plugin: one folder of them, downloaded on demand from where their makers publish them and checked by their size and, where published, their digests, each of a **kind**, with its own permission and run method:

- `speech-to-text` (`models:speech-to-text`): Whisper, with a voice activity model, from RollRook's own list; `models.transcribe` and `models.detectSpeech`.
- `llm` (`models:llm`): language models in GGUF, run by llama.cpp; RollRook lists none of its own: the user adds them from Hugging Face in Settings › Local Models. `models.generate`.

A plugin sees and uses only the kinds it was granted. The user lists, adds, downloads and deletes models in RollRook's Settings, under Local Models (`ui.openSettings({ pane: "models" })`), and picks a default per kind there.

A model is `{ id, kind, title, size, memory, speed, accuracy, state, progress, error, isDefault }`: `size` the download's bytes; `memory` the bytes it needs while running (for a language model, with a context of up to 32K tokens); `speed` how many times faster than real time it runs, or `null`; `accuracy` the share of words it read right per language on RollRook's benchmark (`{ zh, en, mixed }`, each 0–1), or `null`; `state` `absent`, `downloading`, `ready` or `failed`; `progress` 0–1 while downloading, else `null`; `error` why the last download failed, else `null`; `isDefault` whether it is the user's default for its kind. A language model adds `repo` (its Hugging Face repository, or `null` for one added by address), `quantization` (`Q4_K_M`…), `contextLength` (the context it was trained on, from its GGUF header, or `null` until read) and `supportsTools` (whether its chat template takes tools, or `null`); its id is `hf:<repo>/<file>` or `url:<host><path>`.

**When models run.** In Low Power Mode, and on battery when the user chose so in Settings › Local Models, models do not run unless the user allows it there: a run is refused with `failed: paused:` and the reason, which the plugin can show as it is; `models.policy` says so beforehand, and the `models.policy` event when it changes. Nothing waits: run again once it is allowed. Speech engines start for a run and end after it. A language model loads on its first run and stays loaded until no run has used it for the time set in Settings › Local Models (5 minutes unless changed), or until models are paused; one is loaded at a time, and a run for another waits for the runs on the loaded one to end.

| Method | Params | Result |
|---|---|---|
| `models.list` | `{ kind? }` | `{ models }`, of the kinds granted |
| `models.status` | `{ id }` | `{ model }` |
| `models.policy` | `{ kind? }` | `{ isAllowed, reason, isLowPower, isOnBattery }`, `reason` `lowPower`, `battery` or `null` |
| `models.download` | `{ id }` | `{ isStarted }`: RollRook asks the user first, naming the plugin and the size; false when they declined or it is there already |
| `models.cancelDownload` | `{ id }` | `{}` |
| `models.delete` | `{ id }` | `{ isDeleted }`: after asking the user; files another model still uses stay |
| `models.transcribe` | `{ paths, model?, language?, prompt?, vad?, script?, jobId? }` | `{ model, results: [{ path, language, text, logProbability, confidence, segments: [{ start, end, text }] }] }` (`speech-to-text`) |
| `models.detectSpeech` | `{ path, minSpeechMs?, minSilenceMs? }` | `{ spans: [{ start, end }] }`: where speech is, in seconds (`speech-to-text`) |
| `models.generate` | `{ messages, model?, maxTokens?, temperature?, stop?, jsonSchema?, grammar?, jobId? }` | `{ model, text, reasoning, finishReason, usage: { promptTokens, completionTokens } }` (`llm`) |
| `models.cancel` | `{ jobId }` | `{}`: stops a run, which then fails with `failed: cancelled` |

`models.transcribe` reads each of `paths` (files in the data folder: 16 kHz mono 16-bit WAV) with one model, loaded once for them all: `model` an id, or `default` (when left out) for the user's default for the kind, else the best one that is ready; `language` a code (`en`, `zh`…) or `auto` (when left out) to detect it per file; `prompt` text that sets the style (`以下是普通话的句子。` keeps Chinese punctuation); `vad` true to read only where speech is; `script: "simplified"` writes Chinese in simplified characters. Each result gives the language read, the text, the mean log probability and mean probability of its tokens (how sure it was), and its segments with their times in seconds; `model` is the id used. `jobId`, a string the plugin picks, names the run for `models.progress` and `models.cancel`. A run with no model ready fails with `failed: no model:`; one that takes longer than a minute plus 1.5 times the audio's length is stopped.

`models.detectSpeech` runs the speech-to-text kind's voice activity model on one such file; speech shorter than `minSpeechMs` (200) is left out and silences shorter than `minSilenceMs` (250) do not split it.

`models.generate` answers a chat: `messages` a list of `{ role, content }`, `role` `system`, `user` or `assistant` and `content` text, at most 500; `model` an id or `default` (when left out) for the user's default language model; `maxTokens` 1–16384 (1024); `temperature` 0–2 (the model's own when left out); `stop` a string or up to 8; `jsonSchema` a JSON Schema the answer must follow, or `grammar` a GBNF grammar, not both. The answer streams as `models.token` events and ends with `models.done`; the result holds the whole `text`, the `reasoning` a thinking model wrote apart from it, `finishReason` (`stop`, `length`…) and the tokens used. `models.cancel` with its `jobId` stops it. There is no `models.embed`: llama.cpp's server gives embeddings only when started for them, with a pooling meant for embedding models, so the chat model loaded for `models.generate` cannot also give them.

| Event | Payload |
|---|---|
| `models.changed` | `{ models }` when a model of a kind granted changes state, and about four times a second while one downloads |
| `models.progress` | `{ jobId, done, total }` as a run reads its files |
| `models.token` | `{ jobId, text, reasoning }` for each piece of a `models.generate` answer, `reasoning` true for a thinking model's thinking |
| `models.done` | `{ jobId, text, finishReason }` when a `models.generate` answer ends |
| `models.policy` | as `models.policy`'s result, when it changes |

## Linking a folder for development

`rollrook-plugin dev` builds the plugin as it changes and opens `rollrook://plugins/link?path=<absolute folder>`; RollRook shows the plugin's permissions, and once the user allows them, adds it as a linked plugin and shows its first view. Settings, under Plugins, lists the plugins with their settings, Turn Off, Reload, Remove, Link Folder… and Install from File….
