# RollRook plugin

A RollRook plugin built with Vite, TypeScript and `@rollrook-ai/sdk`. It shows as a tab in RollRook's dock.

## Usage

    npm install
    npm run dev     # develop in the browser against the mock host
    npm run link    # build on every change and link the plugin into RollRook
    npm run pack    # write <id>-<version>.rrplugin

To publish to the plugin market on rollrook.com, sign in once and publish each new version:

    npx rollrook-plugin login       # approve the code in the browser
    npm run publish:market          # build, check, pack and upload

The manifest is `rollrook-plugin.json`; see the [SDK](https://github.com/rollrook-ai/rollrook-sdk) for the API and the permissions.
