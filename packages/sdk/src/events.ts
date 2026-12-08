import type { EventMap, EventName } from "./types.js";
import { Wire } from "./wire.js";

/** A function that removes the handler it was returned for. */
export type Unsubscribe = () => void;

/**
 * The events RollRook delivers by calling `window.__rollrookEvent(name, payload)`.
 * The SDK installs the receiver as it loads, since RollRook sends events only
 * after the page has loaded.
 */
export class Events {
    /** The global function RollRook calls to deliver an event. */
    static readonly RECEIVER_NAME = "__rollrookEvent";

    private static readonly map_parsers: { [K in EventName]: (raw: unknown) => EventMap[K] } = {
        "theme": (raw: unknown) => Wire.theme(raw),
        "visibility": (raw: unknown) => Wire.visibility(raw),
        "settings.changed": (raw: unknown) => Wire.setting_values(raw),
        "message": (raw: unknown) => Wire.plugin_message(raw),
        "raven.turn": (raw: unknown) => Wire.raven_turn(raw),
        "usage.changed": (raw: unknown) => Wire.usage_snapshot(raw),
        "audio.tracks": (raw: unknown) => Wire.audio_tracks(raw),
        "audio.levels": (raw: unknown) => Wire.audio_levels(raw),
        "audio.activity": (raw: unknown) => Wire.audio_activity(raw),
        "stage.focus": (raw: unknown) => Wire.stage_focus(raw),
        "calendar.open": (raw: unknown) => Wire.calendar_open(raw),
        "calendar.move": (raw: unknown) => Wire.calendar_move(raw),
        "view.open": (raw: unknown) => Wire.view_open(raw),
        "view.group": (raw: unknown) => Wire.view_group_change(raw),
        "groups.changed": (raw: unknown) => Wire.groups_change(raw),
        "ticker.open": (raw: unknown) => Wire.ticker_open(raw),
        "browser.state": (raw: unknown) => Wire.browser_state(raw),
        "browser.page": (raw: unknown) => Wire.browser_page_change(raw),
        "browser.console": (raw: unknown) => Wire.browser_console(raw),
        "browser.binding": (raw: unknown) => Wire.browser_binding(raw),
        "models.changed": (raw: unknown) => Wire.local_models(raw),
        "models.progress": (raw: unknown) => Wire.model_progress(raw),
        "models.policy": (raw: unknown) => Wire.model_policy(raw),
        "models.token": (raw: unknown) => Wire.model_token(raw),
        "models.done": (raw: unknown) => Wire.model_done(raw),
    };

    private readonly map_listeners = new Map<string, Set<(raw: unknown) => void>>();

    private readonly receiver = (name: unknown, payload: unknown): void => {
        if (typeof name === "string") {
            this.dispatch(name, payload);
        }
    };

    /**
     * Subscribe to an event.
     *
     * @param name - the event's name
     * @param handler - called with each delivery's payload
     * @returns a function that unsubscribes the handler
     */
    on<K extends EventName>(name: K, handler: (payload: EventMap[K]) => void): Unsubscribe {
        this.install();
        const parse = Events.map_parsers[name];
        const listener = (raw: unknown): void => handler(parse(raw));
        let set_listeners = this.map_listeners.get(name);
        if (set_listeners === undefined) {
            set_listeners = new Set();
            this.map_listeners.set(name, set_listeners);
        }
        set_listeners.add(listener);
        return () => {
            this.map_listeners.get(name)?.delete(listener);
        };
    }

    /**
     * Deliver an event to its handlers, as RollRook does through
     * `window.__rollrookEvent`. Events the SDK does not know are ignored. A
     * handler that throws does not stop the others; its error is reported as
     * uncaught.
     *
     * @param name - the event's name
     * @param payload - the payload in wire form
     */
    dispatch(name: string, payload: unknown): void {
        const set_listeners = this.map_listeners.get(name);
        if (set_listeners === undefined) {
            return;
        }
        for (const listener of [...set_listeners]) {
            try {
                listener(payload);
            } catch (err: unknown) {
                queueMicrotask(() => {
                    throw err;
                });
            }
        }
    }

    /** Define `window.__rollrookEvent` so RollRook's deliveries reach this object. */
    install(): void {
        if (Reflect.get(globalThis, Events.RECEIVER_NAME) !== this.receiver) {
            Reflect.set(globalThis, Events.RECEIVER_NAME, this.receiver);
        }
    }
}
