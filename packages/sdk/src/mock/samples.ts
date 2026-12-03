import type { JsonObject } from "../types.js";

/** The canned data the mock host answers with, in wire form. */
export class MockSamples {
    /** The system font stack the mock publishes as `--rr-font`. */
    static readonly FONT = "-apple-system, BlinkMacSystemFont, \"SF Pro Text\", \"Helvetica Neue\", sans-serif";

    /** A light theme close to RollRook's. */
    static readonly LIGHT_THEME: JsonObject = {
        isDark: false,
        colors: {
            background: "#f5f5f7",
            surface: "#ffffff",
            text: "#1d1d1f",
            secondaryText: "rgba(29, 29, 31, 0.62)",
            tertiaryText: "rgba(29, 29, 31, 0.38)",
            separator: "rgba(0, 0, 0, 0.1)",
            accent: "#1d1d1f",
            caution: "#d70015",
        },
    };

    /** A dark theme close to RollRook's. */
    static readonly DARK_THEME: JsonObject = {
        isDark: true,
        colors: {
            background: "#1c1c1e",
            surface: "#2c2c2e",
            text: "#f5f5f7",
            secondaryText: "rgba(245, 245, 247, 0.62)",
            tertiaryText: "rgba(245, 245, 247, 0.38)",
            separator: "rgba(255, 255, 255, 0.12)",
            accent: "#f5f5f7",
            caution: "#ff453a",
        },
    };

    /** Code agent sessions, as `agents.list` returns them. */
    static readonly LIST_AGENTS: JsonObject[] = [
        {
            id: "mock-agent-1",
            title: "Fix the flaky upload test",
            harness: "claude-code",
            state: "working",
            host: "studio.local",
        },
        {
            id: "mock-agent-2",
            title: "Port the settings page to the new layout",
            harness: "codex",
            state: "waiting",
            host: "studio.local",
        },
        {
            id: "mock-agent-3",
            title: "Write release notes for 2.4",
            harness: "antigravity",
            state: "idle",
            host: "build-box",
        },
    ];

    /**
     * Code agent accounts, as `usage.list` returns them, with resets a few
     * hours and days from now.
     *
     * @param now - the time the resets count from
     * @returns the accounts
     */
    static accounts(now: Date): JsonObject[] {
        const hour_ms = 3_600_000;
        const at = (hours: number): string => new Date(now.getTime() + hours * hour_ms).toISOString();
        return [
            {
                harness: "claude-code",
                signedInAs: "dev@example.com",
                plan: "Max",
                limits: [
                    {
                        title: "Session",
                        usedPercent: 42,
                        resetsAt: at(3),
                    },
                    {
                        title: "Week",
                        usedPercent: 67,
                        resetsAt: at(80),
                    },
                ],
            },
            {
                harness: "codex",
                signedInAs: "dev@example.com",
                plan: "Pro",
                limits: [
                    {
                        title: "5 hours",
                        usedPercent: 12,
                        resetsAt: at(4),
                    },
                    {
                        title: "Week",
                        usedPercent: 31,
                        resetsAt: null,
                    },
                ],
            },
            {
                harness: "antigravity",
                signedInAs: null,
                plan: null,
                limits: [
                    {
                        title: "Daily",
                        usedPercent: 88,
                        resetsAt: at(9),
                    },
                ],
            },
        ];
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
