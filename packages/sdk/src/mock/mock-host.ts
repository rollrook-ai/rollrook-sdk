import { AssetsApi } from "../assets.js";
import { AssistantApi } from "../assistant.js";
import { Bridge } from "../bridge.js";
import type { BridgeHandler } from "../bridge.js";
import { CalendarApi } from "../calendar.js";
import { ContextApi } from "../context.js";
import { InvalidParamsError } from "../errors.js";
import { Events } from "../events.js";
import { GroupsApi } from "../groups.js";
import { MentionsApi } from "../mentions.js";
import { StorageApi } from "../storage.js";
import { ThemeApi } from "../theme.js";
import type {
    CalendarItem,
    CalendarMove,
    GroupStat,
    JsonObject,
    JsonValue,
    MentionItem,
    RavenAnswer,
    StatTone,
    TickerItem,
    ToolContext,
    ToolPhase,
    ViewGroup,
    ViewSlot,
    WindowGroup,
} from "../types.js";
import { Wire } from "../wire.js";
import { MockBrowser } from "./mock-browser.js";
import { MockModels } from "./mock-models.js";
import { MockSamples } from "./samples.js";
import { MockStage } from "./mock-stage.js";
import { MockToolbar } from "./toolbar.js";

/** How the mock host is set up. */
export interface MockHostOptions {
    /** The plugin's `rollrook-plugin.json`: its id, version, views, settings and permissions are used. */
    manifest?: unknown;
    /** The permissions to grant, instead of the manifest's; all are granted when neither is given. */
    list_permissions?: string[];
    /** The view this page is; by default the `rr-view` query parameter, the view whose entry is this page, or the first view. */
    view_id?: string;
    /** Start in the dark theme. Defaults to the theme last switched to, then the browser's preference. */
    is_dark?: boolean;
    /** Start in the high-contrast theme. */
    is_high_contrast?: boolean;
    /** How long Raven thinks before it starts answering, in milliseconds. */
    raven_delay_ms?: number;
    /** Show the floating toolbar with the theme and visibility switches. Defaults to true in a top-level page. */
    show_toolbar?: boolean;
    /** The RollRook version the mock reports. */
    app_version?: string;
    /**
     * The window group the view is in: a sidebar view's tab group, null by
     * default; for a dock or footbar view of a plugin granted `groups.read`,
     * the group its stage shows, the first sample group by default. A dock
     * or footbar view without `groups.read` has none.
     */
    group?: ViewGroup | null;
}

/** A view of the manifest, as the mock reads it. */
export interface MockView {
    id: string;
    slot: ViewSlot;
    entry: string;
    width: number | undefined;
    height: number | undefined;
}

/**
 * A stand-in for RollRook in an ordinary browser, so a plugin can be built
 * with `vite dev`. It installs the same bridge RollRook does
 * (`window.webkit.messageHandlers.rollrook`, `window.__rollrook`, the theme's
 * CSS variables) and answers every method: storage, files and settings live
 * in `localStorage`, Raven gives canned answers with `raven.turn` events,
 * agents, usage and audio return sample data that moves, popovers open as
 * an overlay, and instances in other frames and tabs of the same origin
 * reach one another through a broadcast channel. A plugin with a background
 * view gets it running in a hidden frame of one open page, which answers
 * assistant tools (`call_tool`) and `calendar.move`; calendar items,
 * mention items and group stats and tickers are kept in `localStorage` and
 * read with `calendar_items`, `mention_items`, `group_stats` and
 * `group_tickers`. Window groups start as three samples, changed with
 * `change_groups`.
 */
export class MockHost {
    /** The prefix of every `localStorage` key the mock writes. */
    static readonly STORAGE_PREFIX = "rollrook-mock";

    /** The `localStorage` key that remembers the theme the toolbar switched to. */
    static readonly THEME_KEY = "rollrook-mock/theme";

    /** The `localStorage` key that remembers whether the high-contrast theme is on. */
    static readonly CONTRAST_KEY = "rollrook-mock/high-contrast";

    /** The query parameter naming the view a page is. */
    static readonly VIEW_PARAMETER = "rr-view";

    /** The id of the `<style>` holding the theme's variables, as RollRook names it. */
    static readonly THEME_STYLE_ID = "rollrook-theme";

    /** The permissions every plugin has without asking. */
    static readonly LIST_DEFAULT_PERMISSIONS = ["context", "storage", "files", "settings", "ui", "system", "plugin"];

    /** Raven's default delay before answering. */
    static readonly RAVEN_DELAY_MS = 900;

    /** How many pieces Raven's answer streams in. */
    static readonly RAVEN_CHUNK_COUNT = 8;

    /** The time between two streamed pieces. */
    static readonly RAVEN_CHUNK_INTERVAL_MS = 90;

    /** The largest total size of the storage values, as the host enforces it. */
    static readonly STORAGE_MAX_BYTES = 5 * 1024 * 1024;

    /** How long a usage read takes in the mock. */
    static readonly USAGE_READ_MS = 1200;

    /** How often the mock reads usage by itself. */
    static readonly USAGE_INTERVAL_MS = 30_000;

    /** How often the meters send levels, about 30 times a second. */
    static readonly METER_INTERVAL_MS = 33;

    /** The message a popover frame posts to its opener to close. */
    static readonly CLOSE_POPOVER_MESSAGE = "rollrook-mock/close-popover";

    /** The lock the page running the background view holds, so only one page of the origin runs it. */
    static readonly BACKGROUND_LOCK_PREFIX = "rollrook-mock/background";

    /** The message a popover or settings view in a frame sends its opener to change its height. */
    static readonly HEIGHT_MESSAGE = "rollrook-mock/height";

    /** A settings view's height when its manifest gives none. */
    static readonly SETTINGS_DEFAULT_HEIGHT = 320;

    /** The width of the sheet a settings view shows in, as Settings' pane. */
    static readonly SETTINGS_SHEET_WIDTH = 520;

    /** The longest title and detail `ui.context` takes. */
    static readonly CONTEXT_TITLE_MAX = 80;

    static readonly CONTEXT_DETAIL_MAX = 2000;

    /** The smallest and largest page side `ui.exportPDF` takes, in points. */
    static readonly PDF_SIDE_MIN = 72;

    static readonly PDF_SIDE_MAX = 4000;

    /** The largest a popover or settings view may be. */
    static readonly VIEW_MAX_SIZE = 800;

    /** The prefix of a local model kind's permission. */
    static readonly MODELS_PREFIX = "models:";

    /** The permission that gives a page the camera. */
    static readonly CAMERA_PERMISSION = "camera";

    /** The prefix of a file's text that holds bytes, base64, rather than text. */
    static readonly BYTES_MARKER = "\u0000rollrook-bytes:";

    /** The most bytes one `files.readBytes` gives. */
    static readonly READ_MAX_BYTES = 16 * 1024 * 1024;

    private static installed: MockHost | undefined = undefined;

    private readonly plugin_id: string;
    private readonly plugin_version: string;
    private readonly app_version: string;
    private readonly instance_id: string;
    private readonly view: MockView;
    private readonly list_views: MockView[];
    private readonly map_setting_defaults: JsonObject;
    private readonly set_permissions: Set<string> | undefined;
    private readonly raven_delay_ms: number;
    private readonly map_conversations = new Map<string, RavenAnswer>();
    private readonly set_timeouts = new Set<ReturnType<typeof setTimeout>>();
    private readonly set_intervals = new Set<ReturnType<typeof setInterval>>();
    private readonly toolbar: MockToolbar | undefined;
    private readonly channel: BroadcastChannel | undefined;
    private readonly list_tracks: JsonObject[];
    private readonly browser: MockBrowser;
    private readonly models: MockModels;
    private readonly stage: MockStage;
    private readonly list_added_people: JsonObject[] = [];
    private readonly on_window_message = (event: MessageEvent): void => this.receive_window_message(event);
    private popover: HTMLElement | undefined = undefined;
    private meter_timer: ReturnType<typeof setInterval> | undefined = undefined;
    private background_frame: HTMLIFrameElement | undefined = undefined;
    private release_background: (() => void) | undefined = undefined;
    private is_dark: boolean;
    private is_high_contrast: boolean;
    private is_shown = true;
    private is_audio_enabled = true;
    private is_usage_refreshing = false;
    private usage_read_at = new Date();
    private conversation_count = 0;
    private reported_width: number | undefined = undefined;
    private shown_context: { title: string; detail: string } | undefined = undefined;
    private group: ViewGroup | null;
    private list_window_groups: WindowGroup[];
    private readonly is_mentions_declared: boolean;
    private readonly is_group_stats_declared: boolean;
    private readonly is_group_ticker_declared: boolean;

    private native_get_user_media: MediaDevices["getUserMedia"] | undefined = undefined;

    private constructor(options: MockHostOptions) {
        const manifest = Wire.is_record(options.manifest) ? options.manifest : {};
        this.plugin_id = typeof manifest["id"] === "string" ? manifest["id"] : "dev.plugin";
        this.plugin_version = typeof manifest["version"] === "string" ? manifest["version"] : "0.0.0";
        this.app_version = options.app_version ?? "0.7.0";
        this.is_mentions_declared = options.manifest === undefined || MockHost.declares(manifest, "mentions");
        this.is_group_stats_declared = options.manifest === undefined || MockHost.declares(manifest, "groupStats");
        this.is_group_ticker_declared = options.manifest === undefined || MockHost.declares(manifest, "groupTicker");
        this.instance_id = `mock-${Math.random().toString(36).slice(2, 10)}`;
        this.list_views = MockHost.read_views(manifest);
        this.view = MockHost.pick_view(this.list_views, options.view_id);
        this.map_setting_defaults = MockHost.read_setting_defaults(manifest);
        this.set_permissions = MockHost.granted_permissions(options);
        this.list_window_groups = MockSamples.LIST_WINDOW_GROUPS.map((group: JsonObject) => Wire.view_group(group));
        this.group = this.starting_group(options.group);
        this.raven_delay_ms = options.raven_delay_ms ?? MockHost.RAVEN_DELAY_MS;
        this.is_dark = options.is_dark ?? MockHost.stored_flag(MockHost.THEME_KEY, "dark") ?? MockHost.prefers_dark();
        this.is_high_contrast = options.is_high_contrast ?? MockHost.stored_flag(MockHost.CONTRAST_KEY, "on") ?? false;
        this.list_tracks = this.sample_tracks();
        this.browser = new MockBrowser((name: string, payload: JsonValue) => this.emit(name, payload));
        this.models = new MockModels(
            (name: string, payload: JsonValue) => this.emit(name, payload),
            (action: () => void, delay_ms: number) => this.later(action, delay_ms),
            (kind: string) => this.set_permissions === undefined || this.set_permissions.has(`${MockHost.MODELS_PREFIX}${kind}`),
        );
        this.stage = new MockStage(
            `${MockHost.STORAGE_PREFIX}/${this.plugin_id}/grants`,
            (name: string, payload: JsonValue) => this.emit(name, payload),
        );
        this.channel = typeof BroadcastChannel === "function"
            ? new BroadcastChannel(`${MockHost.STORAGE_PREFIX}/${this.plugin_id}`)
            : undefined;
        const is_top = typeof window === "undefined" || window.top === window;
        this.toolbar = options.show_toolbar ?? is_top
            ? new MockToolbar({
                on_toggle_theme: () => this.toggle_theme(),
                on_toggle_contrast: () => this.toggle_contrast(),
                on_open_settings: this.list_views.some((view: MockView) => view.slot === "settings")
                    ? () => this.open_settings_view()
                    : undefined,
                on_toggle_visibility: () => this.show(!this.is_shown),
            })
            : undefined;
    }

