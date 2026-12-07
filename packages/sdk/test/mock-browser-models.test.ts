import { afterEach, describe, expect, it, vi } from "vitest";
import { browser, calendar, events, files, models, PermissionError, people } from "../src/index.js";
import { MockHost } from "../src/mock/index.js";

const MANIFEST = {
    id: "test.meetings",
    name: "Meetings test",
    version: "1.0.0",
    views: [{ id: "page", slot: "sidebar", entry: "index.html" }],
    permissions: ["browser", "models:speech-to-text", "calendar.read", "people.write"],
};

let host: MockHost | undefined;

function install(list_permissions?: string[]): void {
    localStorage.clear();
    host = MockHost.install({
        manifest: list_permissions === undefined ? MANIFEST : { ...MANIFEST, permissions: list_permissions },
        show_toolbar: false,
    });
}

afterEach(() => {
    host?.uninstall();
    host = undefined;
    vi.useRealTimers();
});

describe("MockHost files as bytes", () => {
    it("keeps bytes, appends and reads them back in pieces", async () => {
        install();
        await files.write_bytes("rec/a.s16", new Uint8Array([1, 2, 3]));
        await expect(files.write_bytes("rec/a.s16", new Uint8Array([4, 5]), { append: true })).resolves.toBe(5);
        await expect(files.read_bytes("rec/a.s16", { offset: 1, length: 3 })).resolves.toEqual({ bytes: new Uint8Array([2, 3, 4]), size: 5 });
        await expect(files.stat("rec/a.s16")).resolves.toMatchObject({ exists: true, is_directory: false, size: 5 });
        await expect(files.stat("rec")).resolves.toMatchObject({ exists: true, is_directory: true });
        await expect(files.stat("nothing")).resolves.toEqual({ exists: false, is_directory: false, size: 0, modified_at: undefined });
        await files.write("note.txt", "héllo");
        await expect(files.read_bytes("note.txt")).resolves.toEqual({ bytes: new TextEncoder().encode("héllo"), size: 6 });
        expect((await files.list("rec"))[0]).toMatchObject({ name: "a.s16", size: 5 });
    });
});

describe("MockHost people, calendar", () => {
    it("adds people and lists sample events in a span", async () => {
        install();
        const id = await people.add("Jordan Price", ["jordan@example.net"]);
        expect(id).not.toBe("");
        const now = new Date();
        const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const end = new Date(start.getTime() + 4 * 86_400_000);
        const list_events = await calendar.events(start, end);
        expect(list_events.map((event) => event.title)).toEqual(["Launch review", "Design sync", "Offsite"]);
        expect(list_events[0]?.url).toContain("meet.google.com");
    });

    it("refuses what the manifest does not grant", async () => {
        install([]);
        await expect(people.add("A", [])).rejects.toBeInstanceOf(PermissionError);
        await expect(calendar.events(new Date(), new Date())).rejects.toBeInstanceOf(PermissionError);
        await expect(browser.status()).rejects.toBeInstanceOf(PermissionError);
        await expect(models.list()).rejects.toBeInstanceOf(PermissionError);
        await expect(models.transcribe({ list_paths: ["a.wav"] })).rejects.toBeInstanceOf(PermissionError);
    });
});

