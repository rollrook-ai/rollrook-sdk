import { AgentsApi } from "./agents.js";
import { AppsApi } from "./apps.js";
import { AssetsApi } from "./assets.js";
import { AssistantApi } from "./assistant.js";
import { AudioApi } from "./audio.js";
import { BrowserApi } from "./browser.js";
import { CalendarApi } from "./calendar.js";
import { ContextApi } from "./context.js";
import { Events } from "./events.js";
import { FilesApi } from "./files.js";
import { GroupsApi } from "./groups.js";
import { MentionsApi } from "./mentions.js";
import { ModelsApi } from "./models.js";
import { NetApi } from "./net.js";
import { PeopleApi } from "./people.js";
import { PluginApi } from "./plugin.js";
import { RavenApi } from "./raven.js";
import { SettingsApi } from "./settings.js";
import { StageApi } from "./stage.js";
import { StorageApi } from "./storage.js";
import { SystemApi } from "./system.js";
import { ThemeApi } from "./theme.js";
import { UiApi } from "./ui.js";
import { UsageApi } from "./usage.js";
import { VideoApi } from "./video.js";
import { VisibilityApi } from "./visibility.js";

export { AgentsApi } from "./agents.js";
export { AppsApi } from "./apps.js";
export { AssetsApi } from "./assets.js";
export { AssistantApi } from "./assistant.js";
export type { ToolHandler, ToolPreviewer, ToolRun } from "./assistant.js";
export { AudioApi } from "./audio.js";
export { Bridge } from "./bridge.js";
export type { BridgeHandler, BridgeMessage } from "./bridge.js";
export { BrowserApi } from "./browser.js";
export { CalendarApi } from "./calendar.js";
export { ContextApi } from "./context.js";
export {
    BridgeUnavailableError,
    FailedError,
    InvalidParamsError,
    PermissionError,
    RollRookError,
    UnknownMethodError,
} from "./errors.js";
export type { ErrorCode } from "./errors.js";
export { Events } from "./events.js";
export type { Unsubscribe } from "./events.js";
export { FilesApi } from "./files.js";
export { GroupsApi } from "./groups.js";
export { MentionsApi } from "./mentions.js";
export { ModelsApi } from "./models.js";
export type { GenerationOptions } from "./models.js";
export { NetApi } from "./net.js";
export { PeopleApi } from "./people.js";
export { PluginApi } from "./plugin.js";
export { RavenApi } from "./raven.js";
export type { RavenWaitOptions } from "./raven.js";
export { SegmentDisplay } from "./segment-display.js";
export type { Segment, SegmentDisplayOptions, SegmentPoint } from "./segment-display.js";
export { SettingsApi } from "./settings.js";
export { StageApi } from "./stage.js";
export { StorageApi } from "./storage.js";
export { SystemApi } from "./system.js";
export { ThemeApi } from "./theme.js";
export type {
    AgentHarness,
    AgentSession,
    AudioActivity,
    AudioLevel,
    AudioLevels,
    AudioSettings,
    AudioStatus,
    AudioTarget,
    AudioTrack,
    AudioTracksChange,
    BindingChunks,
    BindingOptions,
    BindingRecord,
    BrowserBindingCall,
    BrowserConsoleMessage,
    BrowserCookie,
    BrowserPage,
    BrowserPageChange,
    BrowserPageKind,
    BrowserStateChange,
    BrowserStatus,
    CalendarAttendee,
    CalendarAttendeeStatus,
    CalendarEvent,
    CalendarItem,
    CalendarMove,
    CalendarOpen,
    ChatMessage,
    ChatRole,
    City,
    EventMap,
    EventName,
    FetchRequest,
    FetchResponse,
    FileBytes,
    FileEntry,
    FileGrant,
    FileStat,
    Generation,
    GenerationRequest,
    GenerationUsage,
    GrantEntry,
    GrantListing,
    GroupStat,
    GroupsChange,
    InstalledApp,
    JsonObject,
    JsonValue,
    KnownAgentState,
    KnownStagePage,
    LocalModel,
    MentionItem,
    ModelAccuracy,
    ModelDone,
    ModelKind,
    ModelPolicy,
    ModelPolicyReason,
    ModelProgress,
    ModelsChange,
    ModelState,
    ModelToken,
    Person,
    PickOptions,
    PluginContext,
    PluginMessage,
    RavenAnswer,
    RavenTurn,
    ReverbRoom,
    SettingValues,
    SettingsPane,
    SoundingApp,
    SpeechSpan,
    StageEmptyFocus,
    StageFocus,
    StageNoFocus,
    StagePageFocus,
    StageWindowFocus,
    StatTone,
    Theme,
    ThemeColors,
    TickerItem,
    TickerOpen,
    ToolContext,
    ToolPhase,
    ToolPreview,
    ToolOpen,
    ToolResult,
    ToolUndo,
    Transcription,
    TranscriptionRequest,
    TranscriptionResult,
    TranscriptionSegment,
    UsageAccount,
    UsageLimit,
    UsageSeverity,
    UsageSnapshot,
    ViewGroup,
    ViewGroupChange,
    ViewOpen,
    ViewSlot,
    VisibilityChange,
    WindowGroup,
} from "./types.js";
export { UiApi } from "./ui.js";
export { UsageApi } from "./usage.js";
export { VideoApi } from "./video.js";
export { VisibilityApi } from "./visibility.js";
export { Wire } from "./wire.js";

