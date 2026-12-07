import { afterEach, describe, expect, it, vi } from "vitest";
import {
    assets,
    browser,
    calendar,
    Events,
    events,
    FailedError,
    files,
    models,
    ModelsApi,
    people,
    RollRookError,
    ui,
    Wire,
} from "../src/index.js";

function install_handler(reply: (message: { method: string; params: Record<string, unknown> }) => unknown): Array<unknown> {
    const list_messages: Array<unknown> = [];
    Reflect.set(globalThis, "webkit", {
        messageHandlers: {
            rollrook: {
                postMessage: async (message: { method: string; params: Record<string, unknown> }) => {
                    list_messages.push(message);
                    return reply(message);
                },
            },
        },
    });
    return list_messages;
}

afterEach(() => {
    Reflect.deleteProperty(globalThis, "webkit");
});

const MODEL_WIRE = {
    id: "whisper-base",
    kind: "speech-to-text",
    title: "Whisper Base",
    size: 148_836_563,
    memory: 300_000_000,
    speed: 30,
    accuracy: { zh: 0.87, en: 1, mixed: 0.81 },
    state: "downloading",
    progress: 0.4,
    error: null,
    isDefault: false,
};

const MODEL = {
    id: "whisper-base",
    kind: "speech-to-text",
    title: "Whisper Base",
    size: 148_836_563,
    memory: 300_000_000,
    speed: 30,
    accuracy: { zh: 0.87, en: 1, mixed: 0.81 },
    state: "downloading",
    progress: 0.4,
    error: undefined,
    is_default: false,
};

describe("files as bytes", () => {
    it("round-trips bytes through base64", () => {
        const bytes = new Uint8Array(70_000).map((_value: number, index: number) => (index * 7) % 256);
        expect(Wire.from_base64(Wire.to_base64(bytes))).toEqual(bytes);
    });

    it("maps read_bytes, write_bytes and stat", async () => {
        const list_messages = install_handler((message) => {
            switch (message.method) {
                case "files.readBytes":
                    return { base64: Wire.to_base64(new Uint8Array([1, 2, 3])), size: 10 };
                case "files.writeBytes":
                    return { size: 6 };
                default:
                    return { exists: true, isDirectory: false, size: 6, modifiedAt: "2026-12-06T10:00:00Z" };
            }
        });
        await expect(files.read_bytes("a.bin", { offset: 4, length: 3 })).resolves.toEqual({ bytes: new Uint8Array([1, 2, 3]), size: 10 });
        await expect(files.write_bytes("a.bin", new Uint8Array([255, 0]), { append: true })).resolves.toBe(6);
        await expect(files.stat("a.bin")).resolves.toEqual({ exists: true, is_directory: false, size: 6, modified_at: "2026-12-06T10:00:00Z" });
        expect(list_messages).toEqual([
            { method: "files.readBytes", params: { path: "a.bin", offset: 4, length: 3 } },
            { method: "files.writeBytes", params: { path: "a.bin", base64: "/wA=", append: true } },
            { method: "files.stat", params: { path: "a.bin" } },
        ]);
    });
});

