/** Any value JSON can carry: what `storage` keeps and what the bridge passes. */
export type JsonValue =
    | null
    | boolean
    | number
    | string
    | JsonValue[]
    | { [key: string]: JsonValue };

/** A JSON object, the shape of every bridge call's parameters. */
export type JsonObject = { [key: string]: JsonValue };

/** The colors of RollRook's current theme, each a CSS color. */
export interface ThemeColors {
    background: string;
    surface: string;
    sidebar: string;
    text: string;
    secondary_text: string;
    tertiary_text: string;
    separator: string;
    accent: string;
    /** Text and icons drawn on the accent. */
    on_accent: string;
    caution: string;
    /** A seven-segment display's lit color. */
    segment: string;
}

/** RollRook's current theme. */
export interface Theme {
    is_dark: boolean;
    is_high_contrast: boolean;
    colors: ThemeColors;
}

/** Where a view shows in RollRook's stage; a `background` view is a hidden page kept loaded while the plugin is on. */
export type ViewSlot = "dock" | "sidebar" | "footbar" | "popover" | "settings" | "background";

/** What RollRook tells a view about itself and the app it runs in. */
export interface PluginContext {
    /** The bridge's protocol number; it moves only when a change breaks plugins. */
    protocol: number;
    plugin_id: string;
    plugin_version: string;
    app_version: string;
    /** The view this page is, as the manifest names it. */
    view_id: string;
    slot: ViewSlot;
    /** This instance of the view; a footbar view on two displays runs twice. */
    instance_id: string;
    theme: Theme;
}

/** One entry of a folder in the plugin's data. */
export interface FileEntry {
    name: string;
    is_directory: boolean;
    /** Size in bytes; folders report what the host reports, usually 0. */
    size: number;
}

/** Raven's latest answer in a conversation the plugin started. */
export interface RavenAnswer {
    /** Whether Raven is still working on the conversation's latest turn. */
    is_running: boolean;
    /** Raven's last answer, `""` before there is one. */
    answer: string;
}

/** A change in a conversation the plugin started, delivered as the `raven.turn` event. */
export interface RavenTurn extends RavenAnswer {
    conversation_id: string;
}

/** Someone the user set down in RollRook's People. */
export interface Person {
    /** Stays the same while the person is kept. */
    id: string;
    name: string;
    /** The addresses their mail comes from. */
    list_addresses: string[];
}

/** The code agents RollRook knows: Claude Code, Codex and Antigravity. */
export type AgentHarness = "claude" | "codex" | "agy";

/** The states a session reports today; new ones may come, so `AgentSession.state` is a string. */
export type KnownAgentState =
    | "idle"
    | "thinking"
    | "working"
    | "needs_approval"
    | "needs_input"
    | "compacting"
    | "done"
    | "error"
    | "rate_limited"
    | "ended";

/** A code agent session RollRook watches. */
export interface AgentSession {
    id: string;
    title: string;
    harness: AgentHarness;
    /** One of `KnownAgentState`, or a state newer than this SDK. */
    state: string;
    /** The name of the machine the session runs on. */
    host: string;
}

/** How close a plan limit is to running out. */
export type UsageSeverity = "normal" | "warning" | "critical";

/** One plan limit of a code agent account. */
export interface UsageLimit {
    id: string;
    title: string;
    /** How much of the limit is used, from 0 to 100. */
    used_percent: number;
    /** When the limit resets, or undefined when it does not say. */
    resets_at: Date | undefined;
    severity: UsageSeverity;
}

/** A code agent account and its plan limits. */
export interface UsageAccount {
    harness: AgentHarness;
    signed_in_as: string | undefined;
    plan: string | undefined;
    /** Whether this is the account the code agent uses by default. */
    is_default: boolean;
    /** Why the last read failed, or undefined when it did not. */
    error: string | undefined;
    /** When the limits were last read, or undefined before any read. */
    fetched_at: Date | undefined;
    list_limits: UsageLimit[];
}

/** The code agent accounts and when they are read next: `usage.list` and the `usage.changed` event. */
export interface UsageSnapshot {
    list_accounts: UsageAccount[];
    is_refreshing: boolean;
    /** When the next read runs, or undefined while one runs. */
    next_refresh_at: Date | undefined;
}

/** A request `net.fetch` sends through RollRook. */
export interface FetchRequest {
    /** An https URL whose host the manifest grants with `net:<host>`. */
    url: string;
    method?: string;
    map_headers?: Record<string, string>;
    body?: string;
}

/** The reply to a `net.fetch` request. */
export interface FetchResponse {
    status: number;
    /** The response's headers, names in lowercase. */
    map_headers: Record<string, string>;
    /** The body, as text. */
    body: string;
}

/** The `visibility` event: the view was shown or hidden. */
export interface VisibilityChange {
    is_shown: boolean;
}

/** The plugin's settings, each key its value or its default. */
export type SettingValues = Record<string, JsonValue>;

/** The `message` event: what another instance of the plugin broadcast. */
export interface PluginMessage {
    from_view_id: string;
    from_instance_id: string;
    message: JsonValue;
}

/** The pane `ui.open_settings` opens: the plugin's own settings or the code agent accounts. */
export type SettingsPane = "plugin" | "code_agents";

/** A source of sound the mixer controls: an app or a Chrome tab. */
export type AudioTarget =
    | { kind: "app"; bundle_id: string }
    | { kind: "tab"; session_id: number; tab_id: number };

