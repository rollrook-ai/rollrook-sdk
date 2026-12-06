import { Bridge } from "./bridge.js";
import { FailedError } from "./errors.js";
import type { LocalModel, ModelKind, ModelPolicy, SpeechSpan, Transcription, TranscriptionRequest } from "./types.js";
import { Wire } from "./wire.js";

/**
 * The models RollRook keeps on the Mac, shared by every plugin, each of a
 * kind: `speech-to-text` now. A plugin needs `models:<kind>` for each kind it
 * uses, and sees only those. The user downloads, deletes and picks defaults
 * in Settings › Models (`ui.open_settings("models")`). In Low Power Mode, and
 * on battery when the user chose so, runs are refused with a `FailedError`
 * whose `is_paused` is true. Changes arrive as `models.changed`, a run's
 * progress as `models.progress`, the policy's changes as `models.policy`.
 */
export class ModelsApi {
    /** The id that names the user's default model of a kind. */
    static readonly DEFAULT_MODEL = "default";

    /**
     * @param kind - only models of this kind
     * @returns the models of the kinds granted
     */
    async list(kind?: ModelKind): Promise<LocalModel[]> {
        return Wire.local_models(await Bridge.call("models.list", kind === undefined ? {} : { kind })).list_models;
    }

    /**
     * @param id - a model's id
     * @returns the model
     */
    async status(id: string): Promise<LocalModel> {
        const record = Wire.record(await Bridge.call("models.status", { id }), "models.status reply");
        return Wire.local_model(record["model"]);
    }

    /**
     * @param kind - the kind to ask about
     * @returns whether models may run now, and why not
     */
    async policy(kind?: ModelKind): Promise<ModelPolicy> {
        return Wire.model_policy(await Bridge.call("models.policy", kind === undefined ? {} : { kind }));
    }

    /**
     * Download a model, after RollRook asks the user.
     *
     * @param id - the model's id
     * @returns whether it started; false when the user declined or it is there already
     */
    async download(id: string): Promise<boolean> {
        const record = Wire.record(await Bridge.call("models.download", { id }), "models.download reply");
        return record["isStarted"] === true;
    }

    /**
     * @param id - the model whose download to stop
     */
    async cancel_download(id: string): Promise<void> {
        await Bridge.call("models.cancelDownload", { id });
    }

    /**
     * Delete a model, after RollRook asks the user.
     *
     * @param id - the model's id
     * @returns whether it was deleted
     */
    async delete(id: string): Promise<boolean> {
        const record = Wire.record(await Bridge.call("models.delete", { id }), "models.delete reply");
        return record["isDeleted"] === true;
    }

    /**
     * Read speech files with one speech-to-text model, loaded once for all.
     *
     * @param request - the files (16 kHz mono 16-bit WAV in the data folder) and how to read them
     * @returns the model used and each file's text, language and timed segments
     * @throws FailedError, `is_paused` when models may not run now, `is_cancelled` when stopped
     */
    async transcribe(request: TranscriptionRequest): Promise<Transcription> {
        return Wire.transcription(await Bridge.call("models.transcribe", Wire.transcription_request_to_wire(request)));
    }

    /**
     * Find where speech is in a file, with the speech-to-text kind's voice activity model.
     *
     * @param path - a 16 kHz mono 16-bit WAV in the data folder
     * @param options - the shortest speech kept (200 ms) and the shortest silence that splits it (250 ms)
     * @returns the stretches of speech, in seconds
     */
    async detect_speech(path: string, options: { min_speech_ms?: number; min_silence_ms?: number } = {}): Promise<SpeechSpan[]> {
        const params: Record<string, string | number> = { path };
        if (options.min_speech_ms !== undefined) {
            params["minSpeechMs"] = options.min_speech_ms;
        }
        if (options.min_silence_ms !== undefined) {
            params["minSilenceMs"] = options.min_silence_ms;
        }
        const record = Wire.record(await Bridge.call("models.detectSpeech", params), "models.detectSpeech reply");
        return Wire.array(record, "spans", "models.detectSpeech reply").map((span: unknown) => Wire.speech_span(span));
    }

    /**
     * Stop a run; it fails with a `FailedError` whose `is_cancelled` is true.
     *
     * @param job_id - the run's `job_id`
     */
    async cancel(job_id: string): Promise<void> {
        await Bridge.call("models.cancel", { jobId: job_id });
    }

    /**
     * Whether an error is RollRook refusing to run a model for now.
     *
     * @param error - what a run threw
     * @returns true for a paused run, whose message can be shown as it is
     */
    static is_paused(error: unknown): error is FailedError {
        return error instanceof FailedError && error.is_paused;
    }
}
