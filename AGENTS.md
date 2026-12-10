# Building RollRook plugins

This file tells a code agent how to build a RollRook plugin with this SDK. The same guidance ships as a skill in [skills/rollrook-plugin/SKILL.md](skills/rollrook-plugin/SKILL.md).

To work on the SDK itself: `npm install`, `npm run build` and `npm test` at the root. `packages/sdk` is `@rollrook-ai/sdk`, `packages/cli` is `@rollrook-ai/plugin-cli`, `templates/basic` is what `create` copies, and `examples/` holds two plugins. Code follows snake_case names with `list_` / `map_` / `set_` prefixes for containers; the protocol's camelCase names appear only at the bridge and are mapped right behind it.

## What a plugin is

A RollRook plugin is a web bundle (HTML, CSS, TypeScript bundled by Vite) that RollRook shows in one or more places of its stage, each a **view**: a tab of the dock beside Raven (RollRook's assistant), a button of the right strip opening a page in the content area, an item of the footbar along the bottom, a popover another view opens, or a pane in Settings. Each view runs in a web view of its own, served from `rollrook-plugin://<id>/`, and reaches RollRook only through a message bridge that `@rollrook-ai/sdk` wraps. It reaches the network only where its `net:` permissions reach, never loads scripts from it, cannot read the disk outside its own data folder, and sees nothing of RollRook's own code. The full contract is [docs/protocol.md](https://github.com/rollrook-ai/rollrook-sdk/blob/main/docs/protocol.md).

## Workflow

1. **Create.** `npx @rollrook-ai/plugin-cli create <dir> --id <publisher>.<name> --name "<Display Name>"`, then `cd <dir> && npm install`. The command asks nothing. The id is two or more dot-separated parts of lowercase letters, digits and dashes, the first the publisher's; without `--id` it is `local.<folder name>`. `rollrook.` is RollRook's own.
2. **Develop with the mock host.** `npm run dev` starts Vite. Each page installs the mock host from `@rollrook-ai/sdk/mock` under `import.meta.env.DEV`, so it never ships. Open a view's page by its file (`/timer.html`) or with `?rr-view=<id>`. The mock keeps storage, files and settings in `localStorage` (settings start at the manifest's defaults), answers Raven with canned text, returns moving sample agents, plan limits, mixer tracks and made-up people, opens popovers as overlays and the settings view as a sheet, passes `plugin.broadcast` and `settings.changed` between the pages open on the same origin, and searches a bundled list of cities. A floating toolbar switches light, dark and high contrast, hides and shows the view, opens the settings view, and shows the badge and toasts. It grants exactly the manifest's permissions, so a missing permission fails here as it will in RollRook. Check every view in both themes.
3. **Link into RollRook.** `npm run link` (`rollrook-plugin dev`) builds into `dist/` on every change and opens `rollrook://plugins/link?path=<dist>` once; RollRook asks the user to allow the permissions, shows the plugin's first view and reloads it as it rebuilds. This acts on the user's running RollRook: run it only when the user wants the plugin in their app.
4. **Pack.** `npm run pack` (`rollrook-plugin pack`) builds, checks the manifest and writes `<id>-<version>.rrplugin`. The user installs it in Settings, under Plugins, with Install from File. `rollrook-plugin validate` checks the manifest alone.
5. **Publish.** To list the plugin on the plugin market at rollrook.com, the user signs in once with `npx rollrook-plugin login`: it prints a code and opens a page where they approve it, then keeps a publish token in `~/.config/rollrook/plugin-cli.json`. The approval needs the person, so ask them to run it, or run it and tell them to approve the code it prints. Then `npm run publish:market` (`rollrook-plugin publish [dir] [--no-build]`) builds, checks and packs as `pack` does and uploads the package; it prints the plugin's page. The id's publisher (before the first dot) becomes the signed-in account's on its first publish, so pick it before publishing rather than keep the default `local`; `rollrook`, `rollrook-ai` and `example` are reserved. Every publish needs a `version` newer than the last one and a `description`. When the market's checks refuse the package, the command lists the problems; fix them and publish again. A refused sign-in means `rollrook-plugin login` again; `rollrook-plugin whoami` shows the account and its publishers, `rollrook-plugin logout` signs out. `ROLLROOK_SITE` points all of these at another site, such as `http://127.0.0.1:8650`. The contract is [docs/market.md](https://github.com/rollrook-ai/rollrook-sdk/blob/main/docs/market.md).

`rollrook-plugin build` builds every view's `entry` as a page of its own (`RollRookVite.plugin()` in `vite.config.ts` sets Vite's inputs from the manifest and copies the manifest and icons into `dist/`). Keep `base: "./"`.

## The manifest

`rollrook-plugin.json` at the project's root:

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
    { "id": "pick", "slot": "popover", "entry": "pick.html", "width": 300, "height": 360 },
    { "id": "prefs", "slot": "settings", "entry": "prefs.html" }
  ],
  "settings": [
    { "key": "minutes", "type": "number", "title": "Focus minutes", "default": 25, "min": 5, "max": 120 }
  ],
  "permissions": ["raven", "agents.read", "net:api.github.com"],
  "minRollRook": "0.7.0",
  "repository": "https://github.com/octo/pomodoro"
}
```

`id`, `name`, `version` (semantic versioning) and `views` are required. Each view has an `id` (lowercase letters, digits, dashes; unique), a `slot`, an `entry` page inside the plugin, and per slot:

| Slot | Where | Fields |
|---|---|---|
| `dock` | a tab of the dock | `title`, `icon` |
| `sidebar` | a button of the right strip, its page in the content area | `title`, `icon` (SVG drawn in the strip's ink, or PNG) |
| `footbar` | an item of the footbar, 24 points high | `width` (points, at most 600, or `"fill"` for the room left; report the natural width with `ui.width`), `align` (`leading` or `trailing`), `order` |
| `popover` | anchored to the view that opens it with `ui.popover` | `width`, `height` (required, 1–800) |
| `settings` | the plugin's pane in Settings, under Plugins, full width, at most one | `height` (default 320, at most 800; change it with `ui.height`) |
| `background` | nowhere: a hidden page RollRook keeps loaded while the plugin is on, at most one | none |

A plugin needs at least one `dock`, `sidebar` or `footbar` view; popovers and the settings view are opened from those or from Settings. The older form `"main": "index.html"` still works as one dock view. Bump `version` for every package you hand out.

## Calendar items, mentions, window groups and assistant tools

`contributes` adds the plugin to RollRook's own features:

```json
"contributes": {
  "calendar": { "title": "Tasks" },
  "mentions": { "tool": "get_task" },
  "groupStats": { "title": "Tasks" },
  "groupTicker": { "title": "Tasks" },
  "raven": {
    "tools": [
      { "name": "add_task", "description": "Add a task.", "input": { "type": "object", "properties": { "title": { "type": "string" } }, "required": ["title"] } },
      { "name": "delete_task", "description": "Delete a task.", "input": { "type": "object", "properties": { "id": { "type": "string" } } }, "confirm": true }
    ],
    "skill": "skill.md"
  }
}
```

- **Calendar.** `calendar.publish(list_items)` replaces the plugin's items on the calendar page, shown as a layer named `title`. An item is `{ id, title, start?, end?, due?, is_all_day?, is_done?, color? }`: times ISO 8601 (`2026-12-03T15:00:00+08:00` or a date alone); a `start` and an `end` make a block (`end` exclusive: an all-day block ends at the next midnight), a `due` alone a deadline; `color` `#rrggbb`; at most 2000. A click arrives as `calendar.open` (`{ id }`) in the first dock view, which RollRook shows first; a drag as `calendar.move` (`{ id, start, end, due }`) in the background view, after which the plugin saves the change and publishes again.
- **Mentions.** `mentions.publish(list_items)` replaces the items the user can `@` mention in the assistant's box (the dock, the launcher and the Chrome panel), such as meetings or documents. An item is `{ id, title, subtitle?, index?, kind, updated_at }`: `index` a short stable id the user reads and writes (`MTG-0042`: letters, digits, dashes, underscores), which the mention is written as (`@MTG-0042`; the title's first words without one); `kind` a word such as `Meeting`; `updated_at` ISO 8601; at most 500, so publish the likeliest. `contributes.mentions.tool` names one of the plugin's own tools that reads an item by `{ id }`: a request naming an item tells the assistant its title and index and that tool, and the assistant calls it for what it needs, so nothing large rides in the request. Publish from the background view as the items change.
- **Window groups** (`groups.read`). `groups.list()` gives every stage's window groups, `WindowGroup[]` (`{ id, name }`), in the sidebar's order, and `groups.changed` (`{ list_groups }`) follows them. With `contributes.groupStats`, `groups.publish_stats(map_stats)` replaces the counts the plugin shows in groups' sidebar rows: by group id, at most 3 `GroupStat`s (`{ id, icon, count, label, tone? }`): `icon` a Lucide name RollRook ships (`circle-alert`), `count` 0 to 99999 (0 not shown), `label` the tooltip (`3 overdue`), `tone` `normal` or `caution`; the active group's row shows all, the others only `caution` ones. With `contributes.groupTicker`, `groups.publish_ticker(map_tickers)` replaces the ticker at the right of groups' tab bars: by group id, at most 20 `TickerItem`s (`{ id, text, detail?, tone? }`), most important first; a click arrives as `ticker.open` (`{ group_id, item_id }`) in the plugin's tab in that group, else its first dock view, else its first sidebar view, else its background view. At most 500 groups a publish; an id naming no group is kept. Both contributions need `groups.read` in `permissions`. A dock or footbar view's `context.current()?.group` is the group its stage shows (`null` for none), with `view.group` as it switches.
- **Assistant tools.** Each tool needs a `background` view, where it runs. Register its handler there with `assistant.tool(name, { run, preview? })`; the assistant sees it as `<prefix>_<name>` (`tasks_add_task`), the page answers to `name`. `run(input, context)` returns a JSON object, which may carry `summary` (the line the conversation shows) and `undo: { tool, input }` (offered as Undo), and `open: { view?, state? }` (offered as Open: RollRook shows that dock or sidebar view and sends it `view.open` with `state`, at most 4 KB of JSON, such as the id of the document the tool made; register `events.on("view.open", ...)` as the page starts). A tool marked `confirm: true` is first previewed: `preview(input, context)` changes nothing and returns `{ summary }`, which the user approves before `run`. `context` is a `ToolContext`, `{ conversation_id, group }`: the assistant's conversation (`null` for an Undo) and the window group the request came from (`null` for none, without `groups.read`, and from an older RollRook). Throw to report a failure; names are snake_case, at most 32 characters. `skill` is a markdown file teaching the assistant to use the tools; its front matter's `description` is kept.
- The background page owns the data: the views send it changes through `plugin.broadcast` and it answers with the new state, so one writer saves and publishes. In the mock host it runs in a hidden frame of one open page; `MockHost.current()?.call_tool(name, input, phase, context?)`, `open_calendar_item(id)`, `move_calendar_item(move)`, `open_view_at(view_id, state)`, `open_ticker_item(group_id, item_id)`, `change_groups(list_groups)` and `switch_stage_group(group)` drive it as RollRook would; `calendar_items()`, `mention_items()`, `group_stats()` and `group_tickers()` give what it last published. The mock starts with three sample groups, and a dock or footbar view granted `groups.read` in the first.

