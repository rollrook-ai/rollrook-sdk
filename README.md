# RollRook plugin SDK

Tools for building RollRook plugins: web pages that RollRook shows as tabs in its dock, with access to storage, files, Raven (RollRook's assistant), your code agent sessions and their plan limits. It holds the typed SDK (`@rollrook/sdk`), the command line that creates, links and packs plugins (`@rollrook/plugin-cli`), a starter template and two example plugins.

## Usage

    npx @rollrook/plugin-cli create my-plugin --id yourname.my-plugin
    cd my-plugin
    npm install
    npm run dev     # develop in the browser against the mock host
    npm run link    # build on every change and link the plugin into RollRook
    npm run pack    # write yourname.my-plugin-0.1.0.rrplugin

Install the `.rrplugin` file in RollRook's Settings, under Plugins, with Install from File.

```ts
import "@rollrook/sdk/theme.css";
import { raven, storage } from "@rollrook/sdk";

await storage.set("streak", 3);
const conversation_id = await raven.ask("Sum up what my agents did today.");
const { answer } = await raven.wait(conversation_id);
```

See [AGENTS.md](AGENTS.md) for the full API and the permissions, [docs/protocol.md](docs/protocol.md) for the bridge underneath, and [examples/](examples/) for working plugins.

To work on the SDK itself:

    npm install
    npm run build
    npm test
