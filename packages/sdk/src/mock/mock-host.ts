import { Bridge } from "../bridge.js";
import type { BridgeHandler } from "../bridge.js";
import { ContextApi } from "../context.js";
import { Events } from "../events.js";
import { StorageApi } from "../storage.js";
import { ThemeApi } from "../theme.js";
import type { JsonObject, JsonValue, RavenAnswer } from "../types.js";
import { Wire } from "../wire.js";
import { MockSamples } from "./samples.js";
import { MockToolbar } from "./toolbar.js";

/** How the mock host is set up. */
export interface MockHostOptions {
    /** The plugin's `rollrook-plugin.json`; its id, version and permissions are used. */
    manifest?: unknown;
    /** The permissions to grant, instead of the manifest's; all are granted when neither is given. */
    list_permissions?: string[];
    /** Start in the dark theme. Defaults to the theme last switched to, then the browser's preference. */
    is_dark?: boolean;
    /** How long Raven thinks before it starts answering, in milliseconds. */
    raven_delay_ms?: number;
    /** Show the floating toolbar with the theme and visibility switches. Defaults to true. */
    show_toolbar?: boolean;
    /** The RollRook version the mock reports. */
    app_version?: string;
}

/**
 * A stand-in for RollRook in an ordinary browser, so a plugin can be built
 * with `vite dev`. It installs the same bridge RollRook does
 * (`window.webkit.messageHandlers.rollrook`, `window.__rollrook`, the theme's
 * CSS variables) and answers every method: storage and files live in
 * `localStorage`, Raven gives canned answers after a delay with `raven.turn`
 * events, and agents and usage return sample data.
 */
export class MockHost {
    /** The prefix of every `localStorage` key the mock writes. */
    static readonly STORAGE_PREFIX = "rollrook-mock";

    /** The id of the `<style>` holding the theme's variables. */
    static readonly THEME_STYLE_ID = "rollrook-mock-theme";

    /** The permissions every plugin has without asking. */
    static readonly LIST_DEFAULT_PERMISSIONS = ["storage", "files", "ui", "context"];

    /** The `localStorage` key that remembers the theme the toolbar switched to. */
    static readonly THEME_KEY = "rollrook-mock/theme";

    /** Raven's default delay before answering. */
    static readonly RAVEN_DELAY_MS = 900;

    /** How many pieces Raven's answer streams in. */
    static readonly RAVEN_CHUNK_COUNT = 8;

    /** The time between two streamed pieces. */
    static readonly RAVEN_CHUNK_INTERVAL_MS = 90;

    /** The largest total size of the storage values, as the host enforces it. */
    static readonly STORAGE_MAX_BYTES = 5 * 1024 * 1024;

    private readonly plugin_id: string;
    private readonly plugin_version: string;
    private readonly app_version: string;
    private readonly set_permissions: Set<string> | undefined;
    private readonly raven_delay_ms: number;
    private readonly map_conversations = new Map<string, RavenAnswer>();
    private readonly set_timers = new Set<ReturnType<typeof setTimeout>>();
    private readonly toolbar: MockToolbar | undefined;
    private is_dark: boolean;
    private is_shown = true;
    private conversation_count = 0;

    private constructor(options: MockHostOptions) {
        const manifest = Wire.is_record(options.manifest) ? options.manifest : {};
        this.plugin_id = typeof manifest["id"] === "string" ? manifest["id"] : "dev.plugin";
        this.plugin_version = typeof manifest["version"] === "string" ? manifest["version"] : "0.0.0";
        this.app_version = options.app_version ?? "0.7.0";
        this.set_permissions = MockHost.granted_permissions(options);
        this.raven_delay_ms = options.raven_delay_ms ?? MockHost.RAVEN_DELAY_MS;
        this.is_dark = options.is_dark ?? MockHost.stored_is_dark() ?? MockHost.prefers_dark();
        this.toolbar = options.show_toolbar === false
            ? undefined
            : new MockToolbar({
                on_toggle_theme: () => this.toggle_theme(),
                on_toggle_visibility: () => this.show(!this.is_shown),
            });
    }

    /**
     * Install the mock host on the page, unless RollRook's own bridge is
     * there already.
     *
     * @param options - the manifest, permissions and behaviour
     * @returns the mock host, or undefined inside RollRook
     */
    static install(options: MockHostOptions = {}): MockHost | undefined {
        if (Bridge.is_available()) {
            return undefined;
        }
        const host = new MockHost(options);
        host.attach();
        return host;
    }

