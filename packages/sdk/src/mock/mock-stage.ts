import type { JsonObject, JsonValue } from "../types.js";
import { Wire } from "../wire.js";

/**
 * The mock host's stand-in for what RollRook knows of the Mac around the
 * stage: what is in front of the stage, the apps installed, which apps make
 * sound, and the files and folders the user picked for the plugin. The front
 * and the sound start at samples and change only when a test or the page
 * says so (`MockHost.set_focus`, `MockHost.set_audio_activity`); each change
 * is sent once, as RollRook does, and not when the value stays the same.
 */
export class MockStage {
    /** The apps `apps.list` gives. */
    static readonly LIST_APPS: readonly JsonObject[] = [
        { name: "Calendar", bundleId: "com.apple.iCal", path: "/System/Applications/Calendar.app" },
        { name: "Figma", bundleId: "com.figma.Desktop", path: "/Applications/Figma.app" },
        { name: "Finder", bundleId: "com.apple.finder", path: "/System/Library/CoreServices/Finder.app" },
        { name: "Google Chrome", bundleId: "com.google.Chrome", path: "/Applications/Google Chrome.app" },
        { name: "Mail", bundleId: "com.apple.mail", path: "/System/Applications/Mail.app" },
        { name: "Music", bundleId: "com.apple.Music", path: "/System/Applications/Music.app" },
        { name: "Notes", bundleId: "com.apple.Notes", path: "/System/Applications/Notes.app" },
        { name: "Safari", bundleId: "com.apple.Safari", path: "/Applications/Safari.app" },
        { name: "Slack", bundleId: "com.tinyspeck.slackmacgap", path: "/Applications/Slack.app" },
        { name: "Terminal", bundleId: "com.apple.Terminal", path: "/System/Applications/Utilities/Terminal.app" },
        { name: "TextEdit", bundleId: "com.apple.TextEdit", path: "/System/Applications/TextEdit.app" },
        { name: "Visual Studio Code", bundleId: "com.microsoft.VSCode", path: "/Applications/Visual Studio Code.app" },
        { name: "Xcode", bundleId: "com.apple.dt.Xcode", path: "/Applications/Xcode.app" },
        { name: "Zoom", bundleId: "us.zoom.xos", path: "/Applications/zoom.us.app" },
    ];

    /** The tracks of a folder the mock pretends the user picked. */
    static readonly LIST_SAMPLE_TRACKS: readonly string[] = [
        "01 Morning Light.m4a",
        "02 Slow Tide.m4a",
        "03 Paper Boats.mp3",
        "04 Glasshouse.mp3",
        "05 Late Train.flac",
    ];

    /** The track a single picked file pretends to be. */
    static readonly SAMPLE_FILE_NAME = "Focus Loop.mp3";

    /** The size the mock gives every sample track, in bytes. */
    static readonly SAMPLE_TRACK_BYTES = 4_200_000;

    private focus: JsonObject = {
        kind: "window",
        bundleId: "com.apple.TextEdit",
        appName: "TextEdit",
        title: "Notes.txt",
    };
    private activity: JsonObject = { isPlaying: false, apps: [] };
    private grant_count = 0;
    private readonly storage_key: string;
    private readonly emit: (name: string, payload: JsonValue) => void;

    /**
     * @param storage_key - the `localStorage` key the grants are kept under
     * @param emit - delivers an event to the page
     */
    constructor(storage_key: string, emit: (name: string, payload: JsonValue) => void) {
        this.storage_key = storage_key;
        this.emit = emit;
    }

    /**
     * @param method - the method called
     * @param params - its parameters
     * @param map_options - whether the plugin may see window titles
     * @returns the reply, or undefined for a method this stand-in does not answer
     */
    handle(method: string, params: Record<string, unknown>, map_options: { is_title_granted: boolean }): JsonValue | undefined {
        switch (method) {
            case "stage.focus":
                return this.shown_focus(map_options.is_title_granted);
            case "apps.list":
                return { apps: [...MockStage.LIST_APPS] };
            case "audio.activity":
                return this.activity;
            case "files.pick":
                return this.pick(params);
            case "files.grants":
                return { grants: this.grants() };
            case "files.listGrant":
                return this.list_grant(params);
            case "files.revokeGrant":
                return this.revoke(params);
            default:
                return undefined;
        }
    }

    /**
     * Put something else in front, sending `stage.focus` when what the plugin sees changes.
     *
     * @param focus - the focus in wire form
     * @param is_title_granted - whether the plugin may see window titles
     */
    change_focus(focus: JsonObject, is_title_granted: boolean): void {
        const before = JSON.stringify(this.shown_focus(is_title_granted));
        this.focus = focus;
        const after = this.shown_focus(is_title_granted);
        if (JSON.stringify(after) !== before) {
            this.emit("stage.focus", after);
        }
    }

    /**
     * Change which apps make sound, sending `audio.activity` when it changes.
     *
     * @param list_apps - the apps making sound, in wire form
     */
    change_activity(list_apps: JsonObject[]): void {
        const activity: JsonObject = { isPlaying: list_apps.length > 0, apps: list_apps };
        if (JSON.stringify(activity) !== JSON.stringify(this.activity)) {
            this.activity = activity;
            this.emit("audio.activity", activity);
        }
    }

    private shown_focus(is_title_granted: boolean): JsonObject {
        if (this.focus["kind"] !== "window" || is_title_granted) {
            return this.focus;
        }
        const { title: _title, ...map_rest } = this.focus;
        return map_rest;
    }

    private grants(): JsonObject[] {
        const stored = localStorage.getItem(this.storage_key);
        const value: unknown = stored === null ? [] : JSON.parse(stored);
        return Array.isArray(value) ? value.filter((item: unknown): item is JsonObject => Wire.is_record(item) && Wire.is_json(item)) : [];
    }

    private pick(params: Record<string, unknown>): JsonValue {
        const is_folder = params["kind"] === "folder";
        this.grant_count += 1;
        const grant: JsonObject = {
            id: `mock-${Date.now().toString(36)}-${this.grant_count}`,
            name: is_folder ? "Sample Music" : MockStage.SAMPLE_FILE_NAME,
            isDirectory: is_folder,
        };
        localStorage.setItem(this.storage_key, JSON.stringify([...this.grants(), grant]));
        return { grants: [grant] };
    }

    private list_grant(params: Record<string, unknown>): JsonValue {
        const grant = this.grants().find((item: JsonObject) => item["id"] === params["id"]);
        if (grant === undefined) {
            throw new Error("invalid: no such grant");
        }
        if (grant["isDirectory"] !== true) {
            const name = typeof grant["name"] === "string" ? grant["name"] : MockStage.SAMPLE_FILE_NAME;
            return { entries: [{ path: "", name, isDirectory: false, size: MockStage.SAMPLE_TRACK_BYTES }], isTruncated: false };
        }
        const list_entries = MockStage.LIST_SAMPLE_TRACKS.map((name: string) => ({
            path: name,
            name,
            isDirectory: false,
            size: MockStage.SAMPLE_TRACK_BYTES,
        }));
        return { entries: list_entries, isTruncated: false };
    }

    private revoke(params: Record<string, unknown>): JsonValue {
        localStorage.setItem(this.storage_key, JSON.stringify(this.grants().filter((item: JsonObject) => item["id"] !== params["id"])));
        return {};
    }
}