describe("MockHost browser", () => {
    it("launches, opens pages, and keeps cookies by name", async () => {
        install();
        const list_events: string[] = [];
        const off_state = events.on("browser.state", (change) => list_events.push(`state:${change.is_running}${change.is_hidden ? ":hidden" : ""}`));
        const off_page = events.on("browser.page", (change) => list_events.push(`page:${change.kind}`));
        await expect(browser.status()).resolves.toEqual({ is_installed: true, is_running: false, is_hidden: false });
        await expect(browser.open("https://meet.google.com/")).rejects.toThrow(/not running/);
        await expect(browser.hide()).rejects.toThrow(/not running/);
        await browser.launch({ camera: "camera.png", is_hidden: true });
        await expect(browser.status()).resolves.toEqual({ is_installed: true, is_running: true, is_hidden: true });
        await browser.bring_forward();
        await browser.hide();
        const page_id = await browser.open("https://meet.google.com/abc-defg-hij", { is_background: true });
        await expect(browser.evaluate(page_id, "document.title")).resolves.toBeNull();
        await expect(browser.pages()).resolves.toHaveLength(1);
        await expect(browser.cookies({ list_domains: ["zoom.us"] })).resolves.toHaveLength(2);
        await browser.delete_cookies([{ name: "SID", domain: ".google.com" }]);
        await expect(browser.clear_cookies(["google.com"])).resolves.toBe(2);
        await expect(browser.cookies({ list_domains: ["google.com"] })).resolves.toEqual([]);
        await browser.stop();
        expect(list_events).toEqual(["state:true:hidden", "state:true", "state:true:hidden", "page:opened", "page:closed", "state:false"]);
        await expect(browser.evaluate(page_id, "1")).rejects.toThrow(/no page/);
        off_state();
        off_page();
    });
});

describe("MockHost models", () => {
    it("lists, downloads with progress and transcribes", async () => {
        vi.useFakeTimers();
        install();
        const list_models = await models.list("speech-to-text");
        expect(list_models.map((model) => [model.id, model.state, model.is_default])).toEqual([
            ["whisper-large-v3-turbo-q5_0", "ready", true],
            ["whisper-base", "absent", false],
        ]);
        const list_progress: Array<number | undefined> = [];
        const off_changed = events.on("models.changed", (change) => {
            list_progress.push(change.list_models.find((model) => model.id === "whisper-base")?.progress);
        });
        await expect(models.download("whisper-base")).resolves.toBe(true);
        await vi.runAllTimersAsync();
        await expect(models.status("whisper-base")).resolves.toMatchObject({ state: "ready", progress: undefined });
        expect(list_progress[0]).toBe(0);
        expect(list_progress.at(-1)).toBeUndefined();
        off_changed();

        const list_steps: number[] = [];
        const off_progress = events.on("models.progress", (progress) => list_steps.push(progress.done));
        const transcription = models.transcribe({ list_paths: ["a.wav", "b.wav"], job_id: "j1" });
        await vi.runAllTimersAsync();
        const result = await transcription;
        expect(result.model).toBe("whisper-large-v3-turbo-q5_0");
        expect(result.list_results.map((item) => item.path)).toEqual(["a.wav", "b.wav"]);
        expect(result.list_results[0]?.list_segments.length).toBeGreaterThan(0);
        expect(list_steps).toEqual([1, 2]);
        off_progress();
        await expect(models.policy()).resolves.toMatchObject({ is_allowed: true });
        await expect(models.delete("whisper-base")).resolves.toBe(true);
    });

    it("keeps language models behind their own permission", async () => {
        install();
        expect((await models.list()).map((model) => model.kind)).toEqual(["speech-to-text", "speech-to-text"]);
        await expect(models.generate({ list_messages: [{ role: "user", content: "Hi" }] })).rejects.toBeInstanceOf(PermissionError);
    });

    it("streams a generation word by word and stops it when cancelled", async () => {
        vi.useFakeTimers();
        install([...MANIFEST.permissions, "models:llm"]);
        const list_language = await models.list("llm");
        expect(list_language.map((model) => [model.quantization, model.context_length, model.supports_tools, model.is_default])).toEqual([
            ["UD-IQ3_XXS", 40_960, true, true],
        ]);
        let streamed = "";
        const generation = models.generate(
            { list_messages: [{ role: "user", content: "Hi" }], job_id: "g1" },
            { on_token: (token) => { streamed += token.text; } },
        );
        await vi.runAllTimersAsync();
        const result = await generation;
        expect(result.text).toBe(streamed);
        expect(result.finish_reason).toBe("stop");

        const controller = new AbortController();
        const stopped = models.generate({ list_messages: [{ role: "user", content: "Hi" }] }, { signal: controller.signal }).catch((err: unknown) => err);
        await vi.advanceTimersByTimeAsync(50);
        controller.abort();
        await vi.runAllTimersAsync();
        await expect(stopped).resolves.toMatchObject({ is_cancelled: true });
    });
});
