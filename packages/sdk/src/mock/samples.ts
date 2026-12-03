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
                plan: "Max",
                isDefault: true,
                error: null,
                fetchedAt: fetched_at,
                limits: [limit("session", "Session", drift(42, 0.7), at(3)), limit("week", "Week", drift(67, 0.05), at(80))],
            },
            {
                harness: "codex",
                signedInAs: "dev@example.com",
                plan: "Pro",
                isDefault: true,
                error: null,
                fetchedAt: fetched_at,
                limits: [limit("5h", "5 hours", drift(12, 0.4), at(4)), limit("week", "Week", drift(31, 0.03), null)],
            },
            {
                harness: "agy",
                signedInAs: null,
                plan: null,
                isDefault: true,
                error: null,
                fetchedAt: fetched_at,
                limits: [limit("daily", "Daily", drift(88, 0.1), at(9))],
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