## Settings

Declare what the user can set in `settings`. Each has a `key`, a `type`, a `title`, a `default`, and for numbers `min`, `max`, `step`:

- `string`, `number`, `boolean` and `enum` (with `options: [{ value, title }]`) are **drawn by RollRook** in Settings, under the plugin's row: a text field, a stepper, a switch, a menu. Use these whenever a field is enough; they look native and cost no code.
- `json` holds any JSON value and is not drawn. Use it for what needs more than a field (a list to edit and reorder, a search, a preview) and edit it in a **`settings` view** of the plugin's own, which RollRook shows below the drawn rows. The same editor can also open as a popover from a footbar view (the world clock does both).

Read with `settings.get()` (each key its value or its default), write with `settings.set(key, value)` (checked against the type), and follow `settings.changed`, which every view of the plugin receives whether the change came from Settings or from `settings.set`. `ui.open_settings("plugin")` opens the plugin's settings. Use `storage` instead for state the user does not set.

## Permissions

Every plugin may use `context`, `storage`, `files`, `settings`, `ui`, `system` and `plugin` without asking; do not list them, since RollRook refuses an install that lists them or anything it does not know. Ask only for what the plugin uses:

| Permission | Grants |
|---|---|
| `raven` | `raven.ask`, `raven.answer`, `raven.open` and `raven.turn`, in conversations the plugin starts or continues |
| `agents.read` | `agents.list`, `usage.list`, `usage.refresh` and `usage.changed` |
| `audio` | the `audio` calls and the `audio.tracks` and `audio.levels` events: the mixer's tracks, their settings and meters |
| `video` | `video.toggle_picture`, a browser tab's video in the sidebar |
| `people.read` | `people.list`: the people the user set down in RollRook's People, with their names and addresses, and `assets.person(id)`, their photos |
| `people.write` | `people.add`: add someone to People |
| `calendar.read` | `calendar.events` and `calendar.open_event`: the events of the calendars on the Mac, with their guests |
| `browser` | the `browser` calls and events: a Chrome of the plugin's own (below) |
| `stage:focus` | `stage.focus` and its event: the app (window) or RollRook page in front of the stage |
| `stage:window-titles` | with `stage:focus`, the front window's title too |
| `apps:list` | `apps.list`: the apps installed on the Mac |
| `audio:activity` | `audio.activity` and its event: which apps produce sound, without the rest of the mixer (`audio` grants it too) |
| `groups.read` | `groups.list` and `groups.changed`: the window groups and their names; a dock or footbar view's stage group; the group in a tool's context; needed by `contributes.groupStats` and `groupTicker` |
| `camera` | `navigator.mediaDevices.getUserMedia({ video: true })` from the page itself (not a frame inside it): the Mac's camera, while the plugin has it on; never the microphone |
| `models:<kind>` | the `models` calls and events for that kind of RollRook's local models (below): `models:speech-to-text`, `models:llm` |
| `net:<host>` | that host over https and wss, from the page (fetch, WebSocket, images, media, fonts, styles, frames) and through `net.fetch`; `net:*.example.com` takes its subdomains, not `example.com` itself |
| `net:*` | every site; the user sees it as reaching any website, so ask for named hosts when you can |

