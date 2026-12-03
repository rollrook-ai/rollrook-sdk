import "@rollrook/sdk/theme.css";
import "./style.css";
import { RollRookError, files, storage, theme, ui } from "@rollrook/sdk";
import type { JsonValue } from "@rollrook/sdk";
import manifest from "../rollrook-plugin.json";

if (import.meta.env.DEV) {
    const { MockHost } = await import("@rollrook/sdk/mock");
    MockHost.install({ manifest });
}

/** One note as the list shows it; its text lives in `notes/<id>.md`. */
interface NoteSummary {
    id: string;
    title: string;
    updated_at: number;
}

/** A list of plain-text notes, each a file in the plugin's data, indexed in storage. */
class NotesPlugin {
    static readonly INDEX_KEY = "index";
    static readonly OPEN_KEY = "open";
    static readonly FOLDER = "notes";
    static readonly SAVE_DELAY_MS = 400;
    static readonly UNTITLED = "Untitled";

    private list_notes: NoteSummary[] = [];
    private open_id: string | undefined = undefined;
    private save_timer: ReturnType<typeof setTimeout> | undefined = undefined;
    private readonly editor = NotesPlugin.textarea("editor");

    async start(): Promise<void> {
        theme.follow();
        this.list_notes = NotesPlugin.parse_index(await storage.get(NotesPlugin.INDEX_KEY));
        NotesPlugin.element("new-note").addEventListener("click", NotesPlugin.handler(() => this.create()));
        NotesPlugin.element("back").addEventListener("click", NotesPlugin.handler(() => this.close()));
        NotesPlugin.element("delete-note").addEventListener("click", NotesPlugin.handler(() => this.delete_open()));
        this.editor.addEventListener("input", () => this.schedule_save());
        const open = await storage.get(NotesPlugin.OPEN_KEY);
        if (typeof open === "string" && this.list_notes.some((note) => note.id === open)) {
            await this.open(open);
        } else {
            this.render_list();
        }
    }

    private async create(): Promise<void> {
        const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
        this.list_notes.unshift({
            id,
            title: NotesPlugin.UNTITLED,
            updated_at: Date.now(),
        });
        await files.write(NotesPlugin.path_of(id), "");
        await this.save_index();
        await this.open(id);
    }

    private async open(id: string): Promise<void> {
        this.open_id = id;
        this.editor.value = await files.read(NotesPlugin.path_of(id));
        NotesPlugin.element("saved").textContent = "";
        NotesPlugin.element("list-view").hidden = true;
        NotesPlugin.element("editor-view").hidden = false;
        this.editor.focus();
        await storage.set(NotesPlugin.OPEN_KEY, id);
    }

    private async close(): Promise<void> {
        await this.flush();
        this.open_id = undefined;
        await storage.delete(NotesPlugin.OPEN_KEY);
        NotesPlugin.element("editor-view").hidden = true;
        NotesPlugin.element("list-view").hidden = false;
        this.render_list();
    }

    private async delete_open(): Promise<void> {
        const id = this.open_id;
        if (id === undefined) {
            return;
        }
        clearTimeout(this.save_timer);
        this.save_timer = undefined;
        await files.delete(NotesPlugin.path_of(id));
        this.list_notes = this.list_notes.filter((note) => note.id !== id);
        await this.save_index();
        await this.close();
    }

    private schedule_save(): void {
        clearTimeout(this.save_timer);
        NotesPlugin.element("saved").textContent = "Editing";
        this.save_timer = setTimeout(NotesPlugin.handler(() => this.flush()), NotesPlugin.SAVE_DELAY_MS);
    }

    private async flush(): Promise<void> {
        const id = this.open_id;
        if (this.save_timer === undefined || id === undefined) {
            return;
        }
        clearTimeout(this.save_timer);
        this.save_timer = undefined;
        const text = this.editor.value;
        await files.write(NotesPlugin.path_of(id), text);
        const title = text.split("\n").find((line) => line.trim() !== "")?.trim() ?? NotesPlugin.UNTITLED;
        const list_others = this.list_notes.filter((note) => note.id !== id);
        this.list_notes = [{ id, title, updated_at: Date.now() }, ...list_others];
        await this.save_index();
        NotesPlugin.element("saved").textContent = "Saved";
    }

    private async save_index(): Promise<void> {
        await storage.set(
            NotesPlugin.INDEX_KEY,
            this.list_notes.map((note) => ({ id: note.id, title: note.title, updated_at: note.updated_at })),
        );
    }

    private render_list(): void {
        const list_element = NotesPlugin.element("notes");
        list_element.replaceChildren(...this.list_notes.map((note) => this.render_row(note)));
        NotesPlugin.element("empty").hidden = this.list_notes.length > 0;
    }

    private render_row(note: NoteSummary): HTMLLIElement {
        const row = document.createElement("li");
        row.className = "rr-selectable";
        row.tabIndex = 0;
        const title = document.createElement("span");
        title.className = "note-title rr-grow";
        title.textContent = note.title;
        const time = document.createElement("span");
        time.className = "note-time rr-tertiary";
        time.textContent = NotesPlugin.format_time(note.updated_at);
        row.append(title, time);
        const open = NotesPlugin.handler(() => this.open(note.id));
        row.addEventListener("click", open);
        row.addEventListener("keydown", (event: KeyboardEvent) => {
            if (event.key === "Enter") {
                open();
            }
        });
        return row;
    }

    private static handler(action: () => Promise<void>): () => void {
        return () => {
            action().catch((err: unknown) => NotesPlugin.report(err));
        };
    }

    private static report(err: unknown): void {
        if (!(err instanceof RollRookError)) {
            throw err;
        }
        ui.toast(`Notes could not do that: ${err.message}`).catch((toast_err: unknown) => {
            console.error(toast_err);
        });
    }

    private static parse_index(value: JsonValue | undefined): NoteSummary[] {
        if (!Array.isArray(value)) {
            return [];
        }
        const list_notes: NoteSummary[] = [];
        for (const item of value) {
            if (
                typeof item === "object"
                && item !== null
                && !Array.isArray(item)
                && typeof item["id"] === "string"
                && typeof item["title"] === "string"
                && typeof item["updated_at"] === "number"
            ) {
                list_notes.push({ id: item["id"], title: item["title"], updated_at: item["updated_at"] });
            }
        }
        return list_notes;
    }

    private static format_time(time: number): string {
        const date = new Date(time);
        const is_today = date.toDateString() === new Date().toDateString();
        return is_today
            ? date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
            : date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
    }

    private static path_of(id: string): string {
        return `${NotesPlugin.FOLDER}/${id}.md`;
    }

    private static element(id: string): HTMLElement {
        const found = document.getElementById(id);
        if (found === null) {
            throw new Error(`the page has no #${id}`);
        }
        return found;
    }

    private static textarea(id: string): HTMLTextAreaElement {
        const found = NotesPlugin.element(id);
        if (!(found instanceof HTMLTextAreaElement)) {
            throw new Error(`#${id} is not a textarea`);
        }
        return found;
    }
}

await new NotesPlugin().start();
