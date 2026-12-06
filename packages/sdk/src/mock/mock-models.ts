import type { JsonObject, JsonValue } from "../types.js";

/** A model the mock keeps, in wire form but for its moving parts. */
interface MockModelEntry {
    model: JsonObject;
    state: string;
    progress: number | undefined;
}

/**
 * The mock host's stand-in for RollRook's local models: two Whisper models,
 * the turbo one downloaded and the default, and a small language model,
 * downloaded and the default of its kind. A download asks nothing, moves in
 * steps with `models.changed` events and ends ready; a transcription answers
 * with canned segments after a short wait, with `models.progress` per file; a
 * generation streams a canned answer word by word as `models.token`, then
 * `models.done`. Runs are always allowed.
 */
export class MockModels {
    /** The kinds the mock knows. */
    static readonly LIST_KINDS = ["speech-to-text", "llm"];

    /** The canned answer of every generation, streamed a word at a time. */
    static readonly SAMPLE_ANSWER = "This is the mock host's answer, streamed a word at a time.";

    /** The time between two words of a generation. */
    static readonly TOKEN_STEP_MS = 40;

    /** The prompt tokens the mock counts for each message. */
    static readonly TOKENS_PER_MESSAGE = 8;

    /** The job a generation run without a job id goes by. */
    static readonly UNNAMED_JOB_ID = "mock-job";

    /** How many steps a download takes, and the time between two. */
    static readonly DOWNLOAD_STEPS = 10;

    static readonly DOWNLOAD_STEP_MS = 300;

    /** The canned reading of every file. */
    static readonly LIST_SAMPLE_SEGMENTS: readonly JsonObject[] = [
        { start: 0, end: 2.4, text: "Thanks everyone for joining." },
        { start: 2.6, end: 5.1, text: "Let's go over the launch plan." },
    ];

    /** The default of each kind, each downloaded. */
    static readonly SET_DEFAULT_IDS: ReadonlySet<string> = new Set([
        "whisper-large-v3-turbo-q5_0",
        "hf:unsloth/Qwen3-0.6B-GGUF/Qwen3-0.6B-UD-IQ3_XXS.gguf",
    ]);

    /** The sample models, in wire form, without their state. */
    static readonly LIST_SAMPLE_MODELS: readonly JsonObject[] = [
        {
            id: "whisper-large-v3-turbo-q5_0",
            kind: "speech-to-text",
            title: "Whisper Large v3 Turbo",
            size: 574_926_293,
            memory: 920_000_000,
            speed: 16,
            accuracy: { zh: 0.988, en: 1, mixed: 0.921 },
        },
        {
            id: "whisper-base",
            kind: "speech-to-text",
            title: "Whisper Base",
            size: 148_836_563,
            memory: 300_000_000,
            speed: 30,
            accuracy: { zh: 0.87, en: 1, mixed: 0.81 },
        },
        {
            id: "hf:unsloth/Qwen3-0.6B-GGUF/Qwen3-0.6B-UD-IQ3_XXS.gguf",
            kind: "llm",
            title: "Qwen3 0.6B UD-IQ3_XXS",
            size: 282_088_128,
            memory: 2_578_576_832,
            speed: null,
            accuracy: null,
            repo: "unsloth/Qwen3-0.6B-GGUF",
            quantization: "UD-IQ3_XXS",
            contextLength: 40_960,
            supportsTools: true,
        },
    ];

    private readonly list_entries: MockModelEntry[] = MockModels.LIST_SAMPLE_MODELS.map(
        (model: JsonObject) => ({
            model,
            state: MockModels.SET_DEFAULT_IDS.has(String(model["id"])) ? "ready" : "absent",
            progress: undefined,
        }),
    );

    private readonly set_cancelled_jobs = new Set<string>();

    /**
     * @param emit - delivers an event to the page, as RollRook does
     * @param later - runs an action after a delay, cancelled when the mock is removed
     * @param may_use - whether the plugin was granted a kind
     */
    constructor(
        private readonly emit: (name: string, payload: JsonValue) => void,
        private readonly later: (action: () => void, delay_ms: number) => void,
        private readonly may_use: (kind: string) => boolean,
    ) {}

