# RollRook plugin SDK

Tools for building RollRook plugins: web pages that RollRook shows in its dock, right strip, footbar, popovers and Settings, with access to storage, files, settings, Raven (RollRook's assistant), your code agent sessions and their plan limits, the mixer, the calendars on the Mac, a Chrome of the plugin's own, and RollRook's local models. It holds the typed SDK (`@rollrook-ai/sdk`), the command line that creates, links, packs and publishes plugins (`@rollrook-ai/plugin-cli`), a starter template and two example plugins; RollRook's own world clock and Token HP are built the same way, in [rollrook-plugin-world-clock](https://github.com/rollrook-ai/rollrook-plugin-world-clock) and [rollrook-plugin-token-hp](https://github.com/rollrook-ai/rollrook-plugin-token-hp).

## Usage

    npx @rollrook-ai/plugin-cli create my-plugin --id yourname.my-plugin
    cd my-plugin
    npm install
    npm run dev     # develop in the browser against the mock host
    npm run link    # build on every change and link the plugin into RollRook
    npm run pack    # write yourname.my-plugin-0.1.0.rrplugin

Install the `.rrplugin` file in RollRook's Settings, under Plugins, with Install from File, or publish it to the plugin market on rollrook.com:

    npx rollrook-plugin login       # approve the code in the browser, once
    npm run publish:market          # build, check, pack and upload

```ts
import "@rollrook-ai/sdk/theme.css";
import { raven, storage } from "@rollrook-ai/sdk";

await storage.set("streak", 3);
const conversation_id = await raven.ask("Sum up what my agents did today.");
const { answer } = await raven.wait(conversation_id);
```

See [AGENTS.md](AGENTS.md) for the full API and the permissions, [docs/protocol.md](docs/protocol.md) for the bridge underneath, [docs/market.md](docs/market.md) for the plugin market, and [examples/](examples/) for working plugins.

To work on the SDK itself:

    npm install
    npm run build
    npm test
