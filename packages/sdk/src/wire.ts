import { FailedError } from "./errors.js";
import type {
    AgentSession,
    FetchResponse,
    FileEntry,
    JsonValue,
    PluginContext,
    RavenAnswer,
    RavenTurn,
    Theme,
    UsageAccount,
    UsageLimit,
    VisibilityChange,
} from "./types.js";

/**
 * Reads the host's replies and event payloads, checks their shape and maps
 * the protocol's camelCase fields to the SDK's names.
 */
export class Wire {
    /**
     * Whether a value is a plain JSON object.
     *
     * @param value - the value to test
     * @returns true for a non-null, non-array object
     */
    static is_record(value: unknown): value is Record<string, unknown> {
        return typeof value === "object" && value !== null && !Array.isArray(value);
    }

    /**
     * Whether a value is JSON: what `storage` may keep.
     *
     * @param value - the value to test
     * @returns true when the value survives a JSON round trip unchanged
     */
    static is_json(value: unknown): value is JsonValue {
        if (value === null || typeof value === "boolean" || typeof value === "string") {
            return true;
        }
        if (typeof value === "number") {
            return Number.isFinite(value);
        }
        if (Array.isArray(value)) {
            return value.every((item: unknown) => Wire.is_json(item));
        }
        if (Wire.is_record(value)) {
            return Object.values(value).every((item: unknown) => Wire.is_json(item));
        }
        return false;
    }

    /**
     * @param value - a reply or payload
     * @param what - what the value should be, for the error message
     * @returns the value as an object
     * @throws FailedError when it is not one
     */
    static record(value: unknown, what: string): Record<string, unknown> {
        if (!Wire.is_record(value)) {
            throw new FailedError(`malformed ${what}: expected an object`);
        }
        return value;
    }

    /**
     * @param record - the object holding the field
     * @param key - the field's wire name
     * @param what - the object, for the error message
     * @returns the field as a string
     * @throws FailedError when it is not one
     */
    static string(record: Record<string, unknown>, key: string, what: string): string {
        const value = record[key];
        if (typeof value !== "string") {
            throw new FailedError(`malformed ${what}: ${key} is not a string`);
        }
        return value;
    }

    /**
     * @param record - the object holding the field
     * @param key - the field's wire name
     * @param what - the object, for the error message
     * @returns the field as a string, or undefined when it is null or missing
     * @throws FailedError when it is something else
     */
    static optional_string(record: Record<string, unknown>, key: string, what: string): string | undefined {
        const value = record[key];
        if (value === null || value === undefined) {
            return undefined;
        }
        if (typeof value !== "string") {
            throw new FailedError(`malformed ${what}: ${key} is not a string`);
        }
        return value;
    }

    /**
     * @param record - the object holding the field
     * @param key - the field's wire name
     * @param what - the object, for the error message
     * @returns the field as a number
     * @throws FailedError when it is not one
     */
    static number(record: Record<string, unknown>, key: string, what: string): number {
        const value = record[key];
        if (typeof value !== "number" || !Number.isFinite(value)) {
            throw new FailedError(`malformed ${what}: ${key} is not a number`);
        }
        return value;
    }

    /**
     * @param record - the object holding the field
     * @param key - the field's wire name
     * @param what - the object, for the error message
     * @returns the field as a boolean
     * @throws FailedError when it is not one
     */
    static boolean(record: Record<string, unknown>, key: string, what: string): boolean {
        const value = record[key];
        if (typeof value !== "boolean") {
            throw new FailedError(`malformed ${what}: ${key} is not a boolean`);
        }
        return value;
    }

    /**
     * @param record - the object holding the field
     * @param key - the field's wire name
     * @param what - the object, for the error message
     * @returns the field as an array
     * @throws FailedError when it is not one
     */
    static array(record: Record<string, unknown>, key: string, what: string): unknown[] {
        const value = record[key];
        if (!Array.isArray(value)) {
            throw new FailedError(`malformed ${what}: ${key} is not an array`);
        }
        return value;
    }

    /**
     * @param raw - the theme as the host sends it
     * @returns the theme
     */
    static theme(raw: unknown): Theme {
        const record = Wire.record(raw, "theme");
        const colors = Wire.record(record["colors"], "theme colors");
        const what = "theme colors";
        return {
            is_dark: Wire.boolean(record, "isDark", "theme"),
            colors: {
                background: Wire.string(colors, "background", what),
                surface: Wire.string(colors, "surface", what),
                text: Wire.string(colors, "text", what),
                secondary_text: Wire.string(colors, "secondaryText", what),
                tertiary_text: Wire.string(colors, "tertiaryText", what),
                separator: Wire.string(colors, "separator", what),
                accent: Wire.string(colors, "accent", what),
                caution: Wire.string(colors, "caution", what),
            },
        };
    }