The user sees the list when installing and grants it once. A call without its permission throws `PermissionError`.

**The page's own requests or `net.fetch`.** A page's `fetch` and `WebSocket` go out from the origin `rollrook-plugin://<id>`, so the server's CORS rules apply. Use them for APIs that allow any origin, and for WebSockets and media. When a server refuses that origin, call `net.fetch`, which RollRook makes itself and answers with the status, headers and body as text. Scripts never load from the network: bundle every line of code.

## The SDK

```ts
import "@rollrook-ai/sdk/theme.css";
import { agents, apps, assets, assistant, audio, browser, calendar, context, events, files, groups, mentions, models, net, people, plugin, raven, settings, stage, storage, system, theme, ui, usage, video } from "@rollrook-ai/sdk";
```

| Call | Returns | Permission |
|---|---|---|
| `context.get()` / `context.current()` | `PluginContext`: `{ protocol, plugin_id, plugin_version, app_version, view_id, slot, instance_id, theme, group }`; `group` is a `ViewGroup` (`{ id, name }`) for a sidebar view shown as a tab of a window group or, with `groups.read`, the group a dock or footbar view's stage shows, else `null` | |
| `storage.get(key)` / `set(key, value)` / `delete(key)` / `keys()` | the value or `undefined`; keys at most 200 characters, 5 MB in all | |
| `files.read(path)` / `write(path, text)` / `list(path = "")` / `delete(path)` | text, `FileEntry[]` (`{ name, is_directory, size }`); a missing folder throws `FailedError` | |
| `files.pick({ kind?, is_multiple?, list_types?, prompt? })` / `grants()` / `list_grant(id, { path?, is_recursive? })` / `revoke_grant(id)` / `FilesApi.grant_url(plugin_id, id, path)` | files and folders the user picked in an open panel, kept across launches: `FileGrant[]` (`{ id, name, is_directory }`), a `GrantListing` (`{ list_entries: [{ path, name, is_directory, size }], is_truncated }`), and the URL an `<audio>` or `fetch` reads a granted file at, with range requests | |
| `files.read_bytes(path, { offset?, length? })` / `write_bytes(path, bytes, { append? })` / `stat(path)` | `{ bytes, size }` (at most 16 MB a call; loop on `offset`), the size after writing, `FileStat` (`{ exists, is_directory, size, modified_at }`) | |
| `settings.get()` / `settings.set(key, value)` | `SettingValues`, by key | |
| `ui.toast(text)` | | |
| `ui.badge(text \| undefined)` | the view's tab or strip button; `""` a dot, `undefined` clears | |
| `ui.caption(text \| undefined)` | a line under a sidebar view's button | |
| `ui.width(points)` | a footbar view's width | |
| `ui.height(points)` | a settings view's height, or the popover's | |
| `ui.open_view(view_id)` | shows a dock or sidebar view | |
| `ui.context(title \| undefined, detail?)` | tells the assistant in the dock what a sidebar page shows: a chip with `title`, and `detail` (its ids for your tools) under each request | |
| `ui.export_pdf({ file_name, width, height })` | asks where to save, then prints the page's `@media print` layout into a vector PDF, pages `width` × `height` points; `false` when cancelled | |
| `ui.popover(view_id)` / `ui.close_popover()` | opens a popover view anchored to this view, closes it | |
| `ui.open_settings("plugin" \| "code_agents" \| "models")` | opens Settings at the plugin, the code agent accounts or the local models | |
| `system.open_url(url)` | opens an http(s) page in the user's browser | |
| `system.search_cities(query)` | `City[]` (`{ name, time_zone_id }`), up to 8, from the Mac's time zones and Apple Maps | |
| `plugin.broadcast(message)` | sends JSON to the plugin's other views and instances, as `message` | |
| `calendar.publish(list_items)` | replaces the plugin's items on the calendar | `contributes.calendar` |
| `mentions.publish(list_items)` | replaces the plugin's items offered to `@` in the assistant's box | `contributes.mentions` |
| `groups.list()` | `WindowGroup[]`: `{ id, name }`, every stage's window groups in the sidebar's order | `groups.read` |
| `groups.publish_stats(map_stats)` / `groups.publish_ticker(map_tickers)` | replaces the plugin's counts in window groups' sidebar rows, or its ticker in their tab bars, by group id | `contributes.groupStats` / `contributes.groupTicker`, and `groups.read` |
| `calendar.events(start, end)` / `calendar.open_event(id)` | `CalendarEvent[]`: `{ id, title, start, end, is_all_day, calendar, calendar_color, location, notes, url, organizer, list_attendees, is_recurring }`; shows an event on RollRook's calendar | `calendar.read` |
| `assistant.tool(name, handler)` | registers a tool's `run` (and `preview`); an unsubscribe | `contributes.raven.tools` |
| `raven.ask(prompt, conversation_id?)` | the conversation's id | `raven` |
| `raven.answer(id)` / `raven.wait(id, { signal?, on_progress? })` / `raven.open(id)` | `RavenAnswer`: `{ is_running, answer }`, `answer` `""` before any | `raven` |
| `agents.list()` | `AgentSession[]`: `{ id, title, harness, state, host }` | `agents.read` |
| `usage.list()` / `usage.refresh()` | `UsageSnapshot`: `{ list_accounts, is_refreshing, next_refresh_at }` | `agents.read` |
| `audio.status()` / `enable(on)` / `request_permission()` / `list()` / `update(target, settings)` / `reset(target)` / `meters(on)` | the mixer: `AudioTrack[]` with each track's `AudioSettings`; `AudioApi.level_key(target)` names its levels | `audio` |
| `audio.activity()` | `AudioActivity`: `{ is_playing, list_apps: [{ bundle_id, name }] }`, the apps other than RollRook producing sound, from Core Audio's word of their output, not meters | `audio:activity` or `audio` |
| `stage.focus()` | `StageFocus`: `{ kind: "window", bundle_id, app_name, title }` (`title` only with `stage:window-titles`), `{ kind: "page", page, agent_id, plugin_id, view_id }` (`page` `rookmaster`, `mail`, `calendar`, `settings`, `mixer`, `agent` or `plugin`), `{ kind: "stage" }` (nothing in front) or `{ kind: "none" }` (no stage) | `stage:focus` |
| `apps.list()` / `apps.icon(bundle_id, size?)` | `InstalledApp[]` (`{ name, bundle_id, path }`) from the Mac's index, read only when called; an icon's URL, loaded as the page shows it (no permission) | `apps:list` |
| `video.toggle_picture(session_id, tab_id)` | | `video` |
| `people.list()` | `Person[]`: `{ id, name, list_addresses }`, by name; `id` stays while the person is kept | `people.read` |
| `people.add(name, list_addresses)` | the new person's id | `people.write` |
| `browser.status` / `launch` / `set_camera` / `stop` / `pages` / `open` / `navigate` / `close` / `focus` / `bring_forward` / `evaluate` / `add_script` / `add_binding` / `click` / `insert_text` / `screenshot` / `cookies` / `delete_cookies` / `clear_cookies` | a Chrome of the plugin's own; see below | `browser` |
| `models.list(kind?)` / `status(id)` / `policy()` / `download(id)` / `cancel_download(id)` / `delete(id)` / `transcribe(request)` / `detect_speech(path)` / `generate(request, options?)` / `cancel(job_id)` | RollRook's local models; see below | `models:<kind>` |
| `net.fetch({ url, method?, map_headers?, body? })` | `{ status, map_headers, body }`, body as text | `net:<host>` |
| `assets.harness(name)` / `assets.icon(name)` / `assets.app_icon(bundle_id)` / `assets.person(id)` | URLs of RollRook's shared pictures: code agent marks, Lucide icons (`currentColor`: show them as a CSS mask), app icons, people's photos (`people.read`; not found without one, so keep initials under it); placeholders in the mock | |
| `theme.follow()` | marks `<html>` with `data-rr-scheme` and `data-rr-high-contrast` as the theme changes | |
| `visibility.is_shown()` / `visibility.on_change(handler)` | whether the view shows: RollRook shows it and its window is not covered, minimized or on another Space; an unsubscribe | |
| `visibility.every(interval_ms, tick)` | runs `tick` on each multiple of `interval_ms` of the wall clock while the view shows, and at once when it shows again; a stop function | |
| `new SegmentDisplay({ digit_height }).render(text)` | an SVG of digits and letters drawn as RollRook's segment displays, lit in `--rr-segment` | |
| `events.on(name, handler)` | an unsubscribe | |