    /** Remove the bridge, the theme, the toolbar and every pending timer. */
    uninstall(): void {
        for (const timer of this.set_timers) {
            clearTimeout(timer);
        }
        this.set_timers.clear();
        this.toolbar?.remove();
        document.getElementById(MockHost.THEME_STYLE_ID)?.remove();
        Reflect.deleteProperty(globalThis, "webkit");
        Reflect.deleteProperty(globalThis, ContextApi.GLOBAL_NAME);
    }

    /** Switch between the light and the dark theme, as the user would in RollRook. */
    toggle_theme(): void {
        this.is_dark = !this.is_dark;
        localStorage.setItem(MockHost.THEME_KEY, this.is_dark ? "dark" : "light");
        this.publish_theme();
        this.emit("theme", this.theme());
    }

    /**
     * Show or hide the plugin's tab, as RollRook does when the user switches tabs.
     *
     * @param is_shown - whether the tab is shown
     */
    show(is_shown: boolean): void {
        this.is_shown = is_shown;
        this.toolbar?.render_visibility(is_shown);
        this.emit("visibility", { isShown: is_shown });
    }

    /**
     * Deliver an event through `window.__rollrookEvent`, as RollRook does.
     *
     * @param name - the event's name
     * @param payload - the payload in wire form
     */
    emit(name: string, payload: JsonValue): void {
        const receiver: unknown = Reflect.get(globalThis, Events.RECEIVER_NAME);
        if (typeof receiver === "function") {
            receiver(name, payload);
        }
    }

    /**
     * Answer one bridge message, as RollRook's handler does: resolve with the
     * result or reject with an error whose message begins with its code.
     *
     * @param message - the posted message
     * @returns the method's result
     */
    async handle(message: unknown): Promise<JsonValue> {
        const record = Wire.is_record(message) ? message : {};
        const method = record["method"];
        const params = Wire.is_record(record["params"]) ? record["params"] : {};
        if (typeof method !== "string") {
            throw new Error("invalid: the message has no method");
        }
        this.check_permission(method, params);
        switch (method) {
            case "context.get":
                return this.context();
            case "storage.get":
                return this.storage_get(params);
            case "storage.set":
                return this.storage_set(params);
            case "storage.delete":
                return this.storage_delete(params);
            case "storage.keys":
                return { keys: this.storage_keys() };
            case "files.read":
                return this.files_read(params);
            case "files.write":
                return this.files_write(params);
            case "files.list":
                return this.files_list(params);
            case "files.delete":
                return this.files_delete(params);
            case "raven.ask":
                return this.raven_ask(params);
            case "raven.answer":
                return this.raven_answer(params);
            case "raven.open":
                this.conversation(params);
                this.toolbar?.toast("Raven would open this conversation");
                return {};
            case "agents.list":
                return { agents: MockSamples.LIST_AGENTS };
            case "usage.list":
                return { accounts: MockSamples.accounts(new Date()) };
            case "net.fetch":
                return this.net_fetch(params);
            case "ui.toast":
                this.toolbar?.toast(MockHost.string_param(params, "text"));
                return {};
            case "ui.badge":
                this.toolbar?.render_badge(typeof params["text"] === "string" ? params["text"] : undefined);
                return {};
            default:
                throw new Error(`unknown: no method ${method}`);
        }
    }

    private attach(): void {
        const handler: BridgeHandler = { postMessage: (message: unknown) => this.handle(message) };
        const webkit: unknown = Reflect.get(globalThis, "webkit");
        if (Wire.is_record(webkit) && Wire.is_record(webkit["messageHandlers"])) {
            webkit["messageHandlers"][Bridge.HANDLER_NAME] = handler;
        } else {
            Reflect.set(globalThis, "webkit", { messageHandlers: { [Bridge.HANDLER_NAME]: handler } });
        }
        Reflect.set(globalThis, ContextApi.GLOBAL_NAME, this.context());
        this.publish_theme();
        this.toolbar?.attach();
    }

    private theme(): JsonObject {
        return this.is_dark ? MockSamples.DARK_THEME : MockSamples.LIGHT_THEME;
    }

