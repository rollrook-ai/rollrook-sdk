import { Bridge } from "./bridge.js";
import { InvalidParamsError } from "./errors.js";
import type { CalendarEvent, CalendarItem } from "./types.js";
import { Wire } from "./wire.js";

/**
 * The calendars on the Mac (`calendar.read`: `events`, `open_event`), and
 * the plugin's items in RollRook's calendar. The manifest declares
 * `contributes.calendar`; each publish replaces every item the plugin showed
 * before. A click on an item arrives as `calendar.open` in the plugin's first
 * dock view (else its first sidebar view, else its background view), which
 * RollRook shows first; a drag arrives as `calendar.move` in the background
 * view (else every loaded view), after which the plugin updates its own data
 * and publishes again.
 */
export class CalendarApi {
    /** The most items RollRook takes from one plugin. */
    static readonly ITEM_LIMIT = 2000;

    /** The longest an item's id may be. */
    static readonly ID_MAX_LENGTH = 200;

    /** An item's color: `#rrggbb`. */
    static readonly COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

    /**
     * Replace the plugin's calendar items.
     *
     * @param list_items - every item to show, times in ISO 8601
     * @throws InvalidParamsError when there are more than 2000 items, two share an id, or one has a bad id, a color not `#rrggbb`, or neither a start and an end nor a due
     */
    async publish(list_items: readonly CalendarItem[]): Promise<void> {
        if (list_items.length > CalendarApi.ITEM_LIMIT) {
            throw new InvalidParamsError(`at most ${CalendarApi.ITEM_LIMIT} calendar items`, "calendar.publish");
        }
        const set_ids = new Set<string>();
        for (const item of list_items) {
            if (item.id === "" || item.id.length > CalendarApi.ID_MAX_LENGTH) {
                throw new InvalidParamsError(`a calendar item's id is 1 to ${CalendarApi.ID_MAX_LENGTH} characters`, "calendar.publish");
            }
            if (item.color !== undefined && !CalendarApi.COLOR_PATTERN.test(item.color)) {
                throw new InvalidParamsError(`the calendar item ${item.id}'s color is not #rrggbb`, "calendar.publish");
            }
            if (set_ids.has(item.id)) {
                throw new InvalidParamsError(`two calendar items have the id ${item.id}`, "calendar.publish");
            }
            set_ids.add(item.id);
            if (!CalendarApi.is_placed(item)) {
                throw new InvalidParamsError(`the calendar item ${item.id} needs a start and an end, or a due`, "calendar.publish");
            }
        }
        await Bridge.call("calendar.publish", {
            items: list_items.map((item: CalendarItem) => Wire.calendar_item_to_wire(item)),
        });
    }

    /**
     * The events of every calendar on the Mac that overlap a span, by start.
     * Needs `calendar.read`.
     *
     * @param start - the span's start, a date or ISO 8601
     * @param end - the span's end, at most 366 days after its start
     * @returns the events, at most 2000
     */
    async events(start: Date | string, end: Date | string): Promise<CalendarEvent[]> {
        const record = Wire.record(await Bridge.call("calendar.events", {
            start: CalendarApi.iso(start),
            end: CalendarApi.iso(end),
        }), "calendar.events reply");
        return Wire.array(record, "events", "calendar.events reply").map((event: unknown) => Wire.calendar_event(event));
    }

    /**
     * Show RollRook's calendar page at an event, opened. Needs `calendar.read`.
     *
     * @param id - the event's id, from `events`
     */
    async open_event(id: string): Promise<void> {
        await Bridge.call("calendar.openEvent", { id });
    }

    private static iso(time: Date | string): string {
        return time instanceof Date ? time.toISOString() : time;
    }

    /**
     * Whether an item has the times RollRook needs to place it.
     *
     * @param item - a calendar item
     * @returns true for a start and an end (a block), or a due (a deadline)
     */
    static is_placed(item: CalendarItem): boolean {
        if ((item.start === undefined) !== (item.end === undefined)) {
            return false;
        }
        return item.start !== undefined || item.due !== undefined;
    }
}
