import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
    assistant,
    audio,
    calendar,
    video,
    FailedError,
    InvalidParamsError,
    PermissionError,
    agents,
    context,
    events,
    files,
    people,
    raven,
    settings,
    storage,
    system,
    theme,
    ui,
    usage,
} from "../src/index.js";
import { MockHost } from "../src/mock/index.js";

const MANIFEST = {
    id: "test.mock",
    name: "Mock test",
    version: "1.2.3",
    views: [
        { id: "panel", slot: "dock", entry: "index.html" },
        { id: "pick", slot: "popover", entry: "pick.html", width: 300, height: 360 },
        { id: "prefs", slot: "settings", entry: "prefs.html", height: 280 },
    ],
    settings: [
        { key: "minutes", type: "number", title: "Minutes", default: 25 },
        { key: "cities", type: "json", title: "Cities", default: [{ name: "Shanghai" }] },
        { key: "mode", type: "enum", title: "Mode", options: [{ value: "a", title: "A" }] },
    ],
    permissions: ["raven"],
};

let host: MockHost | undefined;

beforeEach(() => {
    localStorage.clear();
    host = MockHost.install({
        manifest: MANIFEST,
        raven_delay_ms: 10,
        is_dark: false,
    });
});

afterEach(() => {
    host?.uninstall();
    vi.useRealTimers();
});

