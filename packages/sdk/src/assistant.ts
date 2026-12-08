import { FailedError, InvalidParamsError, RollRookError, UnknownMethodError } from "./errors.js";
import type { Unsubscribe } from "./events.js";
import type { JsonObject, JsonValue, ToolContext, ToolOpen, ToolPhase, ToolPreview, ToolResult, ToolUndo } from "./types.js";
import { Wire } from "./wire.js";

/**
 * A tool's run: does what the tool says and tells the assistant what came of
 * it. `context` says where the request came from.
 */
export type ToolRun = (input: JsonObject, context: ToolContext) => ToolResult | Promise<ToolResult>;

/** A tool's preview: says in one line what the run would do, without doing it. */
export type ToolPreviewer = (input: JsonObject, context: ToolContext) => ToolPreview | Promise<ToolPreview>;

/**
 * How a tool answers: one function taking the phase, or a run and, for a tool
 * the manifest declares with `confirm: true`, a preview.
 */
export type ToolHandler =
    | ((input: JsonObject, phase: ToolPhase, context: ToolContext) => ToolResult | ToolPreview | Promise<ToolResult | ToolPreview>)
    | { run: ToolRun; preview?: ToolPreviewer };

/**
 * The plugin's tools for RollRook's assistant. The manifest declares each
 * under `contributes.raven.tools` with its name, description, input schema
 * and whether it needs the user's approval; the background view answers
 * them. RollRook calls `window.__rollrookTool(name, input, phase, context)`
 * there and awaits the JSON it resolves with: for a tool declared with `confirm: true`
 * first a `preview` (`{ summary }`, shown on a card), then a `run` once the
 * user approves; for the others a `run` alone. A run's result may carry a
 * `summary`, the line the conversation shows for the change, and
 * `undo: { tool, input }`, which RollRook offers as Undo, and `open:
 * { view?, state? }`, which it offers as Open: the view shows and hears
 * `view.open` with the state. RollRook names the
 * tools to the assistant with a prefix (`tasks_add_task`); the page answers
 * them by their own names. `context` (`{ conversationId, group }`) says
 * which conversation and which window group the request came from; an older
 * RollRook passes none, which reads as both null.
 */
export class AssistantApi {
    /** The global function RollRook calls to run a tool. */
    static readonly RECEIVER_NAME = "__rollrookTool";

    /** A tool's name, as the manifest takes it: snake_case words, a letter first. */
    static readonly NAME_PATTERN = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;

    /** The most JSON a result's `open.state` may take, as RollRook takes it. */
    static readonly OPEN_STATE_MAX_BYTES = 4096;

    /** The longest a tool's name may be. */
    static readonly NAME_MAX_LENGTH = 32;

    private readonly map_handlers = new Map<string, ToolHandler>();

    private readonly receiver = async (name: unknown, input: unknown, phase: unknown, context?: unknown): Promise<JsonObject> => {
        try {
            return await this.call(name, input, phase, context);
        } catch (err: unknown) {
            throw AssistantApi.rejection(err);
        }
    };

    /**
     * Answer a tool the manifest declares.
     *
     * @param name - the tool's name, snake_case, as in `contributes.raven.tools`
     * @param handler - the tool's run, and its preview when it asks for approval
     * @returns a function that stops answering the tool
     * @throws InvalidParamsError when the name is not snake_case
     */
    tool(name: string, handler: ToolHandler): Unsubscribe {
        if (!AssistantApi.NAME_PATTERN.test(name) || name.length > AssistantApi.NAME_MAX_LENGTH) {
            throw new InvalidParamsError(`${name} is not a tool name: snake_case, at most ${AssistantApi.NAME_MAX_LENGTH} characters`);
        }
        this.install();
        this.map_handlers.set(name, handler);
        return () => {
            if (this.map_handlers.get(name) === handler) {
                this.map_handlers.delete(name);
            }
        };
    }