Events: `theme`, `visibility` (`{ is_shown }`; `visibility.on_change` folds it together with the document's own visibility), `settings.changed` (all values), `message` (`{ from_view_id, from_instance_id, message }`), `raven.turn`, `usage.changed` (a `UsageSnapshot`), `audio.tracks`, `audio.levels`, `calendar.open`, `calendar.move`, `view.open` (`{ state }`), `view.group` (`{ group }`, when the view's tab moves to another window group, a dock or footbar view's stage switches group, or the group is renamed; `group` may be `null`), `groups.changed` (`{ list_groups }`), `ticker.open` (`{ group_id, item_id }`), `browser.state`, `browser.page`, `browser.console`, `browser.binding`, `models.changed`, `models.progress`, `models.policy`, `models.token`, `models.done`, `stage.focus` (sent only when the value this plugin sees changes) and `audio.activity` (when an app starts or stops producing sound). Code agents' `harness` is `claude`, `codex` or `agy`.

Fields are snake_case in the SDK even where the wire uses camelCase. Errors are all `RollRookError` with a `code`: `PermissionError`, `InvalidParamsError`, `UnknownMethodError` (the RollRook is older than the call), `FailedError`, and `BridgeUnavailableError` (not inside RollRook and no mock host). Catch them where the user can act on them.

Dock and sidebar pages may go full screen with `element.requestFullscreen()` (check `document.fullscreenEnabled`), and `<input type="file">` opens an open panel. Only the page's main frame reaches the bridge: show generated or untrusted HTML in an `<iframe sandbox="allow-scripts">` (never with `allow-same-origin`), which then reaches neither the bridge nor the page.

**The plugin's browser** (`browser`). `browser.launch({ profile?, camera? })` starts Google Chrome as a separate instance with a profile folder RollRook keeps for the plugin (`default`, or a name of lowercase letters, digits and dashes), a stand-in camera showing a PNG from the data folder (draw it the right way round), a silent microphone and no sound; it never touches the user's own Chrome, and quits with RollRook or when the plugin is turned off. `browser.open(url, { is_background })` gives a `page_id`; drive the page with `evaluate`, `click(x, y)` and `insert_text` (sent to that page only, never to the Mac's pointer), inject with `add_script` (before the page's own scripts, in every frame) and `add_binding(page_id, name, { record, list_forward })`, a function the page calls with JSON objects that have a `type`: RollRook writes them as JSON lines into files of the data folder (`record.map_files` by type, `other_file` for the rest), appends the base64 bytes of `record.chunks` types to a file per key (adding `file`, `offset`, `bytes`, and an RMS `level` for `s16le` samples), and sends the `list_forward` types on as `browser.binding` events. `cookies()` gives names and domains only, never values, even while the browser is not running; `delete_cookies` and `clear_cookies` sign it out of sites. Events: `browser.state`, `browser.page`, `browser.console`, `browser.binding`.

**Following the user** (`stage:focus`, `audio:activity`). React to the `stage.focus` and `audio.activity` events rather than polling: RollRook sends each only when its value changes. Work out what a new value calls for before acting on it, since another window may still call for the same result. A background view keeps running while no view shows and may start media without a click, so a plugin that plays sound plays it there, shows it in a footbar view, and draws nothing in views that are hidden (`visibility`).

**Local models** (`models:<kind>`). RollRook keeps models on the Mac in one folder, shared by every plugin; the user downloads, deletes and picks a default per kind in Settings › Local Models (`ui.open_settings("models")`), and `models.download(id)` / `delete(id)` ask the user first. `models.list()` gives `LocalModel`s (`{ id, kind, title, size, memory, speed, accuracy, state, progress, error, is_default }`). `models.transcribe({ list_paths, model?, language?, prompt?, vad?, script?, job_id? })` reads 16 kHz mono 16-bit WAV files from the data folder with one speech-to-text model (`model` an id, or the user's default), giving each file's `language`, `text`, `log_probability`, `confidence` and timed `list_segments`; `models.detect_speech(path)` gives where speech is. Pass a `job_id` to follow `models.progress` and stop it with `models.cancel`. In Low Power Mode (and on battery if the user chose so) runs are refused: catch `FailedError` and check `ModelsApi.is_paused(error)` (its message says why, ready to show), and follow `models.policy` to run again when allowed. Language models (`models:llm`) are GGUF models the user added from Hugging Face in Settings › Local Models; RollRook ships none, so check `models.list("llm")` and send the user to `ui.open_settings("models")` when it is empty. Each adds `repo`, `quantization`, `context_length` and `supports_tools`. `models.generate({ list_messages, model?, max_tokens?, temperature?, list_stops?, json_schema?, grammar?, job_id? }, { on_token?, signal? })` answers a chat (`{ role: "system" | "user" | "assistant", content }`), streaming each piece to `on_token` (`{ job_id, text, is_reasoning }`) and resolving to `{ model, text, reasoning, finish_reason, usage }`; `json_schema` or `grammar` (GBNF, not both) constrain the answer, and aborting `signal` stops it with `is_cancelled`. The model loads on its first run (seconds) and stays loaded a few minutes; one is loaded at a time, so runs for another wait. There is no `embed`: the engine cannot give embeddings from a chat model.

A footbar view on two displays runs twice, each with its own `instance_id`, and a sidebar view the user adds to a window group as a tab runs there again (`instance_id` `<view_id>@tab-<tab_id>`, `context.current()?.group` set); instances share storage, files and settings. A view stays loaded while hidden.

## Look and feel

- Import `@rollrook-ai/sdk/theme.css` and call `theme.follow()` at start. Color everything with `--rr-background`, `--rr-surface`, `--rr-sidebar`, `--rr-text`, `--rr-secondary-text`, `--rr-tertiary-text`, `--rr-separator`, `--rr-accent`, `--rr-on-accent`, `--rr-caution` and `--rr-segment`, and the `--rr-font` font, never fixed colors, so light, dark and high contrast all work. The accent and caution are ink (near black on light, white on dark), not a hue.
- The stylesheet styles plain elements natively and adds helpers: `rr-section`, `rr-row` / `rr-stack` / `rr-grow`, `rr-list` with `rr-selectable` rows, `rr-primary` / `rr-plain` / `rr-destructive` buttons, `rr-meter`, `rr-secondary` / `rr-tertiary` / `rr-caution` text, `rr-empty`, `rr-appear`. Its `body` has a 14 px padding; footbar, popover and settings views usually set it to 0.
- A footbar view is 24 points high on a transparent background: keep it to one line of 10–11 px text, pad it as RollRook's own items do (14 px at each end), and report its width with `ui.width` unless it is `"fill"`. A settings view sits on Settings' background: keep its own background transparent and report its height with `ui.height` as its content grows.
- Sentence case everywhere; no all-caps text. Animate changes briefly; honor `prefers-reduced-motion`.
- Cost nothing while idle. Animate a change once, never in a loop: no `infinite` CSS animation, `requestAnimationFrame` loop or polling timer that runs while nothing changes. A spinner shows only while something loads; a clock ticks once a minute (`visibility.every`) rather than every second, and a live value redraws when new data arrives. While the view does not show, the SDK marks `<html>` with `data-rr-hidden` and `theme.css` pauses every CSS animation; stop canvas and `requestAnimationFrame` drawing and timers with `visibility.on_change` or `visibility.every`. A background view never shows, so it keeps plain `setInterval` timers.

## Checklist before handing a plugin over

- `npm run build` and `npx tsc --noEmit` pass; `rollrook-plugin validate` reports no errors, and `dist/` holds every view's page.
- Every permission the code uses is in the manifest, and nothing else is.
- Every view works in the mock host in light, dark and high contrast, hidden and shown again, and shows a useful message when a call fails.
- Left alone, no view runs anything: `document.getAnimations()` holds no running animation and no `requestAnimationFrame` callback comes, shown or hidden.
- `npm run pack` writes the `.rrplugin`; before `npm run publish:market`, `version` is raised and `description` says what the plugin does.
