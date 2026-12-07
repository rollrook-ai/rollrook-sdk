import { Bridge } from "./bridge.js";
import type { AgentHarness } from "./types.js";

/**
 * URLs of the pictures RollRook shares with every plugin, served from
 * `rollrook-asset://`. Outside RollRook, where that scheme does not exist,
 * each helper returns a neutral placeholder as a `data:` URL instead.
 */
export class AssetsApi {
    /** The scheme RollRook serves its shared pictures from. */
    static readonly SCHEME = "rollrook-asset://";

    /** The letter each code agent's placeholder mark shows. */
    static readonly map_harness_letters: Record<AgentHarness, string> = {
        claude: "C",
        codex: "X",
        agy: "A",
    };

    /** The color of each code agent's placeholder mark, near its own. */
    static readonly map_harness_colors: Record<AgentHarness, string> = {
        claude: "#d97757",
        codex: "#1c1c20",
        agy: "#3b78e7",
    };

    /**
     * @param name - the code agent
     * @returns the URL of its mark, a PNG in its colors
     */
    harness(name: AgentHarness): string {
        if (Bridge.is_native()) {
            return `${AssetsApi.SCHEME}harness/${name}.png`;
        }
        return AssetsApi.data_url(
            `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" fill="${AssetsApi.map_harness_colors[name]}"/>`
            + `<text x="8" y="11.4" font-family="-apple-system,sans-serif" font-size="9.5" font-weight="600" fill="#ffffff" text-anchor="middle">${AssetsApi.map_harness_letters[name]}</text></svg>`,
        );
    }

    /**
     * An interface icon, drawn in `currentColor`. Show it as a CSS mask so it
     * takes the text's color: an `<img>` draws `currentColor` as black.
     *
     * @param name - the icon's name, as Lucide names it, e.g. `clock`
     * @returns the URL of its SVG
     */
    icon(name: string): string {
        if (Bridge.is_native()) {
            return `${AssetsApi.SCHEME}icon/${encodeURIComponent(name)}.svg`;
        }
        return AssetsApi.data_url(
            `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="4" y="4" width="16" height="16" rx="4"/><circle cx="12" cy="12" r="2"/></svg>`,
        );
    }

    /**
     * @param bundle_id - an app's bundle identifier, e.g. `com.apple.Music`
     * @param size - the side in points, drawn at twice that in pixels; 32 when left out
     * @returns the URL of the app's icon, a PNG
     */
    app_icon(bundle_id: string, size?: number): string {
        if (Bridge.is_native()) {
            const query = size === undefined ? "" : `?size=${Math.round(size)}`;
            return `${AssetsApi.SCHEME}app-icon/${encodeURIComponent(bundle_id)}.png${query}`;
        }
        const letter = (bundle_id.split(".").at(-1) ?? "?").charAt(0).toUpperCase();
        return AssetsApi.data_url(
            `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8e8e93"/><stop offset="1" stop-color="#636366"/></linearGradient></defs>`
            + `<rect x="2" y="2" width="28" height="28" rx="7" fill="url(#g)"/>`
            + `<text x="16" y="21.5" font-family="-apple-system,sans-serif" font-size="15" font-weight="600" fill="#fff" text-anchor="middle">${AssetsApi.escape_xml(letter)}</text></svg>`,
        );
    }

    /**
     * The photo of a person in People, for a plugin granted `people.read`;
     * RollRook answers not found for a person without one, so keep a
     * fallback (initials) under it.
     *
     * @param id - the person's id, from `people.list`
     * @returns the URL of the photo, a PNG
     */
    person(id: string): string {
        if (Bridge.is_native()) {
            return `${AssetsApi.SCHEME}person/${encodeURIComponent(id)}.png`;
        }
        return AssetsApi.data_url(
            `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="16" fill="#8e8e93"/>`
            + `<circle cx="16" cy="12.5" r="5.5" fill="#d1d1d6"/><path d="M6 27c2-5 6-7 10-7s8 2 10 7" fill="#d1d1d6"/></svg>`,
        );
    }

    private static data_url(svg: string): string {
        return `data:image/svg+xml,${encodeURIComponent(svg)}`;
    }

    private static escape_xml(text: string): string {
        return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    }
}
