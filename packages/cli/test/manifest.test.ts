import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ManifestValidator } from "../src/index.js";

const VALID = {
    id: "octo.pomodoro",
    name: "Pomodoro",
    version: "1.2.0",
    description: "A focus timer.",
    publisher: "octo",
    main: "index.html",
    icon: "icon.svg",
    permissions: ["raven", "agents.read", "net:api.github.com", "net:*.example.com"],
    minRollRook: "0.7.0",
    repository: "https://github.com/octo/pomodoro",
};

function errors_of(raw: unknown, folder?: string): string[] {
    return ManifestValidator.check(raw, folder === undefined ? {} : { folder })
        .list_problems
        .filter((problem) => problem.severity === "error")
        .map((problem) => problem.field);
}

let folder = "";

beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "rollrook-manifest-"));
});

afterEach(() => {
    rmSync(folder, { recursive: true, force: true });
});

describe("ManifestValidator", () => {
    it("accepts the documented example", () => {
        const report = ManifestValidator.check(VALID);
        expect(report.list_problems).toEqual([]);
        expect(report.manifest).toMatchObject({
            id: "octo.pomodoro",
            min_rollrook: "0.7.0",
            list_permissions: ["raven", "agents.read", "net:api.github.com", "net:*.example.com"],
        });
    });

    it.each([
        ["pomodoro"],
        ["Octo.Pomodoro"],
        ["octo..pomodoro"],
        ["octo.pomo_doro"],
        [".octo.pomodoro"],
    ])("refuses the id %s", (id) => {
        expect(errors_of({ ...VALID, id })).toEqual(["id"]);
    });

    it.each([["1.2"], ["v1.2.0"], ["01.2.0"], ["1.2.0-"]])("refuses the version %s", (version) => {
        expect(errors_of({ ...VALID, version })).toEqual(["version"]);
    });

    it("accepts prerelease and build versions", () => {
        expect(errors_of({ ...VALID, version: "1.0.0-beta.2+build.7" })).toEqual([]);
    });

    it.each([
        ["storage"],
        ["agents.write"],
        ["calendar.write"],
        ["net:"],
        ["net:https://api.github.com"],
        ["net:API.github.com"],
        ["net:localhost"],
        ["net:*.com"],
        ["settings"],
        ["plugin"],
    ])("refuses the permission %s", (permission) => {
        expect(errors_of({ ...VALID, permissions: [permission] })).toEqual(["permissions"]);
    });

    it("requires id, name, version and views or main", () => {
        expect(errors_of({})).toEqual(["id", "name", "version", "main"]);
    });

    it("accepts audio, video, people and any site", () => {
        expect(errors_of({ ...VALID, permissions: ["audio", "video", "people.read", "net:*"] })).toEqual([]);
    });

    it("accepts the browser, local models, calendar and people writes", () => {
        expect(errors_of({ ...VALID, permissions: ["browser", "models:speech-to-text", "models:llm", "calendar.read", "people.write"] })).toEqual([]);
    });

    it("accepts the stage's focus, window titles, installed apps and sound activity", () => {
        expect(errors_of({ ...VALID, permissions: ["stage:focus", "stage:window-titles", "apps:list", "audio:activity"] })).toEqual([]);
    });

    it("accepts the camera", () => {
        expect(errors_of({ ...VALID, permissions: ["camera"] })).toEqual([]);
        expect(errors_of({ ...VALID, permissions: ["microphone"] })).toEqual(["permissions"]);
    });

    it("accepts reading the window groups", () => {
        expect(errors_of({ ...VALID, permissions: ["groups.read"] })).toEqual([]);
        expect(errors_of({ ...VALID, permissions: ["groups.write"] })).toEqual(["permissions"]);
    });

    it("refuses a stage permission RollRook does not know", () => {
        expect(errors_of({ ...VALID, permissions: ["stage:windows"] })).toEqual(["permissions"]);
    });

    it("refuses a model kind RollRook does not know", () => {
        const report = ManifestValidator.check({ ...VALID, permissions: ["models:embedding", "models:"] });
        const list_errors = report.list_problems.filter((problem) => problem.severity === "error");
        expect(list_errors.map((problem) => problem.field)).toEqual(["permissions", "permissions"]);
        expect(list_errors[0]?.message).toContain("no kind of model");
    });

    it("reads the older main as one dock view", () => {
        const report = ManifestValidator.check(VALID);
        expect(report.manifest?.list_views).toEqual([
            expect.objectContaining({ id: "main", slot: "dock", entry: "index.html", title: "Pomodoro" }),
        ]);
    });


    it("refuses main and icon outside the folder", () => {
        expect(errors_of({ ...VALID, main: "../index.html", icon: "/tmp/icon.png" })).toEqual(["main", "icon"]);
    });

    it("refuses an icon that is not PNG or SVG", () => {
        expect(errors_of({ ...VALID, icon: "icon.jpg" })).toEqual(["icon"]);
    });

    it("checks that main and icon exist in the folder", () => {
        expect(errors_of(VALID, folder)).toEqual(["main", "icon"]);
        writeFileSync(join(folder, "index.html"), "<!doctype html>");
        writeFileSync(join(folder, "icon.svg"), "<svg/>");
        expect(errors_of(VALID, folder)).toEqual([]);
    });

    it("refuses a PNG icon that is not square", () => {
        const png = Buffer.alloc(24);
        png.write("\x89PNG\r\n\x1a\n", 0, "latin1");
        png.write("IHDR", 12, "ascii");
        png.writeUInt32BE(64, 16);
        png.writeUInt32BE(32, 20);
        writeFileSync(join(folder, "index.html"), "");
        writeFileSync(join(folder, "icon.png"), png);
        expect(errors_of({ ...VALID, icon: "icon.png" }, folder)).toEqual(["icon"]);
        png.writeUInt32BE(64, 20);
        writeFileSync(join(folder, "icon.png"), png);
        expect(errors_of({ ...VALID, icon: "icon.png" }, folder)).toEqual([]);
    });

    it("warns about a publisher that is not the id's first part and unknown fields", () => {
        const report = ManifestValidator.check({ ...VALID, publisher: "someone", extra: true });
        expect(report.manifest).toBeDefined();
        expect(report.list_problems.map((problem) => `${problem.severity}:${problem.field}`)).toEqual([
            "warning:publisher",
            "warning:extra",
        ]);
    });

    it("reports a file that is not JSON", () => {
        writeFileSync(join(folder, ManifestValidator.MANIFEST_FILE), "{ nope");
        const report = ManifestValidator.read(folder);
        expect(report.manifest).toBeUndefined();
        expect(report.list_problems[0]?.field).toBe("manifest");
    });

    describe("views", () => {
        const VIEWS_MANIFEST = {
            id: "octo.pomodoro",
            name: "Pomodoro",
            version: "1.2.0",
            views: [
                { id: "panel", slot: "dock", entry: "index.html", title: "Pomodoro" },
                { id: "timer", slot: "footbar", entry: "timer.html", width: 120, align: "trailing", order: 2 },
                { id: "pick", slot: "popover", entry: "pick.html", width: 300, height: 360 },
            ],
        };

        it("accepts the documented example and ignores main beside views", () => {
            const report = ManifestValidator.check({ ...VIEWS_MANIFEST, main: "index.html" });
            expect(report.manifest?.list_views.map((view) => view.id)).toEqual(["panel", "timer", "pick"]);
            expect(report.list_problems).toEqual([expect.objectContaining({ field: "main", severity: "warning" })]);
        });

        it("checks that every entry exists in the folder", () => {
            writeFileSync(join(folder, "index.html"), "");
            writeFileSync(join(folder, "timer.html"), "");
            expect(errors_of(VIEWS_MANIFEST, folder)).toEqual(["views[2].entry"]);
        });

        it.each([
            [{ id: "Panel", slot: "dock", entry: "a.html" }, "views[0].id"],
            [{ id: "a", slot: "toolbar", entry: "a.html" }, "views[0].slot"],
            [{ id: "a", slot: "dock", entry: "../a.html" }, "views[0].entry"],
            [{ id: "a", slot: "footbar", entry: "a.html", width: 900 }, "views[0].width"],
            [{ id: "a", slot: "footbar", entry: "a.html", align: "center" }, "views[0].align"],
            [{ id: "a", slot: "dock", entry: "a.html", icon: "a.gif" }, "views[0].icon"],
        ])("refuses the view %j", (view, field) => {
            expect(errors_of({ ...VIEWS_MANIFEST, views: [view] })).toEqual([field]);
        });

        it("needs a popover's size, unique ids and a view that is not a popover", () => {
            expect(errors_of({ ...VIEWS_MANIFEST, views: [{ id: "a", slot: "popover", entry: "a.html" }] })).toEqual([
                "views[0].width",
                "views[0].height",
                "views",
            ]);
            expect(errors_of({
                ...VIEWS_MANIFEST,
                views: [
                    { id: "a", slot: "dock", entry: "a.html" },
                    { id: "a", slot: "footbar", entry: "b.html", width: "fill" },
                ],
            })).toEqual(["views[1].id"]);
        });

        it("warns about a field the slot does not take", () => {
            const report = ManifestValidator.check({
                ...VIEWS_MANIFEST,
                views: [{ id: "a", slot: "dock", entry: "a.html", width: 100 }],
            });
            expect(report.list_problems).toEqual([expect.objectContaining({ field: "views[0].width", severity: "warning" })]);
        });
        it("takes one settings view with a height, 320 by default", () => {
            const report = ManifestValidator.check({
                ...VIEWS_MANIFEST,
                views: [...VIEWS_MANIFEST.views, { id: "prefs", slot: "settings", entry: "prefs.html" }],
            });
            expect(report.list_problems).toEqual([]);
            expect(report.manifest?.list_views.at(-1)?.height).toBe(320);
        });

        it("refuses two settings views, a bad height, and a plugin with only popover and settings views", () => {
            expect(errors_of({
                ...VIEWS_MANIFEST,
                views: [
                    { id: "a", slot: "dock", entry: "a.html" },
                    { id: "b", slot: "settings", entry: "b.html", height: 900 },
                    { id: "c", slot: "settings", entry: "c.html" },
                ],
            })).toEqual(["views[1].height", "views"]);
            expect(errors_of({
                ...VIEWS_MANIFEST,
                views: [
                    { id: "b", slot: "settings", entry: "b.html" },
                    { id: "p", slot: "popover", entry: "p.html", width: 10, height: 10 },
                ],
            })).toEqual(["views"]);
        });
    });

    describe("settings", () => {
        const with_settings = (list_settings: unknown[]): object => ({ ...VALID, settings: list_settings });

        it("accepts every type", () => {
            const report = ManifestValidator.check(with_settings([
                { key: "minutes", type: "number", title: "Minutes", default: 25, min: 5, max: 120, step: 5 },
                { key: "label", type: "string", title: "Label", default: "Focus" },
                { key: "sound", type: "boolean", title: "Sound", default: true },
                { key: "mode", type: "enum", title: "Mode", options: [{ value: "a", title: "A" }], default: "a" },
                { key: "cities", type: "json", title: "Cities", default: [{ name: "Shanghai", timeZoneId: "Asia/Shanghai" }] },
            ]));
            expect(report.list_problems).toEqual([]);
            expect(report.manifest?.list_settings.map((setting) => setting.type)).toEqual(["number", "string", "boolean", "enum", "json"]);
        });

        it.each([
            [{ key: "", type: "string", title: "A" }, "settings[0].key"],
            [{ key: "a", type: "date", title: "A" }, "settings[0].type"],
            [{ key: "a", type: "string" }, "settings[0].title"],
            [{ key: "a", type: "number", title: "A", default: "5" }, "settings[0].default"],
            [{ key: "a", type: "enum", title: "A" }, "settings[0].options"],
            [{ key: "a", type: "enum", title: "A", options: [{ value: "x", title: "X" }], default: "y" }, "settings[0].default"],
            [{ key: "a", type: "number", title: "A", min: 10, max: 1 }, "settings[0].min"],
        ])("refuses the setting %j", (setting, field) => {
            expect(errors_of(with_settings([setting]))).toEqual([field]);
        });

        it("refuses two settings with one key", () => {
            expect(errors_of(with_settings([
                { key: "a", type: "string", title: "A" },
                { key: "a", type: "boolean", title: "B" },
            ]))).toEqual(["settings[1].key"]);
        });
    });

    describe("background view and contributions", () => {
        const TOOL = {
            name: "add_task",
            description: "Add a task.",
            input: { type: "object", properties: { title: { type: "string" } }, required: ["title"] },
        };
        const CONTRIBUTING = {
            id: "octo.tasks",
            name: "Tasks",
            version: "1.0.0",
            views: [
                { id: "list", slot: "dock", entry: "dock.html", title: "Tasks" },
                { id: "worker", slot: "background", entry: "background.html" },
            ],
            contributes: {
                calendar: { title: "Tasks" },
                raven: {
                    tools: [TOOL, { ...TOOL, name: "delete_task", description: "Delete a task.", confirm: true }],
                    skill: "skill.md",
                },
            },
        };

        it("reads a background view, the calendar, the tools and the skill", () => {
            const report = ManifestValidator.check(CONTRIBUTING);
            expect(report.list_problems).toEqual([]);
            expect(report.manifest?.list_views.map((view) => view.slot)).toEqual(["dock", "background"]);
            expect(report.manifest?.contributes).toEqual({
                calendar_title: "Tasks",
                mention_tool: undefined,
                group_stats_title: undefined,
                group_ticker_title: undefined,
                list_tools: [
                    { name: "add_task", description: "Add a task.", input: TOOL.input, is_confirmed: false },
                    { name: "delete_task", description: "Delete a task.", input: TOOL.input, is_confirmed: true },
                ],
                skill: "skill.md",
            });
        });

        it("takes a tool without input as one taking an object, and refuses too many tools or a long title", () => {
            const report = ManifestValidator.check({ ...CONTRIBUTING, contributes: { raven: { tools: [{ name: "list_groups", description: "List." }] } } });
            expect(report.manifest?.contributes.list_tools[0]?.input).toEqual({ type: "object" });
            const list_tools = Array.from({ length: 41 }, (_, index) => ({ ...TOOL, name: `tool_${index}` }));
            expect(errors_of({ ...CONTRIBUTING, contributes: { raven: { tools: list_tools } } })).toEqual(["contributes.raven.tools"]);
            expect(errors_of({ ...CONTRIBUTING, contributes: { calendar: { title: "x".repeat(41) } } })).toEqual(["contributes.calendar"]);
        });

        it("has no contributions when the manifest names none", () => {
            expect(ManifestValidator.check(VALID).manifest?.contributes).toEqual({
                calendar_title: undefined,
                mention_tool: undefined,
                group_stats_title: undefined,
                group_ticker_title: undefined,
                list_tools: [],
                skill: undefined,
            });
        });

        it("reads the tool that reads a mentioned item, and refuses one it does not declare", () => {
            const report = ManifestValidator.check({
                ...CONTRIBUTING,
                contributes: { ...CONTRIBUTING.contributes, mentions: { tool: "add_task" } },
            });
            expect(report.manifest?.contributes.mention_tool).toBe("add_task");
            expect(report.list_problems.map((problem) => [problem.field, problem.severity])).toEqual([["contributes.mentions.tool", "warning"]]);
            expect(errors_of({ ...CONTRIBUTING, contributes: { ...CONTRIBUTING.contributes, mentions: { tool: "read_task" } } })).toEqual(["contributes.mentions.tool"]);
            expect(errors_of({ ...CONTRIBUTING, contributes: { ...CONTRIBUTING.contributes, mentions: "add_task" } })).toEqual(["contributes.mentions"]);
        });

        it("reads the group stats' and ticker's titles with groups.read", () => {
            const report = ManifestValidator.check({
                ...VALID,
                permissions: ["groups.read"],
                contributes: { groupStats: { title: "Tasks" }, groupTicker: { title: "x".repeat(40) } },
            });
            expect(report.list_problems).toEqual([]);
            expect(report.manifest?.contributes.group_stats_title).toBe("Tasks");
            expect(report.manifest?.contributes.group_ticker_title).toBe("x".repeat(40));
        });

        it("refuses group stats and a ticker without groups.read", () => {
            expect(errors_of({ ...VALID, contributes: { groupStats: { title: "Tasks" }, groupTicker: { title: "Tasks" } } }))
                .toEqual(["contributes.groupStats", "contributes.groupTicker"]);
        });

        it("refuses a group stats or ticker title that is missing, empty or long", () => {
            const with_groups = { ...VALID, permissions: ["groups.read"] };
            expect(errors_of({ ...with_groups, contributes: { groupStats: {} } })).toEqual(["contributes.groupStats"]);
            expect(errors_of({ ...with_groups, contributes: { groupStats: "Tasks" } })).toEqual(["contributes.groupStats"]);
            expect(errors_of({ ...with_groups, contributes: { groupTicker: { title: " " } } })).toEqual(["contributes.groupTicker"]);
            expect(errors_of({ ...with_groups, contributes: { groupTicker: { title: "x".repeat(41) } } })).toEqual(["contributes.groupTicker"]);
        });

        it("checks that the skill exists in the folder", () => {
            writeFileSync(join(folder, "dock.html"), "");
            writeFileSync(join(folder, "background.html"), "");
            expect(errors_of(CONTRIBUTING, folder)).toEqual(["contributes.raven.skill"]);
            writeFileSync(join(folder, "skill.md"), "# Tasks");
            expect(errors_of(CONTRIBUTING, folder)).toEqual([]);
        });

        it.each([
            [{ ...TOOL, name: "addTask" }, "contributes.raven.tools[0].name"],
            [{ ...TOOL, description: "" }, "contributes.raven.tools[0].description"],
            [{ ...TOOL, input: { type: "string" } }, "contributes.raven.tools[0].input"],
            [{ ...TOOL, input: [] }, "contributes.raven.tools[0].input"],
            [{ ...TOOL, confirm: "yes" }, "contributes.raven.tools[0].confirm"],
            [{ ...TOOL, name: "add__task" }, "contributes.raven.tools[0].name"],
            [{ ...TOOL, name: "add_task_" }, "contributes.raven.tools[0].name"],
            [{ ...TOOL, name: `a${"_b".repeat(16)}` }, "contributes.raven.tools[0].name"],
        ])("refuses the tool %j", (tool, field) => {
            expect(errors_of({ ...CONTRIBUTING, contributes: { raven: { tools: [tool] } } })).toEqual([field]);
        });

        it("refuses two tools with one name, a skill that is not Markdown and a calendar without a title", () => {
            expect(errors_of({
                ...CONTRIBUTING,
                contributes: {
                    calendar: {},
                    raven: { tools: [TOOL, TOOL], skill: "skill.txt" },
                },
            })).toEqual(["contributes.calendar", "contributes.raven.tools[1].name", "contributes.raven.skill"]);
        });

        it("needs a background view for tools, warns without one for the calendar, and takes only one", () => {
            const list_views = [{ id: "list", slot: "dock", entry: "dock.html" }];
            const report = ManifestValidator.check({ ...CONTRIBUTING, views: list_views });
            expect(report.list_problems.map((problem) => [problem.field, problem.severity])).toEqual([
                ["contributes.calendar", "warning"],
                ["contributes.raven.tools", "error"],
            ]);
            expect(errors_of({
                ...CONTRIBUTING,
                views: [...CONTRIBUTING.views, { id: "worker-2", slot: "background", entry: "b.html" }],
            })).toEqual(["views"]);
            expect(errors_of({
                ...CONTRIBUTING,
                views: [{ id: "worker", slot: "background", entry: "background.html" }],
                contributes: {},
            })).toEqual(["views"]);
        });

        it("warns about a background view's fields and unknown contributions", () => {
            const report = ManifestValidator.check({
                ...CONTRIBUTING,
                views: [CONTRIBUTING.views[0], { id: "worker", slot: "background", entry: "background.html", title: "Worker" }],
                contributes: { ...CONTRIBUTING.contributes, menus: [] },
            });
            expect(report.list_problems.map((problem) => [problem.field, problem.severity])).toEqual([
                ["views[1].title", "warning"],
                ["contributes.menus", "warning"],
            ]);
        });
    });
});
