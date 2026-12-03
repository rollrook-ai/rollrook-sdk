import { afterEach, describe, expect, it } from "vitest";
import {
    AudioApi,
    audio,
    Bridge,
    BridgeUnavailableError,
    FailedError,
    InvalidParamsError,
    PermissionError,
    RollRookError,
    UnknownMethodError,
    assets,
    people,
    storage,
    ui,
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
    it("maps people.list's addresses to list_addresses", async () => {
        const list_messages = install_handler(async () => ({
            people: [{ id: "p1", name: "Alex Chen", addresses: ["alex@example.com", 4] }],
        }));
        await expect(people.list()).resolves.toEqual([{ id: "p1", name: "Alex Chen", list_addresses: ["alex@example.com"] }]);
        expect(list_messages).toEqual([{ method: "people.list", params: {} }]);
    });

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
                    isDefault: true,
                    error: null,
                    fetchedAt: "2026-12-05T09:00:00Z",
                    limits: [{ id: "week", title: "Week", usedPercent: 40, resetsAt: "2026-12-05T10:00:00Z", severity: "warning" }],
                },
            ],
            isRefreshing: false,
            nextRefreshAt: null,
        }));
        const snapshot = await usage.list();
        const account = snapshot.list_accounts[0];
        expect(account?.signed_in_as).toBeUndefined();
        expect(account?.is_default).toBe(true);
        expect(account?.fetched_at?.toISOString()).toBe("2026-12-05T09:00:00.000Z");
        expect(account?.list_limits[0]).toMatchObject({ id: "week", used_percent: 40, severity: "warning" });
        expect(account?.list_limits[0]?.resets_at?.toISOString()).toBe("2026-12-05T10:00:00.000Z");
        expect(snapshot.next_refresh_at).toBeUndefined();
    });

    it("treats a null storage value as unset", async () => {
        install_handler(async () => ({ value: null }));
        await expect(storage.get("missing")).resolves.toBeUndefined();
    });

    it("sends audio targets, settings panes and badge dots under their wire names", async () => {
        const list_messages = install_handler(async () => ({}));
        await audio.update({ kind: "tab", session_id: 1, tab_id: 42 }, { volume: 1.5, list_equalizer_gains: [1, 2] });
        await ui.open_settings("code_agents");
        await ui.badge("");
        expect(list_messages).toEqual([
            {
                method: "audio.update",
                params: { target: { kind: "tab", sessionId: 1, tabId: 42 }, settings: { volume: 1.5, equalizerGains: [1, 2] } },
            },
            { method: "ui.openSettings", params: { pane: "codeAgents" } },
            { method: "ui.badge", params: { text: "" } },
        ]);
        expect(AudioApi.level_key({ kind: "app", bundle_id: "com.apple.Music" })).toBe("app:com.apple.Music");
    });

    it("sends a page's context and a PDF export under their wire names", async () => {
        const list_messages = install_handler(async (message: unknown) => (
            Reflect.get(message as object, "method") === "ui.exportPDF" ? { isSaved: true } : {}
        ));
        await ui.context("Quarterly review", "Deck d1, slide 2 of 9.");
        await ui.context(undefined);
        await expect(ui.export_pdf({ file_name: "Quarterly review", width: 960, height: 540 })).resolves.toBe(true);
        expect(list_messages).toEqual([
            { method: "ui.context", params: { title: "Quarterly review", detail: "Deck d1, slide 2 of 9." } },
            { method: "ui.context", params: { title: null } },
            { method: "ui.exportPDF", params: { fileName: "Quarterly review", width: 960, height: 540 } },
        ]);
    });

    it("points assets at rollrook-asset:// inside RollRook and at placeholders outside", () => {
        expect(assets.harness("claude")).toMatch(/^data:image\/svg\+xml,/);
        install_handler(async () => ({}));
        expect(assets.harness("claude")).toBe("rollrook-asset://harness/claude.png");
        expect(assets.icon("clock")).toBe("rollrook-asset://icon/clock.svg");
        expect(assets.app_icon("com.apple.Music")).toBe("rollrook-asset://app-icon/com.apple.Music.png");
    });
});
