import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Events, VisibilityApi } from "../src/index.js";

const MINUTE_MS = 60_000;

function set_document_hidden(is_hidden: boolean): void {
    Object.defineProperty(document, "visibilityState", {
        configurable: true,
        get: () => (is_hidden ? "hidden" : "visible"),
    });
    document.dispatchEvent(new Event("visibilitychange"));
}

describe("VisibilityApi", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date(2026, 11, 8, 9, 41, 30));
        set_document_hidden(false);
        document.documentElement.removeAttribute(VisibilityApi.HIDDEN_ATTRIBUTE);
    });

    afterEach(() => {
        vi.useRealTimers();
        set_document_hidden(false);
    });

    it("marks <html> while RollRook hides the view or the document is hidden", () => {
        const events = new Events();
        const visibility = new VisibilityApi(events);
        visibility.install();
        const root = document.documentElement;
        expect(visibility.is_shown()).toBe(true);
        expect(root.hasAttribute("data-rr-hidden")).toBe(false);
        events.dispatch("visibility", { isShown: false });
        expect(visibility.is_shown()).toBe(false);
        expect(root.hasAttribute("data-rr-hidden")).toBe(true);
        events.dispatch("visibility", { isShown: true });
        expect(root.hasAttribute("data-rr-hidden")).toBe(false);
        set_document_hidden(true);
        expect(visibility.is_shown()).toBe(false);
        expect(root.hasAttribute("data-rr-hidden")).toBe(true);
    });

    it("tells listeners only when showing changes", () => {
        const events = new Events();
        const visibility = new VisibilityApi(events);
        const handler = vi.fn();
        const stop = visibility.on_change(handler);
        events.dispatch("visibility", { isShown: false });
        set_document_hidden(true);
        events.dispatch("visibility", { isShown: true });
        set_document_hidden(false);
        stop();
        events.dispatch("visibility", { isShown: false });
        expect(handler.mock.calls).toEqual([[false], [true]]);
    });

    it("ticks on the wall clock's minutes while shown and holds while hidden", () => {
        const events = new Events();
        const visibility = new VisibilityApi(events);
        const tick = vi.fn();
        const stop = visibility.every(MINUTE_MS, tick);
        vi.advanceTimersByTime(29_999);
        expect(tick).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(tick).toHaveBeenCalledTimes(1);
        events.dispatch("visibility", { isShown: false });
        vi.advanceTimersByTime(10 * MINUTE_MS);
        expect(tick).toHaveBeenCalledTimes(1);
        expect(vi.getTimerCount()).toBe(0);
        events.dispatch("visibility", { isShown: true });
        expect(tick).toHaveBeenCalledTimes(2);
        vi.advanceTimersByTime(MINUTE_MS);
        expect(tick).toHaveBeenCalledTimes(3);
        stop();
        vi.advanceTimersByTime(10 * MINUTE_MS);
        expect(tick).toHaveBeenCalledTimes(3);
        expect(vi.getTimerCount()).toBe(0);
    });

    it("starts no timer while the document is hidden", () => {
        set_document_hidden(true);
        const visibility = new VisibilityApi(new Events());
        const tick = vi.fn();
        visibility.every(MINUTE_MS, tick);
        vi.advanceTimersByTime(5 * MINUTE_MS);
        expect(tick).not.toHaveBeenCalled();
        set_document_hidden(false);
        expect(tick).toHaveBeenCalledTimes(1);
    });
});