    private context(): JsonObject {
        return {
            protocol: Bridge.PROTOCOL,
            pluginId: this.plugin_id,
            pluginVersion: this.plugin_version,
            appVersion: this.app_version,
            theme: this.theme(),
        };
    }

    private publish_theme(): void {
        const theme = Wire.theme(this.theme());
        const list_declarations = Object.entries(ThemeApi.map_variables).map(
            ([key, variable]) => `${variable}: ${String(Reflect.get(theme.colors, key))};`,
        );
        list_declarations.push(`${ThemeApi.FONT_VARIABLE}: ${MockSamples.FONT};`);
        let style = document.getElementById(MockHost.THEME_STYLE_ID);
        if (style === null) {
            style = document.createElement("style");
            style.id = MockHost.THEME_STYLE_ID;
            document.head.prepend(style);
        }
        style.textContent = `:root { ${list_declarations.join(" ")} }`;
        const context: unknown = Reflect.get(globalThis, ContextApi.GLOBAL_NAME);
        if (Wire.is_record(context)) {
            context["theme"] = this.theme();
        }
    }

    private check_permission(method: string, params: Record<string, unknown>): void {
        if (this.set_permissions === undefined) {
            return;
        }
        if (method.startsWith("raven.") && !this.set_permissions.has("raven")) {
            throw new Error("permission: the plugin does not have the raven permission");
        }
        if ((method === "agents.list" || method === "usage.list") && !this.set_permissions.has("agents.read")) {
            throw new Error("permission: the plugin does not have the agents.read permission");
        }
        if (method === "net.fetch") {
            const host = MockHost.url_of(params).hostname;
            if (!this.may_fetch(host)) {
                throw new Error(`permission: the plugin does not have net:${host}`);
            }
        }
    }

    private may_fetch(host: string): boolean {
        for (const permission of this.set_permissions ?? []) {
            if (!permission.startsWith("net:")) {
                continue;
            }
            const pattern = permission.slice("net:".length);
            if (pattern === host) {
                return true;
            }
            if (pattern.startsWith("*.") && host.endsWith(pattern.slice(1))) {
                return true;
            }
        }
        return false;
    }

    private storage_key(key: string): string {
        return `${MockHost.STORAGE_PREFIX}/${this.plugin_id}/storage/${key}`;
    }

    private files_key(path: string): string {
        return `${MockHost.STORAGE_PREFIX}/${this.plugin_id}/files/${path}`;
    }

    private storage_get(params: Record<string, unknown>): JsonValue {
        const stored = localStorage.getItem(this.storage_key(MockHost.storage_key_param(params)));
        if (stored === null) {
            return null;
        }
        const value: unknown = JSON.parse(stored);
        return { value: Wire.is_json(value) ? value : null };
    }

    private storage_set(params: Record<string, unknown>): JsonValue {
        const key = MockHost.storage_key_param(params);
        const value = params["value"];
        if (value === undefined || !Wire.is_json(value)) {
            throw new Error("invalid: value must be JSON");
        }
        const text = JSON.stringify(value);
        let total = text.length;
        for (const other of this.storage_keys()) {
            if (other !== key) {
                total += localStorage.getItem(this.storage_key(other))?.length ?? 0;
            }
        }
        if (total > MockHost.STORAGE_MAX_BYTES) {
            throw new Error("failed: storage is full (5 MB)");
        }
        localStorage.setItem(this.storage_key(key), text);
        return {};
    }

    private storage_delete(params: Record<string, unknown>): JsonValue {
        localStorage.removeItem(this.storage_key(MockHost.storage_key_param(params)));
        return {};
    }

    private storage_keys(): string[] {
        const prefix = this.storage_key("");
        return MockHost.local_keys().filter((key: string) => key.startsWith(prefix)).map(
            (key: string) => key.slice(prefix.length),
        );
    }

    private files_read(params: Record<string, unknown>): JsonValue {
        const path = MockHost.path_param(params, false);
        const text = localStorage.getItem(this.files_key(path));
        if (text === null) {
            throw new Error(`failed: no file at ${path}`);
        }
        return { text };
    }

    private files_write(params: Record<string, unknown>): JsonValue {
        const path = MockHost.path_param(params, false);
        if (this.list_paths_under(path).length > 0) {
            throw new Error(`failed: ${path} is a folder`);
        }
        localStorage.setItem(this.files_key(path), MockHost.string_param(params, "text"));
        return {};
    }