    /**
     * Answer one `models.*` call.
     *
     * @param method - the method
     * @param params - its parameters
     * @returns the result, in wire form
     */
    async handle(method: string, params: Record<string, unknown>): Promise<JsonValue> {
        switch (method) {
            case "models.list":
                return { models: this.models(params["kind"]) };
            case "models.status":
                return { model: this.wire(this.entry(params)) };
            case "models.policy":
                return { isAllowed: true, reason: null, isLowPower: false, isOnBattery: false };
            case "models.download":
                return this.download(params);
            case "models.cancelDownload":
                return this.cancel_download(params);
            case "models.delete":
                return this.delete(params);
            case "models.transcribe":
                return this.transcribe(params);
            case "models.generate":
                return this.generate(params);
            case "models.detectSpeech":
                MockModels.string_param(params, "path");
                return { spans: [{ start: 0.2, end: 2.4 }, { start: 2.6, end: 5.1 }] };
            case "models.cancel":
                this.set_cancelled_jobs.add(MockModels.string_param(params, "jobId"));
                return {};
            default:
                throw new Error(`unknown: no method ${method}`);
        }
    }

    /**
     * The kind a call works on, for the permission check: the model it names, else its `kind`, else speech-to-text.
     *
     * @param method - the method
     * @param params - its parameters
     * @returns the kind, or undefined for a call that spans every kind granted
     */
    kind_of(method: string, params: Record<string, unknown>): string | undefined {
        if (method === "models.transcribe" || method === "models.detectSpeech") {
            return "speech-to-text";
        }
        if (method === "models.generate") {
            return "llm";
        }
        const id = params["id"];
        if (typeof id === "string") {
            const found = this.list_entries.find((entry: MockModelEntry) => entry.model["id"] === id);
            return found === undefined ? undefined : String(found.model["kind"]);
        }
        return typeof params["kind"] === "string" ? params["kind"] : undefined;
    }

    private models(kind: unknown): JsonValue[] {
        return this.list_entries
            .filter((entry: MockModelEntry) => this.may_use(String(entry.model["kind"])))
            .filter((entry: MockModelEntry) => kind === undefined || entry.model["kind"] === kind)
            .map((entry: MockModelEntry) => this.wire(entry));
    }

    private wire(entry: MockModelEntry): JsonObject {
        return {
            ...entry.model,
            state: entry.state,
            progress: entry.progress ?? null,
            error: null,
            isDefault: MockModels.SET_DEFAULT_IDS.has(String(entry.model["id"])),
        };
    }

    private entry(params: Record<string, unknown>): MockModelEntry {
        const id = MockModels.string_param(params, "id");
        const found = this.list_entries.find((entry: MockModelEntry) => entry.model["id"] === id);
        if (found === undefined) {
            throw new Error(`invalid: no model ${id}`);
        }
        return found;
    }

    private download(params: Record<string, unknown>): JsonValue {
        const entry = this.entry(params);
        if (entry.state === "ready" || entry.state === "downloading") {
            return { isStarted: false };
        }
        entry.state = "downloading";
        entry.progress = 0;
        this.publish();
        this.step_download(entry, 1);
        return { isStarted: true };
    }

    private step_download(entry: MockModelEntry, step: number): void {
        this.later(() => {
            if (entry.state !== "downloading") {
                return;
            }
            if (step >= MockModels.DOWNLOAD_STEPS) {
                entry.state = "ready";
                entry.progress = undefined;
            } else {
                entry.progress = step / MockModels.DOWNLOAD_STEPS;
                this.step_download(entry, step + 1);
            }
            this.publish();
        }, MockModels.DOWNLOAD_STEP_MS);
    }

    private cancel_download(params: Record<string, unknown>): JsonValue {
        const entry = this.entry(params);
        if (entry.state === "downloading") {
            entry.state = "absent";
            entry.progress = undefined;
            this.publish();
        }
        return {};
    }

    private delete(params: Record<string, unknown>): JsonValue {
        const entry = this.entry(params);
        if (entry.state !== "ready") {
            return { isDeleted: false };
        }
        entry.state = "absent";
        this.publish();
        return { isDeleted: true };
    }

