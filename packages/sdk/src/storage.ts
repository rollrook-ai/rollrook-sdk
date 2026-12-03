import { Bridge } from "./bridge.js";
import { FailedError } from "./errors.js";
import type { JsonValue } from "./types.js";
import { Wire } from "./wire.js";

/**
 * Small JSON values kept for the plugin by key. Keys are at most 200
 * characters, and all values together at most 5 MB.
 */
export class StorageApi {
    /** The longest key the host accepts. */
    static readonly KEY_MAX_LENGTH = 200;

    /**
     * @param key - the value's key
     * @returns the stored value, or undefined when the key is unset
     */
    async get(key: string): Promise<JsonValue | undefined> {
        const result = await Bridge.call("storage.get", { key });
        if (result === null || result === undefined) {
            return undefined;
        }
        const record = Wire.record(result, "storage.get reply");
        const value = record["value"];
        if (value === null || value === undefined) {
            return undefined;
        }
        if (!Wire.is_json(value)) {
            throw new FailedError("malformed storage.get reply: value is not JSON", "storage.get");
        }
        return value;
    }

    /**
     * @param key - the value's key
     * @param value - any JSON value
     */
    async set(key: string, value: JsonValue): Promise<void> {
        await Bridge.call("storage.set", {
            key,
            value,
        });
    }

    /**
     * @param key - the key to unset
     */
    async delete(key: string): Promise<void> {
        await Bridge.call("storage.delete", { key });
    }

    /**
     * @returns every key that holds a value
     */
    async keys(): Promise<string[]> {
        const record = Wire.record(await Bridge.call("storage.keys"), "storage.keys reply");
        return Wire.array(record, "keys", "storage.keys reply").filter((key: unknown) => typeof key === "string");
    }
}