    private files_list(params: Record<string, unknown>): JsonValue {
        const path = MockHost.path_param(params, true);
        if (path !== "" && localStorage.getItem(this.files_key(path)) !== null) {
            throw new Error(`invalid: ${path} is a file`);
        }
        const list_paths = this.list_paths_under(path);
        if (path !== "" && list_paths.length === 0) {
            throw new Error(`failed: no folder at ${path}`);
        }
        const prefix = path === "" ? "" : `${path}/`;
        const map_entries = new Map<string, JsonObject>();
        for (const file_path of list_paths) {
            const rest = file_path.slice(prefix.length);
            const slash = rest.indexOf("/");
            if (slash >= 0) {
                const name = rest.slice(0, slash);
                map_entries.set(name, {
                    name,
                    isDirectory: true,
                    size: 0,
                });
            } else {
                const text = localStorage.getItem(this.files_key(file_path)) ?? "";
                map_entries.set(rest, {
                    name: rest,
                    isDirectory: false,
                    size: new TextEncoder().encode(text).length,
                });
            }
        }
        const list_entries = [...map_entries.values()];
        list_entries.sort((a, b) => String(a["name"]).localeCompare(String(b["name"])));
        return { entries: list_entries };
    }

    private files_delete(params: Record<string, unknown>): JsonValue {
        const path = MockHost.path_param(params, false);
        const list_paths = localStorage.getItem(this.files_key(path)) === null
            ? this.list_paths_under(path)
            : [path];
        if (list_paths.length === 0) {
            throw new Error(`failed: nothing at ${path}`);
        }
        for (const file_path of list_paths) {
            localStorage.removeItem(this.files_key(file_path));
        }
        return {};
    }

    private list_paths_under(path: string): string[] {
        const prefix = this.files_key(path === "" ? "" : `${path}/`);
        const root = this.files_key("");
        return MockHost.local_keys().filter((key: string) => key.startsWith(prefix)).map(
            (key: string) => key.slice(root.length),
        );
    }

    private raven_ask(params: Record<string, unknown>): JsonValue {
        const prompt = MockHost.string_param(params, "prompt");
        if (prompt.trim() === "") {
            throw new Error("invalid: the prompt is empty");
        }
        let conversation_id: string;
        if (params["conversationId"] === undefined || params["conversationId"] === null) {
            this.conversation_count += 1;
            conversation_id = `mock-conversation-${this.conversation_count}`;
        } else {
            conversation_id = MockHost.string_param(params, "conversationId");
            this.conversation(params);
        }
        const previous = this.map_conversations.get(conversation_id)?.answer;
        this.map_conversations.set(conversation_id, {
            is_running: true,
            answer: previous,
        });
        this.schedule(() => this.stream_answer(conversation_id, MockSamples.answer(prompt), 1), this.raven_delay_ms);
        this.emit_turn(conversation_id);
        return { conversationId: conversation_id };
    }

    private stream_answer(conversation_id: string, answer: string, chunk_index: number): void {
        const list_words = answer.split(/(?<=\s)/);
        const word_count = Math.ceil(list_words.length * chunk_index / MockHost.RAVEN_CHUNK_COUNT);
        const is_last = chunk_index >= MockHost.RAVEN_CHUNK_COUNT;
        this.map_conversations.set(conversation_id, {
            is_running: !is_last,
            answer: is_last ? answer : list_words.slice(0, word_count).join(""),
        });
        this.emit_turn(conversation_id);
        if (!is_last) {
            this.schedule(
                () => this.stream_answer(conversation_id, answer, chunk_index + 1),
                MockHost.RAVEN_CHUNK_INTERVAL_MS,
            );
        }
    }

    private emit_turn(conversation_id: string): void {
        const state = this.map_conversations.get(conversation_id);
        if (state !== undefined) {
            this.emit("raven.turn", {
                conversationId: conversation_id,
                isRunning: state.is_running,
                answer: state.answer ?? null,
            });
        }
    }

    private raven_answer(params: Record<string, unknown>): JsonValue {
        const state = this.conversation(params);
        return {
            isRunning: state.is_running,
            answer: state.answer ?? null,
        };
    }