describe("people, calendar, assets and ui", () => {
    it("maps people.add and calendar.events", async () => {
        const list_messages = install_handler((message) => {
            if (message.method === "people.add") {
                return { id: "p9" };
            }
            if (message.method === "calendar.openEvent") {
                return {};
            }
            return {
                events: [{
                    id: "e1",
                    title: "Sync",
                    start: "2026-12-06T10:00:00+08:00",
                    end: "2026-12-06T10:30:00+08:00",
                    isAllDay: false,
                    calendar: "Work",
                    calendarColor: "#3b78e7",
                    location: "",
                    notes: "https://meet.google.com/abc-defg-hij",
                    url: "",
                    organizer: "a@example.com",
                    attendees: [{ name: "A", address: "a@example.com", status: "accepted" }, { name: "B", address: "b@example.com", status: "someday" }],
                    isRecurring: true,
                }],
            };
        });
        await expect(people.add("Jordan", ["j@example.com"])).resolves.toBe("p9");
        const list_events = await calendar.events(new Date("2026-12-06T00:00:00Z"), "2026-12-07T00:00:00Z");
        expect(list_events[0]).toMatchObject({
            id: "e1",
            is_all_day: false,
            calendar_color: "#3b78e7",
            is_recurring: true,
            list_attendees: [{ name: "A", address: "a@example.com", status: "accepted" }, { name: "B", address: "b@example.com", status: "unknown" }],
        });
        await calendar.open_event("e1");
        expect(list_messages).toEqual([
            { method: "people.add", params: { name: "Jordan", addresses: ["j@example.com"] } },
            { method: "calendar.events", params: { start: "2026-12-06T00:00:00.000Z", end: "2026-12-07T00:00:00Z" } },
            { method: "calendar.openEvent", params: { id: "e1" } },
        ]);
    });

    it("names a person's photo and opens the models pane", async () => {
        const list_messages = install_handler(() => ({}));
        expect(assets.person("p 1")).toBe("rollrook-asset://person/p%201.png");
        await ui.open_settings("models");
        expect(list_messages).toEqual([{ method: "ui.openSettings", params: { pane: "models" } }]);
    });
});

