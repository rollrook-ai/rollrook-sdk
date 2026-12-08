import type { Events, Unsubscribe } from "./events.js";
import type { VisibilityChange } from "./types.js";

/**
 * Whether the view shows, so a page costs nothing while it does not. A view
 * shows while RollRook says so (the `visibility` event) and the document is
 * visible (`document.visibilityState`), which it is not while its window is
 * covered, minimized or on another Space. While it does not show, `install`
 * marks `<html>` with `data-rr-hidden`, under which `theme.css` pauses every
 * CSS animation, and `every` holds its timers.
 */
export class VisibilityApi {
    /** The attribute on `<html>` present while the view does not show. */
    static readonly HIDDEN_ATTRIBUTE = "data-rr-hidden";

    private readonly events: Events;
    private readonly set_listeners = new Set<(is_shown: boolean) => void>();
    private is_view_shown = true;
    private was_shown = true;
    private is_installed = false;

    /**
     * @param events - where RollRook's `visibility` event arrives
     */
    constructor(events: Events) {
        this.events = events;
    }

    /** Follow RollRook's `visibility` event and the document's visibility, and keep `<html>` marked. */
    install(): void {
        if (this.is_installed || typeof document === "undefined") {
            return;
        }
        this.is_installed = true;
        this.events.on("visibility", (change: VisibilityChange) => {
            this.is_view_shown = change.is_shown;
            this.changed();
        });
        document.addEventListener("visibilitychange", () => this.changed());
        this.was_shown = this.is_shown();
        this.mark();
    }

    /**
     * @returns whether the view shows now
     */
    is_shown(): boolean {
        const is_document_visible = typeof document === "undefined" || document.visibilityState !== "hidden";
        return this.is_view_shown && is_document_visible;
    }

    /**
     * Hear the view start and stop showing.
     *
     * @param handler - called with whether it shows, each time that changes
     * @returns a function that stops listening
     */
    on_change(handler: (is_shown: boolean) => void): Unsubscribe {
        this.install();
        this.set_listeners.add(handler);
        return () => {
            this.set_listeners.delete(handler);
        };
    }

    /**
     * Run `tick` on every multiple of `interval_ms` of the wall clock while the
     * view shows (each minute on the minute, for a minute), holding it while
     * the view is hidden and running it at once when the view shows again, so
     * what it draws catches up. A view that never shows, as a background view,
     * keeps its own `setInterval` instead.
     *
     * @param interval_ms - the interval, in milliseconds
     * @param tick - what to run; a promise it returns that rejects is reported as uncaught
     * @returns a function that stops the timer
     */
    every(interval_ms: number, tick: () => void | Promise<void>): Unsubscribe {
        let timer: ReturnType<typeof setTimeout> | undefined = undefined;
        const run = (): void => {
            try {
                const result = tick();
                if (result instanceof Promise) {
                    result.catch((err: unknown) => VisibilityApi.report(err));
                }
            } catch (err: unknown) {
                VisibilityApi.report(err);
            }
        };
        const schedule = (): void => {
            clearTimeout(timer);
            timer = undefined;
            if (!this.is_shown()) {
                return;
            }
            timer = setTimeout(() => {
                run();
                schedule();
            }, interval_ms - (Date.now() % interval_ms));
        };
        const stop_following = this.on_change((is_shown: boolean) => {
            if (is_shown) {
                run();
            }
            schedule();
        });
        schedule();
        return () => {
            stop_following();
            clearTimeout(timer);
            timer = undefined;
        };
    }

    private changed(): void {
        this.mark();
        const is_shown = this.is_shown();
        if (is_shown === this.was_shown) {
            return;
        }
        this.was_shown = is_shown;
        for (const listener of [...this.set_listeners]) {
            try {
                listener(is_shown);
            } catch (err: unknown) {
                VisibilityApi.report(err);
            }
        }
    }

    private mark(): void {
        document.documentElement.toggleAttribute(VisibilityApi.HIDDEN_ATTRIBUTE, !this.is_shown());
    }

    private static report(err: unknown): void {
        queueMicrotask(() => {
            throw err;
        });
    }
}
