import { afterEach, describe, expect, it } from "vitest";
import {
    AppsApi,
    FilesApi,
    PermissionError,
    StageApi,
    Wire,
    apps,
    audio,
    events,
    files,
    stage,
} from "../src/index.js";
import type { AudioActivity, StageFocus } from "../src/index.js";
import { MockHost } from "../src/mock/index.js";

const MANIFEST = {
    id: "test.stage",
    name: "Stage test",
    version: "1.0.0",
    views: [{ id: "bar", slot: "footbar", entry: "index.html" }],
    permissions: ["stage:focus", "apps:list", "audio:activity"],
};

let host: MockHost | undefined;

function install(list_permissions: string[]): MockHost {
    localStorage.clear();
    const installed = MockHost.install({
        manifest: { ...MANIFEST, permissions: list_permissions },
        show_toolbar: false,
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
});

describe("Wire.stage_focus", () => {
    it("reads a window, a page, the stage and nothing", () => {
        expect(Wire.stage_focus({ kind: "window", bundleId: "com.apple.TextEdit", appName: "TextEdit", title: "a.txt" })).toEqual({
            kind: "window",
            bundle_id: "com.apple.TextEdit",
            app_name: "TextEdit",
            title: "a.txt",
        });
        expect(Wire.stage_focus({ kind: "page", page: "agent", agentId: "a1" })).toEqual({
            kind: "page",
            page: "agent",
            agent_id: "a1",
            plugin_id: undefined,
            view_id: undefined,
        });
        expect(Wire.stage_focus({ kind: "stage" })).toEqual({ kind: "stage" });
        expect(Wire.stage_focus({ kind: "none" })).toEqual({ kind: "none" });
    });

    it("reads a window without a title or bundle id", () => {
        expect(Wire.stage_focus({ kind: "window", appName: "tool" })).toEqual({
            kind: "window",
            bundle_id: undefined,
            app_name: "tool",
            title: undefined,
        });
    });

    it("reads a kind newer than this SDK as none", () => {
        expect(Wire.stage_focus({ kind: "hologram" })).toEqual({ kind: "none" });
    });
});

describe("StageApi.is_same", () => {
    it("compares windows by app and title, pages by page and target", () => {
        const window_a: StageFocus = { kind: "window", bundle_id: "a", app_name: "A", title: "x" };
        expect(StageApi.is_same(window_a, { ...window_a })).toBe(true);
        expect(StageApi.is_same(window_a, { ...window_a, title: "y" })).toBe(false);
        expect(StageApi.is_same({ kind: "stage" }, { kind: "stage" })).toBe(true);
        expect(StageApi.is_same({ kind: "stage" }, { kind: "none" })).toBe(false);
        expect(StageApi.is_same(
            { kind: "page", page: "mail", agent_id: undefined, plugin_id: undefined, view_id: undefined },
            { kind: "page", page: "calendar", agent_id: undefined, plugin_id: undefined, view_id: undefined },
        )).toBe(false);
    });
});

describe("stage in the mock host", () => {
    it("gives the focus without the title unless window titles are granted", async () => {
        install(["stage:focus"]);
        const focus = await stage.focus();
        expect(focus.kind).toBe("window");
        expect(focus.kind === "window" ? focus.title : "").toBeUndefined();
        host?.uninstall();
        install(["stage:focus", "stage:window-titles"]);
        const titled = await stage.focus();
        expect(titled.kind === "window" ? titled.title : undefined).toBe("Notes.txt");
    });

    it("refuses the focus without stage:focus", async () => {
        install([]);
        await expect(stage.focus()).rejects.toBeInstanceOf(PermissionError);
    });

    it("sends stage.focus once per change, not for a title it does not show", () => {
        const mock = install(["stage:focus"]);
        const list_seen: StageFocus[] = [];
        const unsubscribe = events.on("stage.focus", (focus: StageFocus) => list_seen.push(focus));
        mock.set_focus({ kind: "window", bundleId: "com.apple.TextEdit", appName: "TextEdit", title: "Other.txt" });
        mock.set_focus({ kind: "page", page: "mail" });
        mock.set_focus({ kind: "page", page: "mail" });
        mock.set_focus({ kind: "stage" });
        unsubscribe();
        expect(list_seen.map((focus: StageFocus) => focus.kind)).toEqual(["page", "stage"]);
    });
});

describe("apps", () => {
    it("lists the installed apps with their paths", async () => {
        install(["apps:list"]);
        const list_apps = await apps.list();
        expect(list_apps.length).toBeGreaterThan(5);
        expect(list_apps.find((app) => app.bundle_id === "com.apple.TextEdit")?.path).toBe("/System/Applications/TextEdit.app");
    });

    it("refuses the list without apps:list", async () => {
        install([]);
        await expect(apps.list()).rejects.toBeInstanceOf(PermissionError);
    });

    it("gives an icon's URL without a call, clamped in size", () => {
        install([]);
        expect(apps.icon("com.apple.Music")).toMatch(/^data:image\/svg\+xml,/);
        expect(new AppsApi().icon("x", 9000)).toMatch(/^data:/);
    });
});

describe("audio.activity", () => {
    it("is granted by audio:activity and sends each change once", async () => {
        const mock = install(["audio:activity"]);
        expect(await audio.activity()).toEqual({ is_playing: false, list_apps: [] });
        const list_seen: AudioActivity[] = [];
        events.on("audio.activity", (activity: AudioActivity) => list_seen.push(activity));
        mock.set_audio_activity([{ bundleId: "com.apple.Music", name: "Music" }]);
        mock.set_audio_activity([{ bundleId: "com.apple.Music", name: "Music" }]);
        mock.set_audio_activity([]);
        expect(list_seen.map((activity: AudioActivity) => activity.is_playing)).toEqual([true, false]);
        expect(list_seen[0]?.list_apps[0]?.name).toBe("Music");
    });

    it("is granted by audio too, and refused without either", async () => {
        install(["audio"]);
        expect((await audio.activity()).is_playing).toBe(false);
        host?.uninstall();
        install([]);
        await expect(audio.activity()).rejects.toBeInstanceOf(PermissionError);
    });
});

describe("file grants", () => {
    it("picks a folder, lists it, keeps it and lets it go", async () => {
        install([]);
        const list_picked = await files.pick({ kind: "folder", list_types: ["public.audio"] });
        expect(list_picked).toHaveLength(1);
        const grant = list_picked[0];
        expect(grant?.is_directory).toBe(true);
        const listing = await files.list_grant(grant?.id ?? "", { is_recursive: true });
        expect(listing.list_entries.length).toBeGreaterThan(0);
        expect(listing.is_truncated).toBe(false);
        expect((await files.grants()).map((item) => item.id)).toEqual([grant?.id]);
        await files.revoke_grant(grant?.id ?? "");
        expect(await files.grants()).toEqual([]);
    });

    it("builds a grant's URL under the plugin's own origin, each part encoded", () => {
        expect(FilesApi.grant_url("rollrook.bgm", "g1", "Albums/Side A/01 #1.mp3"))
            .toBe("rollrook-plugin://rollrook.bgm/.rollrook/grants/g1/Albums/Side%20A/01%20%231.mp3");
        expect(FilesApi.grant_url("rollrook.bgm", "g2")).toBe("rollrook-plugin://rollrook.bgm/.rollrook/grants/g2");
    });

    it("sends the pick options as the host takes them", () => {
        expect(Wire.pick_options_to_wire({ kind: "folder", is_multiple: true, list_types: ["mp3"], prompt: "Use" })).toEqual({
            kind: "folder",
            multiple: true,
            types: ["mp3"],
            prompt: "Use",
        });
        expect(Wire.pick_options_to_wire({})).toEqual({ kind: "files", multiple: false });
    });
});
