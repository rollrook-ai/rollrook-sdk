import { afterEach, describe, expect, it } from "vitest";
import { Events, GroupsApi, InvalidParamsError, PermissionError, assistant, context, events, groups } from "../src/index.js";
import type { GroupStat, GroupsChange, TickerItem, TickerOpen, ViewGroupChange } from "../src/index.js";
import { MockHost } from "../src/mock/index.js";
import type { MockHostOptions } from "../src/mock/index.js";

const STAT: GroupStat = {
    id: "overdue",
    icon: "circle-alert",
    count: 3,
    label: "3 overdue",
    tone: "caution",
};

const ITEM: TickerItem = {
    id: "t-1",
    text: "Send the launch notes",
    detail: "Overdue · Dec 3",
    tone: "caution",
};

const MANIFEST = {
    id: "test.groups",
    name: "Groups",
    version: "1.0.0",
    views: [
        { id: "board", slot: "dock", entry: "index.html" },
        { id: "list", slot: "sidebar", entry: "list.html" },
    ],
    permissions: ["groups.read"],
    contributes: {
        groupStats: { title: "Tasks" },
        groupTicker: { title: "Tasks" },
    },
};

const WORKER_MANIFEST = {
    ...MANIFEST,
    views: [...MANIFEST.views, { id: "worker", slot: "background", entry: "background.html" }],
};

const SAMPLE_GROUPS = [
    { id: "mock-group-writing", name: "Writing" },
    { id: "mock-group-launch", name: "Launch" },
    { id: "mock-group-home", name: "Home" },
];

function install_handler(): Array<unknown> {
    const list_messages: Array<unknown> = [];
    Reflect.set(globalThis, "webkit", {
        messageHandlers: {
            rollrook: {
                postMessage: async (message: unknown) => {
                    list_messages.push(message);
                    return { groups: [{ id: "g1", name: "Writing" }] };
                },
            },
        },
    });
    return list_messages;
}

let host: MockHost | undefined;

function install(options: Partial<MockHostOptions> = {}): MockHost {
    const installed = MockHost.install({
        manifest: MANIFEST,
        show_toolbar: false,
        ...options,
    });
    if (installed === undefined) {
        throw new Error("the mock host did not install");
    }
    host = installed;
    return installed;
}

afterEach(() => {
    host?.uninstall();
    host = undefined;
    Reflect.deleteProperty(globalThis, "webkit");
    localStorage.clear();
});