    /**
     * Install the mock host on the page, unless RollRook's own bridge is
     * there already.
     *
     * @param options - the manifest, the view, permissions and behaviour
     * @returns the mock host, or undefined inside RollRook
     */
    static install(options: MockHostOptions = {}): MockHost | undefined {
        if (Bridge.is_available()) {
            return undefined;
        }
        const host = new MockHost(options);
        host.attach();
        MockHost.installed = host;
        return host;
    }

    /**
     * The mock host installed on this page, so a test or a script can drive
     * it as RollRook would.
     *
     * @returns the host, or undefined when none is installed
     */
    static current(): MockHost | undefined {
        return MockHost.installed;
    }

    /** The view this page is, as the mock picked it from the manifest. */
    get current_view(): MockView {
        return this.view;
    }

    /** What a sidebar view last told the assistant it shows with `ui.context`, or undefined. */
    get page_context_shown(): { title: string; detail: string } | undefined {
        return this.shown_context;
    }

    /** The width a footbar view last reported with `ui.width`, or undefined. */
    get width(): number | undefined {
        return this.reported_width;
    }

    /** Remove the bridge, the theme, the toolbar, the popover and every pending timer. */
    uninstall(): void {
        for (const timer of this.set_timeouts) {
            clearTimeout(timer);
        }
        for (const timer of this.set_intervals) {
            clearInterval(timer);
        }
        this.set_timeouts.clear();
        this.set_intervals.clear();
        this.stop_meters();
        this.close_popover();
        this.release_background?.();
        this.release_background = undefined;
        this.background_frame?.remove();
        this.background_frame = undefined;
        this.channel?.close();
        window.removeEventListener("message", this.on_window_message);
        this.ungate_camera();
        this.toolbar?.remove();
        document.getElementById(MockHost.THEME_STYLE_ID)?.remove();
        Reflect.deleteProperty(globalThis, "webkit");
        Reflect.deleteProperty(globalThis, ContextApi.GLOBAL_NAME);
        if (MockHost.installed === this) {
            MockHost.installed = undefined;
        }
    }

    /** Switch between the light and the dark theme, as the user would in RollRook. */
    toggle_theme(): void {
        this.is_dark = !this.is_dark;
        localStorage.setItem(MockHost.THEME_KEY, this.is_dark ? "dark" : "light");
        this.change_theme();
        this.channel?.postMessage({ kind: "theme", isDark: this.is_dark, isHighContrast: this.is_high_contrast });
    }

    /** Switch the high-contrast theme on or off. */
    toggle_contrast(): void {
        this.is_high_contrast = !this.is_high_contrast;
        localStorage.setItem(MockHost.CONTRAST_KEY, this.is_high_contrast ? "on" : "off");
        this.change_theme();
        this.channel?.postMessage({ kind: "theme", isDark: this.is_dark, isHighContrast: this.is_high_contrast });
    }

    /**
     * Show or hide the view, as RollRook does when the user switches tabs.
     *
     * @param is_shown - whether the view is shown
     */
    show(is_shown: boolean): void {
        this.is_shown = is_shown;
        this.toolbar?.render_visibility(is_shown);
        this.emit("visibility", { isShown: is_shown });
    }

    /**
     * Deliver an event through `window.__rollrookEvent`, as RollRook does.
     *
     * @param name - the event's name
     * @param payload - the payload in wire form
     */
    emit(name: string, payload: JsonValue): void {
        const receiver: unknown = Reflect.get(globalThis, Events.RECEIVER_NAME);
        if (typeof receiver === "function") {
            receiver(name, payload);
        }
    }

    /**
     * Put another window or page in front of the stage, as the user would in
     * RollRook; `stage.focus` is sent when what the plugin sees changes.
     *
     * @param focus - the focus in wire form: `{ kind: "window", bundleId, appName, title }`,
     *   `{ kind: "page", page }`, `{ kind: "stage" }` or `{ kind: "none" }`
     */
    set_focus(focus: JsonObject): void {
        this.stage.change_focus(focus, this.is_granted("stage:window-titles"));
    }

    /**
     * Move the view's tab to another window group, or rename its group, as
     * the user would in RollRook: the context's `group` changes and
     * `view.group` is sent.
     *
     * @param group - the window group the tab is in now
     */
    move_to_group(group: ViewGroup): void {
        this.change_view_group(group);
    }

    /**
     * Switch the stage to another window group, or to none, as the user
     * would in RollRook: every dock and footbar view of a plugin granted
     * `groups.read`, in every open page, gets the group as its context's
     * `group` and `view.group`.
     *
     * @param group - the group the stage shows now, null for none
     */
    switch_stage_group(group: ViewGroup | null): void {
        const payload: JsonObject = { group: group === null ? null : { id: group.id, name: group.name } };
        this.channel?.postMessage({ kind: "stage.group", payload });
        this.receive_stage_group(payload);
    }

    /**
     * Add, remove, rename or reorder window groups, as the user would in
     * RollRook: every view of a plugin granted `groups.read`, in every open
     * page, gets `groups.changed` when the list differs, and a view whose
     * group was renamed gets `view.group`.
     *
     * @param list_groups - every group now, in the sidebar's order
     */
    change_groups(list_groups: readonly WindowGroup[]): void {
        const payload: JsonObject = { groups: list_groups.map((group: WindowGroup) => ({ id: group.id, name: group.name })) };
        this.channel?.postMessage({ kind: "groups.changed", payload });
        this.receive_groups_change(payload);
    }

    /**
     * Click one of the plugin's ticker items, as the user would in a window
     * group's tab bar: `ticker.open` goes to the plugin's sidebar view shown
     * as a tab in that group, else its first dock view, else its first
     * sidebar view, else its background view, in every open page showing it.
     *
     * @param group_id - the group whose tab bar showed the item
     * @param item_id - the item's id
     */
    open_ticker_item(group_id: string, item_id: string): void {
        const payload: JsonObject = { groupId: group_id, itemId: item_id };
        this.channel?.postMessage({ kind: "ticker.open", payload });
        if (this.receives_ticker_open(group_id)) {
            this.emit("ticker.open", payload);
        }
    }

    /**
     * The window groups the mock's stages hold now.
     *
     * @returns the groups, in the sidebar's order
     */
    window_groups(): WindowGroup[] {
        return this.list_window_groups.map((group: WindowGroup) => ({ ...group }));
    }

    /**
     * Say which apps make sound now; `audio.activity` is sent when it changes.
     *
     * @param list_apps - the apps, each `{ bundleId, name }`
     */
    set_audio_activity(list_apps: JsonObject[]): void {
        this.stage.change_activity(list_apps);
    }

    private is_granted(permission: string): boolean {
        return this.set_permissions === undefined || this.set_permissions.has(permission);
    }

    /**
     * The items the plugin last published to the calendar.
     *
     * @returns the items in wire form, as RollRook received them
     */
    calendar_items(): JsonObject[] {
        const stored = localStorage.getItem(this.calendar_key());
        const value: unknown = stored === null ? [] : JSON.parse(stored);
        return Array.isArray(value) ? value.filter((item: unknown): item is JsonObject => Wire.is_record(item) && Wire.is_json(item)) : [];
    }

    /**
     * The items the plugin last offered to `@` mentions.
     *
     * @returns the items in wire form, as RollRook received them
     */
    mention_items(): JsonObject[] {
        const stored = localStorage.getItem(this.mentions_key());
        const value: unknown = stored === null ? [] : JSON.parse(stored);
        return Array.isArray(value) ? value.filter((item: unknown): item is JsonObject => Wire.is_record(item) && Wire.is_json(item)) : [];
    }

    /**
     * The counts the plugin last showed in window groups' sidebar rows.
     *
     * @returns each group's stats by its id, in wire form, as RollRook received them
     */
    group_stats(): Record<string, JsonObject[]> {
        return MockHost.read_group_map(localStorage.getItem(this.group_stats_key()));
    }

    /**
     * The ticker items the plugin last showed in window groups' tab bars.
     *
     * @returns each group's items by its id, in wire form, as RollRook received them
     */
    group_tickers(): Record<string, JsonObject[]> {
        return MockHost.read_group_map(localStorage.getItem(this.group_tickers_key()));
    }

    /**
     * Click one of the plugin's calendar items, as the user would in
     * RollRook: the first dock view receives `calendar.open`, else the first
     * sidebar view, else the background view, in every open page showing it.
     *
     * @param id - the item's id
     */
    open_calendar_item(id: string): void {
        const payload: JsonObject = { id };
        this.channel?.postMessage({ kind: "calendar.open", payload });
        if (this.receives_calendar_open()) {
            this.emit("calendar.open", payload);
        }
    }

