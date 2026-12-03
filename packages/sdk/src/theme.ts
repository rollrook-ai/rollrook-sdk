import type { ContextApi } from "./context.js";
import type { Events, Unsubscribe } from "./events.js";
import type { Theme, ThemeColors } from "./types.js";

/**
 * RollRook's theme as CSS. RollRook sets the `--rr-*` variables and
 * `color-scheme` on `:root` and rewrites them as the theme changes; `follow`
 * adds `data-rr-scheme` and `data-rr-high-contrast` on `<html>` for styles
 * that differ by theme, and keeps them current.
 */
export class ThemeApi {
    /** The CSS variable each theme color is published as. */
    static readonly map_variables: Record<keyof ThemeColors, string> = {
        background: "--rr-background",
        surface: "--rr-surface",
        sidebar: "--rr-sidebar",
        text: "--rr-text",
        secondary_text: "--rr-secondary-text",
        tertiary_text: "--rr-tertiary-text",
        separator: "--rr-separator",
        accent: "--rr-accent",
        on_accent: "--rr-on-accent",
        caution: "--rr-caution",
        segment: "--rr-segment",
    };

    /** The CSS variable holding the system font. */
    static readonly FONT_VARIABLE = "--rr-font";

    /** The attribute on `<html>` that reads `light` or `dark`. */
    static readonly SCHEME_ATTRIBUTE = "data-rr-scheme";

    /** The attribute on `<html>` present while the theme is high-contrast. */
    static readonly HIGH_CONTRAST_ATTRIBUTE = "data-rr-high-contrast";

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
     * `color-scheme`, `data-rr-scheme` and `data-rr-high-contrast` on `<html>`.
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
        root.style.setProperty("color-scheme", theme.is_dark ? "dark" : "light");
        this.mark(theme);
    }

    /**
     * Set `data-rr-scheme` and `data-rr-high-contrast` on `<html>` for the theme.
     *
     * @param theme - the theme the page is in
     */
    mark(theme: Theme): void {
        const root = document.documentElement;
        root.setAttribute(ThemeApi.SCHEME_ATTRIBUTE, theme.is_dark ? "dark" : "light");
        root.toggleAttribute(ThemeApi.HIGH_CONTRAST_ATTRIBUTE, theme.is_high_contrast);
    }

    /**
     * Mark `<html>` with the current theme and every change after it; the
     * variables themselves RollRook keeps current.
     *
     * @returns a function that stops following
     */
    follow(): Unsubscribe {
        const theme = this.current();
        if (theme !== undefined) {
            this.mark(theme);
        }
        return this.events.on("theme", (changed: Theme) => this.mark(changed));
    }
}
