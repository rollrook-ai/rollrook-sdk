# The plugin market

The plugin market lives on rollrook.com. Authors publish `.rrplugin` packages to it with `rollrook-plugin publish`, and RollRook browses it, installs from it and keeps what it installed up to date. This document is the contract between the site, the command line and the app. All three follow it, and nothing else couples them.

The site is `https://rollrook.com` unless `ROLLROOK_SITE` (the command line) or the `marketSite` default (the app) names another, such as `http://127.0.0.1:8650` for a local site.

## Ids and publishers

- A plugin id is `<publisher>.<name>`. Each part is lowercase letters, digits and dashes, starting with a letter or digit. The manifest's `publisher` must equal the part before the first dot.
- The first account to publish under a publisher owns that publisher. Only that account can publish ids under it.
- Publishers `rollrook`, `rollrook-ai` and `example` are reserved. Only site administrators (emails in `ROLLROOK_ADMIN_EMAILS`, comma-separated) can publish under them.

## Signing the command line in

The command line signs in with a device code, the same way machines are linked.

1. `POST /api/v1/cli/sign-in` with no body returns `200 {"device_code", "user_code", "verify_url", "interval", "expires_in"}`.
   - `user_code` looks like `ABCD-EFGH`.
   - `verify_url` is `<site>/cli?code=<user_code>`.
   - `interval` is the poll interval in seconds (2).
   - `expires_in` is the code's lifetime in seconds (600).
2. The command line prints the code, opens `verify_url`, and polls `POST /api/v1/cli/token` with `{"device_code"}`. The answer is one of:
   - `202 {"status": "pending"}`, until the person approves.
   - `200 {"status": "approved", "token", "account": {"email", "name"}}`. This answer is given once; the device code is spent.
   - `410 {"error"}` when the code expired or is unknown.
3. The `/cli` page signs the person in when needed, shows the code, and approves it with `POST /api/v1/cli/approve` `{"user_code"}`. That endpoint takes the session cookie and returns `200 {"approved": true}`.

The token is a publish token, valid for a year. It is sent as `Authorization: Bearer <token>`, and the site keeps only its hash. `GET /api/v1/cli/whoami` returns `200 {"email", "name", "publishers": [...]}`. `DELETE /api/v1/cli/token` revokes the token it is sent with.

The command line keeps the token in `$XDG_CONFIG_HOME/rollrook/plugin-cli.json` (default `~/.config/rollrook/plugin-cli.json`), mode 0600, as `{"site": {"<site>": {"token", "email"}}}`.

## Publishing

`POST /api/v1/plugins` takes `Authorization: Bearer <token>`, `Content-Type: application/zip`, and the `.rrplugin` file as the body (at most 20 MiB). It answers:

- `201 {"id", "version", "url"}`, where `url` is the plugin's page on the site.
- `400 {"error", "problems": [...]}` when automatic checks fail.
- `401` without a valid token.
- `403` when the publisher belongs to someone else, or is reserved.
- `409` when the version is not newer than the latest one published.

A package is listed as soon as it passes the automatic checks; no person reviews it. The checks are:

