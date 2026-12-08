import type { JsonObject } from "../types.js";

/** The canned data the mock host answers with, in wire form. */
export class MockSamples {
    /** The system font stack the mock publishes as `--rr-font`. */
    static readonly FONT = "-apple-system, BlinkMacSystemFont, \"SF Pro Text\", \"Helvetica Neue\", sans-serif";

    /**
     * A theme close to RollRook's, in wire form.
     *
     * @param is_dark - the dark theme rather than the light one
     * @param is_high_contrast - the high-contrast variant
     * @returns the theme
     */
    static theme(is_dark: boolean, is_high_contrast: boolean): JsonObject {
        const colors = is_dark ? MockSamples.DARK_COLORS : MockSamples.LIGHT_COLORS;
        const contrast = is_dark ? MockSamples.DARK_CONTRAST_COLORS : MockSamples.LIGHT_CONTRAST_COLORS;
        return {
            isDark: is_dark,
            isHighContrast: is_high_contrast,
            colors: is_high_contrast ? { ...colors, ...contrast } : colors,
        };
    }

    private static readonly LIGHT_COLORS: JsonObject = {
        background: "#e7e9ee",
        surface: "rgba(255, 255, 255, 0.75)",
        sidebar: "#edeff3",
        text: "rgba(0, 0, 0, 0.85)",
        secondaryText: "rgba(0, 0, 0, 0.5)",
        tertiaryText: "rgba(0, 0, 0, 0.26)",
        separator: "rgba(26, 34, 51, 0.09)",
        accent: "#1c1c20",
        onAccent: "#ffffff",
        caution: "#1c1c20",
        segment: "rgb(158, 18, 18)",
    };

    private static readonly DARK_COLORS: JsonObject = {
        background: "#111318",
        surface: "rgba(200, 210, 230, 0.05)",
        sidebar: "#0d0f13",
        text: "rgba(255, 255, 255, 0.85)",
        secondaryText: "rgba(255, 255, 255, 0.55)",
        tertiaryText: "rgba(255, 255, 255, 0.25)",
        separator: "rgba(200, 210, 230, 0.08)",
        accent: "#ffffff",
        onAccent: "#1c1c20",
        caution: "#ffffff",
        segment: "rgb(255, 199, 31)",
    };

    private static readonly LIGHT_CONTRAST_COLORS: JsonObject = {
        background: "#ffffff",
        secondaryText: "rgba(0, 0, 0, 0.82)",
        tertiaryText: "rgba(0, 0, 0, 0.66)",
        separator: "rgb(15, 74, 133)",
    };

    private static readonly DARK_CONTRAST_COLORS: JsonObject = {
        background: "#000000",
        secondaryText: "rgba(255, 255, 255, 0.85)",
        tertiaryText: "rgba(255, 255, 255, 0.7)",
        separator: "rgb(112, 194, 222)",
    };

    /** Code agent sessions, as `agents.list` returns them. */
    /** The window groups `groups.list` returns, in the sidebar's order. */
    static readonly LIST_WINDOW_GROUPS: readonly JsonObject[] = [
        { id: "mock-group-writing", name: "Writing" },
        { id: "mock-group-launch", name: "Launch" },
        { id: "mock-group-home", name: "Home" },
    ];

    /** The people `people.list` returns: made-up names on example domains. */
    static readonly LIST_PEOPLE: JsonObject[] = [
        {
            id: "mock-person-1",
            name: "Alex Chen",
            addresses: ["alex.chen@example.com"],
        },
        {
            id: "mock-person-2",
            name: "Mei Lin",
            addresses: ["mei@example.org", "mei.lin@example.com"],
        },
        {
            id: "mock-person-3",
            name: "Priya Nair",
            addresses: ["priya.nair@example.net"],
        },
        {
            id: "mock-person-4",
            name: "Tom Okafor",
            addresses: ["tom@example.com"],
        },
    ];

