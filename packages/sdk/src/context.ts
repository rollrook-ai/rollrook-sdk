import { Bridge } from "./bridge.js";
import type { PluginContext } from "./types.js";
import { Wire } from "./wire.js";

/** The plugin's own identity and the app it runs in. */
export class ContextApi {
    /** The global RollRook sets before the page's scripts run. */
    static readonly GLOBAL_NAME = "__rollrook";

    /**
     * Ask RollRook for the current context.
     *
     * @returns the plugin's id and version, the app's version, the protocol and the theme
     */
    async get(): Promise<PluginContext> {
        return Wire.context(await Bridge.call("context.get"));
    }

    /**
     * Read the context RollRook set on the page at load, without a call.
     *
     * @returns the context, or undefined outside RollRook
     */
    current(): PluginContext | undefined {
        const raw: unknown = Reflect.get(globalThis, ContextApi.GLOBAL_NAME);
        return raw === undefined ? undefined : Wire.context(raw);
    }
}
