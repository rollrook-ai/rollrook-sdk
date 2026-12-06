import type { JsonObject, JsonValue } from "../types.js";

/** A model the mock keeps, in wire form but for its moving parts. */
interface MockModelEntry {
    model: JsonObject;
    state: string;
    progress: number | undefined;
}

/**
 * The mock host's stand-in for RollRook's local models: two Whisper models,
 * the turbo one downloaded and the default. A download asks nothing, moves
 * in steps with `models.changed` events and ends ready; a transcription
 * answers with canned segments after a short wait, with `models.progress`
 * per file. Runs are always allowed.
 */
export class MockModels {
    /** The kinds the mock knows. */
    static readonly LIST_KINDS = ["speech-to-text"];

    /** How many steps a download takes, and the time between two. */
    static readonly DOWNLOAD_STEPS = 10;

    static readonly DOWNLOAD_STEP_MS = 300;

    /** The canned reading of every file. */
    static readonly LIST_SAMPLE_SEGMENTS: readonly JsonObject[] = [
        { start: 0, end: 2.4, text: "Thanks everyone for joining." },
        { start: 2.6, end: 5.1, text: "Let's go over the launch plan." },
    ];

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
    ];

    private readonly list_entries: MockModelEntry[] = MockModels.LIST_SAMPLE_MODELS.map(
        (model: JsonObject, index: number) => ({
            model,
            state: index === 0 ? "ready" : "absent",
            progress: undefined,
        }),
    );

    private readonly default_id = "whisper-large-v3-turbo-q5_0";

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
            isDefault: entry.model["id"] === this.default_id,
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
        const entry = requested === "default"
            ? this.list_entries.find((candidate: MockModelEntry) => candidate.model["id"] === this.default_id && candidate.state === "ready")
                ?? this.list_entries.find((candidate: MockModelEntry) => candidate.state === "ready")
            : this.entry({ id: requested });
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