    /**
     * Drag one of the plugin's calendar items to new times, as the user
     * would in RollRook: the background view receives `calendar.move`, or
     * every view when the plugin has none.
     *
     * @param move - the item's id and its new times, ISO 8601
     */
    move_calendar_item(move: CalendarMove): void {
        const payload: JsonObject = { id: move.id };
        for (const [key, value] of Object.entries({ start: move.start, end: move.end, due: move.due })) {
            if (value !== undefined) {
                payload[key] = value;
            }
        }
        this.channel?.postMessage({ kind: "calendar.move", payload });
        if (this.receives_calendar_move()) {
            this.emit("calendar.move", payload);
        }
    }

    /**
     * Press Open on a change a tool's result offered, as the user would in
     * RollRook's conversation: the view named, else the first dock view,
     * else the first sidebar view, receives `view.open` with the state, in
     * every open page showing it.
     *
     * @param view_id - the view to open, or undefined for the default
     * @param state - the state the tool's result gave
     * @throws Error when the manifest has no such dock or sidebar view
     */
    open_view_at(view_id: string | undefined, state: JsonValue = null): void {
        const view = view_id === undefined
            ? this.list_views.find((candidate: MockView) => candidate.slot === "dock")
                ?? this.list_views.find((candidate: MockView) => candidate.slot === "sidebar")
            : this.list_views.find((candidate: MockView) => candidate.id === view_id);
        if (view === undefined || (view.slot !== "dock" && view.slot !== "sidebar")) {
            throw new Error(`invalid: the manifest has no dock or sidebar view ${view_id ?? ""}`);
        }
        const payload: JsonObject = { viewId: view.id, state };
        this.channel?.postMessage({ kind: "view.open", payload });
        this.receive_view_open(payload);
    }

    /**
     * Call one of the plugin's assistant tools, as RollRook's assistant
     * does, in the background view this page runs or is.
     *
     * @param name - the tool's name
     * @param input - its input
     * @param phase - `preview` or `run`
     * @param context - where the request came from; no conversation and no group when left out, and no group without `groups.read`
     * @returns what the tool returned
     * @throws Error when no background view runs in this page, or as the tool fails
     */
    async call_tool(
        name: string,
        input: JsonObject,
        phase: ToolPhase = "run",
        context: ToolContext = { conversation_id: null, group: null },
    ): Promise<JsonObject> {
        const target: object | null | undefined = this.view.slot === "background"
            ? globalThis
            : this.background_frame?.contentWindow;
        const receiver: unknown = target === null || target === undefined
            ? undefined
            : Reflect.get(target, AssistantApi.RECEIVER_NAME);
        if (typeof receiver !== "function") {
            throw new Error("failed: no background view answers tools in this page");
        }
        const passed: ToolContext = {
            conversation_id: context.conversation_id,
            group: this.is_granted("groups.read") ? context.group : null,
        };
        const result: unknown = await receiver(name, input, phase, Wire.tool_context_to_wire(passed));
        if (!Wire.is_record(result) || !Wire.is_json(result)) {
            throw new Error(`failed: the tool ${name} did not return a JSON object`);
        }
        return result as JsonObject;
    }

    /**
     * Answer one bridge message, as RollRook's handler does: resolve with the
     * result or reject with an error whose message begins with its code.
     *
     * @param message - the posted message
     * @returns the method's result
     */
    async handle(message: unknown): Promise<JsonValue> {
        const record = Wire.is_record(message) ? message : {};
        const method = record["method"];
        const params = Wire.is_record(record["params"]) ? record["params"] : {};
        if (typeof method !== "string") {
            throw new Error("invalid: the message has no method");
        }
        this.check_permission(method, params);
        switch (method) {
            case "context.get":
                return this.context();
            case "storage.get":
                return this.storage_get(params);
            case "storage.set":
                return this.storage_set(params);
            case "storage.delete":
                return this.storage_delete(params);
            case "storage.keys":
                return { keys: this.storage_keys() };
            case "files.read":
                return this.files_read(params);
            case "files.write":
                return this.files_write(params);
            case "files.list":
                return this.files_list(params);
            case "files.delete":
                return this.files_delete(params);
            case "files.readBytes":
                return this.files_read_bytes(params);
            case "files.writeBytes":
                return this.files_write_bytes(params);
            case "files.stat":
                return this.files_stat(params);
            case "settings.get":
                return { values: this.setting_values() };
            case "settings.set":
                return this.settings_set(params);
            case "ui.toast":
                this.toolbar?.toast(MockHost.string_param(params, "text"));
                return {};
            case "ui.badge":
                this.toolbar?.render_badge(typeof params["text"] === "string" ? params["text"] : undefined);
                return {};
            case "ui.caption":
                this.toolbar?.toast(typeof params["text"] === "string" ? `Caption: ${params["text"]}` : "Caption cleared");
                return {};
            case "ui.height":
                return this.ui_height(params);
            case "system.searchCities":
                return this.search_cities(params);
            case "ui.width":
                return this.ui_width(params);
            case "ui.openView":
                return this.open_view(params);
            case "ui.context":
                return this.page_context(params);
            case "ui.exportPDF":
                return this.export_pdf(params);
            case "ui.popover":
                return this.open_popover(params);
            case "ui.closePopover":
                this.request_close_popover();
                return {};
            case "ui.openSettings":
                return this.open_settings(params);
            case "system.openURL":
                return this.open_url(params);
            case "plugin.broadcast":
                return this.broadcast(params);
            case "raven.ask":
                return this.raven_ask(params);
            case "raven.answer":
                return this.raven_answer(params);
            case "raven.open":
                this.conversation(params);
                this.toolbar?.toast("Raven would open this conversation");
                return {};
            case "agents.list":
                return { agents: MockSamples.LIST_AGENTS };
            case "usage.list":
                return this.usage_snapshot();
            case "usage.refresh":
                this.refresh_usage();
                return {};
            case "audio.status":
                return { isEnabled: this.is_audio_enabled, isPermitted: true };
            case "audio.enable":
                return this.audio_enable(params);
            case "audio.requestPermission":
                return { isPermitted: true };
            case "audio.list":
                if (!this.is_audio_enabled) {
                    throw new Error("failed: the mixer is off");
                }
                return { tracks: this.list_tracks };
            case "audio.update":
                return this.audio_update(params, false);
            case "audio.reset":
                return this.audio_update(params, true);
            case "audio.meters":
                return this.audio_meters(params);
            case "video.togglePicture":
                MockHost.number_param(params, "sessionId");
                MockHost.number_param(params, "tabId");
                this.toolbar?.toast("RollRook would show the tab's video in the sidebar");
                return {};
            case "people.list":
                return { people: [...MockSamples.LIST_PEOPLE, ...this.list_added_people] };
            case "people.add":
                return this.add_person(params);
            case "net.fetch":
                return this.net_fetch(params);
            case "calendar.publish":
                return this.calendar_publish(params);
            case "calendar.events":
                return this.calendar_events(params);
            case "mentions.publish":
                return this.mentions_publish(params);
            case "groups.list":
                return { groups: this.list_window_groups.map((group: WindowGroup) => ({ id: group.id, name: group.name })) };
            case "groups.publishStats":
                return this.groups_publish_stats(params);
            case "groups.publishTicker":
                return this.groups_publish_ticker(params);
            case "calendar.openEvent":
                MockHost.string_param(params, "id");
                this.toolbar?.toast("RollRook would show this event on its calendar");
                return {};
            default: {
                const stage_reply = this.stage.handle(method, params, { is_title_granted: this.is_granted("stage:window-titles") });
                if (stage_reply !== undefined) {
                    return stage_reply;
                }
                if (method.startsWith("browser.")) {
                    return this.browser.handle(method, params);
                }
                if (method.startsWith("models.")) {
                    return this.models.handle(method, params);
                }
                throw new Error(`unknown: no method ${method}`);
            }
        }
    }

    private attach(): void {
        const handler: BridgeHandler & Record<string, unknown> = {
            postMessage: (message: unknown) => this.handle(message),
            [Bridge.MOCK_MARKER]: true,
        };
        const webkit: unknown = Reflect.get(globalThis, "webkit");
        if (Wire.is_record(webkit) && Wire.is_record(webkit["messageHandlers"])) {
            webkit["messageHandlers"][Bridge.HANDLER_NAME] = handler;
        } else {
            Reflect.set(globalThis, "webkit", { messageHandlers: { [Bridge.HANDLER_NAME]: handler } });
        }
        Reflect.set(globalThis, ContextApi.GLOBAL_NAME, this.context());
        this.publish_theme();
        this.toolbar?.attach();
        if (this.channel !== undefined) {
            this.channel.onmessage = (event: MessageEvent) => this.receive_channel_message(event.data);
        }
        window.addEventListener("message", this.on_window_message);
        this.gate_camera();
        if (this.set_permissions === undefined || this.set_permissions.has("agents.read")) {
            this.repeat(() => this.refresh_usage(), MockHost.USAGE_INTERVAL_MS);
        }
        this.start_background();
    }

    /**
     * Answer `getUserMedia` as RollRook does: the camera alone, for a plugin
     * granted `camera`, from the page itself; never the microphone.
     */
    private gate_camera(): void {
        const devices = typeof navigator === "undefined" ? undefined : navigator.mediaDevices;
        if (devices === undefined || typeof devices.getUserMedia !== "function") {
            return;
        }
        const native = devices.getUserMedia.bind(devices);
        this.native_get_user_media = native;
        devices.getUserMedia = (constraints?: MediaStreamConstraints): Promise<MediaStream> => {
            const is_audio = constraints?.audio !== undefined && constraints.audio !== false;
            if (!this.is_granted(MockHost.CAMERA_PERMISSION) || is_audio) {
                return Promise.reject(new DOMException(
                    is_audio ? "RollRook never gives a plugin the microphone" : "the camera needs the camera permission",
                    "NotAllowedError",
                ));
            }
            return native(constraints);
        };
    }

    private ungate_camera(): void {
        if (this.native_get_user_media !== undefined) {
            navigator.mediaDevices.getUserMedia = this.native_get_user_media;
            this.native_get_user_media = undefined;
        }
    }

