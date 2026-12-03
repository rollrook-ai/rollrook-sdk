import { afterEach, describe, expect, it, vi } from "vitest";
import { CalendarApi, Events, InvalidParamsError } from "../src/index.js";

function install_handler(): Array<unknown> {
    const list_messages: Array<unknown> = [];
    Reflect.set(globalThis, "webkit", {
        messageHandlers: {
            rollrook: {
                postMessage: async (message: unknown) => {
                    list_messages.push(message);
                    return {};
                },
            },
        },
    });
    return list_messages;
}

afterEach(() => {
    Reflect.deleteProperty(globalThis, "webkit");
});

describe("CalendarApi", () => {
    it("publishes items in wire form, unset fields left out", async () => {
        const list_messages = install_handler();
        await new CalendarApi().publish([
            { id: "a", title: "Write the report", start: "2026-12-04T09:00:00+08:00", end: "2026-12-04T11:00:00+08:00", color: "#3b82f6" },
            { id: "b", title: "Pay rent", due: "2026-12-05", is_all_day: true, is_done: false },
        ]);
        expect(list_messages).toEqual([{
            method: "calendar.publish",
            params: {
                items: [
                    { id: "a", title: "Write the report", start: "2026-12-04T09:00:00+08:00", end: "2026-12-04T11:00:00+08:00", color: "#3b82f6" },
                    { id: "b", title: "Pay rent", due: "2026-12-05", isAllDay: true, isDone: false },
                ],
            },
        }]);
    });

    it("refuses items it cannot place and duplicate ids", async () => {
        install_handler();
        const calendar = new CalendarApi();
        await expect(calendar.publish([{ id: "a", title: "No time", start: "2026-12-04" }])).rejects.toBeInstanceOf(InvalidParamsError);
        await expect(calendar.publish([
            { id: "a", title: "One", due: "2026-12-04" },
            { id: "a", title: "Two", due: "2026-12-05" },
        ])).rejects.toBeInstanceOf(InvalidParamsError);
        await expect(calendar.publish([{ id: "a", title: "Blue", due: "2026-12-04", color: "blue" }])).rejects.toBeInstanceOf(InvalidParamsError);
        await expect(calendar.publish([{ id: "a", title: "Half", end: "2026-12-04", due: "2026-12-04" }])).rejects.toBeInstanceOf(InvalidParamsError);
        const list_many = Array.from({ length: 2001 }, (_, index) => ({ id: `i${index}`, title: "x", due: "2026-12-04" }));
        await expect(calendar.publish(list_many)).rejects.toBeInstanceOf(InvalidParamsError);
    });

    it("delivers calendar.open and calendar.move", () => {
        const events = new Events();
        const on_open = vi.fn();
        const on_move = vi.fn();
        events.on("calendar.open", on_open);
        events.on("calendar.move", on_move);
        events.dispatch("calendar.open", { id: "a" });
        events.dispatch("calendar.move", { id: "a", start: "2026-12-04T10:00:00+08:00", end: "2026-12-04T12:00:00+08:00" });
        expect(on_open).toHaveBeenCalledWith({ id: "a" });
        expect(on_move).toHaveBeenCalledWith({
            id: "a",
            start: "2026-12-04T10:00:00+08:00",
            end: "2026-12-04T12:00:00+08:00",
            due: undefined,
        });
    });
});
