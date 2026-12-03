import "@rollrook/sdk/theme.css";
import "./style.css";
import { PermissionError, RollRookError, agents, events, raven, storage, theme, usage } from "@rollrook/sdk";
import type { AgentHarness, AgentSession, JsonValue, RavenAnswer, UsageAccount, UsageLimit, UsageSnapshot } from "@rollrook/sdk";
import manifest from "../rollrook-plugin.json";

if (import.meta.env.DEV) {
    const { MockHost } = await import("@rollrook/sdk/mock");
    MockHost.install({ manifest });
}

/** A brief kept between visits. */
interface SavedBrief {
    conversation_id: string;
    answer: string;
}

/** Shows the code agents and plan limits, and asks Raven to sum them up. */
class DailyBriefPlugin {
    static readonly BRIEF_KEY = "brief";
    static readonly REFRESH_INTERVAL_MS = 60_000;
    static readonly map_harness_names: Record<AgentHarness, string> = {
        claude: "Claude Code",
        codex: "Codex",
        agy: "Antigravity",
    };

    private list_agents: AgentSession[] = [];
    private list_accounts: UsageAccount[] = [];
    private conversation_id: string | undefined = undefined;
    private refresh_timer: ReturnType<typeof setInterval> | undefined = undefined;

    async start(): Promise<void> {
        theme.follow();
        const saved = DailyBriefPlugin.parse_brief(await storage.get(DailyBriefPlugin.BRIEF_KEY));
        if (saved !== undefined) {
            this.conversation_id = saved.conversation_id;
            this.render_answer({ is_running: false, answer: saved.answer });
        }
        DailyBriefPlugin.element("brief").addEventListener("click", DailyBriefPlugin.handler(() => this.brief()));
        DailyBriefPlugin.element("open-raven").addEventListener("click", DailyBriefPlugin.handler(() => this.open_in_raven()));
        events.on("visibility", (change) => this.follow_visibility(change.is_shown));
        events.on("usage.changed", (snapshot: UsageSnapshot) => {
            this.list_accounts = snapshot.list_accounts;
            this.render_accounts();
        });
        this.follow_visibility(true);
    }

    private follow_visibility(is_shown: boolean): void {
        clearInterval(this.refresh_timer);
        this.refresh_timer = undefined;
        if (is_shown) {
            const refresh = DailyBriefPlugin.handler(() => this.refresh());
            refresh();
            this.refresh_timer = setInterval(refresh, DailyBriefPlugin.REFRESH_INTERVAL_MS);
        }
    }

    private async refresh(): Promise<void> {
        const [list_agents, snapshot] = await Promise.all([agents.list(), usage.list()]);
        this.list_agents = list_agents;
        this.list_accounts = snapshot.list_accounts;
        this.render_agents();
        this.render_accounts();
    }

    private async brief(): Promise<void> {
        const button = DailyBriefPlugin.element("brief");
        if (button instanceof HTMLButtonElement) {
            button.disabled = true;
        }
        try {
            await this.refresh();
            this.render_answer({ is_running: true, answer: "" });
            const conversation_id = await raven.ask(this.prompt());
            this.conversation_id = conversation_id;
            const answer = await raven.wait(conversation_id, {
                on_progress: (progress: RavenAnswer) => this.render_answer(progress),
            });
            this.render_answer(answer);
            await storage.set(DailyBriefPlugin.BRIEF_KEY, {
                conversation_id,
                answer: answer.answer,
            });
        } finally {
            if (button instanceof HTMLButtonElement) {
                button.disabled = false;
            }
        }
    }

    private async open_in_raven(): Promise<void> {
        if (this.conversation_id !== undefined) {
            await raven.open(this.conversation_id);
        }
    }

    private prompt(): string {
        const list_agent_lines = this.list_agents.map(
            (agent) => `- ${DailyBriefPlugin.harness_name(agent.harness)}: "${agent.title}", ${DailyBriefPlugin.state_text(agent.state).toLowerCase()} on ${agent.host}`,
        );
        const list_limit_lines = this.list_accounts.flatMap((account) => account.list_limits.map(
            (limit) => `- ${DailyBriefPlugin.harness_name(account.harness)} ${limit.title}: ${Math.round(limit.used_percent)}% used${DailyBriefPlugin.reset_text(limit)}`,
        ));
        return [
            "Give me a short brief of my code agents for today: what is running, what waits for me, and which plan limits to watch.",
            "",
            "Sessions:",
            ...(list_agent_lines.length > 0 ? list_agent_lines : ["- none"]),
            "",
            "Plan limits:",
            ...(list_limit_lines.length > 0 ? list_limit_lines : ["- none"]),
        ].join("\n");
    }

