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
    text: string;
    secondary_text: string;
    tertiary_text: string;
    separator: string;
    accent: string;
    caution: string;
}

/** RollRook's current theme. */
export interface Theme {
    is_dark: boolean;
    colors: ThemeColors;
}

/** What RollRook tells a plugin about itself and the app it runs in. */
export interface PluginContext {
    /** The bridge's protocol number; it moves only when a change breaks plugins. */
    protocol: number;
    plugin_id: string;
    plugin_version: string;
    app_version: string;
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
    /** Raven's last answer, or undefined before there is one. */
    answer: string | undefined;
}

/** A change in a conversation the plugin started, delivered as the `raven.turn` event. */
export interface RavenTurn extends RavenAnswer {
    conversation_id: string;
}

/** A code agent session RollRook watches. */
export interface AgentSession {
    id: string;
    title: string;
    /** The code agent running the session, e.g. Claude Code, Codex or Antigravity. */
    harness: string;
    /** The session's state as RollRook reports it, e.g. working or waiting. */
    state: string;
    /** The machine the session runs on, or undefined when the host does not say. */
    host: string | undefined;
}

/** One plan limit of a code agent account. */
export interface UsageLimit {
    title: string;
    /** How much of the limit is used, from 0 to 100. */
    used_percent: number;
    /** When the limit resets, or undefined when it does not say. */
    resets_at: Date | undefined;
}

/** A code agent account and its plan limits. */
export interface UsageAccount {
    harness: string;
    signed_in_as: string | undefined;
    plan: string | undefined;
    list_limits: UsageLimit[];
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
    map_headers: Record<string, string>;
    /** The body, as text. */
    body: string;
}

/** The `visibility` event: the plugin's tab was shown or hidden. */
export interface VisibilityChange {
    is_shown: boolean;
}

/** The events RollRook delivers, by name, with their payloads. */
export interface EventMap {
    theme: Theme;
    visibility: VisibilityChange;
    "raven.turn": RavenTurn;
}

/** The name of an event RollRook delivers. */
export type EventName = keyof EventMap;
