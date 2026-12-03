import { Bridge } from "./bridge.js";

/** RollRook's own surfaces around the plugin's tab. */
export class UiApi {
    /**
     * Show a short message in RollRook.
     *
     * @param text - the message
     */
    async toast(text: string): Promise<void> {
        await Bridge.call("ui.toast", { text });
    }

    /**
     * Show a badge on the plugin's tab.
     *
     * @param text - the badge, or undefined to clear it
     */
    async badge(text: string | undefined): Promise<void> {
        await Bridge.call("ui.badge", { text: text ?? null });
    }
}
