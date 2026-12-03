import { Bridge } from "./bridge.js";

/** What the plugin may ask of the Mac. */
export class SystemApi {
    /**
     * Open a web page in the user's browser.
     *
     * @param url - an http or https URL
     */
    async open_url(url: string): Promise<void> {
        await Bridge.call("system.openURL", { url });
    }
}
