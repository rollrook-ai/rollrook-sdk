import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
    InvalidParamsError,
    PermissionError,
    agents,
    context,
    events,
    files,
    raven,
    storage,
    theme,
    ui,
    usage,
} from "../src/index.js";
import { MockHost } from "../src/mock/index.js";

const MANIFEST = {
    id: "test.mock",
    name: "Mock test",
    version: "1.2.3",
    main: "index.html",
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
        expect(current).toMatchObject({ protocol: 1, plugin_version: "1.2.3", theme: { is_dark: false } });
        const style = getComputedStyle(document.documentElement);
        expect(style.getPropertyValue("--rr-background").trim()).toBe("#f5f5f7");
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
    });

    it("returns sample agents and usage when granted", async () => {
        host?.uninstall();
        host = MockHost.install({ list_permissions: ["agents.read"] });
        await expect(agents.list()).resolves.toHaveLength(3);
        const list_accounts = await usage.list();
        expect(list_accounts.map((account) => account.harness)).toEqual(["claude-code", "codex", "antigravity"]);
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
        await ui.badge(undefined);
        expect(toolbar?.shadowRoot?.querySelector<HTMLElement>(".badge")?.hidden).toBe(true);
    });

    it("does not replace RollRook's own bridge", () => {
        expect(MockHost.install()).toBeUndefined();
    });
});