    private start_background(): void {
        const view = this.list_views.find((candidate: MockView) => candidate.slot === "background");
        const is_top = typeof window !== "undefined" && window.top === window;
        if (view === undefined || !is_top || this.view.slot === "background") {
            return;
        }
        const spawn = (): void => {
            const url = new URL(view.entry, location.href);
            url.searchParams.set(MockHost.VIEW_PARAMETER, view.id);
            const frame = document.createElement("iframe");
            frame.src = url.href;
            frame.title = "Background view";
            frame.setAttribute("aria-hidden", "true");
            frame.tabIndex = -1;
            frame.style.cssText = "position:fixed;width:0;height:0;border:0;visibility:hidden;pointer-events:none;";
            document.body.append(frame);
            this.background_frame = frame;
        };
        if (typeof navigator === "undefined" || navigator.locks === undefined) {
            spawn();
            return;
        }
        const held = new Promise<void>((resolve) => {
            this.release_background = resolve;
        });
        navigator.locks.request(`${MockHost.BACKGROUND_LOCK_PREFIX}/${this.plugin_id}`, () => {
            spawn();
            return held;
        }).catch((err: unknown) => console.error(err));
    }

    private receives_calendar_open(): boolean {
        const opened = this.list_views.find((candidate: MockView) => candidate.slot === "dock")
            ?? this.list_views.find((candidate: MockView) => candidate.slot === "sidebar")
            ?? this.list_views.find((candidate: MockView) => candidate.slot === "background");
        return opened?.id === this.view.id;
    }

    private receive_view_open(payload: JsonObject): void {
        if (payload["viewId"] === this.view.id) {
            this.emit("view.open", { state: payload["state"] ?? null });
        }
    }

    private receives_calendar_move(): boolean {
        const has_background = this.list_views.some((candidate: MockView) => candidate.slot === "background");
        return has_background ? this.view.slot === "background" : true;
    }

    private calendar_key(): string {
        return `${MockHost.STORAGE_PREFIX}/${this.plugin_id}/calendar`;
    }

    private calendar_publish(params: Record<string, unknown>): JsonValue {
        const items = params["items"];
        if (!Array.isArray(items)) {
            throw new Error("invalid: items must be an array");
        }
        if (items.length > CalendarApi.ITEM_LIMIT) {
            throw new Error(`invalid: calendar.publish takes at most ${CalendarApi.ITEM_LIMIT} items`);
        }
        const list_items: JsonObject[] = [];
        const set_ids = new Set<string>();
        for (const item of items) {
            if (!Wire.is_record(item) || !Wire.is_json(item) || typeof item["id"] !== "string" || typeof item["title"] !== "string") {
                throw new Error("invalid: each item has an id and a title");
            }
            const placed: CalendarItem = {
                id: item["id"],
                title: item["title"],
            };
            for (const key of ["start", "end", "due"] as const) {
                const value = item[key];
                if (value === undefined || value === null) {
                    continue;
                }
                if (typeof value !== "string" || Number.isNaN(new Date(value).getTime())) {
                    throw new Error(`invalid: ${key} of ${item["id"]} is not an ISO 8601 time`);
                }
                placed[key] = value;
            }
            if (!CalendarApi.is_placed(placed)) {
                throw new Error(`invalid: ${item["id"]} needs a start and an end, or a due`);
            }
            if (set_ids.has(item["id"])) {
                throw new Error(`invalid: two items have the id ${item["id"]}`);
            }
            const color = item["color"];
            if (color !== undefined && color !== null && (typeof color !== "string" || !CalendarApi.COLOR_PATTERN.test(color))) {
                throw new Error(`invalid: the item ${item["id"]}'s color is not #rrggbb`);
            }
            set_ids.add(item["id"]);
            list_items.push(item as JsonObject);
        }
        localStorage.setItem(this.calendar_key(), JSON.stringify(list_items));
        return {};
    }

    private mentions_key(): string {
        return `${MockHost.STORAGE_PREFIX}/${this.plugin_id}/mentions`;
    }

    private mentions_publish(params: Record<string, unknown>): JsonValue {
        if (!this.is_mentions_declared) {
            throw new Error("permission: mentions.publish needs contributes.mentions in the manifest");
        }
        const items = params["items"];
        if (!Array.isArray(items)) {
            throw new Error("invalid: items must be an array");
        }
        if (items.length > MentionsApi.ITEM_LIMIT) {
            throw new Error(`invalid: mentions.publish takes at most ${MentionsApi.ITEM_LIMIT} items`);
        }
        const list_items: JsonObject[] = [];
        const set_ids = new Set<string>();
        const set_indices = new Set<string>();
        for (const item of items) {
            if (
                !Wire.is_record(item)
                || !Wire.is_json(item)
                || typeof item["id"] !== "string"
                || typeof item["title"] !== "string"
                || typeof item["kind"] !== "string"
                || typeof item["updatedAt"] !== "string"
            ) {
                throw new Error("invalid: each item has an id, a title, a kind and an updatedAt");
            }
            const subtitle = item["subtitle"];
            const index = item["index"];
            const checked: MentionItem = {
                id: item["id"],
                title: item["title"],
                kind: item["kind"],
                updated_at: item["updatedAt"],
                subtitle: typeof subtitle === "string" ? subtitle : undefined,
                index: typeof index === "string" ? index : undefined,
            };
            try {
                MentionsApi.check(checked);
            } catch (err: unknown) {
                if (err instanceof InvalidParamsError) {
                    throw new Error(`invalid: ${err.message}`, { cause: err });
                }
                throw err;
            }
            if (set_ids.has(checked.id)) {
                throw new Error(`invalid: two items have the id ${checked.id}`);
            }
            set_ids.add(checked.id);
            if (checked.index !== undefined) {
                if (set_indices.has(checked.index.toLowerCase())) {
                    throw new Error(`invalid: two items have the index ${checked.index}`);
                }
                set_indices.add(checked.index.toLowerCase());
            }
            list_items.push(item as JsonObject);
        }
        localStorage.setItem(this.mentions_key(), JSON.stringify(list_items));
        return {};
    }

    private static declares(manifest: Record<string, unknown>, contribution: string): boolean {
        const contributes = manifest["contributes"];
        return Wire.is_record(contributes) && Wire.is_record(contributes[contribution]);
    }

    private starting_group(group: ViewGroup | null | undefined): ViewGroup | null {
        if (this.view.slot !== "dock" && this.view.slot !== "footbar") {
            return group ?? null;
        }
        if (!this.is_granted("groups.read")) {
            return null;
        }
        if (group !== undefined) {
            return group;
        }
        return this.list_window_groups[0] ?? null;
    }

    private shows_stage_group(): boolean {
        return (this.view.slot === "dock" || this.view.slot === "footbar") && this.is_granted("groups.read");
    }

    private change_view_group(group: ViewGroup | null): void {
        this.group = group === null ? null : { id: group.id, name: group.name };
        const context: unknown = Reflect.get(globalThis, ContextApi.GLOBAL_NAME);
        if (Wire.is_record(context)) {
            context["group"] = this.group === null ? null : { ...this.group };
        }
        this.emit("view.group", { group: this.group === null ? null : { ...this.group } });
    }

    private receive_stage_group(payload: JsonObject): void {
        if (!this.shows_stage_group()) {
            return;
        }
        const group = payload["group"];
        this.change_view_group(group === null || group === undefined ? null : Wire.view_group(group));
    }

    private receive_groups_change(payload: JsonObject): void {
        const list_groups = Wire.window_groups(payload);
        if (JSON.stringify(list_groups) === JSON.stringify(this.list_window_groups)) {
            return;
        }
        this.list_window_groups = list_groups;
        if (!this.is_granted("groups.read")) {
            return;
        }
        this.emit("groups.changed", { groups: list_groups.map((group: WindowGroup) => ({ id: group.id, name: group.name })) });
        const current = this.group;
        const renamed = current === null ? undefined : list_groups.find((group: WindowGroup) => group.id === current.id && group.name !== current.name);
        if (renamed !== undefined) {
            this.change_view_group(renamed);
        }
    }

    private receives_ticker_open(group_id: string): boolean {
        if (this.view.slot === "sidebar" && this.group !== null) {
            return this.group.id === group_id;
        }
        const opened = this.list_views.find((candidate: MockView) => candidate.slot === "dock")
            ?? this.list_views.find((candidate: MockView) => candidate.slot === "sidebar")
            ?? this.list_views.find((candidate: MockView) => candidate.slot === "background");
        return opened?.id === this.view.id;
    }

    private group_stats_key(): string {
        return `${MockHost.STORAGE_PREFIX}/${this.plugin_id}/group-stats`;
    }

    private group_tickers_key(): string {
        return `${MockHost.STORAGE_PREFIX}/${this.plugin_id}/group-tickers`;
    }

    private static read_group_map(stored: string | null): Record<string, JsonObject[]> {
        const value: unknown = stored === null ? {} : JSON.parse(stored);
        const map_by_group: Record<string, JsonObject[]> = {};
        if (!Wire.is_record(value)) {
            return map_by_group;
        }
        for (const [group_id, list_values] of Object.entries(value)) {
            if (Array.isArray(list_values)) {
                map_by_group[group_id] = list_values.filter((entry: unknown): entry is JsonObject => Wire.is_record(entry) && Wire.is_json(entry));
            }
        }
        return map_by_group;
    }

    private static tone_param(record: Record<string, unknown>): StatTone | undefined {
        const tone = record["tone"];
        if (tone === undefined || tone === null) {
            return undefined;
        }
        if (tone !== "normal" && tone !== "caution") {
            throw new Error(`invalid: the tone ${String(tone)} is not normal or caution`);
        }
        return tone;
    }

    private static group_entries(params: Record<string, unknown>, key: string, what: string): Array<[string, unknown[]]> {
        const map_by_group = params[key];
        if (!Wire.is_record(map_by_group)) {
            throw new Error(`invalid: ${key} must be an object of arrays by group id`);
        }
        const list_entries: Array<[string, unknown[]]> = [];
        for (const [group_id, list_values] of Object.entries(map_by_group)) {
            if (!Array.isArray(list_values)) {
                throw new Error(`invalid: ${key}.${group_id} must be an array`);
            }
            list_entries.push([group_id, list_values]);
        }
        MockHost.invalid_on_fault(() => GroupsApi.groups_of(Object.fromEntries(list_entries), what));
        return list_entries;
    }

    private static invalid_on_fault(check: () => void): void {
        try {
            check();
        } catch (err: unknown) {
            if (err instanceof InvalidParamsError) {
                throw new Error(`invalid: ${err.message}`, { cause: err });
            }
            throw err;
        }
    }

