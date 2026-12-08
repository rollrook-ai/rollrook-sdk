import { FailedError } from "./errors.js";
import type {
    AgentHarness,
    AgentSession,
    AudioActivity,
    AudioLevels,
    AudioSettings,
    AudioTarget,
    AudioTrack,
    AudioTracksChange,
    BindingOptions,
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
    City,
    FetchResponse,
    FileBytes,
    FileEntry,
    FileGrant,
    FileStat,
    Generation,
    GenerationRequest,
    GrantEntry,
    GrantListing,
    GroupStat,
    GroupsChange,
    InstalledApp,
    JsonObject,
    JsonValue,
    LocalModel,
    MentionItem,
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
    SoundingApp,
    SpeechSpan,
    StageFocus,
    Transcription,
    TranscriptionRequest,
    TranscriptionResult,
    PluginContext,
    PluginMessage,
    RavenAnswer,
    RavenTurn,
    ReverbRoom,
    SettingValues,
    Theme,
    TickerItem,
    TickerOpen,
    ToolContext,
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

/**
 * Reads the host's replies and event payloads, checks their shape and maps
 * the protocol's camelCase fields to the SDK's names.
 */
export class Wire {
    /**
     * Whether a value is a plain JSON object.
     *
     * @param value - the value to test
     * @returns true for a non-null, non-array object
     */
    static is_record(value: unknown): value is Record<string, unknown> {
        return typeof value === "object" && value !== null && !Array.isArray(value);
    }

    /**
     * Whether a value is JSON: what `storage` may keep.
     *
     * @param value - the value to test
     * @returns true when the value survives a JSON round trip unchanged
     */
    static is_json(value: unknown): value is JsonValue {
        if (value === null || typeof value === "boolean" || typeof value === "string") {
            return true;
        }
        if (typeof value === "number") {
            return Number.isFinite(value);
        }
        if (Array.isArray(value)) {
            return value.every((item: unknown) => Wire.is_json(item));
        }
        if (Wire.is_record(value)) {
            return Object.values(value).every((item: unknown) => Wire.is_json(item));
        }
        return false;
    }

    /**
     * @param value - a reply or payload
     * @param what - what the value should be, for the error message
     * @returns the value as an object
     * @throws FailedError when it is not one
     */
    static record(value: unknown, what: string): Record<string, unknown> {
        if (!Wire.is_record(value)) {
            throw new FailedError(`malformed ${what}: expected an object`);
        }
        return value;
    }

    /**
     * @param record - the object holding the field
     * @param key - the field's wire name
     * @param what - the object, for the error message
     * @returns the field as a string
     * @throws FailedError when it is not one
     */
    static string(record: Record<string, unknown>, key: string, what: string): string {
        const value = record[key];
        if (typeof value !== "string") {
            throw new FailedError(`malformed ${what}: ${key} is not a string`);
        }
        return value;
    }

    /**
     * @param record - the object holding the field
     * @param key - the field's wire name
     * @param what - the object, for the error message
     * @returns the field as a string, or undefined when it is null or missing
     * @throws FailedError when it is something else
     */
    static optional_string(record: Record<string, unknown>, key: string, what: string): string | undefined {
        const value = record[key];
        if (value === null || value === undefined) {
            return undefined;
        }
        if (typeof value !== "string") {
            throw new FailedError(`malformed ${what}: ${key} is not a string`);
        }
        return value;
    }

    /**
     * @param record - the object holding the field
     * @param key - the field's wire name
     * @param what - the object, for the error message
     * @returns the field as a number
     * @throws FailedError when it is not one
     */
    static number(record: Record<string, unknown>, key: string, what: string): number {
        const value = record[key];
        if (typeof value !== "number" || !Number.isFinite(value)) {
            throw new FailedError(`malformed ${what}: ${key} is not a number`);
        }
        return value;
    }

    /**
     * @param record - the object holding the field
     * @param key - the field's wire name
     * @param what - the object, for the error message
     * @returns the field as a boolean
     * @throws FailedError when it is not one
     */
    static boolean(record: Record<string, unknown>, key: string, what: string): boolean {
        const value = record[key];
        if (typeof value !== "boolean") {
            throw new FailedError(`malformed ${what}: ${key} is not a boolean`);
        }
        return value;
    }

    /**
     * @param record - the object holding the field
     * @param key - the field's wire name
     * @param what - the object, for the error message
     * @returns the field as an array
     * @throws FailedError when it is not one
     */
    static array(record: Record<string, unknown>, key: string, what: string): unknown[] {
        const value = record[key];
        if (!Array.isArray(value)) {
            throw new FailedError(`malformed ${what}: ${key} is not an array`);
        }
        return value;
    }

    /**
     * @param record - the object holding the field
     * @param key - the field's wire name
     * @param what - the object, for the error message
     * @returns the field as a date, or undefined when it is null, missing or not a time
     */
    static optional_date(record: Record<string, unknown>, key: string, what: string): Date | undefined {
        const text = Wire.optional_string(record, key, what);
        const date = text === undefined ? undefined : new Date(text);
        return date === undefined || Number.isNaN(date.getTime()) ? undefined : date;
    }

    /**
     * @param record - the object holding the field
     * @param key - the field's wire name
     * @param list_allowed - the values the field may take
     * @returns the field, one of the allowed values
     * @throws FailedError when it is something else
     */
    static one_of<T extends string>(record: Record<string, unknown>, key: string, list_allowed: readonly T[]): T {
        const value = record[key];
        const found = list_allowed.find((allowed: T) => allowed === value);
        if (found === undefined) {
            throw new FailedError(`malformed reply: ${key} is not one of ${list_allowed.join(", ")}`);
        }
        return found;
    }

    /**
     * @param raw - the theme as the host sends it
     * @returns the theme
     */
    static theme(raw: unknown): Theme {
        const record = Wire.record(raw, "theme");
        const colors = Wire.record(record["colors"], "theme colors");
        const what = "theme colors";
        return {
            is_dark: Wire.boolean(record, "isDark", "theme"),
            is_high_contrast: Wire.boolean(record, "isHighContrast", "theme"),
            colors: {
                background: Wire.string(colors, "background", what),
                surface: Wire.string(colors, "surface", what),
                sidebar: Wire.string(colors, "sidebar", what),
                text: Wire.string(colors, "text", what),
                secondary_text: Wire.string(colors, "secondaryText", what),
                tertiary_text: Wire.string(colors, "tertiaryText", what),
                separator: Wire.string(colors, "separator", what),
                accent: Wire.string(colors, "accent", what),
                on_accent: Wire.string(colors, "onAccent", what),
                caution: Wire.string(colors, "caution", what),
                segment: Wire.string(colors, "segment", what),
            },
        };
    }

    /**
     * @param raw - the context as the host sends it
     * @returns the context
     */
    static context(raw: unknown): PluginContext {
        const record = Wire.record(raw, "context");
        return {
            protocol: Wire.number(record, "protocol", "context"),
            plugin_id: Wire.string(record, "pluginId", "context"),
            plugin_version: Wire.string(record, "pluginVersion", "context"),
            app_version: Wire.string(record, "appVersion", "context"),
            view_id: Wire.string(record, "viewId", "context"),
            slot: Wire.one_of(record, "slot", Wire.LIST_SLOTS),
            instance_id: Wire.string(record, "instanceId", "context"),
            theme: Wire.theme(record["theme"]),
            group: record["group"] === undefined || record["group"] === null ? null : Wire.view_group(record["group"]),
        };
    }

    /**
     * @param raw - a window group as the host sends it
     * @returns the group
     */
    static view_group(raw: unknown): ViewGroup {
        const record = Wire.record(raw, "group");
        return {
            id: Wire.string(record, "id", "group"),
            name: Wire.string(record, "name", "group"),
        };
    }

    /** The slots a view may show in. */
    static readonly LIST_SLOTS: readonly ViewSlot[] = ["dock", "sidebar", "footbar", "popover", "settings", "background"];

    /** The code agents RollRook knows. */
    static readonly LIST_HARNESSES: readonly AgentHarness[] = ["claude", "codex", "agy"];

    /** The severities of a plan limit. */
    static readonly LIST_SEVERITIES: readonly UsageSeverity[] = ["normal", "warning", "critical"];

    /** The reverb rooms of the mixer. */
    static readonly LIST_REVERB_ROOMS: readonly ReverbRoom[] = [
        "smallRoom",
        "mediumRoom",
        "largeRoom",
        "mediumHall",
        "largeHall",
        "plate",
        "cathedral",
    ];

    /**
     * @param raw - a folder entry as the host sends it
     * @returns the entry
     */
    static file_entry(raw: unknown): FileEntry {
        const record = Wire.record(raw, "file entry");
        return {
            name: Wire.string(record, "name", "file entry"),
            is_directory: Wire.boolean(record, "isDirectory", "file entry"),
            size: Wire.number(record, "size", "file entry"),
        };
    }

    /**
     * @param raw - the reply to `raven.answer`
     * @returns the answer
     */
    static raven_answer(raw: unknown): RavenAnswer {
        const record = Wire.record(raw, "raven answer");
        return {
            is_running: Wire.boolean(record, "isRunning", "raven answer"),
            answer: Wire.optional_string(record, "answer", "raven answer") ?? "",
        };
    }

    /**
     * @param raw - the `raven.turn` event's payload
     * @returns the turn
     */
    static raven_turn(raw: unknown): RavenTurn {
        const record = Wire.record(raw, "raven turn");
        return {
            conversation_id: Wire.string(record, "conversationId", "raven turn"),
            is_running: Wire.boolean(record, "isRunning", "raven turn"),
            answer: Wire.optional_string(record, "answer", "raven turn") ?? "",
        };
    }

    /**
     * @param raw - the `visibility` event's payload
     * @returns the change
     */
    static visibility(raw: unknown): VisibilityChange {
        const record = Wire.record(raw, "visibility");
        return {
            is_shown: Wire.boolean(record, "isShown", "visibility"),
        };
    }

    /**
     * @param raw - the reply to `settings.get` or the `settings.changed` payload
     * @returns the values by key
     */
    static setting_values(raw: unknown): SettingValues {
        const values = Wire.record(Wire.record(raw, "settings")["values"], "settings values");
        const map_values: SettingValues = {};
        for (const [key, value] of Object.entries(values)) {
            if (Wire.is_json(value)) {
                map_values[key] = value;
            }
        }
        return map_values;
    }

    /**
     * @param raw - the `message` event's payload
     * @returns the message
     */
    static plugin_message(raw: unknown): PluginMessage {
        const record = Wire.record(raw, "message");
        const message = record["message"] ?? null;
        return {
            from_view_id: Wire.string(record, "fromViewId", "message"),
            from_instance_id: Wire.string(record, "fromInstanceId", "message"),
            message: Wire.is_json(message) ? message : null,
        };
    }

    /**
     * @param raw - one person of `people.list`
     * @returns the person
     */
    static person(raw: unknown): Person {
        const record = Wire.record(raw, "person");
        return {
            id: Wire.string(record, "id", "person"),
            name: Wire.string(record, "name", "person"),
            list_addresses: Wire.array(record, "addresses", "person").filter((address: unknown) => typeof address === "string"),
        };
    }

    /**
     * @param raw - one session of `agents.list`
     * @returns the session
     */
    static agent_session(raw: unknown): AgentSession {
        const record = Wire.record(raw, "agent");
        return {
            id: Wire.string(record, "id", "agent"),
            title: Wire.string(record, "title", "agent"),
            harness: Wire.one_of(record, "harness", Wire.LIST_HARNESSES),
            state: Wire.string(record, "state", "agent"),
            host: Wire.optional_string(record, "host", "agent") ?? "",
        };
    }

    /**
     * @param raw - one limit of a `usage.list` account
     * @returns the limit
     */
    static usage_limit(raw: unknown): UsageLimit {
        const record = Wire.record(raw, "usage limit");
        return {
            id: Wire.string(record, "id", "usage limit"),
            title: Wire.string(record, "title", "usage limit"),
            used_percent: Wire.number(record, "usedPercent", "usage limit"),
            resets_at: Wire.optional_date(record, "resetsAt", "usage limit"),
            severity: Wire.one_of(record, "severity", Wire.LIST_SEVERITIES),
        };
    }

    /**
     * @param raw - one account of `usage.list`
     * @returns the account
     */
    static usage_account(raw: unknown): UsageAccount {
        const record = Wire.record(raw, "usage account");
        const what = "usage account";
        return {
            harness: Wire.one_of(record, "harness", Wire.LIST_HARNESSES),
            signed_in_as: Wire.optional_string(record, "signedInAs", what),
            plan: Wire.optional_string(record, "plan", what),
            is_default: Wire.boolean(record, "isDefault", what),
            error: Wire.optional_string(record, "error", what),
            fetched_at: Wire.optional_date(record, "fetchedAt", what),
            list_limits: Wire.array(record, "limits", what).map((item: unknown) => Wire.usage_limit(item)),
        };
    }

    /**
     * @param raw - the reply to `usage.list` or the `usage.changed` payload
     * @returns the accounts and the refresh state
     */
    static usage_snapshot(raw: unknown): UsageSnapshot {
        const record = Wire.record(raw, "usage");
        return {
            list_accounts: Wire.array(record, "accounts", "usage").map((item: unknown) => Wire.usage_account(item)),
            is_refreshing: Wire.boolean(record, "isRefreshing", "usage"),
            next_refresh_at: Wire.optional_date(record, "nextRefreshAt", "usage"),
        };
    }

    /**
     * @param raw - a track's target as the host sends it
     * @returns the target
     */
    static audio_target(raw: unknown): AudioTarget {
        const record = Wire.record(raw, "audio target");
        if (record["kind"] === "app") {
            return { kind: "app", bundle_id: Wire.string(record, "bundleId", "audio target") };
        }
        if (record["kind"] === "tab") {
            return {
                kind: "tab",
                session_id: Wire.number(record, "sessionId", "audio target"),
                tab_id: Wire.number(record, "tabId", "audio target"),
            };
        }
        throw new FailedError("malformed audio target: kind is not app or tab");
    }

    /**
     * @param target - a track's target
     * @returns the target as the host takes it
     */
    static audio_target_to_wire(target: AudioTarget): JsonObject {
        return target.kind === "app"
            ? { kind: "app", bundleId: target.bundle_id }
            : { kind: "tab", sessionId: target.session_id, tabId: target.tab_id };
    }

    /**
     * @param raw - a track's settings as the host sends them
     * @returns the settings
     */
    static audio_settings(raw: unknown): AudioSettings {
        const record = Wire.record(raw, "audio settings");
        const what = "audio settings";
        return {
            is_taken_over: Wire.boolean(record, "isTakenOver", what),
            is_muted: Wire.boolean(record, "isMuted", what),
            volume: Wire.number(record, "volume", what),
            pan: Wire.number(record, "pan", what),
            is_left_inverted: Wire.boolean(record, "isLeftInverted", what),
            is_right_inverted: Wire.boolean(record, "isRightInverted", what),
            is_swapped: Wire.boolean(record, "isSwapped", what),
            width: Wire.number(record, "width", what),
            is_equalizer_enabled: Wire.boolean(record, "isEqualizerEnabled", what),
            list_equalizer_gains: Wire.array(record, "equalizerGains", what).filter(
                (gain: unknown) => typeof gain === "number",
            ),
            reverb_room: Wire.one_of(record, "reverbRoom", Wire.LIST_REVERB_ROOMS),
            reverb_mix: Wire.number(record, "reverbMix", what),
        };
    }

    /**
     * @param settings - some of a track's settings
     * @returns them as the host takes them
     */
    static audio_settings_to_wire(settings: Partial<AudioSettings>): JsonObject {
        const map_wire: JsonObject = {};
        for (const [key, value] of Object.entries(settings)) {
            const wire_key = Wire.map_audio_setting_names[key];
            if (wire_key !== undefined && Wire.is_json(value)) {
                map_wire[wire_key] = value;
            }
        }
        return map_wire;
    }

    /** Each audio setting's wire name, by the SDK's name. */
    static readonly map_audio_setting_names: Record<string, string> = {
        is_taken_over: "isTakenOver",
        is_muted: "isMuted",
        volume: "volume",
        pan: "pan",
        is_left_inverted: "isLeftInverted",
        is_right_inverted: "isRightInverted",
        is_swapped: "isSwapped",
        width: "width",
        is_equalizer_enabled: "isEqualizerEnabled",
        list_equalizer_gains: "equalizerGains",
        reverb_room: "reverbRoom",
        reverb_mix: "reverbMix",
    };

    /**
     * @param raw - one track of `audio.list` or `audio.tracks`
     * @returns the track
     */
    static audio_track(raw: unknown): AudioTrack {
        const record = Wire.record(raw, "audio track");
        return {
            target: Wire.audio_target(record["target"]),
            name: Wire.string(record, "name", "audio track"),
            icon_url: Wire.optional_string(record, "iconURL", "audio track"),
            is_playing: Wire.boolean(record, "isPlaying", "audio track"),
            is_capturing: Wire.boolean(record, "isCapturing", "audio track"),
            has_video: record["hasVideo"] === true,
            settings: Wire.audio_settings(record["settings"]),
        };
    }

    /**
     * @param raw - the reply to `audio.list` or the `audio.tracks` payload
     * @returns the tracks
     */
    static audio_tracks(raw: unknown): AudioTracksChange {
        const record = Wire.record(raw, "audio tracks");
        return {
            list_tracks: Wire.array(record, "tracks", "audio tracks").map((item: unknown) => Wire.audio_track(item)),
        };
    }

    /**
     * @param raw - the `audio.levels` payload
     * @returns the levels
     */
    static audio_levels(raw: unknown): AudioLevels {
        const record = Wire.record(raw, "audio levels");
        return {
            list_levels: Wire.array(record, "levels", "audio levels").map((item: unknown) => {
                const level = Wire.record(item, "audio level");
                return {
                    key: Wire.string(level, "key", "audio level"),
                    left: Wire.number(level, "left", "audio level"),
                    right: Wire.number(level, "right", "audio level"),
                };
            }),
        };
    }

    /**
     * @param raw - the reply to `system.searchCities`
     * @returns the cities
     */
    static cities(raw: unknown): City[] {
        const record = Wire.record(raw, "system.searchCities reply");
        return Wire.array(record, "cities", "system.searchCities reply").map((item: unknown) => {
            const city = Wire.record(item, "city");
            return {
                name: Wire.string(city, "name", "city"),
                time_zone_id: Wire.string(city, "timeZoneId", "city"),
            };
        });
    }

    /**
     * @param raw - the reply to `net.fetch`
     * @returns the response
     */
    static fetch_response(raw: unknown): FetchResponse {
        const record = Wire.record(raw, "fetch response");
        const headers = Wire.record(record["headers"] ?? {}, "fetch headers");
        const map_headers: Record<string, string> = {};
        for (const [name, value] of Object.entries(headers)) {
            if (typeof value === "string") {
                map_headers[name.toLowerCase()] = value;
            }
        }
        return {
            status: Wire.number(record, "status", "fetch response"),
            map_headers,
            body: Wire.optional_string(record, "body", "fetch response") ?? "",
        };
    }

    /**
     * @param item - one calendar item, with the SDK's names
     * @returns the item in wire form, its unset fields left out
     */
    static calendar_item_to_wire(item: CalendarItem): JsonObject {
        const record: JsonObject = {
            id: item.id,
            title: item.title,
        };
        const map_optional: Record<string, string | boolean | undefined> = {
            start: item.start,
            end: item.end,
            due: item.due,
            isAllDay: item.is_all_day,
            isDone: item.is_done,
            color: item.color,
        };
        for (const [key, value] of Object.entries(map_optional)) {
            if (value !== undefined) {
                record[key] = value;
            }
        }
        return record;
    }

    /**
     * @param item - one mention item, with the SDK's names
     * @returns the item in wire form, its unset fields left out
     */
    static mention_item_to_wire(item: MentionItem): JsonObject {
        const record: JsonObject = {
            id: item.id,
            title: item.title,
            kind: item.kind,
            updatedAt: item.updated_at,
        };
        if (item.subtitle !== undefined) {
            record["subtitle"] = item.subtitle;
        }
        if (item.index !== undefined) {
            record["index"] = item.index;
        }
        return record;
    }

    /**
     * @param raw - the `view.open` payload
     * @returns the state the tool's result gave, null when it gave none
     */
    static view_open(raw: unknown): ViewOpen {
        const record = Wire.record(raw, "view.open");
        const state = record["state"];
        return {
            state: state === undefined || !Wire.is_json(state) ? null : state,
        };
    }

    /**
     * @param raw - the `view.group` payload
     * @returns the window group the view is in now, null for none
     */
    static view_group_change(raw: unknown): ViewGroupChange {
        const record = Wire.record(raw, "view.group");
        const group = record["group"];
        return {
            group: group === undefined || group === null ? null : Wire.view_group(group),
        };
    }

    /**
     * @param raw - the `groups.list` reply or the `groups.changed` payload
     * @returns every stage's window groups, in the sidebar's order
     */
    static window_groups(raw: unknown): WindowGroup[] {
        const record = Wire.record(raw, "groups");
        return Wire.array(record, "groups", "groups").map((group: unknown) => Wire.view_group(group));
    }

    /**
     * @param raw - the `groups.changed` payload
     * @returns the window groups now
     */
    static groups_change(raw: unknown): GroupsChange {
        return {
            list_groups: Wire.window_groups(raw),
        };
    }

    /**
     * @param raw - the `ticker.open` payload
     * @returns the group and the ticker item the user clicked
     */
    static ticker_open(raw: unknown): TickerOpen {
        const record = Wire.record(raw, "ticker.open");
        return {
            group_id: Wire.string(record, "groupId", "ticker.open"),
            item_id: Wire.string(record, "itemId", "ticker.open"),
        };
    }

    /**
     * @param raw - the 4th argument of `window.__rollrookTool`, undefined from an older RollRook
     * @returns where the tool's request came from
     */
    static tool_context(raw: unknown): ToolContext {
        if (raw === undefined || raw === null) {
            return {
                conversation_id: null,
                group: null,
            };
        }
        const record = Wire.record(raw, "tool context");
        const group = record["group"];
        return {
            conversation_id: Wire.optional_string(record, "conversationId", "tool context") ?? null,
            group: group === undefined || group === null ? null : Wire.view_group(group),
        };
    }

    /**
     * @param context - a tool context, with the SDK's names
     * @returns the context in wire form, as RollRook passes it
     */
    static tool_context_to_wire(context: ToolContext): JsonObject {
        return {
            conversationId: context.conversation_id,
            group: context.group === null ? null : { id: context.group.id, name: context.group.name },
        };
    }

    /**
     * @param stat - one group stat, with the SDK's names
     * @returns the stat in wire form, its unset tone left out
     */
    static group_stat_to_wire(stat: GroupStat): JsonObject {
        const record: JsonObject = {
            id: stat.id,
            icon: stat.icon,
            count: stat.count,
            label: stat.label,
        };
        if (stat.tone !== undefined) {
            record["tone"] = stat.tone;
        }
        return record;
    }

    /**
     * @param item - one ticker item, with the SDK's names
     * @returns the item in wire form, its unset fields left out
     */
    static ticker_item_to_wire(item: TickerItem): JsonObject {
        const record: JsonObject = {
            id: item.id,
            text: item.text,
        };
        if (item.detail !== undefined) {
            record["detail"] = item.detail;
        }
        if (item.tone !== undefined) {
            record["tone"] = item.tone;
        }
        return record;
    }

    /**
     * @param raw - the `calendar.open` payload
     * @returns the item the user clicked
     */
    static calendar_open(raw: unknown): CalendarOpen {
        const record = Wire.record(raw, "calendar.open");
        return {
            id: Wire.string(record, "id", "calendar.open"),
        };
    }

    /**
     * @param raw - the `calendar.move` payload
     * @returns the item the user moved and its new times
     */
    static calendar_move(raw: unknown): CalendarMove {
        const record = Wire.record(raw, "calendar.move");
        return {
            id: Wire.string(record, "id", "calendar.move"),
            start: Wire.optional_string(record, "start", "calendar.move"),
            end: Wire.optional_string(record, "end", "calendar.move"),
            due: Wire.optional_string(record, "due", "calendar.move"),
        };
    }

    /** How many bytes `to_base64` turns into text at a time. */
    static readonly BASE64_CHUNK_BYTES = 0x8000;

    /**
     * @param bytes - any bytes
     * @returns them as base64, as the bridge carries bytes
     */
    static to_base64(bytes: Uint8Array): string {
        const list_parts: string[] = [];
        for (let offset = 0; offset < bytes.length; offset += Wire.BASE64_CHUNK_BYTES) {
            const chunk = bytes.subarray(offset, offset + Wire.BASE64_CHUNK_BYTES);
            list_parts.push(String.fromCharCode(...chunk));
        }
        return btoa(list_parts.join(""));
    }

    /**
     * @param text - base64, as the bridge carries bytes
     * @returns the bytes
     * @throws FailedError when it is not base64
     */
    static from_base64(text: string): Uint8Array {
        let binary: string;
        try {
            binary = atob(text);
        } catch (err: unknown) {
            throw new FailedError("malformed reply: not base64", undefined, { cause: err });
        }
        const bytes = new Uint8Array(binary.length);
        for (let index = 0; index < binary.length; index += 1) {
            bytes[index] = binary.charCodeAt(index);
        }
        return bytes;
    }

    /**
     * @param raw - the reply to `files.readBytes`
     * @returns the bytes and the whole file's size
     */
    static file_bytes(raw: unknown): FileBytes {
        const record = Wire.record(raw, "files.readBytes reply");
        return {
            bytes: Wire.from_base64(Wire.string(record, "base64", "files.readBytes reply")),
            size: Wire.number(record, "size", "files.readBytes reply"),
        };
    }

    /**
     * @param raw - the reply to `files.stat`
     * @returns what it tells of the path
     */
    static file_stat(raw: unknown): FileStat {
        const record = Wire.record(raw, "files.stat reply");
        const what = "files.stat reply";
        return {
            exists: Wire.boolean(record, "exists", what),
            is_directory: record["isDirectory"] === true,
            size: typeof record["size"] === "number" ? record["size"] : 0,
            modified_at: Wire.optional_string(record, "modifiedAt", what),
        };
    }

    /** How a guest may have answered an invitation. */
    static readonly LIST_ATTENDEE_STATUSES: readonly CalendarAttendeeStatus[] = ["accepted", "declined", "tentative", "pending", "unknown"];

    /**
     * @param raw - one event of `calendar.events`
     * @returns the event
     */
    static calendar_event(raw: unknown): CalendarEvent {
        const record = Wire.record(raw, "calendar event");
        const what = "calendar event";
        const text = (key: string): string => Wire.optional_string(record, key, what) ?? "";
        const attendees = record["attendees"];
        return {
            id: Wire.string(record, "id", what),
            title: text("title"),
            start: Wire.string(record, "start", what),
            end: Wire.string(record, "end", what),
            is_all_day: record["isAllDay"] === true,
            calendar: text("calendar"),
            calendar_color: text("calendarColor"),
            location: text("location"),
            notes: text("notes"),
            url: text("url"),
            organizer: text("organizer"),
            list_attendees: (Array.isArray(attendees) ? attendees : []).map((item: unknown) => Wire.calendar_attendee(item)),
            is_recurring: record["isRecurring"] === true,
        };
    }

    /**
     * @param raw - one guest of a calendar event
     * @returns the guest; a status RollRook adds later reads as `unknown`
     */
    static calendar_attendee(raw: unknown): CalendarAttendee {
        const record = Wire.record(raw, "calendar attendee");
        const status = Wire.LIST_ATTENDEE_STATUSES.find((allowed: CalendarAttendeeStatus) => allowed === record["status"]);
        return {
            name: Wire.optional_string(record, "name", "calendar attendee") ?? "",
            address: Wire.optional_string(record, "address", "calendar attendee") ?? "",
            status: status ?? "unknown",
        };
    }

    /**
     * @param raw - the reply to `browser.status`
     * @returns whether the browser can run and runs
     */
    static browser_status(raw: unknown): BrowserStatus {
        const record = Wire.record(raw, "browser.status reply");
        return {
            is_installed: Wire.boolean(record, "isInstalled", "browser.status reply"),
            is_running: Wire.boolean(record, "isRunning", "browser.status reply"),
            is_hidden: record["isHidden"] === true,
        };
    }

    /**
     * @param raw - one page of `browser.pages`
     * @returns the page
     */
    static browser_page(raw: unknown): BrowserPage {
        const record = Wire.record(raw, "browser page");
        return {
            page_id: Wire.string(record, "pageId", "browser page"),
            url: Wire.optional_string(record, "url", "browser page") ?? "",
            title: Wire.optional_string(record, "title", "browser page") ?? "",
        };
    }

    /**
     * @param raw - one cookie of `browser.cookies`
     * @returns the cookie's name and domain
     */
    static browser_cookie(raw: unknown): BrowserCookie {
        const record = Wire.record(raw, "browser cookie");
        return {
            name: Wire.string(record, "name", "browser cookie"),
            domain: Wire.string(record, "domain", "browser cookie"),
            is_session: record["isSession"] === true,
        };
    }

    /**
     * @param options - what to do with a binding's calls
     * @returns `browser.addBinding`'s `record` and `forward` as the host takes them
     */
    static binding_options_to_wire(options: BindingOptions): JsonObject {
        const map_wire: JsonObject = {};
        const record = options.record;
        if (record !== undefined) {
            const map_record: JsonObject = {
                folder: record.folder,
                files: { ...record.map_files },
            };
            if (record.other_file !== undefined) {
                map_record["otherFile"] = record.other_file;
            }
            const chunks = record.chunks;
            if (chunks !== undefined) {
                const map_chunks: JsonObject = {
                    types: [...chunks.list_types],
                    field: chunks.field,
                    keyField: chunks.key_field,
                    folder: chunks.folder,
                    extension: chunks.extension,
                };
                if (chunks.format !== undefined) {
                    map_chunks["format"] = chunks.format;
                }
                map_record["chunks"] = map_chunks;
            }
            map_wire["record"] = map_record;
        }
        if (options.list_forward !== undefined) {
            map_wire["forward"] = [...options.list_forward];
        }
        return map_wire;
    }

    /**
     * @param raw - the `browser.state` payload
     * @returns the change
     */
    static browser_state(raw: unknown): BrowserStateChange {
        const record = Wire.record(raw, "browser.state");
        return {
            profile: Wire.string(record, "profile", "browser.state"),
            is_running: Wire.boolean(record, "isRunning", "browser.state"),
            is_hidden: record["isHidden"] === true,
        };
    }

    /** What may happen to a page. */
    static readonly LIST_PAGE_KINDS: readonly BrowserPageKind[] = ["opened", "changed", "closed"];

    /**
     * @param raw - the `browser.page` payload
     * @returns the change
     */
    static browser_page_change(raw: unknown): BrowserPageChange {
        const record = Wire.record(raw, "browser.page");
        return {
            ...Wire.browser_page(record),
            profile: Wire.string(record, "profile", "browser.page"),
            kind: Wire.one_of(record, "kind", Wire.LIST_PAGE_KINDS),
        };
    }

    /**
     * @param raw - the `browser.console` payload
     * @returns the message
     */
    static browser_console(raw: unknown): BrowserConsoleMessage {
        const record = Wire.record(raw, "browser.console");
        return {
            page_id: Wire.string(record, "pageId", "browser.console"),
            level: Wire.optional_string(record, "level", "browser.console") ?? "log",
            text: Wire.optional_string(record, "text", "browser.console") ?? "",
        };
    }

    /**
     * @param raw - the `browser.binding` payload
     * @returns the forwarded call
     */
    static browser_binding(raw: unknown): BrowserBindingCall {
        const record = Wire.record(raw, "browser.binding");
        const payload = record["payload"];
        return {
            page_id: Wire.string(record, "pageId", "browser.binding"),
            name: Wire.string(record, "name", "browser.binding"),
            payload: payload !== undefined && Wire.is_json(payload) ? payload : null,
        };
    }

    /** The kinds of local models this SDK knows. */
    static readonly LIST_MODEL_KINDS: readonly ModelKind[] = ["speech-to-text", "llm"];

    /** Where a model may stand. */
    static readonly LIST_MODEL_STATES: readonly ModelState[] = ["absent", "downloading", "ready", "failed"];

    /** Why models may not run. */
    static readonly LIST_POLICY_REASONS: readonly ModelPolicyReason[] = ["lowPower", "battery"];

    /**
     * @param raw - one model of `models.list`, `models.status` or `models.changed`
     * @returns the model
     */
    static local_model(raw: unknown): LocalModel {
        const record = Wire.record(raw, "model");
        const what = "model";
        const accuracy = record["accuracy"];
        const number_or_undefined = (key: string): number | undefined => {
            const value = record[key];
            return typeof value === "number" && Number.isFinite(value) ? value : undefined;
        };
        return {
            id: Wire.string(record, "id", what),
            kind: Wire.one_of(record, "kind", Wire.LIST_MODEL_KINDS),
            title: Wire.string(record, "title", what),
            size: Wire.number(record, "size", what),
            memory: number_or_undefined("memory") ?? 0,
            speed: number_or_undefined("speed"),
            accuracy: Wire.is_record(accuracy)
                ? {
                    zh: Wire.number(accuracy, "zh", "model accuracy"),
                    en: Wire.number(accuracy, "en", "model accuracy"),
                    mixed: Wire.number(accuracy, "mixed", "model accuracy"),
                }
                : undefined,
            state: Wire.one_of(record, "state", Wire.LIST_MODEL_STATES),
            progress: number_or_undefined("progress"),
            error: Wire.optional_string(record, "error", what),
            is_default: record["isDefault"] === true,
            repo: Wire.optional_string(record, "repo", what),
            quantization: Wire.optional_string(record, "quantization", what),
            context_length: number_or_undefined("contextLength"),
            supports_tools: typeof record["supportsTools"] === "boolean" ? record["supportsTools"] : undefined,
        };
    }

    /**
     * @param raw - a reply or payload holding `models`
     * @returns the models
     */
    static local_models(raw: unknown): ModelsChange {
        const record = Wire.record(raw, "models");
        return {
            list_models: Wire.array(record, "models", "models").map((item: unknown) => Wire.local_model(item)),
        };
    }

    /**
     * @param raw - the reply to `models.policy` or its event's payload
     * @returns whether models may run now
     */
    static model_policy(raw: unknown): ModelPolicy {
        const record = Wire.record(raw, "models.policy");
        const reason = Wire.LIST_POLICY_REASONS.find((allowed: ModelPolicyReason) => allowed === record["reason"]);
        return {
            is_allowed: Wire.boolean(record, "isAllowed", "models.policy"),
            reason,
            is_low_power: record["isLowPower"] === true,
            is_on_battery: record["isOnBattery"] === true,
        };
    }

    /**
     * @param request - a transcription run
     * @returns it as `models.transcribe` takes it
     */
    static transcription_request_to_wire(request: TranscriptionRequest): JsonObject {
        const map_wire: JsonObject = { paths: [...request.list_paths] };
        if (request.model !== undefined) {
            map_wire["model"] = request.model;
        }
        if (request.language !== undefined) {
            map_wire["language"] = request.language;
        }
        if (request.prompt !== undefined) {
            map_wire["prompt"] = request.prompt;
        }
        if (request.vad !== undefined) {
            map_wire["vad"] = request.vad;
        }
        if (request.script !== undefined) {
            map_wire["script"] = request.script;
        }
        if (request.job_id !== undefined) {
            map_wire["jobId"] = request.job_id;
        }
        return map_wire;
    }

    /**
     * @param raw - the reply to `models.transcribe`
     * @returns the model used and each file's reading
     */
    static transcription(raw: unknown): Transcription {
        const record = Wire.record(raw, "models.transcribe reply");
        return {
            model: Wire.optional_string(record, "model", "models.transcribe reply") ?? "",
            list_results: Wire.array(record, "results", "models.transcribe reply").map((item: unknown) => Wire.transcription_result(item)),
        };
    }

    /**
     * @param raw - one file's reading
     * @returns the reading
     */
    static transcription_result(raw: unknown): TranscriptionResult {
        const record = Wire.record(raw, "transcription result");
        const what = "transcription result";
        const segments = record["segments"];
        return {
            path: Wire.string(record, "path", what),
            language: Wire.optional_string(record, "language", what),
            text: Wire.optional_string(record, "text", what) ?? "",
            log_probability: Wire.number(record, "logProbability", what),
            confidence: Wire.number(record, "confidence", what),
            list_segments: (Array.isArray(segments) ? segments : []).map((item: unknown) => {
                const segment = Wire.record(item, "transcription segment");
                return {
                    start: Wire.number(segment, "start", "transcription segment"),
                    end: Wire.number(segment, "end", "transcription segment"),
                    text: Wire.optional_string(segment, "text", "transcription segment") ?? "",
                };
            }),
        };
    }

    /**
     * @param request - a generation run, its job id chosen
     * @returns it as `models.generate` takes it
     */
    static generation_request_to_wire(request: GenerationRequest): JsonObject {
        const map_wire: JsonObject = {
            messages: request.list_messages.map((message: ChatMessage) => ({
                role: message.role,
                content: message.content,
            })),
        };
        if (request.model !== undefined) {
            map_wire["model"] = request.model;
        }
        if (request.max_tokens !== undefined) {
            map_wire["maxTokens"] = request.max_tokens;
        }
        if (request.temperature !== undefined) {
            map_wire["temperature"] = request.temperature;
        }
        if (request.list_stops !== undefined) {
            map_wire["stop"] = [...request.list_stops];
        }
        if (request.json_schema !== undefined) {
            map_wire["jsonSchema"] = request.json_schema;
        }
        if (request.grammar !== undefined) {
            map_wire["grammar"] = request.grammar;
        }
        if (request.job_id !== undefined) {
            map_wire["jobId"] = request.job_id;
        }
        return map_wire;
    }

    /**
     * @param raw - the reply to `models.generate`
     * @returns the answer, with the model used and the tokens taken
     */
    static generation(raw: unknown): Generation {
        const what = "models.generate reply";
        const record = Wire.record(raw, what);
        const usage = record["usage"];
        const count = (key: string): number => {
            const value = Wire.is_record(usage) ? usage[key] : undefined;
            return typeof value === "number" && Number.isFinite(value) ? value : 0;
        };
        return {
            model: Wire.optional_string(record, "model", what) ?? "",
            text: Wire.optional_string(record, "text", what) ?? "",
            reasoning: Wire.optional_string(record, "reasoning", what) ?? "",
            finish_reason: Wire.optional_string(record, "finishReason", what) ?? "",
            usage: {
                prompt_tokens: count("promptTokens"),
                completion_tokens: count("completionTokens"),
            },
        };
    }

    /**
     * @param raw - the `models.token` payload
     * @returns the piece of the answer
     */
    static model_token(raw: unknown): ModelToken {
        const record = Wire.record(raw, "models.token");
        return {
            job_id: Wire.string(record, "jobId", "models.token"),
            text: Wire.optional_string(record, "text", "models.token") ?? "",
            is_reasoning: record["reasoning"] === true,
        };
    }

    /**
     * @param raw - the `models.done` payload
     * @returns the whole answer and why it ended
     */
    static model_done(raw: unknown): ModelDone {
        const record = Wire.record(raw, "models.done");
        return {
            job_id: Wire.string(record, "jobId", "models.done"),
            text: Wire.optional_string(record, "text", "models.done") ?? "",
            finish_reason: Wire.optional_string(record, "finishReason", "models.done") ?? "",
        };
    }

    /**
     * @param raw - one span of `models.detectSpeech`
     * @returns the span, in seconds
     */
    static speech_span(raw: unknown): SpeechSpan {
        const record = Wire.record(raw, "speech span");
        return {
            start: Wire.number(record, "start", "speech span"),
            end: Wire.number(record, "end", "speech span"),
        };
    }

    /**
     * @param raw - the `models.progress` payload
     * @returns how far the run has read
     */
    static model_progress(raw: unknown): ModelProgress {
        const record = Wire.record(raw, "models.progress");
        return {
            job_id: Wire.string(record, "jobId", "models.progress"),
            done: Wire.number(record, "done", "models.progress"),
            total: Wire.number(record, "total", "models.progress"),
        };
    }

    /**
     * @param raw - the reply to `stage.focus` or its event's payload
     * @returns what is in front of the stage; a kind newer than this SDK reads as `none`
     */
    static stage_focus(raw: unknown): StageFocus {
        const what = "stage focus";
        const record = Wire.record(raw, what);
        switch (record["kind"]) {
            case "window":
                return {
                    kind: "window",
                    bundle_id: Wire.optional_string(record, "bundleId", what),
                    app_name: Wire.string(record, "appName", what),
                    title: Wire.optional_string(record, "title", what),
                };
            case "page":
                return {
                    kind: "page",
                    page: Wire.string(record, "page", what),
                    agent_id: Wire.optional_string(record, "agentId", what),
                    plugin_id: Wire.optional_string(record, "pluginId", what),
                    view_id: Wire.optional_string(record, "viewId", what),
                };
            case "stage":
                return { kind: "stage" };
            default:
                return { kind: "none" };
        }
    }

    /**
     * @param raw - the reply to `apps.list`
     * @returns the apps installed, by name
     */
    static installed_apps(raw: unknown): InstalledApp[] {
        const what = "apps.list reply";
        const record = Wire.record(raw, what);
        return Wire.array(record, "apps", what).map((item: unknown) => {
            const app = Wire.record(item, "app");
            return {
                name: Wire.string(app, "name", "app"),
                bundle_id: Wire.string(app, "bundleId", "app"),
                path: Wire.string(app, "path", "app"),
            };
        });
    }

    /**
     * @param raw - the reply to `audio.activity` or its event's payload
     * @returns the apps producing sound
     */
    static audio_activity(raw: unknown): AudioActivity {
        const what = "audio activity";
        const record = Wire.record(raw, what);
        const list_apps: SoundingApp[] = Wire.array(record, "apps", what).map((item: unknown) => {
            const app = Wire.record(item, "sounding app");
            return {
                bundle_id: Wire.string(app, "bundleId", "sounding app"),
                name: Wire.string(app, "name", "sounding app"),
            };
        });
        return {
            is_playing: Wire.boolean(record, "isPlaying", what),
            list_apps,
        };
    }

    /**
     * @param raw - a grant as the host sends it
     * @returns the grant
     */
    static file_grant(raw: unknown): FileGrant {
        const record = Wire.record(raw, "file grant");
        return {
            id: Wire.string(record, "id", "file grant"),
            name: Wire.string(record, "name", "file grant"),
            is_directory: Wire.boolean(record, "isDirectory", "file grant"),
        };
    }

    /**
     * @param raw - the reply to `files.pick` or `files.grants`
     * @returns the grants it holds
     */
    static file_grants(raw: unknown): FileGrant[] {
        const record = Wire.record(raw, "grants reply");
        return Wire.array(record, "grants", "grants reply").map((grant: unknown) => Wire.file_grant(grant));
    }

    /**
     * @param raw - the reply to `files.listGrant`
     * @returns the entries found
     */
    static grant_listing(raw: unknown): GrantListing {
        const what = "files.listGrant reply";
        const record = Wire.record(raw, what);
        const list_entries: GrantEntry[] = Wire.array(record, "entries", what).map((item: unknown) => {
            const entry = Wire.record(item, "grant entry");
            return {
                path: Wire.string(entry, "path", "grant entry"),
                name: Wire.string(entry, "name", "grant entry"),
                is_directory: Wire.boolean(entry, "isDirectory", "grant entry"),
                size: Wire.number(entry, "size", "grant entry"),
            };
        });
        return {
            list_entries,
            is_truncated: record["isTruncated"] === true,
        };
    }

    /**
     * @param options - what the open panel offers
     * @returns the options as the host takes them
     */
    static pick_options_to_wire(options: PickOptions): JsonObject {
        const params: JsonObject = {
            kind: options.kind ?? "files",
            multiple: options.is_multiple === true,
        };
        if (options.list_types !== undefined) {
            params["types"] = [...options.list_types];
        }
        if (options.prompt !== undefined) {
            params["prompt"] = options.prompt;
        }
        return params;
    }
}
