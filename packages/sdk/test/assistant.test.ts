import { afterEach, describe, expect, it, vi } from "vitest";
import { AssistantApi, InvalidParamsError, UnknownMethodError } from "../src/index.js";
import type { JsonObject } from "../src/index.js";

function receiver(): (name: unknown, input: unknown, phase: unknown) => Promise<unknown> {
    const value: unknown = Reflect.get(globalThis, AssistantApi.RECEIVER_NAME);
    if (typeof value !== "function") {
        throw new Error("no __rollrookTool");
    }
    return (name: unknown, input: unknown, phase: unknown) => value(name, input, phase);
}

afterEach(() => {
    Reflect.deleteProperty(globalThis, AssistantApi.RECEIVER_NAME);
});

describe("AssistantApi", () => {
    it("installs __rollrookTool and runs a tool with its input", async () => {
        const assistant = new AssistantApi();
        const run = vi.fn(async (input: JsonObject) => ({
            id: "t1",
            undo: { tool: "delete_task", input: { id: "t1", title: input["title"] ?? null } },
        }));
        assistant.tool("add_task", { run });
        const result = await receiver()("add_task", { title: "Buy milk" }, "run");
        expect(run).toHaveBeenCalledWith({ title: "Buy milk" });
        expect(result).toEqual({ id: "t1", undo: { tool: "delete_task", input: { id: "t1", title: "Buy milk" } } });
        expect(assistant.list_tools()).toEqual(["add_task"]);
    });

    it("passes an open on and refuses a malformed one", async () => {
        const assistant = new AssistantApi();
        assistant.tool("create_deck", { run: () => ({ summary: "Made a deck", open: { view: "page", state: { deck_id: "d1" } } }) });
        // @ts-expect-error a result whose open names its view by a number, as a careless plugin might
        assistant.tool("bad_open", { run: () => ({ open: { view: 3 } }) });
        assistant.tool("big_open", { run: () => ({ open: { state: "x".repeat(AssistantApi.OPEN_STATE_MAX_BYTES + 1) } }) });
        await expect(receiver()("create_deck", {}, "run")).resolves.toEqual({ summary: "Made a deck", open: { view: "page", state: { deck_id: "d1" } } });
        await expect(receiver()("bad_open", {}, "run")).rejects.toThrow(/^failed: the open of bad_open/);
        await expect(receiver()("big_open", {}, "run")).rejects.toThrow(/^failed: the open of big_open/);
    });

    it("previews a tool that asks for approval before running it", async () => {
        const assistant = new AssistantApi();
        const run = vi.fn(() => ({ deleted: 1 }));
        assistant.tool("delete_task", {
            run,
            preview: (input) => ({ summary: `Delete ${String(input["id"])}` }),
        });
        await expect(assistant.call("delete_task", { id: "t1" }, "preview")).resolves.toEqual({ summary: "Delete t1" });
        expect(run).not.toHaveBeenCalled();
        await expect(assistant.call("delete_task", { id: "t1" }, "run")).resolves.toEqual({ deleted: 1 });
    });

    it("passes the phase to a single function", async () => {
        const assistant = new AssistantApi();
        assistant.tool("delete_group", (input, phase) => phase === "preview" ? { summary: "Delete Work" } : { summary: "Deleted Work", deleted: input["id"] ?? null });
        await expect(assistant.call("delete_group", { id: "g" }, "preview")).resolves.toEqual({ summary: "Delete Work" });
        await expect(assistant.call("delete_group", '{"id":"g"}', "run")).resolves.toEqual({ summary: "Deleted Work", deleted: "g" });
    });

    it("refuses unknown tools, bad names, bad input and missing previews", async () => {
        const assistant = new AssistantApi();
        expect(() => assistant.tool("AddTask", { run: () => ({}) })).toThrow(InvalidParamsError);
        expect(() => assistant.tool("add__task", { run: () => ({}) })).toThrow(InvalidParamsError);
        expect(() => assistant.tool("a".repeat(33), { run: () => ({}) })).toThrow(InvalidParamsError);
        assistant.tool("list_tasks", { run: () => ({ tasks: [] }) });
        await expect(assistant.call("nope", {}, "run")).rejects.toBeInstanceOf(UnknownMethodError);
        await expect(assistant.call("list_tasks", [1, 2], "run")).rejects.toBeInstanceOf(InvalidParamsError);
        await expect(assistant.call("list_tasks", "{", "run")).rejects.toBeInstanceOf(InvalidParamsError);
        await expect(assistant.call("list_tasks", {}, "preview")).rejects.toBeInstanceOf(InvalidParamsError);
        await expect(assistant.call("list_tasks", {}, "later")).rejects.toBeInstanceOf(InvalidParamsError);
    });

    it("rejects RollRook's call with the failure's code", async () => {
        const assistant = new AssistantApi();
        assistant.tool("add_group", { run: () => {
            throw new Error("a group called Work exists");
        } });
        assistant.tool("bad_undo", { run: () => ({ undo: { tool: "Nope", input: {} } }) });
        assistant.tool("bad_summary", { run: () => Object.fromEntries([["summary", 3]]) });
        await expect(receiver()("add_group", {}, "run")).rejects.toThrow("failed: a group called Work exists");
        await expect(receiver()("missing", {}, "run")).rejects.toThrow(/^unknown: no tool missing/);
        await expect(receiver()("bad_undo", {}, "run")).rejects.toThrow("failed: the undo of bad_undo is not { tool, input }");
        await expect(receiver()("bad_summary", {}, "run")).rejects.toThrow("failed: the summary of bad_summary is not a string");
    });

    it("stops answering a tool once unsubscribed", async () => {
        const assistant = new AssistantApi();
        const unsubscribe = assistant.tool("list_groups", { run: () => ({ groups: [] }) });
        unsubscribe();
        await expect(assistant.call("list_groups", {}, "run")).rejects.toBeInstanceOf(UnknownMethodError);
    });
});