describe("MockHost", () => {
    it("sets the context and the theme variables", async () => {
        expect(context.current()?.plugin_id).toBe("test.mock");
        const current = await context.get();
        expect(current).toMatchObject({
            protocol: 1,
            plugin_version: "1.2.3",
            view_id: "panel",
            slot: "dock",
            theme: { is_dark: false, is_high_contrast: false },
        });
        expect(current.instance_id).toMatch(/^mock-/);
        const style = getComputedStyle(document.documentElement);
        expect(style.getPropertyValue("--rr-segment").trim()).toBe("rgb(158, 18, 18)");
    });

    it("keeps storage values in localStorage", async () => {
        await storage.set("streak", { days: 3 });
        await expect(storage.get("streak")).resolves.toEqual({ days: 3 });
        await expect(storage.keys()).resolves.toEqual(["streak"]);
        await storage.delete("streak");
        await expect(storage.get("streak")).resolves.toBeUndefined();
        await expect(storage.set("k".repeat(201), 1)).rejects.toBeInstanceOf(InvalidParamsError);
    });

    it("keeps files and lists folders", async () => {
        await files.write("notes/a.md", "hello");
        await files.write("notes/deep/b.md", "x");
        await files.write("top.txt", "é");
        await expect(files.read("notes/a.md")).resolves.toBe("hello");
        await expect(files.list("")).resolves.toEqual([
            { name: "notes", is_directory: true, size: 0 },
            { name: "top.txt", is_directory: false, size: 2 },
        ]);
        await expect(files.list("notes")).resolves.toEqual([
            { name: "a.md", is_directory: false, size: 5 },
            { name: "deep", is_directory: true, size: 0 },
        ]);
        await files.delete("notes");
        await expect(files.list("")).resolves.toHaveLength(1);
        await expect(files.list("missing")).rejects.toBeInstanceOf(FailedError);
    });

    it("refuses paths out of the data folder", async () => {
        await expect(files.read("../escape")).rejects.toBeInstanceOf(InvalidParamsError);
        await expect(files.write("/etc/hosts", "x")).rejects.toBeInstanceOf(InvalidParamsError);
    });

    it("answers Raven after a delay with raven.turn events", async () => {
        const list_turns: Array<{ is_running: boolean }> = [];
        const unsubscribe = events.on("raven.turn", (turn) => list_turns.push(turn));
        const conversation_id = await raven.ask("Hello there");
        expect((await raven.answer(conversation_id)).is_running).toBe(true);
        const answer = await raven.wait(conversation_id);
        unsubscribe();
        expect(answer.is_running).toBe(false);
        expect(answer.answer).toContain("Hello there");
        expect(list_turns.length).toBeGreaterThan(2);
        expect(list_turns.at(-1)?.is_running).toBe(false);
        await expect(raven.answer("someone-else")).rejects.toBeInstanceOf(InvalidParamsError);
    });

    it("refuses methods the manifest does not grant", async () => {
        await expect(agents.list()).rejects.toBeInstanceOf(PermissionError);
        await expect(usage.list()).rejects.toBeInstanceOf(PermissionError);
        await expect(audio.list()).rejects.toBeInstanceOf(PermissionError);
        await expect(video.toggle_picture(1, 2)).rejects.toBeInstanceOf(PermissionError);
    });

    it("keeps settings with the manifest's defaults and tells the page of changes", async () => {
        await expect(settings.get()).resolves.toEqual({ minutes: 25, cities: [{ name: "Shanghai" }], mode: "a" });
        const handler = vi.fn();
        const unsubscribe = events.on("settings.changed", handler);
        await settings.set("minutes", 50);
        unsubscribe();
        expect(handler).toHaveBeenCalledWith({ minutes: 50, cities: [{ name: "Shanghai" }], mode: "a" });
        await expect(settings.set("unknown", 1)).rejects.toBeInstanceOf(InvalidParamsError);
    });

    it("opens a popover view as an overlay and closes it", async () => {
        await ui.popover("pick");
        const popover = document.querySelector("rollrook-mock-popover");
        const frame = popover?.shadowRoot?.querySelector("iframe");
        expect(frame?.getAttribute("src")).toContain("pick.html?rr-view=pick");
        await ui.close_popover();
        await expect(ui.popover("panel")).rejects.toBeInstanceOf(InvalidParamsError);
        await ui.width(180);
        expect(host?.width).toBe(180);
    });

    it("refuses people without people.read and lists them with it", async () => {
        await expect(people.list()).rejects.toBeInstanceOf(PermissionError);
        host?.uninstall();
        host = MockHost.install({ list_permissions: ["people.read"] });
        const list_people = await people.list();
        expect(list_people.map((person) => person.name)).toEqual(["Alex Chen", "Mei Lin", "Priya Nair", "Tom Okafor"]);
        expect(list_people[1]?.list_addresses).toEqual(["mei@example.org", "mei.lin@example.com"]);
        expect(list_people.every((person) => person.id.startsWith("mock-person-"))).toBe(true);
    });

    it("returns sample agents and usage when granted", async () => {
        host?.uninstall();
        host = MockHost.install({ list_permissions: ["agents.read"] });
        await expect(agents.list()).resolves.toHaveLength(3);
        const snapshot = await usage.list();
        expect(snapshot.list_accounts.map((account) => account.harness)).toEqual(["claude", "codex", "agy"]);
        expect(snapshot.is_refreshing).toBe(false);
        const handler = vi.fn();
        const unsubscribe = events.on("usage.changed", handler);
        await usage.refresh();
        expect(handler).toHaveBeenCalledWith(expect.objectContaining({ is_refreshing: true }));
        unsubscribe();
    });

    it("mixes sample tracks and sends their levels", async () => {
        host?.uninstall();
        host = MockHost.install({ list_permissions: ["audio"] });
        const list_tracks = await audio.list();
        expect(list_tracks).toHaveLength(3);
        const first = list_tracks[0];
        if (first === undefined) {
            throw new Error("no sample track");
        }
        const tracks_handler = vi.fn();
        const unsubscribe_tracks = events.on("audio.tracks", tracks_handler);
        await audio.update(first.target, { volume: 5, is_muted: true });
        unsubscribe_tracks();
        expect(tracks_handler.mock.calls[0]?.[0].list_tracks[0].settings).toMatchObject({ volume: 2, is_muted: true });
        const levels = await new Promise<number>((resolve) => {
            const unsubscribe = events.on("audio.levels", (change) => {
                unsubscribe();
                resolve(change.list_levels.length);
            });
            void audio.meters(true);
        });
        await audio.meters(false);
        expect(levels).toBe(3);
    });

    it("opens the settings view as a sheet and searches cities", async () => {
        await ui.open_settings("plugin");
        const sheet = [...document.querySelectorAll("rollrook-mock-popover")].at(-1);
        expect(sheet?.shadowRoot?.querySelector("iframe")?.src).toContain("rr-view=prefs");
        expect(sheet?.shadowRoot?.querySelector<HTMLElement>(".panel")?.style.height).toBe("280px");
        await expect(ui.height(200)).rejects.toBeInstanceOf(InvalidParamsError);
        const list_cities = await system.search_cities("lon");
        expect(list_cities[0]).toEqual({ name: "London", time_zone_id: "Europe/London" });
        expect(list_cities.length).toBeLessThanOrEqual(8);
    });

    it("switches theme and tells the page", async () => {
        const handler = vi.fn();
        const stop = theme.follow();
        const unsubscribe = events.on("theme", handler);
        host?.toggle_theme();
        expect(handler).toHaveBeenCalledWith(expect.objectContaining({ is_dark: true }));
        expect(document.documentElement.getAttribute("data-rr-scheme")).toBe("dark");
        expect(context.current()?.theme.is_dark).toBe(true);
        unsubscribe();
        stop();
    });

    it("shows toasts and badges in its toolbar", async () => {
        await ui.toast("Saved");
        await ui.badge("3");
        const toolbar = document.querySelector("rollrook-mock-host");
        expect(toolbar?.shadowRoot?.textContent).toContain("Saved");
        expect(toolbar?.shadowRoot?.querySelector(".badge")?.textContent).toBe("3");
        await ui.badge("");
        expect(toolbar?.shadowRoot?.querySelector(".badge")?.classList.contains("dot")).toBe(true);
        await ui.badge(undefined);
        expect(toolbar?.shadowRoot?.querySelector<HTMLElement>(".badge")?.hidden).toBe(true);
    });

    it("keeps published calendar items and sends opens and moves", async () => {
        await calendar.publish([{ id: "a", title: "Pay rent", due: "2026-12-05", is_all_day: true }]);
        expect(host?.calendar_items()).toEqual([{ id: "a", title: "Pay rent", due: "2026-12-05", isAllDay: true }]);
        const list_events: unknown[] = [];
        const stop_open = events.on("calendar.open", (open) => list_events.push(open));
        const stop_move = events.on("calendar.move", (move) => list_events.push(move));
        host?.open_calendar_item("a");
        host?.move_calendar_item({ id: "a", start: undefined, end: undefined, due: "2026-12-06" });
        stop_open();
        stop_move();
        expect(list_events).toEqual([{ id: "a" }, { id: "a", start: undefined, end: undefined, due: "2026-12-06" }]);
    });

    it("is the current host until it is uninstalled", () => {
        expect(MockHost.current()).toBe(host);
        host?.uninstall();
        expect(MockHost.current()).toBeUndefined();
        host = MockHost.install({ manifest: MANIFEST, is_dark: false });
        expect(MockHost.current()).toBe(host);
    });

    it("keeps what a sidebar page says it shows and refuses it elsewhere", async () => {
        await expect(ui.context("Deck")).rejects.toThrow(InvalidParamsError);
        host?.uninstall();
        host = MockHost.install({
            manifest: { ...MANIFEST, views: [...MANIFEST.views, { id: "page", slot: "sidebar", entry: "page.html" }] },
            view_id: "page",
            is_dark: false,
        });
        await ui.context("Quarterly review", "Slide 2 of 9.");
        expect(host?.page_context_shown).toEqual({ title: "Quarterly review", detail: "Slide 2 of 9." });
        await expect(ui.context("x".repeat(81))).rejects.toThrow(InvalidParamsError);
        await ui.context(undefined);
        expect(host?.page_context_shown).toBeUndefined();
        await expect(ui.export_pdf({ file_name: "Deck", width: 10, height: 540 })).rejects.toThrow(InvalidParamsError);
    });

    it("opens a view at the state a tool's result offered", () => {
        const list_opens: unknown[] = [];
        const stop = events.on("view.open", (open) => list_opens.push(open));
        host?.open_view_at("panel", { deck_id: "d1" });
        host?.open_view_at(undefined, "s2");
        stop();
        expect(list_opens).toEqual([{ state: { deck_id: "d1" } }, { state: "s2" }]);
        expect(() => host?.open_view_at("missing", null)).toThrow(/no dock or sidebar view/);
    });

    it("answers assistant tools in the background view", async () => {
        host?.uninstall();
        host = MockHost.install({
            manifest: {
                ...MANIFEST,
                views: [...MANIFEST.views, { id: "worker", slot: "background", entry: "background.html" }],
            },
            view_id: "worker",
            is_dark: false,
        });
        expect((await context.get()).slot).toBe("background");
        const unsubscribe = assistant.tool("add_task", { run: (input) => ({ added: input["title"] ?? null }) });
        await expect(host?.call_tool("add_task", { title: "Call mum" })).resolves.toEqual({ added: "Call mum" });
        unsubscribe();
    });

    it("passes a tool the request's context, without a group the plugin may not see", async () => {
        host?.uninstall();
        host = MockHost.install({
            manifest: {
                ...MANIFEST,
                views: [...MANIFEST.views, { id: "worker", slot: "background", entry: "background.html" }],
            },
            view_id: "worker",
            is_dark: false,
        });
        const unsubscribe = assistant.tool("where", { run: (_input, tool_context) => ({
            conversation_id: tool_context.conversation_id,
            group: tool_context.group?.name ?? null,
        }) });
        await expect(host?.call_tool("where", {})).resolves.toEqual({ conversation_id: null, group: null });
        await expect(host?.call_tool("where", {}, "run", { conversation_id: "c-1", group: { id: "g1", name: "Writing" } }))
            .resolves.toEqual({ conversation_id: "c-1", group: null });
        unsubscribe();
    });

    it("does not replace RollRook's own bridge", () => {
        expect(MockHost.install()).toBeUndefined();
    });
});