- The zip is well formed. It has no absolute paths, no `..` parts and no symlinks, at most 500 files, and at most 50 MiB unpacked.
- `rollrook-plugin.json` sits at the root, is a JSON object, and has `id`, `name` (at most 40 characters), `version` (`x.y.z`), `publisher` (equal to the id's prefix) and `description` (at most 200 characters).
- There is at least one view. Every view `entry` and `icon`, the plugin `icon` and `contributes.raven.skill` name files in the package.
- Every permission is one RollRook knows: `raven`, `agents.read`, `audio`, `video`, `people.read`, `net:<host>`, `net:*.<host>` or `net:*`.
- `minRollRook`, when given, is `x.y.z`.

## Reading the market

A plugin summary is:

```json
{
  "id": "example.notes",
  "name": "Notes",
  "publisher": "example",
  "description": "Plain-text notes kept beside your work.",
  "version": "0.1.0",
  "icon_url": "/api/v1/plugins/example.notes/icon",
  "permissions": ["net:api.example.com"],
  "min_rollrook": "0.7.0",
  "repository": "https://github.com/...",
  "downloads": 12,
  "published_at": 1764750000.0,
  "updated_at": 1764760000.0,
  "sha256": "<hex of the latest package>",
  "size": 48213,
  "download_url": "/download/plugins/example.notes/0.1.0.rrplugin"
}
```

`icon_url` and `download_url` are relative to the site. `icon_url` is null when the plugin has no icon. `min_rollrook` and `repository` are null when not given.

- `GET /api/v1/plugins?q=<text>&sort=popular|recent` returns `{"plugins": [summary, ...]}`. `q` matches id, name, publisher and description, ignoring case. Popular is the default sort.
- Adding `page=<n>` (from 1) and optionally `per_page=<n>` (default 24, at most 100) returns one page of the same results, `{"plugins": [summary, ...], "page": n, "per_page": n, "total": n}`, where `total` counts every match. A page past the end has no plugins. A `page` or `per_page` that is not a whole number from 1, or a `per_page` over 100, answers `400`. Without `page` the answer is every match, unpaged, as RollRook reads it.
- `GET /api/v1/plugins?ids=a.b,c.d` returns the summaries of just those ids, for update checks. Ids unknown or taken down are left out.
- `GET /api/v1/plugins/<id>` returns the summary plus `"versions": [{"version", "published_at", "size", "sha256", "min_rollrook"}]` (newest first), `"readme"`, `"files_url"` and `"images"`. `readme` is the package's `README.md` text, or null. `files_url` is where the latest package's pictures are served, ending in a slash (`/api/v1/plugins/<id>/files/`). `images` lists those pictures as paths from the package root, sorted. A plugin unknown or taken down answers `404`.
- `GET /api/v1/plugins/<id>/icon` returns the latest package's icon, SVG or PNG, with `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; sandbox` and `X-Content-Type-Options: nosniff`.
- `GET /api/v1/plugins/<id>/files/<path>` returns a picture inside the latest package: PNG, JPEG (`.jpg` or `.jpeg`), WebP, GIF or SVG, chosen by extension, at most 5 MiB, under the same headers as the icon. `<path>` is the file's path from the package root, each part percent-encoded. A path with an empty, `.` or `..` part or a backslash, a file that is not one of those pictures, or one the latest package does not hold answers `404`; a picture over 5 MiB answers `413`.
- `GET /download/plugins/<id>/<version>.rrplugin` and `GET /download/plugins/<id>/latest.rrplugin` return the package as `application/zip`, and count a download on GET.

## Pictures in a readme

The plugin's page on the site renders `README.md` as Markdown, with raw HTML shown as text. A picture the readme names by a relative path inside the package, such as `![Overview](screenshots/overview.png)` or `./screenshots/overview.png`, is shown in place from `files_url`, lazily, centred at half its pixel width (screenshots are taken at 2x) and never wider than the readme. The path is read from the package root; a query or fragment is ignored, and a path that leaves the package or names a file not in `images` shows the picture's alt text instead. Pictures on other sites (`https://...`) are not loaded: the page shows a link to them, so visitors' browsers contact no other site and the pictures cannot change after the package is published. Keep screenshots in the package, under 5 MiB each.

## Taking a plugin down

`POST /api/v1/plugins/<id>/takedown` with a bearer token or a session cookie is allowed to the publisher's owner or an administrator. It returns `200 {"taken_down": true}`. A plugin taken down leaves the listing and its downloads answer `404`. Copies already installed keep working; RollRook stops offering updates for them.

## In RollRook

- Settings › Plugins has two tabs. Installed lists what is installed. Market searches the market, shows each plugin's icon, name, publisher, description and permissions, and installs one after the user allows its permissions.
- `rollrook://plugins/install?id=<id>` opens the Market at that plugin.
- A plugin installed from the market records its source as `market` with its version. RollRook checks those plugins against `?ids=` at launch and then every hour.
  - When a newer version needs no permission beyond those granted, RollRook installs it by itself.
  - Otherwise RollRook shows an Update button, which asks first.
- A download is installed only when its SHA-256 matches the summary's.