    private groups_publish_stats(params: Record<string, unknown>): JsonValue {
        if (!this.is_group_stats_declared) {
            throw new Error("permission: groups.publishStats needs contributes.groupStats in the manifest");
        }
        const map_stored: Record<string, JsonObject[]> = {};
        for (const [group_id, list_values] of MockHost.group_entries(params, "stats", "groups.publishStats")) {
            const list_stats: GroupStat[] = list_values.map((value: unknown): GroupStat => {
                if (
                    !Wire.is_record(value)
                    || typeof value["id"] !== "string"
                    || typeof value["icon"] !== "string"
                    || typeof value["count"] !== "number"
                    || typeof value["label"] !== "string"
                ) {
                    throw new Error(`invalid: each stat of ${group_id} has an id, an icon, a count and a label`);
                }
                return {
                    id: value["id"],
                    icon: value["icon"],
                    count: value["count"],
                    label: value["label"],
                    tone: MockHost.tone_param(value),
                };
            });
            MockHost.invalid_on_fault(() => GroupsApi.check_stats(group_id, list_stats));
            map_stored[group_id] = list_stats.map((stat: GroupStat) => Wire.group_stat_to_wire(stat));
        }
        localStorage.setItem(this.group_stats_key(), JSON.stringify(map_stored));
        return {};
    }

    private groups_publish_ticker(params: Record<string, unknown>): JsonValue {
        if (!this.is_group_ticker_declared) {
            throw new Error("permission: groups.publishTicker needs contributes.groupTicker in the manifest");
        }
        const map_stored: Record<string, JsonObject[]> = {};
        for (const [group_id, list_values] of MockHost.group_entries(params, "tickers", "groups.publishTicker")) {
            const list_items: TickerItem[] = list_values.map((value: unknown): TickerItem => {
                if (!Wire.is_record(value) || typeof value["id"] !== "string" || typeof value["text"] !== "string") {
                    throw new Error(`invalid: each ticker item of ${group_id} has an id and a text`);
                }
                const detail = value["detail"];
                if (detail !== undefined && detail !== null && typeof detail !== "string") {
                    throw new Error(`invalid: the ticker item ${value["id"]}'s detail is not a string`);
                }
                return {
                    id: value["id"],
                    text: value["text"],
                    detail: typeof detail === "string" ? detail : undefined,
                    tone: MockHost.tone_param(value),
                };
            });
            MockHost.invalid_on_fault(() => GroupsApi.check_ticker(group_id, list_items));
            map_stored[group_id] = list_items.map((item: TickerItem) => Wire.ticker_item_to_wire(item));
        }
        localStorage.setItem(this.group_tickers_key(), JSON.stringify(map_stored));
        return {};
    }

    private theme(): JsonObject {
        return MockSamples.theme(this.is_dark, this.is_high_contrast);
    }

    private context(): JsonObject {
        return {
            protocol: Bridge.PROTOCOL,
            pluginId: this.plugin_id,
            pluginVersion: this.plugin_version,
            appVersion: this.app_version,
            viewId: this.view.id,
            slot: this.view.slot,
            instanceId: this.instance_id,
            theme: this.theme(),
            features: [...MockHost.LIST_FEATURES],
            group: this.group === null ? null : { ...this.group },
        };
    }

    /** What the mock, as the RollRook it stands for, can do beyond protocol 1's first calls. */
    static readonly LIST_FEATURES = [
        "raven.pictures",
        "files.bytes",
        "browser",
        "models",
        "calendar.events",
        "people.add",
        "stage.focus",
        "apps",
        "audio.activity",
        "files.pick",
        "view.group",
        "mentions",
        "groups",
    ];

    private change_theme(): void {
        this.publish_theme();
        this.emit("theme", this.theme());
    }

    private publish_theme(): void {
        const theme = Wire.theme(this.theme());
        const list_declarations = Object.entries(ThemeApi.map_variables).map(
            ([key, variable]) => `${variable}: ${String(Reflect.get(theme.colors, key))};`,
        );
        list_declarations.push(`${ThemeApi.FONT_VARIABLE}: ${MockSamples.FONT};`);
        list_declarations.push(`color-scheme: ${theme.is_dark ? "dark" : "light"};`);
        let style = document.getElementById(MockHost.THEME_STYLE_ID);
        if (style === null) {
            style = document.createElement("style");
            style.id = MockHost.THEME_STYLE_ID;
            document.head.prepend(style);
        }
        style.textContent = `:root { ${list_declarations.join(" ")} }`;
        const context: unknown = Reflect.get(globalThis, ContextApi.GLOBAL_NAME);
        if (Wire.is_record(context)) {
            context["theme"] = this.theme();
        }
    }

    private receive_channel_message(data: unknown): void {
        if (!Wire.is_record(data)) {
            return;
        }
        if (data["kind"] === "theme" && typeof data["isDark"] === "boolean" && typeof data["isHighContrast"] === "boolean") {
            this.is_dark = data["isDark"];
            this.is_high_contrast = data["isHighContrast"];
            this.change_theme();
        } else if (data["kind"] === "settings") {
            this.emit("settings.changed", { values: this.setting_values() });
        } else if (data["kind"] === "message" && Wire.is_json(data["payload"])) {
            this.emit("message", data["payload"]);
        } else if (data["kind"] === "calendar.open" && this.receives_calendar_open() && Wire.is_json(data["payload"])) {
            this.emit("calendar.open", data["payload"]);
        } else if (data["kind"] === "calendar.move" && this.receives_calendar_move() && Wire.is_json(data["payload"])) {
            this.emit("calendar.move", data["payload"]);
        } else if (data["kind"] === "view.open" && Wire.is_record(data["payload"]) && Wire.is_json(data["payload"])) {
            this.receive_view_open(data["payload"] as JsonObject);
        } else if (data["kind"] === "stage.group" && Wire.is_record(data["payload"]) && Wire.is_json(data["payload"])) {
            this.receive_stage_group(data["payload"] as JsonObject);
        } else if (data["kind"] === "groups.changed" && Wire.is_record(data["payload"]) && Wire.is_json(data["payload"])) {
            this.receive_groups_change(data["payload"] as JsonObject);
        } else if (
            data["kind"] === "ticker.open"
            && Wire.is_record(data["payload"])
            && typeof data["payload"]["groupId"] === "string"
            && Wire.is_json(data["payload"])
        ) {
            if (this.receives_ticker_open(data["payload"]["groupId"])) {
                this.emit("ticker.open", data["payload"]);
            }
        }
    }

    private receive_window_message(event: MessageEvent): void {
        if (event.origin !== location.origin) {
            return;
        }
        if (event.data === MockHost.CLOSE_POPOVER_MESSAGE) {
            this.close_popover();
        } else if (
            Wire.is_record(event.data)
            && event.data["type"] === MockHost.HEIGHT_MESSAGE
            && typeof event.data["height"] === "number"
            && this.popover !== undefined
        ) {
            MockToolbar.resize_popover(this.popover, event.data["height"]);
        }
    }

    private check_permission(method: string, params: Record<string, unknown>): void {
        if (this.set_permissions === undefined) {
            return;
        }
        const map_needed: Record<string, string> = {
            raven: "raven",
            agents: "agents.read",
            usage: "agents.read",
            audio: "audio",
            video: "video",
            people: "people.read",
            browser: "browser",
            groups: "groups.read",
        };
        if (method === "audio.activity") {
            if (!this.is_granted("audio:activity") && !this.is_granted("audio")) {
                throw new Error("permission: audio.activity needs the audio:activity permission");
            }
            return;
        }
        const map_method_needed: Record<string, string> = {
            "stage.focus": "stage:focus",
            "apps.list": "apps:list",
            "people.add": "people.write",
            "calendar.events": "calendar.read",
            "calendar.openEvent": "calendar.read",
        };
        if (method.startsWith("models.")) {
            this.check_models_permission(method, params);
        }
        const needed = map_method_needed[method] ?? map_needed[method.split(".")[0] ?? ""];
        if (needed !== undefined && !this.set_permissions.has(needed)) {
            throw new Error(`permission: ${method} needs the ${needed} permission`);
        }
        if (method === "net.fetch") {
            const host = MockHost.url_of(params).hostname;
            if (!this.may_fetch(host)) {
                throw new Error(`permission: net.fetch to ${host} needs the net:${host} permission`);
            }
        }
    }

    private check_models_permission(method: string, params: Record<string, unknown>): void {
        const set_permissions = this.set_permissions;
        if (set_permissions === undefined) {
            return;
        }
        const kind = this.models.kind_of(method, params);
        if (kind !== undefined) {
            if (!set_permissions.has(`${MockHost.MODELS_PREFIX}${kind}`)) {
                throw new Error(`permission: ${method} needs the ${MockHost.MODELS_PREFIX}${kind} permission`);
            }
            return;
        }
        if (![...set_permissions].some((permission: string) => permission.startsWith(MockHost.MODELS_PREFIX))) {
            throw new Error(`permission: ${method} needs a ${MockHost.MODELS_PREFIX}<kind> permission`);
        }
    }

    private add_person(params: Record<string, unknown>): JsonValue {
        const name = MockHost.string_param(params, "name").trim();
        if (name === "") {
            throw new Error("invalid: the name is empty");
        }
        const addresses = params["addresses"];
        if (!Array.isArray(addresses) || !addresses.every((address: unknown) => typeof address === "string")) {
            throw new Error("invalid: addresses must be an array of strings");
        }
        const id = `added-${this.list_added_people.length + 1}`;
        this.list_added_people.push({ id, name, addresses: [...addresses] });
        return { id };
    }