    private conversation(params: Record<string, unknown>): RavenAnswer {
        const conversation_id = MockHost.string_param(params, "conversationId");
        const state = this.map_conversations.get(conversation_id);
        if (state === undefined) {
            throw new Error(`invalid: ${conversation_id} is not a conversation this plugin started`);
        }
        return state;
    }

    private async net_fetch(params: Record<string, unknown>): Promise<JsonValue> {
        const url = MockHost.url_of(params);
        const map_headers: Record<string, string> = {};
        if (Wire.is_record(params["headers"])) {
            for (const [name, value] of Object.entries(params["headers"])) {
                if (typeof value === "string") {
                    map_headers[name] = value;
                }
            }
        }
        const init: RequestInit = {
            method: typeof params["method"] === "string" ? params["method"] : "GET",
            headers: map_headers,
        };
        if (typeof params["body"] === "string") {
            init.body = params["body"];
        }
        let response: Response;
        try {
            response = await fetch(url, init);
        } catch (err: unknown) {
            throw new Error(`failed: ${err instanceof Error ? err.message : String(err)}`, { cause: err });
        }
        const map_reply_headers: JsonObject = {};
        response.headers.forEach((value: string, name: string) => {
            map_reply_headers[name] = value;
        });
        return {
            status: response.status,
            headers: map_reply_headers,
            body: await response.text(),
        };
    }

    private schedule(action: () => void, delay_ms: number): void {
        const timer = setTimeout(() => {
            this.set_timers.delete(timer);
            action();
        }, delay_ms);
        this.set_timers.add(timer);
    }

    private static granted_permissions(options: MockHostOptions): Set<string> | undefined {
        if (options.list_permissions !== undefined) {
            return new Set([...MockHost.LIST_DEFAULT_PERMISSIONS, ...options.list_permissions]);
        }
        const manifest = options.manifest;
        if (!Wire.is_record(manifest)) {
            return undefined;
        }
        const permissions = manifest["permissions"];
        const list_permissions = Array.isArray(permissions)
            ? permissions.filter((permission: unknown) => typeof permission === "string")
            : [];
        return new Set([...MockHost.LIST_DEFAULT_PERMISSIONS, ...list_permissions]);
    }

    private static stored_is_dark(): boolean | undefined {
        const stored = localStorage.getItem(MockHost.THEME_KEY);
        return stored === null ? undefined : stored === "dark";
    }

    private static prefers_dark(): boolean {
        return typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;
    }

    private static local_keys(): string[] {
        const list_keys: string[] = [];
        for (let index = 0; index < localStorage.length; index += 1) {
            const key = localStorage.key(index);
            if (key !== null) {
                list_keys.push(key);
            }
        }
        return list_keys;
    }

    private static string_param(params: Record<string, unknown>, name: string): string {
        const value = params[name];
        if (typeof value !== "string") {
            throw new Error(`invalid: ${name} must be a string`);
        }
        return value;
    }

    private static storage_key_param(params: Record<string, unknown>): string {
        const key = MockHost.string_param(params, "key");
        if (key.length > StorageApi.KEY_MAX_LENGTH) {
            throw new Error(`invalid: keys are at most ${StorageApi.KEY_MAX_LENGTH} characters`);
        }
        return key;
    }

    private static path_param(params: Record<string, unknown>, may_be_root: boolean): string {
        const path = MockHost.string_param(params, "path");
        if (path.startsWith("/") || path.startsWith("~") || path.includes("\\")) {
            throw new Error(`invalid: ${path} is not a relative path`);
        }
        const list_parts = path.split("/").filter((part: string) => part !== "" && part !== ".");
        if (list_parts.includes("..")) {
            throw new Error(`invalid: ${path} leaves the data folder`);
        }
        if (!may_be_root && list_parts.length === 0) {
            throw new Error("invalid: the path is empty");
        }
        return list_parts.join("/");
    }

    private static url_of(params: Record<string, unknown>): URL {
        const text = MockHost.string_param(params, "url");
        let url: URL;
        try {
            url = new URL(text);
        } catch (err: unknown) {
            throw new Error(`invalid: ${text} is not a URL`, { cause: err });
        }
        if (url.protocol !== "https:") {
            throw new Error(`invalid: ${text} is not https`);
        }
        return url;
    }
}