describe("GroupsApi", () => {
    it("lists the window groups", async () => {
        const list_messages = install_handler();
        await expect(new GroupsApi().list()).resolves.toEqual([{ id: "g1", name: "Writing" }]);
        expect(list_messages).toEqual([{ method: "groups.list", params: {} }]);
    });

    it("publishes stats in wire form, an unset tone left out", async () => {
        const list_messages = install_handler();
        await new GroupsApi().publish_stats({
            g1: [STAT, { id: "today", icon: "calendar", count: 0, label: "Nothing due today" }],
            g2: [],
        });
        expect(list_messages).toEqual([{
            method: "groups.publishStats",
            params: {
                stats: {
                    g1: [
                        { id: "overdue", icon: "circle-alert", count: 3, label: "3 overdue", tone: "caution" },
                        { id: "today", icon: "calendar", count: 0, label: "Nothing due today" },
                    ],
                    g2: [],
                },
            },
        }]);
    });

    it("publishes ticker items in wire form, unset fields left out", async () => {
        const list_messages = install_handler();
        await new GroupsApi().publish_ticker({
            g1: [ITEM, { id: "t-2", text: "Review the deck" }],
        });
        expect(list_messages).toEqual([{
            method: "groups.publishTicker",
            params: {
                tickers: {
                    g1: [
                        { id: "t-1", text: "Send the launch notes", detail: "Overdue · Dec 3", tone: "caution" },
                        { id: "t-2", text: "Review the deck" },
                    ],
                },
            },
        }]);
    });

    it("refuses stats RollRook would not take", async () => {
        const list_messages = install_handler();
        const api = new GroupsApi();
        const list_bad: Array<Record<string, GroupStat[]>> = [
            { g1: [STAT, { ...STAT, id: "b" }, { ...STAT, id: "c" }, { ...STAT, id: "d" }] },
            { g1: [STAT, STAT] },
            { "": [STAT] },
            { g1: [{ ...STAT, id: "" }] },
            { g1: [{ ...STAT, id: "x".repeat(41) }] },
            { g1: [{ ...STAT, icon: "Circle" }] },
            { g1: [{ ...STAT, icon: "circle alert" }] },
            { g1: [{ ...STAT, icon: "-circle" }] },
            { g1: [{ ...STAT, icon: "" }] },
            { g1: [{ ...STAT, count: -1 }] },
            { g1: [{ ...STAT, count: 1.5 }] },
            { g1: [{ ...STAT, count: 100_000 }] },
            { g1: [{ ...STAT, count: Number.NaN }] },
            { g1: [{ ...STAT, label: "" }] },
            { g1: [{ ...STAT, label: " " }] },
            { g1: [{ ...STAT, label: "x".repeat(81) }] },
            // @ts-expect-error a tone RollRook does not know, as a careless plugin might send
            { g1: [{ ...STAT, tone: "loud" }] },
            Object.fromEntries(Array.from({ length: 501 }, (_, index) => [`g${index}`, []])),
        ];
        for (const map_stats of list_bad) {
            await expect(api.publish_stats(map_stats)).rejects.toBeInstanceOf(InvalidParamsError);
        }
        await expect(api.publish_stats({ g1: [{ ...STAT, count: 99_999, id: "x".repeat(40), label: "x".repeat(80) }] })).resolves.toBeUndefined();
        expect(list_messages).toHaveLength(1);
    });

    it("refuses ticker items RollRook would not take", async () => {
        const list_messages = install_handler();
        const api = new GroupsApi();
        const list_bad: Array<Record<string, TickerItem[]>> = [
            { g1: Array.from({ length: 21 }, (_, index) => ({ id: `t-${index}`, text: "Task" })) },
            { g1: [ITEM, ITEM] },
            { "": [ITEM] },
            { g1: [{ ...ITEM, id: "" }] },
            { g1: [{ ...ITEM, id: "x".repeat(201) }] },
            { g1: [{ ...ITEM, text: "" }] },
            { g1: [{ ...ITEM, text: "x".repeat(121) }] },
            { g1: [{ ...ITEM, detail: "x".repeat(61) }] },
            // @ts-expect-error a tone RollRook does not know, as a careless plugin might send
            { g1: [{ ...ITEM, tone: "warning" }] },
            Object.fromEntries(Array.from({ length: 501 }, (_, index) => [`g${index}`, []])),
        ];
        for (const map_tickers of list_bad) {
            await expect(api.publish_ticker(map_tickers)).rejects.toBeInstanceOf(InvalidParamsError);
        }
        await expect(api.publish_ticker({
            g1: Array.from({ length: 20 }, (_, index) => ({ id: `t-${index}`, text: "x".repeat(120), detail: "x".repeat(60) })),
        })).resolves.toBeUndefined();
        expect(list_messages).toHaveLength(1);
    });
});

describe("the groups events", () => {
    it("maps groups.changed and ticker.open to the SDK's names", () => {
        const receiver = new Events();
        const list_changes: GroupsChange[] = [];
        const list_opens: TickerOpen[] = [];
        receiver.on("groups.changed", (change: GroupsChange) => list_changes.push(change));
        receiver.on("ticker.open", (open: TickerOpen) => list_opens.push(open));
        receiver.dispatch("groups.changed", { groups: [{ id: "g1", name: "Writing" }] });
        receiver.dispatch("ticker.open", { groupId: "g1", itemId: "t-1" });
        expect(list_changes).toEqual([{ list_groups: [{ id: "g1", name: "Writing" }] }]);
        expect(list_opens).toEqual([{ group_id: "g1", item_id: "t-1" }]);
    });
});