    private calendar_events(params: Record<string, unknown>): JsonValue {
        const start = new Date(MockHost.string_param(params, "start"));
        const end = new Date(MockHost.string_param(params, "end"));
        if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
            throw new Error("invalid: start and end are ISO 8601 times, end not before start");
        }
        const list_events = MockSamples.calendar_events(new Date()).filter((event: JsonObject) => {
            const event_start = new Date(String(event["start"]));
            const event_end = new Date(String(event["end"]));
            return event_end > start && event_start < end;
        });
        return { events: list_events };
    }

    private files_read_bytes(params: Record<string, unknown>): JsonValue {
        const path = MockHost.path_param(params, false);
        const stored = localStorage.getItem(this.files_key(path));
        if (stored === null) {
            throw new Error(`failed: no file ${path}`);
        }
        const bytes = MockHost.bytes_of(stored);
        const offset = typeof params["offset"] === "number" ? Math.max(0, Math.floor(params["offset"])) : 0;
        const length = typeof params["length"] === "number"
            ? Math.min(MockHost.READ_MAX_BYTES, Math.max(0, Math.floor(params["length"])))
            : MockHost.READ_MAX_BYTES;
        return {
            base64: Wire.to_base64(bytes.subarray(offset, offset + length)),
            size: bytes.length,
        };
    }

    private files_write_bytes(params: Record<string, unknown>): JsonValue {
        const path = MockHost.path_param(params, false);
        if (this.list_paths_under(path).length > 0) {
            throw new Error(`failed: ${path} cannot be written: it is a folder`);
        }
        let bytes: Uint8Array;
        try {
            bytes = Wire.from_base64(MockHost.string_param(params, "base64"));
        } catch (err: unknown) {
            throw new Error("invalid: base64 is not base64", { cause: err });
        }
        if (params["append"] === true) {
            const stored = localStorage.getItem(this.files_key(path));
            const before = stored === null ? new Uint8Array(0) : MockHost.bytes_of(stored);
            const joined = new Uint8Array(before.length + bytes.length);
            joined.set(before, 0);
            joined.set(bytes, before.length);
            bytes = joined;
        }
        localStorage.setItem(this.files_key(path), MockHost.BYTES_MARKER + Wire.to_base64(bytes));
        return { size: bytes.length };
    }

    private files_stat(params: Record<string, unknown>): JsonValue {
        const path = MockHost.path_param(params, true);
        const stored = path === "" ? null : localStorage.getItem(this.files_key(path));
        if (stored !== null) {
            return { exists: true, isDirectory: false, size: MockHost.bytes_of(stored).length, modifiedAt: new Date().toISOString() };
        }
        if (path === "" || this.list_paths_under(path).length > 0) {
            return { exists: true, isDirectory: true, size: 0, modifiedAt: new Date().toISOString() };
        }
        return { exists: false, isDirectory: false, size: 0, modifiedAt: null };
    }

    private static bytes_of(stored: string): Uint8Array {
        return stored.startsWith(MockHost.BYTES_MARKER)
            ? Wire.from_base64(stored.slice(MockHost.BYTES_MARKER.length))
            : new TextEncoder().encode(stored);
    }

    private may_fetch(host: string): boolean {
        for (const permission of this.set_permissions ?? []) {
            if (!permission.startsWith("net:")) {
                continue;
            }
            const pattern = permission.slice("net:".length);
            if (pattern === "*" || pattern === host) {
                return true;
            }
            if (pattern.startsWith("*.") && host.endsWith(pattern.slice(1))) {
                return true;
            }
        }
        return false;
    }

    private storage_key(key: string): string {
        return `${MockHost.STORAGE_PREFIX}/${this.plugin_id}/storage/${key}`;
    }

    private files_key(path: string): string {
        return `${MockHost.STORAGE_PREFIX}/${this.plugin_id}/files/${path}`;
    }

    private settings_key(): string {
        return `${MockHost.STORAGE_PREFIX}/${this.plugin_id}/settings`;
    }

    private storage_get(params: Record<string, unknown>): JsonValue {
        const stored = localStorage.getItem(this.storage_key(MockHost.storage_key_param(params)));
        const value: unknown = stored === null ? null : JSON.parse(stored);
        return { value: Wire.is_json(value) ? value : null };
    }

    private storage_set(params: Record<string, unknown>): JsonValue {
        const key = MockHost.storage_key_param(params);
        const value = params["value"];
        if (value === undefined || !Wire.is_json(value)) {
            throw new Error("invalid: value must be JSON");
        }
        const text = JSON.stringify(value);
        let total = text.length;
        for (const other of this.storage_keys()) {
            if (other !== key) {
                total += localStorage.getItem(this.storage_key(other))?.length ?? 0;
            }
        }
        if (total > MockHost.STORAGE_MAX_BYTES) {
            throw new Error("failed: storage is full (5 MB)");
        }
        localStorage.setItem(this.storage_key(key), text);
        return {};
    }

    private storage_delete(params: Record<string, unknown>): JsonValue {
        localStorage.removeItem(this.storage_key(MockHost.storage_key_param(params)));
        return {};
    }

    private storage_keys(): string[] {
        const prefix = this.storage_key("");
        return MockHost.local_keys().filter((key: string) => key.startsWith(prefix)).map(
            (key: string) => key.slice(prefix.length),
        ).sort();
    }

    private files_read(params: Record<string, unknown>): JsonValue {
        const path = MockHost.path_param(params, false);
        const stored = localStorage.getItem(this.files_key(path));
        if (stored === null) {
            throw new Error(`failed: no file ${path}`);
        }
        return {
            text: stored.startsWith(MockHost.BYTES_MARKER) ? new TextDecoder().decode(MockHost.bytes_of(stored)) : stored,
        };
    }

    private files_write(params: Record<string, unknown>): JsonValue {
        const path = MockHost.path_param(params, false);
        if (this.list_paths_under(path).length > 0) {
            throw new Error(`failed: ${path} cannot be written: it is a folder`);
        }
        localStorage.setItem(this.files_key(path), MockHost.string_param(params, "text"));
        return {};
    }

    private files_list(params: Record<string, unknown>): JsonValue {
        const path = MockHost.path_param(params, true);
        const list_paths = this.list_paths_under(path);
        if (path !== "" && list_paths.length === 0) {
            throw new Error(`failed: no folder ${path}`);
        }
        const prefix = path === "" ? "" : `${path}/`;
        const map_entries = new Map<string, JsonObject>();
        for (const file_path of list_paths) {
            const rest = file_path.slice(prefix.length);
            const slash = rest.indexOf("/");
            if (slash >= 0) {
                const name = rest.slice(0, slash);
                map_entries.set(name, {
                    name,
                    isDirectory: true,
                    size: 0,
                });
            } else {
                const stored = localStorage.getItem(this.files_key(file_path)) ?? "";
                map_entries.set(rest, {
                    name: rest,
                    isDirectory: false,
                    size: MockHost.bytes_of(stored).length,
                });
            }
        }
        const list_entries = [...map_entries.values()];
        list_entries.sort((a, b) => String(a["name"]).localeCompare(String(b["name"])));
        return { entries: list_entries };
    }

    private files_delete(params: Record<string, unknown>): JsonValue {
        const path = MockHost.path_param(params, false);
        const list_paths = localStorage.getItem(this.files_key(path)) === null
            ? this.list_paths_under(path)
            : [path];
        if (list_paths.length === 0) {
            throw new Error(`failed: ${path} cannot be deleted`);
        }
        for (const file_path of list_paths) {
            localStorage.removeItem(this.files_key(file_path));
        }
        return {};
    }

    private list_paths_under(path: string): string[] {
        const prefix = this.files_key(path === "" ? "" : `${path}/`);
        const root = this.files_key("");
        return MockHost.local_keys().filter((key: string) => key.startsWith(prefix)).map(
            (key: string) => key.slice(root.length),
        );
    }

    private stored_settings(): JsonObject {
        const stored = localStorage.getItem(this.settings_key());
        const value: unknown = stored === null ? {} : JSON.parse(stored);
        return Wire.is_record(value) && Wire.is_json(value) && !Array.isArray(value) ? { ...value } : {};
    }

    private setting_values(): JsonObject {
        return {
            ...this.map_setting_defaults,
            ...this.stored_settings(),
        };
    }

    private settings_set(params: Record<string, unknown>): JsonValue {
        const key = MockHost.string_param(params, "key");
        const value = params["value"];
        if (!(key in this.map_setting_defaults)) {
            throw new Error(`invalid: the manifest declares no setting ${key}`);
        }
        if (value === undefined || !Wire.is_json(value)) {
            throw new Error(`invalid: the setting ${key} takes JSON`);
        }
        const map_stored = this.stored_settings();
        map_stored[key] = value;
        localStorage.setItem(this.settings_key(), JSON.stringify(map_stored));
        this.emit("settings.changed", { values: this.setting_values() });
        this.channel?.postMessage({ kind: "settings" });
        return {};
    }

    private ui_width(params: Record<string, unknown>): JsonValue {
        const width = MockHost.number_param(params, "width");
        if (width <= 0) {
            throw new Error("invalid: a width is a positive number of points");
        }
        this.reported_width = width;
        return {};
    }

    private page_context(params: Record<string, unknown>): JsonValue {
        if (this.view.slot !== "sidebar") {
            throw new Error("invalid: ui.context is for a sidebar view's page");
        }
        const title = params["title"];
        if (title === null || title === undefined) {
            this.shown_context = undefined;
            return {};
        }
        const detail = params["detail"] ?? "";
        if (typeof title !== "string" || title.trim() === "" || title.length > MockHost.CONTEXT_TITLE_MAX) {
            throw new Error(`invalid: ui.context takes a title of 1 to ${MockHost.CONTEXT_TITLE_MAX} characters, or null`);
        }
        if (typeof detail !== "string" || detail.length > MockHost.CONTEXT_DETAIL_MAX) {
            throw new Error(`invalid: ui.context takes a detail of at most ${MockHost.CONTEXT_DETAIL_MAX} characters`);
        }
        this.shown_context = { title: title.trim(), detail: detail.trim() };
        return {};
    }

    private export_pdf(params: Record<string, unknown>): JsonValue {
        if (this.view.slot !== "dock" && this.view.slot !== "sidebar") {
            throw new Error("invalid: ui.exportPDF is for a dock or sidebar view's page");
        }
        const width = MockHost.number_param(params, "width");
        const height = MockHost.number_param(params, "height");
        if (width < MockHost.PDF_SIDE_MIN || width > MockHost.PDF_SIDE_MAX || height < MockHost.PDF_SIDE_MIN || height > MockHost.PDF_SIDE_MAX) {
            throw new Error(`invalid: ui.exportPDF takes a page width and height of ${MockHost.PDF_SIDE_MIN} to ${MockHost.PDF_SIDE_MAX} points`);
        }
        this.toolbar?.toast("RollRook would ask where to save the PDF; the browser's print dialog stands in");
        if (this.toolbar !== undefined && typeof window.print === "function") {
            window.print();
        }
        return { isSaved: true };
    }

    private open_view(params: Record<string, unknown>): JsonValue {
        const view = this.view_param(params);
        if (view.slot !== "dock" && view.slot !== "sidebar") {
            throw new Error(`invalid: ${view.id} is not a dock or sidebar view`);
        }
        this.toolbar?.toast(`RollRook would show the view ${view.id}`);
        return {};
    }

    private open_popover(params: Record<string, unknown>): JsonValue {
        const view = this.view_param(params);
        if (view.slot !== "popover") {
            throw new Error(`invalid: ${view.id} is not a popover view`);
        }
        this.close_popover();
        const url = new URL(view.entry, location.href);
        url.searchParams.set(MockHost.VIEW_PARAMETER, view.id);
        this.popover = MockToolbar.popover({
            url: url.href,
            width: view.width ?? MockToolbar.POPOVER_DEFAULT_SIZE,
            height: view.height ?? MockToolbar.POPOVER_DEFAULT_SIZE,
            on_dismiss: () => this.close_popover(),
            is_sheet: false,
        });
        return {};
    }

    private open_settings_view(): boolean {
        const view = this.list_views.find((candidate: MockView) => candidate.slot === "settings");
        if (view === undefined) {
            return false;
        }
        this.close_popover();
        const url = new URL(view.entry, location.href);
        url.searchParams.set(MockHost.VIEW_PARAMETER, view.id);
        this.popover = MockToolbar.popover({
            url: url.href,
            width: MockHost.SETTINGS_SHEET_WIDTH,
            height: view.height ?? MockHost.SETTINGS_DEFAULT_HEIGHT,
            on_dismiss: () => this.close_popover(),
            is_sheet: true,
        });
        return true;
    }

    private ui_height(params: Record<string, unknown>): JsonValue {
        const height = MockHost.number_param(params, "height");
        if (height < 1 || height > MockHost.VIEW_MAX_SIZE) {
            throw new Error(`invalid: a height is from 1 to ${MockHost.VIEW_MAX_SIZE} points`);
        }
        if (this.view.slot !== "popover" && this.view.slot !== "settings") {
            throw new Error("invalid: only a popover or a settings view sets its height");
        }
        if (window.parent !== window) {
            window.parent.postMessage({ type: MockHost.HEIGHT_MESSAGE, height }, location.origin);
        }
        return {};
    }

    private search_cities(params: Record<string, unknown>): JsonValue {
        const query = params["query"];
        if (typeof query !== "string") {
            throw new Error("invalid: query is a string");
        }
        return { cities: MockSamples.search_cities(query) };
    }

    private request_close_popover(): void {
        if (this.popover !== undefined) {
            this.close_popover();
        } else if (window.parent !== window) {
            window.parent.postMessage(MockHost.CLOSE_POPOVER_MESSAGE, location.origin);
        }
    }

    private close_popover(): void {
        const popover = this.popover;
        this.popover = undefined;
        if (popover !== undefined) {
            MockToolbar.dismiss_popover(popover);
        }
    }

    private open_settings(params: Record<string, unknown>): JsonValue {
        const pane = params["pane"];
        const map_messages: Record<string, string> = {
            plugin: "RollRook would open this plugin's settings",
            codeAgents: "RollRook would open the code agent accounts",
            models: "RollRook would open its local models in Settings",
        };
        const message = typeof pane === "string" ? map_messages[pane] : undefined;
        if (message === undefined) {
            throw new Error("invalid: pane is plugin, codeAgents or models");
        }
        if (pane === "plugin" && window.parent === window && this.open_settings_view()) {
            return {};
        }
        this.toolbar?.toast(message);
        return {};
    }

    private open_url(params: Record<string, unknown>): JsonValue {
        const text = MockHost.string_param(params, "url");
        let url: URL;
        try {
            url = new URL(text);
        } catch (err: unknown) {
            throw new Error(`invalid: ${text} is not a URL`, { cause: err });
        }
        if (url.protocol !== "https:" && url.protocol !== "http:") {
            throw new Error(`invalid: ${text} is not http or https`);
        }
        window.open(url.href, "_blank", "noopener");
        return {};
    }

    private broadcast(params: Record<string, unknown>): JsonValue {
        const message = params["message"];
        if (message === undefined || !Wire.is_json(message)) {
            throw new Error("invalid: message must be JSON");
        }
        this.channel?.postMessage({
            kind: "message",
            payload: {
                fromViewId: this.view.id,
                fromInstanceId: this.instance_id,
                message,
            },
        });
        return {};
    }

    private raven_ask(params: Record<string, unknown>): JsonValue {
        const prompt = MockHost.string_param(params, "prompt");
        if (prompt.trim() === "") {
            throw new Error("invalid: the prompt is empty");
        }
        let conversation_id: string;
        if (params["conversationId"] === undefined || params["conversationId"] === null) {
            this.conversation_count += 1;
            conversation_id = `mock-conversation-${this.conversation_count}`;
        } else {
            conversation_id = MockHost.string_param(params, "conversationId");
            this.conversation(params);
        }
        const previous = this.map_conversations.get(conversation_id)?.answer ?? "";
        this.map_conversations.set(conversation_id, {
            is_running: true,
            answer: previous,
        });
        this.later(() => this.stream_answer(conversation_id, MockSamples.answer(prompt), 1), this.raven_delay_ms);
        this.emit_turn(conversation_id);
        return { conversationId: conversation_id };
    }

    private stream_answer(conversation_id: string, answer: string, chunk_index: number): void {
        const list_words = answer.split(/(?<=\s)/);
        const word_count = Math.ceil(list_words.length * chunk_index / MockHost.RAVEN_CHUNK_COUNT);
        const is_last = chunk_index >= MockHost.RAVEN_CHUNK_COUNT;
        this.map_conversations.set(conversation_id, {
            is_running: !is_last,
            answer: is_last ? answer : list_words.slice(0, word_count).join(""),
        });
        this.emit_turn(conversation_id);
        if (!is_last) {
            this.later(
                () => this.stream_answer(conversation_id, answer, chunk_index + 1),
                MockHost.RAVEN_CHUNK_INTERVAL_MS,
            );
        }
    }

    private emit_turn(conversation_id: string): void {
        const state = this.map_conversations.get(conversation_id);
        if (state !== undefined) {
            this.emit("raven.turn", {
                conversationId: conversation_id,
                isRunning: state.is_running,
                answer: state.answer,
            });
        }
    }

    private raven_answer(params: Record<string, unknown>): JsonValue {
        const state = this.conversation(params);
        return {
            isRunning: state.is_running,
            answer: state.answer,
        };
    }

    private conversation(params: Record<string, unknown>): RavenAnswer {
        const conversation_id = MockHost.string_param(params, "conversationId");
        const state = this.map_conversations.get(conversation_id);
        if (state === undefined) {
            throw new Error(`invalid: ${conversation_id} is not a conversation this plugin started`);
        }
        return state;
    }

    private usage_snapshot(): JsonObject {
        return {
            accounts: MockSamples.accounts(this.usage_read_at),
            isRefreshing: this.is_usage_refreshing,
            nextRefreshAt: this.is_usage_refreshing
                ? null
                : new Date(this.usage_read_at.getTime() + MockHost.USAGE_INTERVAL_MS).toISOString(),
        };
    }

    private refresh_usage(): void {
        if (this.is_usage_refreshing) {
            return;
        }
        this.is_usage_refreshing = true;
        this.emit("usage.changed", this.usage_snapshot());
        this.later(() => {
            this.is_usage_refreshing = false;
            this.usage_read_at = new Date();
            this.emit("usage.changed", this.usage_snapshot());
        }, MockHost.USAGE_READ_MS);
    }

    private sample_tracks(): JsonObject[] {
        const assets = new AssetsApi();
        const track = (target: JsonObject, name: string, icon_url: string, is_playing: boolean): JsonObject => ({
            target,
            name,
            iconURL: icon_url,
            isPlaying: is_playing,
            isCapturing: false,
            hasVideo: target["kind"] === "tab",
            settings: { ...MockSamples.DEFAULT_AUDIO_SETTINGS },
        });
        return [
            track({ kind: "app", bundleId: "com.apple.Music" }, "Music", assets.app_icon("com.apple.Music"), true),
            track({ kind: "tab", sessionId: 1, tabId: 42 }, "Lo-fi beats to focus to", assets.app_icon("com.google.Chrome"), true),
            track({ kind: "app", bundleId: "com.tinyspeck.slackmacgap" }, "Slack", assets.app_icon("com.tinyspeck.slackmacgap"), false),
        ];
    }

    private audio_enable(params: Record<string, unknown>): JsonValue {
        if (typeof params["isEnabled"] !== "boolean") {
            throw new Error("invalid: isEnabled must be a boolean");
        }
        this.is_audio_enabled = params["isEnabled"];
        if (!this.is_audio_enabled) {
            this.stop_meters();
        }
        return {};
    }

    private audio_update(params: Record<string, unknown>, is_reset: boolean): JsonValue {
        const key = MockHost.target_key(params["target"]);
        const track = this.list_tracks.find((candidate: JsonObject) => MockHost.target_key(candidate["target"]) === key);
        if (track === undefined) {
            throw new Error(`failed: no track ${key}`);
        }
        const current = Wire.is_record(track["settings"]) ? track["settings"] : {};
        const changes = is_reset ? MockSamples.DEFAULT_AUDIO_SETTINGS : params["settings"];
        if (!Wire.is_record(changes)) {
            throw new Error("invalid: settings must be an object");
        }
        const merged: JsonObject = {};
        for (const [name, default_value] of Object.entries(MockSamples.DEFAULT_AUDIO_SETTINGS)) {
            const value = name in changes ? changes[name] : current[name];
            merged[name] = MockHost.clamp_audio_setting(name, value, default_value);
        }
        track["settings"] = merged;
        this.emit("audio.tracks", { tracks: this.list_tracks });
        return {};
    }

    private audio_meters(params: Record<string, unknown>): JsonValue {
        if (typeof params["isOn"] !== "boolean") {
            throw new Error("invalid: isOn must be a boolean");
        }
        this.stop_meters();
        if (params["isOn"]) {
            const started_at = performance.now();
            this.meter_timer = setInterval(() => this.send_levels(performance.now() - started_at), MockHost.METER_INTERVAL_MS);
        }
        return {};
    }

    private send_levels(elapsed_ms: number): void {
        if (!this.is_shown || !this.is_audio_enabled) {
            return;
        }
        const list_levels: JsonObject[] = this.list_tracks.map((track: JsonObject, index: number) => {
            const settings = Wire.is_record(track["settings"]) ? track["settings"] : {};
            const is_silent = track["isPlaying"] !== true || settings["isMuted"] === true;
            const volume = typeof settings["volume"] === "number" ? settings["volume"] : 1;
            const phase = elapsed_ms / 1000 + index * 1.7;
            const level = (offset: number): number => is_silent
                ? 0
                : Math.min(1, volume * (0.35 + 0.25 * Math.sin(phase * 2.3 + offset) + 0.2 * Math.abs(Math.sin(phase * 7.1 + offset))));
            return {
                key: MockHost.target_key(track["target"]),
                left: level(0),
                right: level(0.9),
            };
        });
        this.emit("audio.levels", { levels: list_levels });
    }

    private stop_meters(): void {
        clearInterval(this.meter_timer);
        this.meter_timer = undefined;
    }

    private async net_fetch(params: Record<string, unknown>): Promise<JsonValue> {
        const url = MockHost.url_of(params);
        const map_headers: Record<string, string> = {};
        if (Wire.is_record(params["headers"])) {
            for (const [name, value] of Object.entries(params["headers"])) {
                if (typeof value === "string") {
                    map_headers[name] = value;
                }
            }
        }
        const init: RequestInit = {
            method: typeof params["method"] === "string" ? params["method"] : "GET",
            headers: map_headers,
        };
        if (typeof params["body"] === "string") {
            init.body = params["body"];
        }
        let response: Response;
        try {
            response = await fetch(url, init);
        } catch (err: unknown) {
            throw new Error(`failed: ${err instanceof Error ? err.message : String(err)}`, { cause: err });
        }
        const map_reply_headers: JsonObject = {};
        response.headers.forEach((value: string, name: string) => {
            map_reply_headers[name.toLowerCase()] = value;
        });
        return {
            status: response.status,
            headers: map_reply_headers,
            body: await response.text(),
        };
    }

    private view_param(params: Record<string, unknown>): MockView {
        const view_id = MockHost.string_param(params, "viewId");
        const view = this.list_views.find((candidate: MockView) => candidate.id === view_id);
        if (view === undefined) {
            throw new Error(`invalid: the manifest has no view ${view_id}`);
        }
        return view;
    }

    private later(action: () => void, delay_ms: number): void {
        const timer = setTimeout(() => {
            this.set_timeouts.delete(timer);
            action();
        }, delay_ms);
        this.set_timeouts.add(timer);
    }

    private repeat(action: () => void, interval_ms: number): void {
        this.set_intervals.add(setInterval(action, interval_ms));
    }

    private static read_views(manifest: Record<string, unknown>): MockView[] {
        const list_views: MockView[] = [];
        const views = manifest["views"];
        if (Array.isArray(views)) {
            for (const raw of views) {
                if (!Wire.is_record(raw) || typeof raw["id"] !== "string" || typeof raw["entry"] !== "string") {
                    continue;
                }
                const slot = Wire.LIST_SLOTS.find((candidate: ViewSlot) => candidate === raw["slot"]) ?? "dock";
                list_views.push({
                    id: raw["id"],
                    slot,
                    entry: raw["entry"],
                    width: typeof raw["width"] === "number" ? raw["width"] : undefined,
                    height: typeof raw["height"] === "number" ? raw["height"] : undefined,
                });
            }
        } else if (typeof manifest["main"] === "string") {
            list_views.push({
                id: "main",
                slot: "dock",
                entry: manifest["main"],
                width: undefined,
                height: undefined,
            });
        }
        return list_views;
    }

    private static pick_view(list_views: MockView[], view_id: string | undefined): MockView {
        const query_id = typeof location === "undefined"
            ? null
            : new URLSearchParams(location.search).get(MockHost.VIEW_PARAMETER);
        const wanted_id = view_id ?? query_id;
        const page = typeof location === "undefined" ? "" : location.pathname.split("/").at(-1) ?? "";
        const page_name = page === "" ? "index.html" : page;
        return list_views.find((view: MockView) => view.id === wanted_id)
            ?? list_views.find((view: MockView) => view.entry.split("/").at(-1) === page_name && view.slot !== "popover")
            ?? list_views.find((view: MockView) => view.entry.split("/").at(-1) === page_name)
            ?? list_views.find((view: MockView) => view.slot !== "popover" && view.slot !== "settings" && view.slot !== "background")
            ?? {
                id: "main",
                slot: "dock",
                entry: "index.html",
                width: undefined,
                height: undefined,
            };
    }

    private static read_setting_defaults(manifest: Record<string, unknown>): JsonObject {
        const map_defaults: JsonObject = {};
        const settings = manifest["settings"];
        if (!Array.isArray(settings)) {
            return map_defaults;
        }
        for (const raw of settings) {
            if (!Wire.is_record(raw) || typeof raw["key"] !== "string") {
                continue;
            }
            const value = raw["default"];
            map_defaults[raw["key"]] = value !== undefined && Wire.is_json(value) ? value : MockHost.fallback_setting(raw);
        }
        return map_defaults;
    }

    private static fallback_setting(raw: Record<string, unknown>): JsonValue {
        switch (raw["type"]) {
            case "string":
                return "";
            case "number":
                return typeof raw["min"] === "number" ? raw["min"] : 0;
            case "boolean":
                return false;
            case "enum": {
                const options = raw["options"];
                const first: unknown = Array.isArray(options) ? options[0] : undefined;
                return Wire.is_record(first) && typeof first["value"] === "string" ? first["value"] : null;
            }
            default:
                return null;
        }
    }

    private static clamp_audio_setting(name: string, value: unknown, default_value: JsonValue): JsonValue {
        const map_ranges: Record<string, [number, number]> = {
            volume: [0, 2],
            pan: [-1, 1],
            width: [0, 2],
            reverbMix: [0, 1],
        };
        const range = map_ranges[name];
        if (range !== undefined) {
            return typeof value === "number" ? Math.min(range[1], Math.max(range[0], value)) : default_value;
        }
        if (name === "equalizerGains") {
            return Array.isArray(value) && value.length === 10
                ? value.map((gain: unknown) => typeof gain === "number" ? Math.min(12, Math.max(-12, gain)) : 0)
                : default_value;
        }
        if (name === "reverbRoom") {
            return Wire.LIST_REVERB_ROOMS.find((room: string) => room === value) ?? default_value;
        }
        return typeof value === typeof default_value && Wire.is_json(value) ? value : default_value;
    }

    private static target_key(raw: unknown): string {
        if (!Wire.is_record(raw)) {
            throw new Error("invalid: target must be an object");
        }
        if (raw["kind"] === "app" && typeof raw["bundleId"] === "string") {
            return `app:${raw["bundleId"]}`;
        }
        if (raw["kind"] === "tab" && typeof raw["sessionId"] === "number" && typeof raw["tabId"] === "number") {
            return `tab:${raw["sessionId"]}:${raw["tabId"]}`;
        }
        throw new Error("invalid: target is { kind: app, bundleId } or { kind: tab, sessionId, tabId }");
    }

    private static granted_permissions(options: MockHostOptions): Set<string> | undefined {
        if (options.list_permissions !== undefined) {
            return new Set([...MockHost.LIST_DEFAULT_PERMISSIONS, ...options.list_permissions]);
        }
        const manifest = options.manifest;
        if (!Wire.is_record(manifest)) {
            return undefined;
        }
        const permissions = manifest["permissions"];
        const list_permissions = Array.isArray(permissions)
            ? permissions.filter((permission: unknown) => typeof permission === "string")
            : [];
        return new Set([...MockHost.LIST_DEFAULT_PERMISSIONS, ...list_permissions]);
    }

    private static stored_flag(key: string, on_value: string): boolean | undefined {
        const stored = localStorage.getItem(key);
        return stored === null ? undefined : stored === on_value;
    }

    private static prefers_dark(): boolean {
        return typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;
    }

    private static local_keys(): string[] {
        const list_keys: string[] = [];
        for (let index = 0; index < localStorage.length; index += 1) {
            const key = localStorage.key(index);
            if (key !== null) {
                list_keys.push(key);
            }
        }
        return list_keys;
    }

    private static string_param(params: Record<string, unknown>, name: string): string {
        const value = params[name];
        if (typeof value !== "string") {
            throw new Error(`invalid: ${name} must be a string`);
        }
        return value;
    }

    private static number_param(params: Record<string, unknown>, name: string): number {
        const value = params[name];
        if (typeof value !== "number" || !Number.isFinite(value)) {
            throw new Error(`invalid: ${name} must be a number`);
        }
        return value;
    }

    private static storage_key_param(params: Record<string, unknown>): string {
        const key = MockHost.string_param(params, "key");
        if (key.length > StorageApi.KEY_MAX_LENGTH) {
            throw new Error(`invalid: keys are at most ${StorageApi.KEY_MAX_LENGTH} characters`);
        }
        return key;
    }

    private static path_param(params: Record<string, unknown>, may_be_root: boolean): string {
        const raw = params["path"];
        const path = raw === undefined && may_be_root ? "" : MockHost.string_param(params, "path");
        if (path.startsWith("/") || path.startsWith("~") || path.includes("\\")) {
            throw new Error(`invalid: ${path} is not a relative path`);
        }
        const list_parts = path.split("/").filter((part: string) => part !== "" && part !== ".");
        if (list_parts.includes("..")) {
            throw new Error(`invalid: ${path} leaves the data folder`);
        }
        if (!may_be_root && list_parts.length === 0) {
            throw new Error("invalid: the path is empty");
        }
        return list_parts.join("/");
    }

    private static url_of(params: Record<string, unknown>): URL {
        const text = MockHost.string_param(params, "url");
        let url: URL;
        try {
            url = new URL(text);
        } catch (err: unknown) {
            throw new Error(`invalid: ${text} is not a URL`, { cause: err });
        }
        if (url.protocol !== "https:") {
            throw new Error("invalid: net.fetch takes an https URL");
        }
        return url;
    }
}
