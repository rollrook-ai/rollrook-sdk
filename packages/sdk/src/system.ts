import { Bridge } from "./bridge.js";
import type { City } from "./types.js";
import { Wire } from "./wire.js";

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

    /**
     * Find cities by name, as the Mac's time zones and Apple Maps know them,
     * each with the time zone it keeps.
     *
     * @param query - what the user typed
     * @returns up to 8 cities, the best first
     */
    async search_cities(query: string): Promise<City[]> {
        return Wire.cities(await Bridge.call("system.searchCities", { query }));
    }
}
