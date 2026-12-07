import { AssetsApi } from "./assets.js";
import { Bridge } from "./bridge.js";
import type { InstalledApp } from "./types.js";
import { Wire } from "./wire.js";

/**
 * The apps installed on the Mac, from its own index of them. Needs
 * `apps:list`. RollRook reads the index only when asked, so call `list`
 * where the user picks an app, not at start.
 */
export class AppsApi {
    /** The icon size `icon` gives when none is named, in points. */
    static readonly ICON_DEFAULT_SIZE = 32;

    /** The smallest and largest icon `icon` gives, in points. */
    static readonly ICON_MIN_SIZE = 16;
    static readonly ICON_MAX_SIZE = 256;

    private readonly assets = new AssetsApi();

    /**
     * @returns every app the Mac's index knows, by name
     */
    async list(): Promise<InstalledApp[]> {
        return Wire.installed_apps(await Bridge.call("apps.list"));
    }

    /**
     * The URL of an app's icon, a PNG RollRook draws once per size and keeps;
     * the page loads it only when it shows it, so set it on an `<img
     * loading="lazy">`. Needs no permission.
     *
     * @param bundle_id - the app's bundle identifier
     * @param size - its side in points, drawn at twice that in pixels
     * @returns the icon's URL
     */
    icon(bundle_id: string, size: number = AppsApi.ICON_DEFAULT_SIZE): string {
        const side = Math.round(Math.min(Math.max(size, AppsApi.ICON_MIN_SIZE), AppsApi.ICON_MAX_SIZE));
        return this.assets.app_icon(bundle_id, side);
    }
}
