/** What the mock toolbar's buttons do. */
export interface MockToolbarActions {
    on_toggle_theme: () => void;
    on_toggle_visibility: () => void;
}

/**
 * The mock host's floating controls: a theme switch, a tab visibility switch,
 * the badge the plugin set, and the toasts it shows. They live in a shadow
 * root so the plugin's styles and theirs never meet.
 */
export class MockToolbar {
    /** The tag of the element hosting the shadow root. */
    static readonly TAG_NAME = "rollrook-mock-host";

    /** How long a toast stays before it fades. */
    static readonly TOAST_DURATION_MS = 2600;

    /** How long a toast takes to fade in or out. */
    static readonly TOAST_FADE_MS = 220;

    private static readonly STYLE = `
:host { all: initial; }
.toolbar {
    position: fixed;
    right: 12px;
    bottom: 12px;
    z-index: 2147483647;
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 3px;
    border-radius: 999px;
    background: var(--rr-surface, #fff);
    border: 0.5px solid var(--rr-separator, rgba(0, 0, 0, 0.1));
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.12), 0 1px 2px rgba(0, 0, 0, 0.08);
    font: 500 12px/1 var(--rr-font, -apple-system, sans-serif);
    color: var(--rr-text, #1d1d1f);
    opacity: 0.72;
    transition: opacity 160ms ease;
}
.toolbar:hover { opacity: 1; }
button {
    all: unset;
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border-radius: 999px;
    color: var(--rr-secondary-text, rgba(0, 0, 0, 0.6));
    cursor: default;
    transition: background-color 120ms ease, color 120ms ease, transform 120ms ease;
}
button:hover { background: var(--rr-separator, rgba(0, 0, 0, 0.08)); color: var(--rr-text, #1d1d1f); }
button:active { transform: scale(0.92); }
button:focus-visible { outline: 2px solid var(--rr-accent, #1d1d1f); outline-offset: 1px; }
svg { width: 15px; height: 15px; }
.badge {
    min-width: 8px;
    padding: 5px 8px;
    margin-left: 2px;
    border-radius: 999px;
    background: var(--rr-accent, #1d1d1f);
    color: var(--rr-surface, #fff);
    text-align: center;
    transition: opacity 160ms ease, transform 160ms ease;
}
.badge[hidden] { display: none; }
.toasts {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 56px;
    z-index: 2147483647;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    pointer-events: none;
}
.toast {
    max-width: min(320px, calc(100vw - 32px));
    padding: 8px 14px;
    border-radius: 10px;
    background: var(--rr-text, #1d1d1f);
    color: var(--rr-background, #fff);
    font: 400 13px/1.35 var(--rr-font, -apple-system, sans-serif);
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.18);
    opacity: 0;
    transform: translateY(6px) scale(0.98);
    transition: opacity ${MockToolbar.TOAST_FADE_MS}ms ease, transform ${MockToolbar.TOAST_FADE_MS}ms ease;
}
.toast.shown { opacity: 1; transform: none; }
`;

    private static readonly ICON_THEME = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><circle cx="8" cy="8" r="5.6"/><path d="M8 2.4a5.6 5.6 0 0 1 0 11.2z" fill="currentColor"/></svg>`;

    private static readonly ICON_SHOWN = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" aria-hidden="true"><path d="M1.6 8s2.4-4.6 6.4-4.6S14.4 8 14.4 8s-2.4 4.6-6.4 4.6S1.6 8 1.6 8z"/><circle cx="8" cy="8" r="1.9"/></svg>`;

    private static readonly ICON_HIDDEN = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" aria-hidden="true"><path d="M1.6 8s2.4-4.6 6.4-4.6S14.4 8 14.4 8s-2.4 4.6-6.4 4.6S1.6 8 1.6 8z"/><path d="M2.6 13.4 13.4 2.6"/></svg>`;

    private readonly actions: MockToolbarActions;
    private readonly host_element: HTMLElement;
    private readonly badge_element: HTMLElement;
    private readonly visibility_button: HTMLButtonElement;
    private readonly toasts_element: HTMLElement;

    /**
     * @param actions - what the buttons do
     */
    constructor(actions: MockToolbarActions) {
        this.actions = actions;
        this.host_element = document.createElement(MockToolbar.TAG_NAME);
        const shadow = this.host_element.attachShadow({ mode: "open" });
        const style = document.createElement("style");
        style.textContent = MockToolbar.STYLE;
        const toolbar = document.createElement("div");
        toolbar.className = "toolbar";
        toolbar.setAttribute("role", "toolbar");
        const theme_button = MockToolbar.button("Switch light and dark", MockToolbar.ICON_THEME);
        theme_button.addEventListener("click", () => this.actions.on_toggle_theme());
        this.visibility_button = MockToolbar.button("Hide the tab", MockToolbar.ICON_SHOWN);
        this.visibility_button.addEventListener("click", () => this.actions.on_toggle_visibility());
        this.badge_element = document.createElement("span");
        this.badge_element.className = "badge";
        this.badge_element.hidden = true;
        toolbar.append(theme_button, this.visibility_button, this.badge_element);
        this.toasts_element = document.createElement("div");
        this.toasts_element.className = "toasts";
        this.toasts_element.setAttribute("aria-live", "polite");
        shadow.append(style, toolbar, this.toasts_element);
    }

    /** Put the toolbar on the page. */
    attach(): void {
        document.documentElement.append(this.host_element);
    }

    /** Take the toolbar off the page. */
    remove(): void {
        this.host_element.remove();
    }

    /**
     * @param text - the badge, or undefined to hide it
     */
    render_badge(text: string | undefined): void {
        this.badge_element.textContent = text ?? "";
        this.badge_element.hidden = text === undefined || text === "";
    }

    /**
     * @param is_shown - whether the plugin's tab now counts as shown
     */
    render_visibility(is_shown: boolean): void {
        this.visibility_button.innerHTML = is_shown ? MockToolbar.ICON_SHOWN : MockToolbar.ICON_HIDDEN;
        const label = is_shown ? "Hide the tab" : "Show the tab";
        this.visibility_button.title = label;
        this.visibility_button.setAttribute("aria-label", label);
    }

    /**
     * Show a toast that fades after a moment.
     *
     * @param text - the message
     */
    toast(text: string): void {
        const toast = document.createElement("div");
        toast.className = "toast";
        toast.textContent = text;
        this.toasts_element.append(toast);
        requestAnimationFrame(() => toast.classList.add("shown"));
        setTimeout(() => {
            toast.classList.remove("shown");
            setTimeout(() => toast.remove(), MockToolbar.TOAST_FADE_MS);
        }, MockToolbar.TOAST_DURATION_MS);
    }

    private static button(label: string, icon: string): HTMLButtonElement {
        const button = document.createElement("button");
        button.type = "button";
        button.title = label;
        button.setAttribute("aria-label", label);
        button.innerHTML = icon;
        return button;
    }
}