describe("MockHost window groups", () => {
    it("lists the sample groups and says it can", async () => {
        install();
        await expect(groups.list()).resolves.toEqual(SAMPLE_GROUPS);
        const raw: unknown = Reflect.get(globalThis, "__rollrook");
        expect(raw).toMatchObject({ features: expect.arrayContaining(["groups"]) });
    });

    it("keeps published stats and tickers in wire form", async () => {
        const installed = install();
        await groups.publish_stats({ "mock-group-launch": [STAT] });
        await groups.publish_ticker({ "mock-group-launch": [ITEM], "gone": [{ id: "t-9", text: "Old" }] });
        expect(installed.group_stats()).toEqual({
            "mock-group-launch": [{ id: "overdue", icon: "circle-alert", count: 3, label: "3 overdue", tone: "caution" }],
        });
        expect(installed.group_tickers()).toEqual({
            "mock-group-launch": [{ id: "t-1", text: "Send the launch notes", detail: "Overdue · Dec 3", tone: "caution" }],
            "gone": [{ id: "t-9", text: "Old" }],
        });
        await groups.publish_stats({});
        expect(installed.group_stats()).toEqual({});
    });

    it("refuses the calls without groups.read", async () => {
        install({ manifest: { ...MANIFEST, permissions: [] } });
        await expect(groups.list()).rejects.toBeInstanceOf(PermissionError);
        await expect(groups.publish_stats({ g1: [STAT] })).rejects.toBeInstanceOf(PermissionError);
        await expect(groups.publish_ticker({ g1: [ITEM] })).rejects.toBeInstanceOf(PermissionError);
    });

    it("refuses each publish without its contribution", async () => {
        install({ manifest: { ...MANIFEST, contributes: {} } });
        await expect(groups.list()).resolves.toHaveLength(3);
        await expect(groups.publish_stats({ g1: [STAT] })).rejects.toBeInstanceOf(PermissionError);
        await expect(groups.publish_ticker({ g1: [ITEM] })).rejects.toBeInstanceOf(PermissionError);
    });

    it("refuses a malformed publish that bypasses the SDK", async () => {
        const installed = install();
        await expect(installed.handle({ method: "groups.publishStats", params: { stats: { g1: [{ ...STAT, icon: "Bad Icon" }] } } })).rejects.toThrow(/^invalid:/);
        await expect(installed.handle({ method: "groups.publishTicker", params: { tickers: { g1: [{ id: "t-1" }] } } })).rejects.toThrow(/^invalid:/);
        await expect(installed.handle({ method: "groups.publishTicker", params: { tickers: [] } })).rejects.toThrow(/^invalid:/);
    });

    it("sends groups.changed on a real change, and view.group when the view's group is renamed", () => {
        const installed = install();
        const list_changes: GroupsChange[] = [];
        const list_moves: ViewGroupChange[] = [];
        const stop_changes = events.on("groups.changed", (change: GroupsChange) => list_changes.push(change));
        const stop_moves = events.on("view.group", (change: ViewGroupChange) => list_moves.push(change));
        installed.change_groups(SAMPLE_GROUPS);
        const list_renamed = [{ id: "mock-group-writing", name: "Drafts" }, { id: "mock-group-home", name: "Home" }];
        installed.change_groups(list_renamed);
        stop_changes();
        stop_moves();
        expect(list_changes).toEqual([{ list_groups: list_renamed }]);
        expect(list_moves).toEqual([{ group: { id: "mock-group-writing", name: "Drafts" } }]);
        expect(installed.window_groups()).toEqual(list_renamed);
        expect(context.current()?.group).toEqual({ id: "mock-group-writing", name: "Drafts" });
    });

    it("sends no groups.changed without groups.read", () => {
        const installed = install({ manifest: { ...MANIFEST, permissions: [] } });
        const list_changes: GroupsChange[] = [];
        const stop = events.on("groups.changed", (change: GroupsChange) => list_changes.push(change));
        installed.change_groups([{ id: "g1", name: "Writing" }]);
        stop();
        expect(list_changes).toEqual([]);
    });
});

