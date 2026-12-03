import { AgentsApi } from "./agents.js";
import { ContextApi } from "./context.js";
import { Events } from "./events.js";
import { FilesApi } from "./files.js";
import { NetApi } from "./net.js";
import { RavenApi } from "./raven.js";
import { StorageApi } from "./storage.js";
import { ThemeApi } from "./theme.js";
import { UiApi } from "./ui.js";
import { UsageApi } from "./usage.js";

export { AgentsApi } from "./agents.js";
export { Bridge } from "./bridge.js";
export type { BridgeHandler, BridgeMessage } from "./bridge.js";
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
export { NetApi } from "./net.js";
export { RavenApi } from "./raven.js";
export type { RavenWaitOptions } from "./raven.js";
export { StorageApi } from "./storage.js";
export { ThemeApi } from "./theme.js";
export type {
    AgentSession,
    EventMap,
    EventName,
    FetchRequest,
    FetchResponse,
    FileEntry,
    JsonObject,
    JsonValue,
    PluginContext,
    RavenAnswer,
    RavenTurn,
    Theme,
    ThemeColors,
    UsageAccount,
    UsageLimit,
    VisibilityChange,
} from "./types.js";
export { UiApi } from "./ui.js";
export { UsageApi } from "./usage.js";
export { Wire } from "./wire.js";

/** RollRook's events: `events.on(name, handler)` returns an unsubscribe. */
export const events = new Events();

/** The plugin's identity and the app it runs in. */
export const context = new ContextApi();

/** Small JSON values by key. */
export const storage = new StorageApi();

/** Text files in the plugin's data folder. */
export const files = new FilesApi();

/** Ask Raven, RollRook's assistant. Needs `raven`. */
export const raven = new RavenApi(events);

/** Code agent sessions. Needs `agents.read`. */
export const agents = new AgentsApi();

/** Code agent plan limits. Needs `agents.read`. */
export const usage = new UsageApi();

/** Fetch through RollRook. Needs `net:<host>`. */
export const net = new NetApi();

/** Toasts and the tab's badge. */
export const ui = new UiApi();

/** RollRook's theme as CSS variables. */
export const theme = new ThemeApi(context, events);
