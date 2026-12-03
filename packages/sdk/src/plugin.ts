import { Bridge } from "./bridge.js";
import type { JsonValue } from "./types.js";

/** The plugin's other running views; their messages arrive as the `message` event. */
export class PluginApi {
    /**
     * Send a message to every other instance of the plugin's views.
     *
     * @param message - any JSON value
     */
    async broadcast(message: JsonValue): Promise<void> {
        await Bridge.call("plugin.broadcast", { message });
    }
}
