import { describe, expect, it, vi } from "vitest";
import { events } from "../src/index.js";

describe("loading the SDK", () => {
    it("installs window.__rollrookEvent before any handler subscribes", () => {
        const receiver: unknown = Reflect.get(globalThis, "__rollrookEvent");
        expect(typeof receiver).toBe("function");
        const message_handler = vi.fn();
        const settings_handler = vi.fn();
        events.on("message", message_handler);
        events.on("settings.changed", settings_handler);
        if (typeof receiver === "function") {
            receiver("message", { fromViewId: "clock", fromInstanceId: "i2", message: { n: 1 } });
            receiver("settings.changed", { values: { cities: [] } });
        }
        expect(message_handler).toHaveBeenCalledWith({ from_view_id: "clock", from_instance_id: "i2", message: { n: 1 } });
        expect(settings_handler).toHaveBeenCalledWith({ cities: [] });
    });
});