/** The rooms the mixer's reverb simulates. */
export type ReverbRoom =
    | "smallRoom"
    | "mediumRoom"
    | "largeRoom"
    | "mediumHall"
    | "largeHall"
    | "plate"
    | "cathedral";

/** How the mixer treats one track's sound. RollRook clamps each value as it takes it. */
export interface AudioSettings {
    /** Whether the mixer has taken the track's sound over; the rest applies only then. */
    is_taken_over: boolean;
    is_muted: boolean;
    /** From 0 to 2; 1 leaves the sound as it is. */
    volume: number;
    /** From −1 (left) to 1 (right). */
    pan: number;
    is_left_inverted: boolean;
    is_right_inverted: boolean;
    is_swapped: boolean;
    /** Stereo width, from 0 (mono) to 2; 1 leaves it as it is. */
    width: number;
    is_equalizer_enabled: boolean;
    /** Ten gains from −12 to 12 dB, at 32, 64, 125, 250, 500, 1k, 2k, 4k, 8k and 16k Hz. */
    list_equalizer_gains: number[];
    reverb_room: ReverbRoom;
    /** From 0 (dry) to 1. */
    reverb_mix: number;
}

/** One source of sound the mixer shows. */
export interface AudioTrack {
    target: AudioTarget;
    name: string;
    /** An asset URL of the app's icon or the page's icon, or undefined when it has none. */
    icon_url: string | undefined;
    is_playing: boolean;
    is_capturing: boolean;
    /** Whether a tab plays a video `video.toggle_picture` can show; false for an app. */
    has_video: boolean;
    settings: AudioSettings;
}

/** Whether the mixer is on and may capture sound. */
export interface AudioStatus {
    is_enabled: boolean;
    is_permitted: boolean;
}

/** One track's peak levels, from 0 to 1. */
export interface AudioLevel {
    /** `app:<bundleId>` or `tab:<sessionId>:<tabId>`; see `AudioApi.level_key`. */
    key: string;
    left: number;
    right: number;
}

/** The `audio.tracks` event. */
export interface AudioTracksChange {
    list_tracks: AudioTrack[];
}

/** The `audio.levels` event, about 30 times a second while meters are on. */
export interface AudioLevels {
    list_levels: AudioLevel[];
}

/** A city `system.search_cities` found, with the time zone it keeps. */
export interface City {
    name: string;
    /** The zone's identifier, such as `Asia/Shanghai`. */
    time_zone_id: string;
}

/**
 * One item the plugin shows in RollRook's calendar. Times are ISO 8601: a
 * date (`2026-12-05`) or a date and time with its offset. A `start` and an
 * `end` make a block; a `due` alone makes a deadline marker.
 */
export interface CalendarItem {
    /** The plugin's own id for the item; `calendar.open` and `calendar.move` name it. */
    id: string;
    title: string;
    start?: string;
    end?: string;
    due?: string;
    /** Whether the times are whole days. */
    is_all_day?: boolean;
    /** Whether the item is finished; RollRook draws it struck through. */
    is_done?: boolean;
    /** The item's color as `#rrggbb`; the stage's ink when left out. */
    color?: string;
}

/** The `calendar.open` event: the user clicked the plugin's item in the calendar. */
export interface CalendarOpen {
    id: string;
}

/** The `calendar.move` event: the user dragged the plugin's item to new times, ISO 8601. */
export interface CalendarMove {
    id: string;
    start: string | undefined;
    end: string | undefined;
    due: string | undefined;
}

/**
 * How RollRook calls an assistant tool: `preview` asks what a tool declared
 * with `confirm: true` would do, before the user approves; `run` does it.
 */
export type ToolPhase = "preview" | "run";

/** What a tool's preview returns: one line the approval card shows. */
export interface ToolPreview {
    summary: string;
}

/** A tool call that reverses another; RollRook shows it as Undo beside the result. */
export type ToolUndo = {
    tool: string;
    input: JsonObject;
};

/**
 * One of the plugin's views a tool's result offers to open: RollRook shows
 * Open on the change's line in the conversation, which shows the view and
 * hands it `state` in the `view.open` event.
 */
export type ToolOpen = {
    /** A dock or sidebar view's id; the plugin's first dock view, else its first sidebar view, when left out. */
    view?: string;
    /** What the view is told as it opens, such as the id of what the tool made; at most 4 KB of JSON. */
    state?: JsonValue;
};

/**
 * What a tool's run returns to the assistant: any JSON, with an optional
 * `summary` (the line the conversation shows for the change), `undo`, and
 * `open`, a view to offer at a state.
 */
export type ToolResult = JsonObject & { summary?: string; undo?: ToolUndo; open?: ToolOpen };

/** The `view.open` event: the user pressed Open on a change a tool's result offered to open this view at. */
export interface ViewOpen {
    /** The tool result's `open.state`; null when it gave none. */
    state: JsonValue;
}

/** The events RollRook delivers, by name, with their payloads. */
export interface EventMap {
    "theme": Theme;
    "visibility": VisibilityChange;
    "settings.changed": SettingValues;
    "message": PluginMessage;
    "raven.turn": RavenTurn;
    "usage.changed": UsageSnapshot;
    "audio.tracks": AudioTracksChange;
    "audio.levels": AudioLevels;
    "calendar.open": CalendarOpen;
    "calendar.move": CalendarMove;
    "view.open": ViewOpen;
}

/** The name of an event RollRook delivers. */
export type EventName = keyof EventMap;