/** RollRook's events: `events.on(name, handler)` returns an unsubscribe. */
export const events = new Events();

events.install();

/** The plugin's identity and the app it runs in. */
export const context = new ContextApi();

/** The settings the manifest declares. */
export const settings = new SettingsApi();

/** Small JSON values by key. */
export const storage = new StorageApi();

/** Files in the plugin's data folder, as text or bytes. */
export const files = new FilesApi();

/** A Chrome of the plugin's own. Needs `browser`. */
export const browser = new BrowserApi();

/** RollRook's local models. Needs `models:<kind>`. */
export const models = new ModelsApi(events);

/** Ask Raven, RollRook's assistant. Needs `raven`. */
export const raven = new RavenApi(events);

/** Code agent sessions. Needs `agents.read`. */
export const agents = new AgentsApi();

/** Code agent plan limits. Needs `agents.read`. */
export const usage = new UsageApi();

/** The people the user set down. Needs `people.read`. */
export const people = new PeopleApi();

/** The mixer. Needs `audio`; its `activity` needs only `audio:activity`. */
export const audio = new AudioApi();

/** What is in front of the stage. Needs `stage:focus`. */
export const stage = new StageApi();

/** The apps installed on the Mac. Needs `apps:list`. */
export const apps = new AppsApi();

/** Chrome tabs' videos in the sidebar. Needs `video`. */
export const video = new VideoApi();

/** The user's browser. */
export const system = new SystemApi();

/** The plugin's other running views. */
export const plugin = new PluginApi();

/** RollRook's shared pictures. */
export const assets = new AssetsApi();

/** Fetch through RollRook. Needs `net:<host>`. */
export const net = new NetApi();

/** Toasts, badges, captions, widths, views, popovers and Settings. */
export const ui = new UiApi();

/** The plugin's items in RollRook's calendar (`contributes.calendar`). */
export const calendar = new CalendarApi();

/** RollRook's window groups, and the stats and tickers the plugin shows on them. Needs `groups.read`. */
export const groups = new GroupsApi();

/** The plugin's items the user can `@` mention to RollRook's assistant (`contributes.mentions`). */
export const mentions = new MentionsApi();

/** The plugin's tools for RollRook's assistant (`contributes.raven`), answered in the background view. */
export const assistant = new AssistantApi();

/** RollRook's theme as CSS variables. */
export const theme = new ThemeApi(context, events);

/** Whether the view shows: `<html>` marked while it does not, and timers that hold meanwhile. */
export const visibility = new VisibilityApi(events);

visibility.install();
