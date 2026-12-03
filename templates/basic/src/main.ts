import "@rollrook/sdk/theme.css";
import "./style.css";
import { RollRookError, context, events, storage, theme, ui } from "@rollrook/sdk";
import manifest from "../rollrook-plugin.json";

if (import.meta.env.DEV) {
    const { MockHost } = await import("@rollrook/sdk/mock");
    MockHost.install({ manifest });
}

/** The plugin's page: a counter kept in storage and a toast sender. */
class BasicPlugin {
    static readonly COUNT_KEY = "count";

    private count = 0;
    private readonly count_element = BasicPlugin.element("count");

    async start(): Promise<void> {
        theme.follow();
        const current = await context.get();
        BasicPlugin.element("title").textContent = manifest.name;
        BasicPlugin.element("subtitle").textContent =
            `Version ${current.plugin_version} in RollRook ${current.app_version}`;
        const stored = await storage.get(BasicPlugin.COUNT_KEY);
        this.count = typeof stored === "number" ? stored : 0;
        this.render(false);
        BasicPlugin.element("increment").addEventListener("click", () => this.add(1));
        BasicPlugin.element("reset").addEventListener("click", () => this.add(-this.count));
        BasicPlugin.element("toast-form").addEventListener("submit", (event: Event) => this.send_toast(event));
        events.on("visibility", (change) => {
            document.body.dataset["shown"] = String(change.is_shown);
        });
    }

    private async add(delta: number): Promise<void> {
        this.count += delta;
        this.render(true);
        await storage.set(BasicPlugin.COUNT_KEY, this.count);
        await ui.badge(this.count === 0 ? undefined : String(this.count));
    }

    private async send_toast(event: Event): Promise<void> {
        event.preventDefault();
        const input = BasicPlugin.element("message");
        const text = input instanceof HTMLInputElement ? input.value.trim() : "";
        if (text === "") {
            return;
        }
        try {
            await ui.toast(text);
        } catch (err: unknown) {
            if (err instanceof RollRookError) {
                console.error(`toast failed (${err.code}): ${err.message}`);
                return;
            }
            throw err;
        }
    }

    private render(should_animate: boolean): void {
        this.count_element.textContent = String(this.count);
        if (should_animate) {
            this.count_element.classList.remove("bump");
            void this.count_element.offsetWidth;
            this.count_element.classList.add("bump");
        }
    }

    private static element(id: string): HTMLElement {
        const found = document.getElementById(id);
        if (found === null) {
            throw new Error(`the page has no #${id}`);
        }
        return found;
    }
}

await new BasicPlugin().start();