    /**
     * The events `calendar.events` returns, around a day: a Meet call this
     * afternoon, a Zoom call tomorrow morning and an all-day event.
     *
     * @param now - the moment the events are placed around
     * @returns the events, in wire form, by start
     */
    static calendar_events(now: Date): JsonObject[] {
        const at = (day_offset: number, hour: number, minute = 0): string => {
            const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + day_offset, hour, minute);
            return date.toISOString();
        };
        const attendee = (name: string, address: string, status: string): JsonObject => ({ name, address, status });
        return [
            {
                id: "mock-event-1",
                title: "Launch review",
                start: at(0, 15),
                end: at(0, 15, 45),
                isAllDay: false,
                calendar: "Work",
                calendarColor: "#3b78e7",
                location: "",
                notes: "Join with Google Meet: https://meet.google.com/abc-defg-hij",
                url: "https://meet.google.com/abc-defg-hij",
                organizer: "alex.chen@example.com",
                attendees: [
                    attendee("Alex Chen", "alex.chen@example.com", "accepted"),
                    attendee("Mei Lin", "mei@example.org", "tentative"),
                    attendee("Jordan Price", "jordan@example.net", "pending"),
                ],
                isRecurring: false,
            },
            {
                id: "mock-event-2",
                title: "Design sync",
                start: at(1, 10),
                end: at(1, 10, 30),
                isAllDay: false,
                calendar: "Work",
                calendarColor: "#3b78e7",
                location: "https://example.zoom.us/j/1234567890",
                notes: "Zoom meeting https://example.zoom.us/j/1234567890?pwd=abc",
                url: "",
                organizer: "priya.nair@example.net",
                attendees: [
                    attendee("Priya Nair", "priya.nair@example.net", "accepted"),
                    attendee("Tom Okafor", "tom@example.com", "accepted"),
                ],
                isRecurring: true,
            },
            {
                id: "mock-event-3",
                title: "Offsite",
                start: at(2, 0),
                end: at(3, 0),
                isAllDay: true,
                calendar: "Home",
                calendarColor: "#34a853",
                location: "",
                notes: "",
                url: "",
                organizer: "",
                attendees: [],
                isRecurring: false,
            },
        ];
    }

    static readonly LIST_AGENTS: JsonObject[] = [
        {
            id: "mock-agent-1",
            title: "Fix the flaky upload test",
            harness: "claude",
            state: "working",
            host: "studio",
        },
        {
            id: "mock-agent-2",
            title: "Port the settings page to the new layout",
            harness: "codex",
            state: "needs_approval",
            host: "studio",
        },
        {
            id: "mock-agent-3",
            title: "Write release notes for 2.4",
            harness: "agy",
            state: "idle",
            host: "build-box",
        },
    ];

    /**
     * Code agent accounts with their limits, in wire form, as they stand at a
     * moment: the limits creep up with time so the numbers move.
     *
     * @param now - the moment
     * @returns the accounts
     */
    static accounts(now: Date): JsonObject[] {
        const hour_ms = 3_600_000;
        const at = (hours: number): string => new Date(now.getTime() + hours * hour_ms).toISOString();
        const drift = (base: number, rate: number): number =>
            Math.round((base + (now.getTime() / 60_000) * rate) % 100);
        const limit = (id: string, title: string, used_percent: number, resets_at: string | null): JsonObject => ({
            id,
            title,
            usedPercent: used_percent,
            resetsAt: resets_at,
            severity: used_percent >= MockSamples.CRITICAL_PERCENT
                ? "critical"
                : used_percent >= MockSamples.WARNING_PERCENT ? "warning" : "normal",
        });
        const fetched_at = now.toISOString();
        return [
            {
                harness: "claude",
                signedInAs: "dev@example.com",
                plan: "max",
                isDefault: true,
                error: null,
                fetchedAt: fetched_at,
                limits: [limit("5h", "5h", drift(42, 0.7), at(3)), limit("7d", "7d", drift(67, 0.05), at(80))],
            },
            {
                harness: "codex",
                signedInAs: "dev@example.com",
                plan: "pro",
                isDefault: true,
                error: null,
                fetchedAt: fetched_at,
                limits: [limit("5h", "5h", drift(12, 0.4), at(4)), limit("7d", "7d", drift(31, 0.03), null)],
            },
            {
                harness: "agy",
                signedInAs: null,
                plan: null,
                isDefault: true,
                error: null,
                fetchedAt: fetched_at,
                limits: [limit("1d", "1d", 100, at(9))],
            },
        ];
    }

    /** The share of a limit from which it counts as a warning. */
    static readonly WARNING_PERCENT = 75;

    /** The share of a limit from which it counts as critical. */
    static readonly CRITICAL_PERCENT = 90;

    /** The mixer's settings for a track it has not touched, in wire form. */
    static readonly DEFAULT_AUDIO_SETTINGS: JsonObject = {
        isTakenOver: false,
        isMuted: false,
        volume: 1,
        pan: 0,
        isLeftInverted: false,
        isRightInverted: false,
        isSwapped: false,
        width: 1,
        isEqualizerEnabled: false,
        equalizerGains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        reverbRoom: "mediumRoom",
        reverbMix: 0,
    };

    /** The most cities `system.searchCities` returns. */
    static readonly CITY_RESULT_LIMIT = 8;

    /** Cities the mock's `system.searchCities` knows beyond those time zones are named after, in wire form. */
    static readonly LIST_CITIES: readonly JsonObject[] = [
        { name: "Amsterdam", timeZoneId: "Europe/Amsterdam" },
        { name: "Athens", timeZoneId: "Europe/Athens" },
        { name: "Auckland", timeZoneId: "Pacific/Auckland" },
        { name: "Austin", timeZoneId: "America/Chicago" },
        { name: "Bangalore", timeZoneId: "Asia/Kolkata" },
        { name: "Bangkok", timeZoneId: "Asia/Bangkok" },
        { name: "Barcelona", timeZoneId: "Europe/Madrid" },
        { name: "Beijing", timeZoneId: "Asia/Shanghai" },
        { name: "Berlin", timeZoneId: "Europe/Berlin" },
        { name: "Boston", timeZoneId: "America/New_York" },
        { name: "Buenos Aires", timeZoneId: "America/Argentina/Buenos_Aires" },
        { name: "Cairo", timeZoneId: "Africa/Cairo" },
        { name: "Cape Town", timeZoneId: "Africa/Johannesburg" },
        { name: "Chengdu", timeZoneId: "Asia/Shanghai" },
        { name: "Chicago", timeZoneId: "America/Chicago" },
        { name: "Copenhagen", timeZoneId: "Europe/Copenhagen" },
        { name: "Delhi", timeZoneId: "Asia/Kolkata" },
        { name: "Denver", timeZoneId: "America/Denver" },
        { name: "Dubai", timeZoneId: "Asia/Dubai" },
        { name: "Dublin", timeZoneId: "Europe/Dublin" },
        { name: "Hangzhou", timeZoneId: "Asia/Shanghai" },
        { name: "Helsinki", timeZoneId: "Europe/Helsinki" },
        { name: "Ho Chi Minh City", timeZoneId: "Asia/Ho_Chi_Minh" },
        { name: "Hong Kong", timeZoneId: "Asia/Hong_Kong" },
        { name: "Honolulu", timeZoneId: "Pacific/Honolulu" },
        { name: "Istanbul", timeZoneId: "Europe/Istanbul" },
        { name: "Jakarta", timeZoneId: "Asia/Jakarta" },
        { name: "Kuala Lumpur", timeZoneId: "Asia/Kuala_Lumpur" },
        { name: "Lagos", timeZoneId: "Africa/Lagos" },
        { name: "Lisbon", timeZoneId: "Europe/Lisbon" },
        { name: "London", timeZoneId: "Europe/London" },
        { name: "Los Angeles", timeZoneId: "America/Los_Angeles" },
        { name: "Madrid", timeZoneId: "Europe/Madrid" },
        { name: "Manila", timeZoneId: "Asia/Manila" },
        { name: "Melbourne", timeZoneId: "Australia/Melbourne" },
        { name: "Mexico City", timeZoneId: "America/Mexico_City" },
        { name: "Miami", timeZoneId: "America/New_York" },
        { name: "Milan", timeZoneId: "Europe/Rome" },
        { name: "Montreal", timeZoneId: "America/Toronto" },
        { name: "Moscow", timeZoneId: "Europe/Moscow" },
        { name: "Mumbai", timeZoneId: "Asia/Kolkata" },
        { name: "Munich", timeZoneId: "Europe/Berlin" },
        { name: "Nairobi", timeZoneId: "Africa/Nairobi" },
        { name: "New York", timeZoneId: "America/New_York" },
        { name: "Osaka", timeZoneId: "Asia/Tokyo" },
        { name: "Oslo", timeZoneId: "Europe/Oslo" },
        { name: "Paris", timeZoneId: "Europe/Paris" },
        { name: "Prague", timeZoneId: "Europe/Prague" },
        { name: "Rome", timeZoneId: "Europe/Rome" },
        { name: "San Francisco", timeZoneId: "America/Los_Angeles" },
        { name: "São Paulo", timeZoneId: "America/Sao_Paulo" },
        { name: "Seattle", timeZoneId: "America/Los_Angeles" },
        { name: "Seoul", timeZoneId: "Asia/Seoul" },
        { name: "Shanghai", timeZoneId: "Asia/Shanghai" },
        { name: "Shenzhen", timeZoneId: "Asia/Shanghai" },
        { name: "Singapore", timeZoneId: "Asia/Singapore" },
        { name: "Stockholm", timeZoneId: "Europe/Stockholm" },
        { name: "Sydney", timeZoneId: "Australia/Sydney" },
        { name: "Taipei", timeZoneId: "Asia/Taipei" },
        { name: "Tel Aviv", timeZoneId: "Asia/Jerusalem" },
        { name: "Tokyo", timeZoneId: "Asia/Tokyo" },
        { name: "Toronto", timeZoneId: "America/Toronto" },
        { name: "Vancouver", timeZoneId: "America/Vancouver" },
        { name: "Vienna", timeZoneId: "Europe/Vienna" },
        { name: "Warsaw", timeZoneId: "Europe/Warsaw" },
        { name: "Washington", timeZoneId: "America/New_York" },
        { name: "Zurich", timeZoneId: "Europe/Zurich" },
    ];

    /**
     * Search cities by name, as `system.searchCities` does on a Mac without
     * Apple Maps: a bundled list and the cities time zones are named after,
     * those whose name starts with the query first.
     *
     * @param query - what the user typed
     * @returns up to 8 cities in wire form
     */
    static search_cities(query: string): JsonObject[] {
        const wanted = query.trim().toLowerCase();
        if (wanted === "") {
            return [];
        }
        const list_zone_cities: JsonObject[] = typeof Intl.supportedValuesOf === "function"
            ? Intl.supportedValuesOf("timeZone")
                .filter((zone: string) => zone.includes("/"))
                .map((zone: string) => ({ name: (zone.split("/").at(-1) ?? zone).replaceAll("_", " "), timeZoneId: zone }))
            : [];
        const set_seen = new Set<string>();
        const list_matches: JsonObject[] = [];
        for (const city of [...MockSamples.LIST_CITIES, ...list_zone_cities]) {
            const name = String(city["name"]);
            if (!set_seen.has(name) && name.toLowerCase().includes(wanted)) {
                set_seen.add(name);
                list_matches.push(city);
            }
        }
        const is_prefixed = (city: JsonObject): number => Number(String(city["name"]).toLowerCase().startsWith(wanted));
        return list_matches
            .sort((a: JsonObject, b: JsonObject) => is_prefixed(b) - is_prefixed(a))
            .slice(0, MockSamples.CITY_RESULT_LIMIT);
    }

    /**
     * The canned answer Raven gives in the mock.
     *
     * @param prompt - what the plugin asked
     * @returns the answer
     */
    static answer(prompt: string): string {
        const lowered = prompt.toLowerCase();
        if (lowered.includes("agent") || lowered.includes("brief") || lowered.includes("usage")) {
            return [
                "Here is where things stand.",
                "",
                "- Claude Code is fixing the flaky upload test and is still working.",
                "- Codex is waiting for you on the settings page port.",
                "- Antigravity is idle after the release notes.",
                "",
                "Antigravity's daily limit is at 88%, so give long tasks to Claude Code or Codex today.",
            ].join("\n");
        }
        const quoted = prompt.length > MockSamples.QUOTE_MAX_LENGTH
            ? `${prompt.slice(0, MockSamples.QUOTE_MAX_LENGTH)}…`
            : prompt;
        return `This is the mock host's canned answer. Inside RollRook, Raven would answer:\n\n> ${quoted}`;
    }

    private static readonly QUOTE_MAX_LENGTH = 200;
}