    /**
     * @param raw - the context as the host sends it
     * @returns the context
     */
    static context(raw: unknown): PluginContext {
        const record = Wire.record(raw, "context");
        return {
            protocol: Wire.number(record, "protocol", "context"),
            plugin_id: Wire.string(record, "pluginId", "context"),
            plugin_version: Wire.string(record, "pluginVersion", "context"),
            app_version: Wire.string(record, "appVersion", "context"),
            theme: Wire.theme(record["theme"]),
        };
    }

    /**
     * @param raw - a folder entry as the host sends it
     * @returns the entry
     */
    static file_entry(raw: unknown): FileEntry {
        const record = Wire.record(raw, "file entry");
        return {
            name: Wire.string(record, "name", "file entry"),
            is_directory: Wire.boolean(record, "isDirectory", "file entry"),
            size: Wire.number(record, "size", "file entry"),
        };
    }

    /**
     * @param raw - the reply to `raven.answer`
     * @returns the answer
     */
    static raven_answer(raw: unknown): RavenAnswer {
        const record = Wire.record(raw, "raven answer");
        return {
            is_running: Wire.boolean(record, "isRunning", "raven answer"),
            answer: Wire.optional_string(record, "answer", "raven answer"),
        };
    }

    /**
     * @param raw - the `raven.turn` event's payload
     * @returns the turn
     */
    static raven_turn(raw: unknown): RavenTurn {
        const record = Wire.record(raw, "raven turn");
        return {
            conversation_id: Wire.string(record, "conversationId", "raven turn"),
            is_running: Wire.boolean(record, "isRunning", "raven turn"),
            answer: Wire.optional_string(record, "answer", "raven turn"),
        };
    }

    /**
     * @param raw - the `visibility` event's payload
     * @returns the change
     */
    static visibility(raw: unknown): VisibilityChange {
        const record = Wire.record(raw, "visibility");
        return {
            is_shown: Wire.boolean(record, "isShown", "visibility"),
        };
    }

    /**
     * @param raw - one session of `agents.list`
     * @returns the session
     */
    static agent_session(raw: unknown): AgentSession {
        const record = Wire.record(raw, "agent");
        return {
            id: Wire.string(record, "id", "agent"),
            title: Wire.string(record, "title", "agent"),
            harness: Wire.string(record, "harness", "agent"),
            state: Wire.string(record, "state", "agent"),
            host: Wire.optional_string(record, "host", "agent"),
        };
    }

    /**
     * @param raw - one limit of a `usage.list` account
     * @returns the limit
     */
    static usage_limit(raw: unknown): UsageLimit {
        const record = Wire.record(raw, "usage limit");
        const resets_at = Wire.optional_string(record, "resetsAt", "usage limit");
        const reset_date = resets_at === undefined ? undefined : new Date(resets_at);
        return {
            title: Wire.string(record, "title", "usage limit"),
            used_percent: Wire.number(record, "usedPercent", "usage limit"),
            resets_at: reset_date === undefined || Number.isNaN(reset_date.getTime()) ? undefined : reset_date,
        };
    }

    /**
     * @param raw - one account of `usage.list`
     * @returns the account
     */
    static usage_account(raw: unknown): UsageAccount {
        const record = Wire.record(raw, "usage account");
        return {
            harness: Wire.string(record, "harness", "usage account"),
            signed_in_as: Wire.optional_string(record, "signedInAs", "usage account"),
            plan: Wire.optional_string(record, "plan", "usage account"),
            list_limits: Wire.array(record, "limits", "usage account").map((item: unknown) => Wire.usage_limit(item)),
        };
    }

    /**
     * @param raw - the reply to `net.fetch`
     * @returns the response
     */
    static fetch_response(raw: unknown): FetchResponse {
        const record = Wire.record(raw, "fetch response");
        const headers = Wire.record(record["headers"] ?? {}, "fetch headers");
        const map_headers: Record<string, string> = {};
        for (const [name, value] of Object.entries(headers)) {
            if (typeof value === "string") {
                map_headers[name.toLowerCase()] = value;
            }
        }
        return {
            status: Wire.number(record, "status", "fetch response"),
            map_headers,
            body: Wire.optional_string(record, "body", "fetch response") ?? "",
        };
    }
}