    private async transcribe(params: Record<string, unknown>): Promise<JsonValue> {
        const paths = params["paths"];
        if (!Array.isArray(paths) || !paths.every((path: unknown) => typeof path === "string") || paths.length === 0) {
            throw new Error("invalid: paths must be a non-empty array of strings");
        }
        const requested = typeof params["model"] === "string" ? params["model"] : "default";
        const entry = this.chosen(requested, "speech-to-text");
        if (entry === undefined || entry.state !== "ready") {
            throw new Error("failed: no model: no speech-to-text model is downloaded");
        }
        const job_id = typeof params["jobId"] === "string" ? params["jobId"] : undefined;
        const list_results: JsonValue[] = [];
        for (const [index, path] of paths.entries()) {
            await new Promise<void>((resolve: () => void) => {
                this.later(resolve, MockModels.DOWNLOAD_STEP_MS);
            });
            if (job_id !== undefined && this.set_cancelled_jobs.delete(job_id)) {
                throw new Error("failed: cancelled");
            }
            list_results.push({
                path: String(path),
                language: params["language"] === undefined || params["language"] === "auto" ? "en" : String(params["language"]),
                text: MockModels.LIST_SAMPLE_SEGMENTS.map((segment: JsonObject) => String(segment["text"])).join(" "),
                logProbability: -0.2,
                confidence: 0.9,
                segments: [...MockModels.LIST_SAMPLE_SEGMENTS],
            });
            if (job_id !== undefined) {
                this.emit("models.progress", { jobId: job_id, done: index + 1, total: paths.length });
            }
        }
        return { model: String(entry.model["id"]), results: list_results };
    }

    /** The model a run asks for, or the kind's default, else any of the kind that is ready. */
    private chosen(requested: string, kind: string): MockModelEntry | undefined {
        if (requested !== "default") {
            return this.entry({ id: requested });
        }
        const list_of_kind = this.list_entries.filter((candidate: MockModelEntry) => candidate.model["kind"] === kind);
        return list_of_kind.find((candidate: MockModelEntry) => MockModels.SET_DEFAULT_IDS.has(String(candidate.model["id"])) && candidate.state === "ready")
            ?? list_of_kind.find((candidate: MockModelEntry) => candidate.state === "ready");
    }

    private async generate(params: Record<string, unknown>): Promise<JsonValue> {
        const messages = params["messages"];
        if (!Array.isArray(messages) || messages.length === 0) {
            throw new Error("invalid: models.generate takes messages");
        }
        if (params["jsonSchema"] !== undefined && params["grammar"] !== undefined) {
            throw new Error("invalid: give jsonSchema or grammar, not both");
        }
        const requested = typeof params["model"] === "string" ? params["model"] : "default";
        const entry = this.chosen(requested, "llm");
        if (entry === undefined || entry.state !== "ready") {
            throw new Error("failed: no model: no language model is downloaded");
        }
        const job_id = typeof params["jobId"] === "string" ? params["jobId"] : MockModels.UNNAMED_JOB_ID;
        const list_words = MockModels.SAMPLE_ANSWER.split(" ");
        let text = "";
        for (const [index, word] of list_words.entries()) {
            await new Promise<void>((resolve: () => void) => {
                this.later(resolve, MockModels.TOKEN_STEP_MS);
            });
            if (this.set_cancelled_jobs.delete(job_id)) {
                throw new Error("failed: cancelled");
            }
            const piece = index === 0 ? word : " " + word;
            text += piece;
            this.emit("models.token", { jobId: job_id, text: piece, reasoning: false });
        }
        this.emit("models.done", { jobId: job_id, text, finishReason: "stop" });
        return {
            model: String(entry.model["id"]),
            text,
            reasoning: "",
            finishReason: "stop",
            usage: { promptTokens: messages.length * MockModels.TOKENS_PER_MESSAGE, completionTokens: list_words.length },
        };
    }

    private publish(): void {
        this.emit("models.changed", { models: this.models(undefined) });
    }

    private static string_param(params: Record<string, unknown>, name: string): string {
        const value = params[name];
        if (typeof value !== "string") {
            throw new Error(`invalid: ${name} must be a string`);
        }
        return value;
    }
}
