import { afterEach, describe, expect, it } from "vitest";
import {
    Bridge,
    BridgeUnavailableError,
    FailedError,
    InvalidParamsError,
    PermissionError,
    RollRookError,
    UnknownMethodError,
    storage,
    usage,
} from "../src/index.js";

function install_handler(reply: (message: unknown) => Promise<unknown>): Array<unknown> {
    const list_messages: Array<unknown> = [];
    Reflect.set(globalThis, "webkit", {
        messageHandlers: {
            rollrook: {
                postMessage: (message: unknown) => {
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

describe("Bridge", () => {
    it("posts the method and params to the rollrook handler", async () => {
        const list_messages = install_handler(async () => ({ value: 3 }));
        await expect(storage.get("streak")).resolves.toBe(3);
        expect(list_messages).toEqual([{ method: "storage.get", params: { key: "streak" } }]);
    });

    it("throws BridgeUnavailableError outside RollRook", async () => {
        await expect(Bridge.call("context.get")).rejects.toBeInstanceOf(BridgeUnavailableError);
    });

    it.each([
        ["permission: not granted", PermissionError, "permission", "not granted"],
        ["invalid: key too long", InvalidParamsError, "invalid", "key too long"],
        ["unknown: no such method", UnknownMethodError, "unknown", "no such method"],
        ["failed: disk full", FailedError, "failed", "disk full"],
        ["something odd", FailedError, "failed", "something odd"],
    ])("maps %s to its error class", async (text, error_class, code, detail) => {
        install_handler(async () => {
            throw new Error(text);
        });
        const error: unknown = await Bridge.call("storage.keys").catch((err: unknown) => err);
        expect(error).toBeInstanceOf(error_class);
        expect(error).toBeInstanceOf(RollRookError);
        expect(error).toMatchObject({ code, message: detail, method: "storage.keys" });
    });

    it("maps a rejection with a bare string", async () => {
        install_handler(() => Promise.reject("permission: raven"));
        await expect(Bridge.call("raven.ask")).rejects.toBeInstanceOf(PermissionError);
    });

    it("rejects a malformed reply as failed", async () => {
        install_handler(async () => ({ accounts: "nope" }));
        await expect(usage.list()).rejects.toBeInstanceOf(FailedError);
    });

    it("maps wire names to snake_case", async () => {
        install_handler(async () => ({
            accounts: [
                {
                    harness: "codex",
                    signedInAs: null,
                    plan: "Pro",
                    limits: [{ title: "Week", usedPercent: 40, resetsAt: "2026-12-05T10:00:00Z" }],
                },
            ],
        }));
        const list_accounts = await usage.list();
        expect(list_accounts[0]?.signed_in_as).toBeUndefined();
        expect(list_accounts[0]?.list_limits[0]?.used_percent).toBe(40);
        expect(list_accounts[0]?.list_limits[0]?.resets_at?.toISOString()).toBe("2026-12-05T10:00:00.000Z");
    });

    it("treats a null storage reply as unset", async () => {
        install_handler(async () => null);
        await expect(storage.get("missing")).resolves.toBeUndefined();
    });
});
