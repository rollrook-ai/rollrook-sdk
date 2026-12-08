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
    /**
     * The window group a sidebar view shows in as a tab, or, for a plugin
     * granted `groups.read`, the group a dock or footbar view's stage shows;
     * null in every other place, while the stage shows no group, and from a
     * RollRook that predates groups. Kept current as the `view.group` event
     * arrives.
     */
    group: ViewGroup | null;
}

/** A window group of RollRook's stage: where a sidebar view shows as a tab, or what a stage shows. */
export interface ViewGroup {
    /** Stays the same while the group is kept. */
    id: string;
    /** The group's name as the user sees it. */
    name: string;
}

/** One of the window groups `groups.list` gives, `{ id, name }`. */
export type WindowGroup = ViewGroup;

/**
 * The `view.group` event: a sidebar view's tab moved to another window
 * group, a dock or footbar view's stage switched group, or the group was
 * renamed.
 */
export interface ViewGroupChange {
    /** The group now; null when a dock or footbar view's stage shows no group. */
    group: ViewGroup | null;
}

/** How a group's stat or ticker item is drawn: `caution` marks what needs attention. */
export type StatTone = "normal" | "caution";

/**
 * One count the plugin shows in a window group's row of RollRook's sidebar,
 * such as the group's overdue tasks.
 */
export interface GroupStat {
    /** The plugin's own id for the stat, unique within its group. */
    id: string;
    /** One of RollRook's interface icons by its Lucide name, such as `circle-alert`. */
    icon: string;
    /** An integer 0 to 99999; 0 is not shown. */
    count: number;
    /** The stat in words, shown as its tooltip, such as `3 overdue`. */
    label: string;
    /** `normal` when left out; a `caution` stat shows in every group's row, the others only in the active group's. */
    tone?: StatTone;
}

/** One item of the ticker the plugin shows at the right of a window group's tab bar. */
export interface TickerItem {
    /** The plugin's own id for the item, unique within its group; `ticker.open` names it. */
    id: string;
    text: string;
    /** A second, quieter part, such as `Overdue · Dec 3`; undefined for none. */
    detail?: string;
    tone?: StatTone;
}

/** The `groups.changed` event: a window group was added, removed, renamed or reordered. */
export interface GroupsChange {
    /** Every stage's groups, as `groups.list` gives them. */
    list_groups: WindowGroup[];
}

/** The `ticker.open` event: the user clicked one of the plugin's ticker items. */
export interface TickerOpen {
    /** The window group whose tab bar showed the item. */
    group_id: string;
    item_id: string;
}