    /**
     * Call a tool as RollRook does; `window.__rollrookTool` is this method.
     *
     * @param name - the tool's name
     * @param input - its input, a JSON object (or its JSON text)
     * @param phase - `preview` or `run`; `run` when not given
     * @param context - where the request came from, in wire form (`{ conversationId, group }`); both null when not given
     * @returns the preview's `{ summary }` or the run's result
     * @throws UnknownMethodError for a tool the page does not answer, InvalidParamsError for bad input or a missing preview, FailedError for a result that is not a JSON object or a malformed context
     */
    async call(name: unknown, input: unknown, phase: unknown = "run", context?: unknown): Promise<JsonObject> {
        if (typeof name !== "string") {
            throw new InvalidParamsError("the tool's name is not a string");
        }
        const handler = this.map_handlers.get(name);
        if (handler === undefined) {
            throw new UnknownMethodError(`no tool ${name} in this page`);
        }
        if (phase !== "preview" && phase !== "run") {
            throw new InvalidParamsError(`${String(phase)} is not a phase: preview or run`);
        }
        const record = AssistantApi.input_record(input);
        const tool_context = Wire.tool_context(context);
        let result: unknown;
        if (typeof handler === "function") {
            result = await handler(record, phase, tool_context);
        } else if (phase === "run") {
            result = await handler.run(record, tool_context);
        } else if (handler.preview === undefined) {
            throw new InvalidParamsError(`the tool ${name} has no preview`);
        } else {
            result = await handler.preview(record, tool_context);
        }
        return phase === "preview" ? AssistantApi.preview_result(name, result) : AssistantApi.run_result(name, result);
    }

    /**
     * @returns the names of the tools this page answers
     */
    list_tools(): string[] {
        return [...this.map_handlers.keys()].sort();
    }

    /** Define `window.__rollrookTool` so RollRook's calls reach this object. */
    install(): void {
        if (Reflect.get(globalThis, AssistantApi.RECEIVER_NAME) !== this.receiver) {
            Reflect.set(globalThis, AssistantApi.RECEIVER_NAME, this.receiver);
        }
    }

    private static input_record(input: unknown): JsonObject {
        let value: unknown = input ?? {};
        if (typeof value === "string") {
            try {
                value = JSON.parse(value);
            } catch (err: unknown) {
                if (err instanceof SyntaxError) {
                    throw new InvalidParamsError(`the tool's input is not JSON: ${err.message}`);
                }
                throw err;
            }
        }
        if (!Wire.is_record(value) || !Wire.is_json(value)) {
            throw new InvalidParamsError("the tool's input is not a JSON object");
        }
        return value as JsonObject;
    }

    /**
     * The error RollRook receives when a tool fails: its message begins with
     * the code, as the bridge's own errors do (`invalid:`, `unknown:`,
     * `failed:`), so the assistant can tell a bad input from a failure.
     *
     * @param err - what the tool threw
     * @returns the error to reject with
     */
    static rejection(err: unknown): Error {
        if (err instanceof RollRookError) {
            return new Error(`${err.code}: ${err.message}`, { cause: err });
        }
        const message = err instanceof Error ? err.message : String(err);
        return new Error(`failed: ${message}`, { cause: err });
    }

    private static preview_result(name: string, result: unknown): JsonObject {
        if (!Wire.is_record(result) || typeof result["summary"] !== "string" || result["summary"].trim() === "") {
            throw new FailedError(`the preview of ${name} did not return { summary }`);
        }
        const preview: ToolPreview = { summary: result["summary"] };
        return { ...preview };
    }

    private static run_result(name: string, result: unknown): JsonObject {
        if (!Wire.is_record(result) || !Wire.is_json(result)) {
            throw new FailedError(`the tool ${name} did not return a JSON object`);
        }
        const undo: JsonValue | undefined = result["undo"];
        if (undo !== undefined && !AssistantApi.is_undo(undo)) {
            throw new FailedError(`the undo of ${name} is not { tool, input }`);
        }
        const open: JsonValue | undefined = result["open"];
        if (open !== undefined && !AssistantApi.is_open(open)) {
            throw new FailedError(`the open of ${name} is not { view?, state? } with at most ${AssistantApi.OPEN_STATE_MAX_BYTES} bytes of state`);
        }
        const summary: JsonValue | undefined = result["summary"];
        if (summary !== undefined && typeof summary !== "string") {
            throw new FailedError(`the summary of ${name} is not a string`);
        }
        return result as JsonObject;
    }

    private static is_open(value: unknown): value is ToolOpen {
        if (!Wire.is_record(value)) {
            return false;
        }
        const view = value["view"];
        if (view !== undefined && (typeof view !== "string" || view === "")) {
            return false;
        }
        const state = value["state"];
        return state === undefined || new TextEncoder().encode(JSON.stringify(state)).length <= AssistantApi.OPEN_STATE_MAX_BYTES;
    }

    private static is_undo(value: unknown): value is ToolUndo {
        return Wire.is_record(value)
            && typeof value["tool"] === "string"
            && AssistantApi.NAME_PATTERN.test(value["tool"])
            && Wire.is_record(value["input"]);
    }
}
