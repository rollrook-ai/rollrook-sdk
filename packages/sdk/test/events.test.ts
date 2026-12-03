import { describe, expect, it, vi } from "vitest";
import { Events } from "../src/index.js";

const THEME_PAYLOAD = {
    isDark: true,
    isHighContrast: false,
    colors: {
        background: "#000",
        surface: "#111",
        sidebar: "#0a0a0a",
        text: "#fff",
        secondaryText: "#ccc",
        tertiaryText: "#999",
        separator: "#333",
        accent: "#fff",
        onAccent: "#000",
        caution: "#f00",
        segment: "#fc0",
    },
};

describe("Events", () => {
    it("delivers what RollRook sends through window.__rollrookEvent", () => {
        const events = new Events();
        const handler = vi.fn();
        events.on("visibility", handler);
        const receiver: unknown = Reflect.get(globalThis, "__rollrookEvent");
        expect(typeof receiver).toBe("function");
        if (typeof receiver === "function") {
            receiver("visibility", { isShown: false });
        }
        expect(handler).toHaveBeenCalledWith({ is_shown: false });
    });

    it("maps payloads to snake_case", () => {
        const events = new Events();
        const handler = vi.fn();
        events.on("theme", handler);
        events.dispatch("theme", THEME_PAYLOAD);
        expect(handler.mock.calls[0]?.[0]).toMatchObject({
            is_dark: true,
            is_high_contrast: false,
            colors: { secondary_text: "#ccc", on_accent: "#000", segment: "#fc0" },
        });
    });

    it("stops delivering after unsubscribe", () => {
        const events = new Events();
        const handler = vi.fn();
        const unsubscribe = events.on("raven.turn", handler);
        events.dispatch("raven.turn", { conversationId: "c1", isRunning: true, answer: null });
        unsubscribe();
        events.dispatch("raven.turn", { conversationId: "c1", isRunning: false, answer: "done" });
        expect(handler).toHaveBeenCalledTimes(1);
        expect(handler).toHaveBeenCalledWith({ conversation_id: "c1", is_running: true, answer: "" });
    });

    it("routes each event only to its own handlers and ignores unknown ones", () => {
        const events = new Events();
        const theme_handler = vi.fn();
        const visibility_handler = vi.fn();
        events.on("theme", theme_handler);
        events.on("visibility", visibility_handler);
        events.dispatch("visibility", { isShown: true });
        events.dispatch("future.event", { anything: 1 });
        expect(theme_handler).not.toHaveBeenCalled();
        expect(visibility_handler).toHaveBeenCalledTimes(1);
    });
});