describe("MockHost stage group", () => {
    it("starts a dock view at the first group with groups.read, or the group given", async () => {
        install();
        expect(context.current()?.group).toEqual({ id: "mock-group-writing", name: "Writing" });
        expect((await context.get()).group).toEqual({ id: "mock-group-writing", name: "Writing" });
        host?.uninstall();
        install({ group: null });
        expect(context.current()?.group).toBeNull();
        host?.uninstall();
        install({ group: { id: "mock-group-home", name: "Home" } });
        expect(context.current()?.group).toEqual({ id: "mock-group-home", name: "Home" });
    });

    it("gives a dock view no group without groups.read", () => {
        install({ manifest: { ...MANIFEST, permissions: [] }, group: { id: "g1", name: "Writing" } });
        expect(context.current()?.group).toBeNull();
    });

    it("switches the stage's group, to none as well", () => {
        const installed = install();
        const list_changes: ViewGroupChange[] = [];
        const stop = events.on("view.group", (change: ViewGroupChange) => list_changes.push(change));
        installed.switch_stage_group({ id: "mock-group-launch", name: "Launch" });
        expect(context.current()?.group).toEqual({ id: "mock-group-launch", name: "Launch" });
        installed.switch_stage_group(null);
        stop();
        expect(context.current()?.group).toBeNull();
        expect(list_changes).toEqual([{ group: { id: "mock-group-launch", name: "Launch" } }, { group: null }]);
    });

    it("leaves a sidebar view's tab group alone when the stage switches", () => {
        const installed = install({ view_id: "list", group: { id: "mock-group-home", name: "Home" } });
        installed.switch_stage_group({ id: "mock-group-launch", name: "Launch" });
        expect(context.current()?.group).toEqual({ id: "mock-group-home", name: "Home" });
    });
});

describe("MockHost ticker.open", () => {
    it("goes to the first dock view", () => {
        const installed = install();
        const list_opens: TickerOpen[] = [];
        const stop = events.on("ticker.open", (open: TickerOpen) => list_opens.push(open));
        installed.open_ticker_item("mock-group-launch", "t-1");
        stop();
        expect(list_opens).toEqual([{ group_id: "mock-group-launch", item_id: "t-1" }]);
    });

    it("goes to a sidebar view's tab in that group only", () => {
        const installed = install({ view_id: "list", group: { id: "mock-group-launch", name: "Launch" } });
        const list_opens: TickerOpen[] = [];
        const stop = events.on("ticker.open", (open: TickerOpen) => list_opens.push(open));
        installed.open_ticker_item("mock-group-home", "t-1");
        installed.open_ticker_item("mock-group-launch", "t-2");
        stop();
        expect(list_opens).toEqual([{ group_id: "mock-group-launch", item_id: "t-2" }]);
    });

    it("goes to the background view of a plugin with no dock or sidebar view", () => {
        const installed = install({
            manifest: { ...MANIFEST, views: [{ id: "worker", slot: "background", entry: "background.html" }, { id: "bar", slot: "footbar", entry: "bar.html" }] },
            view_id: "worker",
        });
        const list_opens: TickerOpen[] = [];
        const stop = events.on("ticker.open", (open: TickerOpen) => list_opens.push(open));
        installed.open_ticker_item("mock-group-home", "t-3");
        stop();
        expect(list_opens).toEqual([{ group_id: "mock-group-home", item_id: "t-3" }]);
    });
});

describe("MockHost tool context", () => {
    it("passes the context through, its group only with groups.read", async () => {
        const list_contexts: unknown[] = [];
        let installed = install({ view_id: "worker", manifest: WORKER_MANIFEST });
        const unsubscribe = assistant.tool("add_task", { run: (_input, tool_context) => {
            list_contexts.push(tool_context);
            return {};
        } });
        await installed.call_tool("add_task", {}, "run", { conversation_id: "c-1", group: { id: "mock-group-home", name: "Home" } });
        await installed.call_tool("add_task", {});
        installed.uninstall();
        installed = install({ view_id: "worker", manifest: { ...WORKER_MANIFEST, permissions: [] } });
        await installed.call_tool("add_task", {}, "run", { conversation_id: "c-2", group: { id: "mock-group-home", name: "Home" } });
        unsubscribe();
        expect(list_contexts).toEqual([
            { conversation_id: "c-1", group: { id: "mock-group-home", name: "Home" } },
            { conversation_id: null, group: null },
            { conversation_id: "c-2", group: null },
        ]);
    });
});
