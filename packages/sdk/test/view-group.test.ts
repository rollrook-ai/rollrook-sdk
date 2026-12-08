import { afterEach, describe, expect, it } from "vitest";
import { Events, FailedError, Wire, context, events } from "../src/index.js";
import type { ViewGroup, ViewGroupChange } from "../src/index.js";
import { MockHost } from "../src/mock/index.js";

const THEME_PAYLOAD = {
    isDark: false,
    isHighContrast: false,
    colors: {
        background: "#fff",
        surface: "#eee",
        sidebar: "#f5f5f5",
        text: "#000",
        secondaryText: "#333",
        tertiaryText: "#666",
        separator: "#ccc",
        accent: "#000",
        onAccent: "#fff",
        caution: "#f00",
        segment: "#fc0",
    },
};

const CONTEXT_PAYLOAD = {
    protocol: 1,
    pluginId: "test.group",
    pluginVersion: "1.0.0",
    appVersion: "0.8.0",
    viewId: "panel",
    slot: "sidebar",
    instanceId: "panel@tab-7",
    theme: THEME_PAYLOAD,
};

const MANIFEST = {
    id: "test.group",
    name: "Group test",
    version: "1.0.0",
    views: [{ id: "panel", slot: "sidebar", entry: "index.html" }],
};

let host: MockHost | undefined;

function install(group?: ViewGroup | null): MockHost {
    localStorage.clear();
    const installed = MockHost.install({
        manifest: MANIFEST,
        show_toolbar: false,
        group,
    });
    if (installed === undefined) {
        throw new Error("the mock host did not install");
    }
    host = installed;
    return installed;
}

afterEach(() => {
    host?.uninstall();
    host = undefined;
});

describe("the context's group", () => {
    it("is null when an older RollRook sends none", () => {
        expect(Wire.context(CONTEXT_PAYLOAD).group).toBeNull();
    });

    it("is null outside a window group", () => {
        expect(Wire.context({ ...CONTEXT_PAYLOAD, group: null }).group).toBeNull();
    });

    it("names the window group a tab shows in", () => {
        const parsed = Wire.context({ ...CONTEXT_PAYLOAD, group: { id: "g1", name: "Writing" } });
        expect(parsed.group).toEqual({ id: "g1", name: "Writing" });
    });

    it("rejects a malformed group", () => {
        expect(() => Wire.context({ ...CONTEXT_PAYLOAD, group: { id: 3, name: "Writing" } })).toThrow(FailedError);
        expect(() => Wire.context({ ...CONTEXT_PAYLOAD, group: "g1" })).toThrow(FailedError);
    });
});

describe("the view.group event", () => {
    it("delivers the group the tab is in now", () => {
        const receiver = new Events();
        const list_changes: ViewGroupChange[] = [];
        receiver.on("view.group", (change: ViewGroupChange) => list_changes.push(change));
        receiver.dispatch("view.group", { group: { id: "g2", name: "Reading" } });
        expect(list_changes).toEqual([{ group: { id: "g2", name: "Reading" } }]);
    });
});

describe("the view.group event's null group", () => {
    it("delivers null when a dock view's stage shows no group", () => {
        const receiver = new Events();
        const list_changes: ViewGroupChange[] = [];
        receiver.on("view.group", (change: ViewGroupChange) => list_changes.push(change));
        receiver.dispatch("view.group", { group: null });
        expect(list_changes).toEqual([{ group: null }]);
    });
});

describe("MockHost groups", () => {
    it("puts the view outside any group by default", async () => {
        install();
        expect(context.current()?.group).toBeNull();
        expect((await context.get()).group).toBeNull();
        const raw: unknown = Reflect.get(globalThis, "__rollrook");
        expect(Wire.is_record(raw) && Array.isArray(raw["features"]) && raw["features"].includes("view.group")).toBe(true);
    });

    it("starts in the group it is given", async () => {
        install({ id: "g1", name: "Writing" });
        expect(context.current()?.group).toEqual({ id: "g1", name: "Writing" });
        expect((await context.get()).group).toEqual({ id: "g1", name: "Writing" });
    });

    it("moves the tab to another group and tells the page", async () => {
        const installed = install({ id: "g1", name: "Writing" });
        const list_changes: ViewGroupChange[] = [];
        const unsubscribe = events.on("view.group", (change: ViewGroupChange) => list_changes.push(change));
        installed.move_to_group({ id: "g2", name: "Reading" });
        unsubscribe();
        expect(list_changes).toEqual([{ group: { id: "g2", name: "Reading" } }]);
        expect(context.current()?.group).toEqual({ id: "g2", name: "Reading" });
        expect((await context.get()).group).toEqual({ id: "g2", name: "Reading" });
    });
});
