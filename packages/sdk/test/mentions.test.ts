import { afterEach, describe, expect, it } from "vitest";
import { InvalidParamsError, MentionsApi, PermissionError, mentions } from "../src/index.js";
import { MockHost } from "../src/mock/index.js";

const ITEM = {
    id: "m-1",
    title: "Weekly sync",
    subtitle: "Thu, Dec 3 · 15:00",
    index: "MTG-0042",
    kind: "Meeting",
    updated_at: "2026-12-03T16:00:00+08:00",
};

function install_handler(): Array<unknown> {
    const list_messages: Array<unknown> = [];
    Reflect.set(globalThis, "webkit", {
        messageHandlers: {
            rollrook: {
                postMessage: async (message: unknown) => {
                    list_messages.push(message);
                    return {};
                },
            },
        },
    });
    return list_messages;
}

let host: MockHost | undefined;

afterEach(() => {
    host?.uninstall();
    host = undefined;
    Reflect.deleteProperty(globalThis, "webkit");
    localStorage.clear();
});

describe("MentionsApi", () => {
    it("publishes items in wire form, unset fields left out", async () => {
        const list_messages = install_handler();
        await new MentionsApi().publish([
            ITEM,
            { id: "m-2", title: "Design review", kind: "Meeting", updated_at: "2026-12-04" },
        ]);
        expect(list_messages).toEqual([{
            method: "mentions.publish",
            params: {
                items: [
                    { id: "m-1", title: "Weekly sync", kind: "Meeting", updatedAt: "2026-12-03T16:00:00+08:00", subtitle: "Thu, Dec 3 · 15:00", index: "MTG-0042" },
                    { id: "m-2", title: "Design review", kind: "Meeting", updatedAt: "2026-12-04" },
                ],
            },
        }]);
    });

    it("refuses duplicate ids and indices, bad fields and too many items", async () => {
        install_handler();
        const api = new MentionsApi();
        const list_bad = [
            [{ ...ITEM, id: "" }],
            [{ ...ITEM, title: " " }],
            [{ ...ITEM, kind: "" }],
            [{ ...ITEM, index: "MTG 42" }],
            [{ ...ITEM, index: "-MTG" }],
            [{ ...ITEM, subtitle: "x".repeat(201) }],
            [{ ...ITEM, updated_at: "yesterday" }],
            [ITEM, { ...ITEM, index: "MTG-0043" }],
            [ITEM, { ...ITEM, id: "m-2", index: "mtg-0042" }],
            Array.from({ length: 501 }, (_, index) => ({ ...ITEM, id: `m-${index}`, index: undefined })),
        ];
        for (const list_items of list_bad) {
            await expect(api.publish(list_items)).rejects.toBeInstanceOf(InvalidParamsError);
        }
    });

    it("keeps published items in the mock host", async () => {
        const installed = MockHost.install({
            manifest: {
                id: "test.mentions",
                name: "Mentions",
                version: "1.0.0",
                views: [{ id: "panel", slot: "dock", entry: "index.html" }],
                contributes: { mentions: { tool: "get" } },
            },
            show_toolbar: false,
        });
        host = installed;
        await mentions.publish([ITEM]);
        expect(installed?.mention_items()).toEqual([{
            id: "m-1",
            title: "Weekly sync",
            kind: "Meeting",
            updatedAt: "2026-12-03T16:00:00+08:00",
            subtitle: "Thu, Dec 3 · 15:00",
            index: "MTG-0042",
        }]);
    });

    it("refuses in the mock host without contributes.mentions", async () => {
        host = MockHost.install({
            manifest: {
                id: "test.plain",
                name: "Plain",
                version: "1.0.0",
                views: [{ id: "panel", slot: "dock", entry: "index.html" }],
            },
            show_toolbar: false,
        });
        await expect(mentions.publish([ITEM])).rejects.toBeInstanceOf(PermissionError);
    });
});
