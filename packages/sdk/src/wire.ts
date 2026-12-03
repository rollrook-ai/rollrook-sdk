import { FailedError } from "./errors.js";
import type {
    AgentHarness,
    AgentSession,
    AudioLevels,
    AudioSettings,
    AudioTarget,
    AudioTrack,
    AudioTracksChange,
    CalendarItem,
    CalendarMove,
    CalendarOpen,
    City,
    FetchResponse,
    FileEntry,
    JsonObject,
    JsonValue,
    Person,
    PluginContext,
    PluginMessage,
    RavenAnswer,
    RavenTurn,
    ReverbRoom,
    SettingValues,
    Theme,
    UsageAccount,
    UsageLimit,
    UsageSeverity,
    UsageSnapshot,
    ViewOpen,
    ViewSlot,
    VisibilityChange,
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
}