describe("browser", () => {
    it("maps every call to the wire", async () => {
        const list_messages = install_handler((message) => {
            switch (message.method) {
                case "browser.status":
                    return { isInstalled: true, isRunning: true, isHidden: true };
                case "browser.pages":
                    return { pages: [{ pageId: "t1", url: "https://meet.google.com/", title: "Meet" }] };
                case "browser.open":
                    return { pageId: "t2" };
                case "browser.evaluate":
                    return { value: { ok: 1 } };
                case "browser.addScript":
                    return { scriptId: "s1" };
                case "browser.cookies":
                    return { cookies: [{ name: "SID", domain: ".google.com", isSession: false }] };
                case "browser.clearCookies":
                    return { count: 4 };
                default:
                    return {};
            }
        });
        await expect(browser.status("secretary")).resolves.toEqual({ is_installed: true, is_running: true, is_hidden: true });
        await browser.launch({ profile: "secretary", camera: "camera.png", is_hidden: true });
        await browser.set_camera("camera.png");
        await expect(browser.pages()).resolves.toEqual([{ page_id: "t1", url: "https://meet.google.com/", title: "Meet" }]);
        await expect(browser.open("about:blank", { is_background: true })).resolves.toBe("t2");
        await browser.navigate("t2", "https://meet.google.com/abc");
        await expect(browser.evaluate("t2", "1", { timeout: 5 })).resolves.toEqual({ ok: 1 });
        await expect(browser.add_script("t2", "void 0")).resolves.toBe("s1");
        await browser.add_binding("t2", "__emit", {
            record: {
                folder: "rec",
                map_files: { tiles: "dom.jsonl" },
                other_file: "events.jsonl",
                chunks: { list_types: ["pcm"], field: "pcm", key_field: "track", folder: "tracks", extension: "s16", format: "s16le" },
            },
            list_forward: ["tiles", "pcm"],
        });
        await browser.click("t2", 10, 20);
        await browser.insert_text("t2", "Secretary");
        await browser.screenshot("t2", "shots/1.jpg", { quality: 50 });
        await expect(browser.cookies({ list_domains: ["google.com"] })).resolves.toEqual([{ name: "SID", domain: ".google.com", is_session: false }]);
        await browser.delete_cookies([{ name: "SID", domain: ".google.com" }]);
        await expect(browser.clear_cookies(["zoom.us"], "secretary")).resolves.toBe(4);
        await browser.focus("t2");
        await browser.bring_forward();
        await browser.hide("secretary");
        await browser.close("t2");
        await browser.stop("secretary");
        expect(list_messages).toEqual([
            { method: "browser.status", params: { profile: "secretary" } },
            { method: "browser.launch", params: { profile: "secretary", camera: "camera.png", isHidden: true } },
            { method: "browser.setCamera", params: { camera: "camera.png" } },
            { method: "browser.pages", params: {} },
            { method: "browser.open", params: { url: "about:blank", isBackground: true } },
            { method: "browser.navigate", params: { pageId: "t2", url: "https://meet.google.com/abc" } },
            { method: "browser.evaluate", params: { pageId: "t2", expression: "1", timeout: 5 } },
            { method: "browser.addScript", params: { pageId: "t2", source: "void 0" } },
            {
                method: "browser.addBinding",
                params: {
                    pageId: "t2",
                    name: "__emit",
                    record: {
                        folder: "rec",
                        files: { tiles: "dom.jsonl" },
                        otherFile: "events.jsonl",
                        chunks: { types: ["pcm"], field: "pcm", keyField: "track", folder: "tracks", extension: "s16", format: "s16le" },
                    },
                    forward: ["tiles", "pcm"],
                },
            },
            { method: "browser.click", params: { pageId: "t2", x: 10, y: 20 } },
            { method: "browser.insertText", params: { pageId: "t2", text: "Secretary" } },
            { method: "browser.screenshot", params: { pageId: "t2", path: "shots/1.jpg", quality: 50 } },
            { method: "browser.cookies", params: { domains: ["google.com"] } },
            { method: "browser.deleteCookies", params: { cookies: [{ name: "SID", domain: ".google.com" }] } },
            { method: "browser.clearCookies", params: { profile: "secretary", domains: ["zoom.us"] } },
            { method: "browser.focus", params: { pageId: "t2" } },
            { method: "browser.bringForward", params: {} },
            { method: "browser.hide", params: { profile: "secretary" } },
            { method: "browser.close", params: { pageId: "t2" } },
            { method: "browser.stop", params: { profile: "secretary" } },
        ]);
    });

    it("maps the browser events", () => {
        const events = new Events();
        const handler = vi.fn();
        events.on("browser.state", handler);
        events.on("browser.page", handler);
        events.on("browser.console", handler);
        events.on("browser.binding", handler);
        events.dispatch("browser.state", { profile: "default", isRunning: true, isHidden: true });
        events.dispatch("browser.page", { profile: "default", pageId: "t1", kind: "changed", url: "https://a.example/", title: "A" });
        events.dispatch("browser.console", { pageId: "t1", level: "error", text: "boom" });
        events.dispatch("browser.binding", { pageId: "t1", name: "__emit", payload: { type: "tiles", list_tiles: [] } });
        expect(handler.mock.calls.map((call: unknown[]) => call[0])).toEqual([
            { profile: "default", is_running: true, is_hidden: true },
            { profile: "default", page_id: "t1", kind: "changed", url: "https://a.example/", title: "A" },
            { page_id: "t1", level: "error", text: "boom" },
            { page_id: "t1", name: "__emit", payload: { type: "tiles", list_tiles: [] } },
        ]);
    });
});