    private render_answer(answer: RavenAnswer): void {
        const element = DailyBriefPlugin.element("answer");
        element.textContent = answer.answer;
        element.classList.toggle("is-running", answer.is_running);
        element.classList.toggle("is-final", !answer.is_running);
        DailyBriefPlugin.element("open-raven").hidden = this.conversation_id === undefined;
    }

    private render_agents(): void {
        const list_rows = this.list_agents.map((agent) => {
            const row = document.createElement("li");
            const title = document.createElement("span");
            title.className = "agent-title rr-grow";
            title.textContent = agent.title;
            title.title = `${DailyBriefPlugin.harness_name(agent.harness)} on ${agent.host}`;
            const state = document.createElement("span");
            state.className = agent.state.startsWith("needs_") ? "state is-waiting" : "state";
            state.textContent = DailyBriefPlugin.state_text(agent.state);
            row.append(title, state);
            return row;
        });
        DailyBriefPlugin.element("agents").replaceChildren(...list_rows);
    }

    private render_accounts(): void {
        const list_blocks = this.list_accounts.map((account) => {
            const block = document.createElement("div");
            const head = document.createElement("div");
            head.className = "account-head";
            head.textContent = DailyBriefPlugin.harness_name(account.harness);
            if (account.plan !== undefined) {
                const plan = document.createElement("span");
                plan.className = "rr-tertiary";
                plan.textContent = account.plan;
                head.append(plan);
            }
            block.append(head, ...account.list_limits.map((limit) => DailyBriefPlugin.render_limit(limit)));
            return block;
        });
        DailyBriefPlugin.element("accounts").replaceChildren(...list_blocks);
    }

    private static render_limit(limit: UsageLimit): HTMLElement {
        const element = document.createElement("div");
        element.className = "limit";
        const title = document.createElement("span");
        title.textContent = limit.title;
        const value = document.createElement("span");
        value.className = "rr-secondary";
        value.textContent = `${Math.round(limit.used_percent)}%${DailyBriefPlugin.reset_text(limit)}`;
        const meter = document.createElement("div");
        meter.className = limit.severity === "normal" ? "rr-meter" : "rr-meter rr-caution";
        const fill = document.createElement("span");
        fill.style.width = "0%";
        meter.append(fill);
        requestAnimationFrame(() => {
            fill.style.width = `${Math.min(100, Math.max(0, limit.used_percent))}%`;
        });
        element.append(title, value, meter);
        return element;
    }

    private static reset_text(limit: UsageLimit): string {
        if (limit.resets_at === undefined) {
            return "";
        }
        const time = limit.resets_at.toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });
        return `, resets ${time}`;
    }

    private static harness_name(harness: AgentHarness): string {
        return DailyBriefPlugin.map_harness_names[harness];
    }

    private static state_text(state: string): string {
        const words = state.replaceAll("_", " ");
        return words.charAt(0).toUpperCase() + words.slice(1);
    }

    private static parse_brief(value: JsonValue | undefined): SavedBrief | undefined {
        if (
            typeof value === "object"
            && value !== null
            && !Array.isArray(value)
            && typeof value["conversation_id"] === "string"
            && typeof value["answer"] === "string"
        ) {
            return { conversation_id: value["conversation_id"], answer: value["answer"] };
        }
        return undefined;
    }

    private static handler(action: () => Promise<void>): () => void {
        return () => {
            action().catch((err: unknown) => DailyBriefPlugin.report(err));
        };
    }

    private static report(err: unknown): void {
        if (!(err instanceof RollRookError)) {
            throw err;
        }
        const element = DailyBriefPlugin.element("answer");
        element.classList.remove("is-running");
        element.textContent = err instanceof PermissionError
            ? "Daily Brief needs Raven and code agent access, which RollRook grants when the plugin is installed."
            : `Could not finish: ${err.message}`;
    }

    private static element(id: string): HTMLElement {
        const found = document.getElementById(id);
        if (found === null) {
            throw new Error(`the page has no #${id}`);
        }
        return found;
    }
}

await new DailyBriefPlugin().start();