/** Where an assistant tool's request came from, the second argument of its run and preview. */
export interface ToolContext {
    /** The assistant's conversation; null when RollRook runs the tool otherwise, such as for an Undo. */
    conversation_id: string | null;
    /**
     * The window group the request came from: the group the stage showed
     * when the user sent it from the dock, else the group of the
     * conversation's window or team. Null for none, for a plugin without
     * `groups.read`, and from a RollRook that predates tool contexts.
     */
    group: ViewGroup | null;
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

/** The pane `ui.open_settings` opens: the plugin's own settings, the code agent accounts or RollRook's local models. */
export type SettingsPane = "plugin" | "code_agents" | "models";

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

/**
 * One item the plugin offers to `@` mentions in RollRook's assistant, such as
 * a meeting or a document. The assistant reads it through the tool the
 * manifest's `contributes.mentions` names, called with `{ id }`.
 */
export interface MentionItem {
    /** The plugin's own id for the item, which its reading tool takes. */
    id: string;
    title: string;
    /** A second line the suggestion shows, such as a date; undefined for none. */
    subtitle?: string;
    /**
     * A short id the user reads and writes, such as `MTG-0042`, stable for
     * the item; the mention is written as `@` and it. Without one the
     * mention is the title's first words.
     */
    index?: string;
    /** What the item is, a word or two such as `Meeting`. */
    kind: string;
    /** When the item last changed, ISO 8601. */
    updated_at: string;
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

/** What `files.stat` tells about a path in the data folder. */
export interface FileStat {
    exists: boolean;
    is_directory: boolean;
    /** Size in bytes; 0 for a folder or a path that does not exist. */
    size: number;
    /** When it last changed, ISO 8601, or undefined when it does not exist. */
    modified_at: string | undefined;
}

/** A piece of a file `files.read_bytes` read. */
export interface FileBytes {
    bytes: Uint8Array;
    /** The whole file's size, so a loop of reads knows when it is done. */
    size: number;
}

/** How a guest answered a calendar event's invitation. */
export type CalendarAttendeeStatus = "accepted" | "declined" | "tentative" | "pending" | "unknown";

/** A guest of a calendar event. */
export interface CalendarAttendee {
    name: string;
    address: string;
    status: CalendarAttendeeStatus;
}

/** An event of a calendar on the Mac, as `calendar.events` gives it; times ISO 8601 with the Mac's offset. */
export interface CalendarEvent {
    id: string;
    title: string;
    start: string;
    end: string;
    is_all_day: boolean;
    /** The calendar's name. */
    calendar: string;
    /** The calendar's color as `#rrggbb`. */
    calendar_color: string;
    location: string;
    notes: string;
    url: string;
    organizer: string;
    list_attendees: CalendarAttendee[];
    is_recurring: boolean;
}

/** Whether the plugin's browser can run and runs. */
export interface BrowserStatus {
    /** False when Google Chrome is not in Applications. */
    is_installed: boolean;
    is_running: boolean;
    /** Whether it runs hidden: none of its windows shows or takes focus. */
    is_hidden: boolean;
}

/** A page open in the plugin's browser. */
export interface BrowserPage {
    page_id: string;
    url: string;
    title: string;
}

/** A cookie of the plugin's browser: its name and domain, never its value. */
export interface BrowserCookie {
    name: string;
    domain: string;
    /** Whether it lasts only while the browser runs. */
    is_session: boolean;
}

/** Where a binding's calls that carry data go: bytes appended to a file per key. */
export interface BindingChunks {
    /** The call types that carry data. */
    list_types: string[];
    /** The field holding the base64 bytes. */
    field: string;
    /** The field naming the file the bytes are appended to. */
    key_field: string;
    /** The folder of those files, under the record's folder. */
    folder: string;
    /** The files' extension, without the dot. */
    extension: string;
    /** `s16le` for 16-bit little-endian samples, whose RMS `level` RollRook adds. */
    format?: "s16le";
}

/** How RollRook keeps a binding's calls in the plugin's data folder, one JSON line each. */
export interface BindingRecord {
    /** The folder, in the data folder. */
    folder: string;
    /** The file each call type goes to, by type. */
    map_files: Record<string, string>;
    /** The file every other type goes to; nowhere when left out. */
    other_file?: string;
    chunks?: BindingChunks;
}

/** What `browser.add_binding` does with the binding's calls. */
export interface BindingOptions {
    record?: BindingRecord;
    /** The call types sent on as `browser.binding` events; `["*"]` for all. */
    list_forward?: string[];
}

/** The `browser.state` event: the plugin's browser started or quit, or was hidden or shown. */
export interface BrowserStateChange {
    profile: string;
    is_running: boolean;
    is_hidden: boolean;
}

/** What happened to a page: `browser.page`'s `kind`. */
export type BrowserPageKind = "opened" | "changed" | "closed";

/** The `browser.page` event. */
export interface BrowserPageChange extends BrowserPage {
    profile: string;
    kind: BrowserPageKind;
}

/** The `browser.console` event: a page's console message or exception. */
export interface BrowserConsoleMessage {
    page_id: string;
    /** `log`, `info`, `warning` or `error`. */
    level: string;
    text: string;
}

/** The `browser.binding` event: a binding call the binding forwards. */
export interface BrowserBindingCall {
    page_id: string;
    name: string;
    payload: JsonValue;
}

/** The kinds of local models RollRook keeps: speech to text, and language models the user added. */
export type ModelKind = "speech-to-text" | "llm";

/** Where a local model stands. */
export type ModelState = "absent" | "downloading" | "ready" | "failed";

/** The share of words a speech model read right per language, each 0 to 1. */
export interface ModelAccuracy {
    zh: number;
    en: number;
    mixed: number;
}

/** A model RollRook keeps on the Mac, shared by every plugin. */
export interface LocalModel {
    id: string;
    kind: ModelKind;
    title: string;
    /** The download's size in bytes. */
    size: number;
    /** The memory it needs while running, in bytes. */
    memory: number;
    /** How many times faster than real time it runs, or undefined. */
    speed: number | undefined;
    accuracy: ModelAccuracy | undefined;
    state: ModelState;
    /** 0 to 1 while downloading, else undefined. */
    progress: number | undefined;
    /** Why the last download failed, else undefined. */
    error: string | undefined;
    /** Whether it is the user's default for its kind. */
    is_default: boolean;
    /** A language model's Hugging Face repository, else undefined. */
    repo: string | undefined;
    /** A language model's quantization, as `Q4_K_M`, else undefined. */
    quantization: string | undefined;
    /** The context a language model was trained on, in tokens, once its header is read, else undefined. */
    context_length: number | undefined;
    /** Whether a language model's chat template takes tools, once its header is read, else undefined. */
    supports_tools: boolean | undefined;
}

/** Why models may not run now. */
export type ModelPolicyReason = "lowPower" | "battery";

/** Whether local models may run now: `models.policy` and its event. */
export interface ModelPolicy {
    is_allowed: boolean;
    /** Why not, or undefined while they may run. */
    reason: ModelPolicyReason | undefined;
    is_low_power: boolean;
    is_on_battery: boolean;
}

/** A transcription run: files in the data folder, 16 kHz mono 16-bit WAV, read with one model. */
export interface TranscriptionRequest {
    list_paths: string[];
    /** A model's id, or `default` (when left out) for the user's default. */
    model?: string;
    /** A language code, or `auto` (when left out) to detect it per file. */
    language?: string;
    /** Text that sets the style, such as punctuation. */
    prompt?: string;
    /** Read only where speech is. */
    vad?: boolean;
    /** `simplified` writes Chinese in simplified characters. */
    script?: "simplified";
    /** Names the run for `models.progress` and `models.cancel`. */
    job_id?: string;
}

/** A piece of a transcription, times in seconds. */
export interface TranscriptionSegment {
    start: number;
    end: number;
    text: string;
}

/** One file's transcription. */
export interface TranscriptionResult {
    path: string;
    /** The language read, or undefined when it did not say. */
    language: string | undefined;
    text: string;
    /** The mean log probability of its tokens. */
    log_probability: number;
    /** The mean probability of its tokens. */
    confidence: number;
    list_segments: TranscriptionSegment[];
}

/** What `models.transcribe` gives back. */
export interface Transcription {
    /** The id of the model used. */
    model: string;
    list_results: TranscriptionResult[];
}

/** Who says a chat message. */
export type ChatRole = "system" | "user" | "assistant";

/** One message of a chat a language model answers. */
export interface ChatMessage {
    role: ChatRole;
    content: string;
}

/** A generation run: a chat for one language model to answer. */
export interface GenerationRequest {
    /** The chat so far, at most 500 messages. */
    list_messages: ChatMessage[];
    /** A model's id, or `default` (when left out) for the user's default language model. */
    model?: string;
    /** The most tokens the answer takes, 1 to 16384; 1024 when left out. */
    max_tokens?: number;
    /** 0 to 2; the model's own when left out. */
    temperature?: number;
    /** Up to 8 strings that end the answer. */
    list_stops?: string[];
    /** A JSON Schema the answer follows; not with `grammar`. */
    json_schema?: JsonObject;
    /** A GBNF grammar the answer follows; not with `json_schema`. */
    grammar?: string;
    /** Names the run for `models.token`, `models.done` and `models.cancel`; made up when left out. */
    job_id?: string;
}

/** The tokens a generation took. */
export interface GenerationUsage {
    prompt_tokens: number;
    completion_tokens: number;
}

/** What `models.generate` gives back. */
export interface Generation {
    /** The id of the model used. */
    model: string;
    /** The whole answer. */
    text: string;
    /** What a thinking model thought apart from its answer, else empty. */
    reasoning: string;
    /** Why it ended: `stop`, `length`… */
    finish_reason: string;
    usage: GenerationUsage;
}

/** The `models.token` event: a piece of a generation's answer as it comes. */
export interface ModelToken {
    job_id: string;
    text: string;
    /** Whether the piece is a thinking model's thinking rather than its answer. */
    is_reasoning: boolean;
}

/** The `models.done` event: a generation's answer ended. */
export interface ModelDone {
    job_id: string;
    text: string;
    finish_reason: string;
}

/** A stretch of speech, in seconds. */
export interface SpeechSpan {
    start: number;
    end: number;
}

/** The `models.changed` event. */
export interface ModelsChange {
    list_models: LocalModel[];
}

/** The `models.progress` event: how far a run has read. */
export interface ModelProgress {
    job_id: string;
    done: number;
    total: number;
}

/** The pages of RollRook's own the stage shows today; new ones may come, so `StagePageFocus.page` is a string. */
export type KnownStagePage =
    | "rookmaster"
    | "mail"
    | "calendar"
    | "settings"
    | "mixer"
    | "agent"
    | "plugin";

/** An app's window in front of the stage. */
export interface StageWindowFocus {
    kind: "window";
    /** The app's bundle identifier, or undefined for an app without one. */
    bundle_id: string | undefined;
    app_name: string;
    /** The window's title, given only to a plugin granted `stage:window-titles`. */
    title: string | undefined;
}

/** One of RollRook's own pages in front of the stage. */
export interface StagePageFocus {
    kind: "page";
    /** One of `KnownStagePage`, or a page newer than this SDK. */
    page: string;
    /** The agent an `agent` page shows. */
    agent_id: string | undefined;
    /** The plugin whose sidebar view a `plugin` page shows. */
    plugin_id: string | undefined;
    /** That sidebar view. */
    view_id: string | undefined;
}

/** The stage open with nothing in front of it. */
export interface StageEmptyFocus {
    kind: "stage";
}

/** No stage open, or every stage minimized. */
export interface StageNoFocus {
    kind: "none";
}

/**
 * What is in front of RollRook's stage: an app's window, one of RollRook's
 * pages, the stage with nothing in front, or no stage at all. Needs
 * `stage:focus`; arrives as `stage.focus` each time it changes.
 */
export type StageFocus = StageWindowFocus | StagePageFocus | StageEmptyFocus | StageNoFocus;

/** An app installed on the Mac, as `apps.list` finds it. */
export interface InstalledApp {
    name: string;
    bundle_id: string;
    /** The app bundle's path. */
    path: string;
}

/** An app producing sound now. */
export interface SoundingApp {
    bundle_id: string;
    name: string;
}

/** Which apps other than RollRook produce sound, as `audio.activity` gives it. */
export interface AudioActivity {
    /** Whether any of them does. */
    is_playing: boolean;
    list_apps: SoundingApp[];
}

/** A file or folder the user picked for the plugin, which it may read until it lets it go. */
export interface FileGrant {
    /** The grant's id, for `files.list_grant`, `files.grant_url` and `files.revoke_grant`. */
    id: string;
    /** The file's or folder's name. */
    name: string;
    is_directory: boolean;
}

/** One entry inside a granted folder. */
export interface GrantEntry {
    /** Its path inside the grant, `/` between folders; `""` for a granted file itself. */
    path: string;
    name: string;
    is_directory: boolean;
    size: number;
}

/** What `files.list_grant` found. */
export interface GrantListing {
    list_entries: GrantEntry[];
    /** Whether there was more than one call gives. */
    is_truncated: boolean;
}

/** What the open panel `files.pick` shows offers. */
export interface PickOptions {
    /** Files (the default) or a folder. */
    kind?: "files" | "folder";
    /** Whether several may be picked. */
    is_multiple?: boolean;
    /** The files offered, as type identifiers (`public.audio`) or extensions (`mp3`); every file when left out. */
    list_types?: string[];
    /** The panel's button. */
    prompt?: string;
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
    "view.group": ViewGroupChange;
    "groups.changed": GroupsChange;
    "ticker.open": TickerOpen;
    "browser.state": BrowserStateChange;
    "browser.page": BrowserPageChange;
    "browser.console": BrowserConsoleMessage;
    "browser.binding": BrowserBindingCall;
    "models.changed": ModelsChange;
    "models.progress": ModelProgress;
    "models.policy": ModelPolicy;
    "models.token": ModelToken;
    "models.done": ModelDone;
    "stage.focus": StageFocus;
    "audio.activity": AudioActivity;
}

/** The name of an event RollRook delivers. */
export type EventName = keyof EventMap;