describe("models", () => {
    it("maps list, status, policy, download, delete and cancel", async () => {
        const list_messages = install_handler((message) => {
            switch (message.method) {
                case "models.list":
                    return { models: [MODEL_WIRE] };
                case "models.status":
                    return { model: MODEL_WIRE };
                case "models.policy":
                    return { isAllowed: false, reason: "lowPower", isLowPower: true, isOnBattery: true };
                case "models.download":
                    return { isStarted: true };
                case "models.delete":
                    return { isDeleted: false };
                default:
                    return {};
            }
        });
        await expect(models.list("speech-to-text")).resolves.toEqual([MODEL]);
        await expect(models.status("whisper-base")).resolves.toEqual(MODEL);
        await expect(models.policy()).resolves.toEqual({ is_allowed: false, reason: "lowPower", is_low_power: true, is_on_battery: true });
        await expect(models.download("whisper-base")).resolves.toBe(true);
        await models.cancel_download("whisper-base");
        await expect(models.delete("whisper-base")).resolves.toBe(false);
        await models.cancel("job-1");
        expect(list_messages).toEqual([
            { method: "models.list", params: { kind: "speech-to-text" } },
            { method: "models.status", params: { id: "whisper-base" } },
            { method: "models.policy", params: {} },
            { method: "models.download", params: { id: "whisper-base" } },
            { method: "models.cancelDownload", params: { id: "whisper-base" } },
            { method: "models.delete", params: { id: "whisper-base" } },
            { method: "models.cancel", params: { jobId: "job-1" } },
        ]);
    });

    it("maps transcribe and detect_speech", async () => {
        const list_messages = install_handler((message) => {
            if (message.method === "models.detectSpeech") {
                return { spans: [{ start: 0.39, end: 4.51 }] };
            }
            return {
                model: "whisper-base",
                results: [{
                    path: "clips/0001.wav",
                    language: "zh",
                    text: "你好",
                    logProbability: -0.3,
                    confidence: 0.8,
                    segments: [{ start: 0, end: 1.2, text: "你好" }],
                }],
            };
        });
        await expect(models.transcribe({
            list_paths: ["clips/0001.wav"],
            language: "zh",
            prompt: "以下是普通话的句子。",
            vad: false,
            script: "simplified",
            job_id: "job-2",
        })).resolves.toEqual({
            model: "whisper-base",
            list_results: [{
                path: "clips/0001.wav",
                language: "zh",
                text: "你好",
                log_probability: -0.3,
                confidence: 0.8,
                list_segments: [{ start: 0, end: 1.2, text: "你好" }],
            }],
        });
        await expect(models.detect_speech("track.wav", { min_speech_ms: 300 })).resolves.toEqual([{ start: 0.39, end: 4.51 }]);
        expect(list_messages).toEqual([
            {
                method: "models.transcribe",
                params: { paths: ["clips/0001.wav"], language: "zh", prompt: "以下是普通话的句子。", vad: false, script: "simplified", jobId: "job-2" },
            },
            { method: "models.detectSpeech", params: { path: "track.wav", minSpeechMs: 300 } },
        ]);
    });

    it("tells a paused run from other failures", async () => {
        install_handler(() => {
            throw new Error("failed: paused: RollRook runs no models in Low Power Mode");
        });
        const error: unknown = await models.transcribe({ list_paths: ["a.wav"] }).catch((err: unknown) => err);
        expect(error).toBeInstanceOf(FailedError);
        expect(ModelsApi.is_paused(error)).toBe(true);
        expect(error instanceof FailedError && error.is_cancelled).toBe(false);
        expect(ModelsApi.is_paused(new RollRookError("failed", "boom"))).toBe(false);
    });

    it("maps the models events", () => {
        const events = new Events();
        const handler = vi.fn();
        events.on("models.changed", handler);
        events.on("models.progress", handler);
        events.on("models.policy", handler);
        events.dispatch("models.changed", { models: [MODEL_WIRE] });
        events.dispatch("models.progress", { jobId: "j", done: 2, total: 5 });
        events.dispatch("models.policy", { isAllowed: true, reason: null, isLowPower: false, isOnBattery: false });
        expect(handler.mock.calls.map((call: unknown[]) => call[0])).toEqual([
            { list_models: [MODEL] },
            { job_id: "j", done: 2, total: 5 },
            { is_allowed: true, reason: undefined, is_low_power: false, is_on_battery: false },
        ]);
    });

    it("reads a language model's own fields", () => {
        expect(Wire.local_model({
            id: "hf:unsloth/Qwen3-0.6B-GGUF/Qwen3-0.6B-Q4_K_M.gguf",
            kind: "llm",
            title: "Qwen3 0.6B Q4_K_M",
            size: 396_705_472,
            memory: 2_700_000_000,
            speed: null,
            accuracy: null,
            state: "ready",
            progress: null,
            error: null,
            isDefault: true,
            repo: "unsloth/Qwen3-0.6B-GGUF",
            quantization: "Q4_K_M",
            contextLength: 40_960,
            supportsTools: true,
        })).toMatchObject({
            kind: "llm",
            repo: "unsloth/Qwen3-0.6B-GGUF",
            quantization: "Q4_K_M",
            context_length: 40_960,
            supports_tools: true,
        });
    });

    it("maps generate and streams its pieces of its own job alone", async () => {
        const list_messages = install_handler((message) => {
            events.dispatch("models.token", { jobId: "other", text: "nope", reasoning: false });
            events.dispatch("models.token", { jobId: "job-3", text: "Hm", reasoning: true });
            events.dispatch("models.token", { jobId: "job-3", text: "Hello", reasoning: false });
            events.dispatch("models.done", { jobId: "job-3", text: "Hello", finishReason: "stop" });
            return {
                model: "hf:a/b/c.gguf",
                text: "Hello",
                reasoning: "Hm",
                finishReason: "stop",
                usage: { promptTokens: 12, completionTokens: 2 },
            };
        });
        const list_tokens: unknown[] = [];
        const list_done: unknown[] = [];
        const off_done = events.on("models.done", (done) => list_done.push(done));
        await expect(models.generate({
            list_messages: [{ role: "system", content: "Be brief." }, { role: "user", content: "Hi" }],
            max_tokens: 64,
            temperature: 0.2,
            list_stops: ["\n\n"],
            json_schema: { type: "object" },
            job_id: "job-3",
        }, {
            on_token: (token) => list_tokens.push(token),
        })).resolves.toEqual({
            model: "hf:a/b/c.gguf",
            text: "Hello",
            reasoning: "Hm",
            finish_reason: "stop",
            usage: { prompt_tokens: 12, completion_tokens: 2 },
        });
        off_done();
        expect(list_tokens).toEqual([
            { job_id: "job-3", text: "Hm", is_reasoning: true },
            { job_id: "job-3", text: "Hello", is_reasoning: false },
        ]);
        expect(list_done).toEqual([{ job_id: "job-3", text: "Hello", finish_reason: "stop" }]);
        expect(list_messages).toEqual([{
            method: "models.generate",
            params: {
                messages: [{ role: "system", content: "Be brief." }, { role: "user", content: "Hi" }],
                maxTokens: 64,
                temperature: 0.2,
                stop: ["\n\n"],
                jsonSchema: { type: "object" },
                jobId: "job-3",
            },
        }]);
    });

    it("names a generation without a job and cancels it when its signal aborts", async () => {
        let finish_run: ((value: unknown) => void) | undefined = undefined;
        const list_messages = install_handler((message) => {
            if (message.method === "models.cancel") {
                finish_run?.(Promise.reject(new Error("failed: cancelled")));
                return {};
            }
            return new Promise((resolve) => {
                finish_run = resolve;
            });
        });
        const controller = new AbortController();
        const run = models.generate({ list_messages: [{ role: "user", content: "Hi" }] }, { signal: controller.signal });
        await vi.waitFor(() => expect(list_messages.length).toBe(1));
        controller.abort();
        const error: unknown = await run.catch((err: unknown) => err);
        expect(error instanceof FailedError && error.is_cancelled).toBe(true);
        const first = list_messages[0] as { params: { jobId: string } };
        expect(first.params.jobId).toMatch(/^job-[0-9a-f]{24}$/);
        expect(list_messages[1]).toEqual({ method: "models.cancel", params: { jobId: first.params.jobId } });
    });

    it("refuses a generation whose signal already aborted, calling nothing", async () => {
        const list_messages = install_handler(() => ({}));
        const controller = new AbortController();
        controller.abort(new Error("gone"));
        await expect(models.generate({ list_messages: [{ role: "user", content: "Hi" }] }, { signal: controller.signal })).rejects.toThrow("gone");
        expect(list_messages).toEqual([]);
    });
});
