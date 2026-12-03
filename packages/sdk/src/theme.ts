import type { ContextApi } from "./context.js";
import type { Events, Unsubscribe } from "./events.js";
import type { Theme, ThemeColors } from "./types.js";

/**
 * RollRook's theme as CSS. RollRook sets the `--rr-*` variables on `:root`
 * before the page loads; `follow` keeps them, and `color-scheme`, current as
 * the user switches between light and dark.
 */
export class ThemeApi {
    /** The CSS variable each theme color is published as. */
    static readonly map_variables: Record<keyof ThemeColors, string> = {
        background: "--rr-background",
        surface: "--rr-surface",
        text: "--rr-text",
        secondary_text: "--rr-secondary-text",
        tertiary_text: "--rr-tertiary-text",
        separator: "--rr-separator",
        accent: "--rr-accent",
        caution: "--rr-caution",
    };

    /** The CSS variable holding the system font. */
    static readonly FONT_VARIABLE = "--rr-font";

    /** The attribute on `<html>` that reads `light` or `dark`. */
    static readonly SCHEME_ATTRIBUTE = "data-rr-scheme";

    private readonly context: ContextApi;
    private readonly events: Events;

    /**
     * @param context - where the theme at load is read from
     * @param events - where theme changes arrive
     */
    constructor(context: ContextApi, events: Events) {
        this.context = context;
        this.events = events;
    }

    /**
     * @returns the theme RollRook set at load, or undefined outside RollRook
     */
    current(): Theme | undefined {
        return this.context.current()?.theme;
    }

    /**
     * Render the page in the given theme: sets the `--rr-*` variables,
     * `color-scheme` and `data-rr-scheme` on `<html>`.
     *
     * @param theme - the theme to apply
     */
    apply(theme: Theme): void {
        const root = document.documentElement;
        for (const [key, variable] of Object.entries(ThemeApi.map_variables)) {
            const color = Reflect.get(theme.colors, key);
            if (typeof color === "string") {
                root.style.setProperty(variable, color);
            }
        }
        const scheme = theme.is_dark ? "dark" : "light";
        root.style.setProperty("color-scheme", scheme);
        root.setAttribute(ThemeApi.SCHEME_ATTRIBUTE, scheme);
    }

    /**
     * Apply the current theme and every change after it.
     *
     * @returns a function that stops following
     */
    follow(): Unsubscribe {
        const theme = this.current();
        if (theme !== undefined) {
            this.apply(theme);
        }
        return this.events.on("theme", (changed: Theme) => this.apply(changed));
    }
}
