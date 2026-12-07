import type { JsonObject, JsonValue } from "../types.js";
import { Wire } from "../wire.js";

/** A page the mock browser keeps. */
export interface MockBrowserPage {
    page_id: string;
    profile: string;
    url: string;
}

/**
 * The mock host's stand-in for the plugin's browser: no Chrome starts. It
 * reports Chrome as installed, flips to running on `browser.launch` (with a
 * `browser.state` event), hidden when asked or on `browser.hide` and shown on
 * `browser.bringForward`, keeps the pages `browser.open` makes (with
 * `browser.page` events), answers `browser.evaluate` with null, and holds a
 * fixed list of cookies that `delete_cookies` and `clear_cookies` remove from.
 */
export class MockBrowser {
    /** The profile when a call names none. */
    static readonly DEFAULT_PROFILE = "default";

    /** A profile's name: lowercase letters, digits and dashes, at most 40. */
    static readonly PROFILE_PATTERN = /^[a-z0-9-]{1,40}$/;

    /** A binding's name. */
    static readonly BINDING_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

    /** The cookies each profile starts with, in wire form. */
    static readonly LIST_SAMPLE_COOKIES: readonly JsonObject[] = [
        { name: "SID", domain: ".google.com", isSession: false },
        { name: "__Secure-1PSID", domain: ".google.com", isSession: false },
        { name: "NID", domain: ".google.com", isSession: false },
        { name: "_zm_ssid", domain: ".zoom.us", isSession: true },
        { name: "zm_aid", domain: ".zoom.us", isSession: false },
    ];

    private readonly set_running = new Set<string>();
    private readonly set_hidden = new Set<string>();
    private readonly map_pages = new Map<string, MockBrowserPage>();
    private readonly map_cookies = new Map<string, JsonObject[]>();
    private next_page = 1;
    private next_script = 1;

    /**
     * @param emit - delivers an event to the page, as RollRook does
     */
    constructor(private readonly emit: (name: string, payload: JsonValue) => void) {}

    /**
     * Answer one `browser.*` call.
     *
     * @param method - the method
     * @param params - its parameters
     * @returns the result, in wire form
     */
    handle(method: string, params: Record<string, unknown>): JsonValue {
        switch (method) {
            case "browser.status": {
                const profile = MockBrowser.profile_of(params);
                return {
                    isInstalled: true,
                    isRunning: this.set_running.has(profile),
                    isHidden: this.set_hidden.has(profile),
                };
            }
            case "browser.launch":
                return this.launch(params);
            case "browser.setCamera":
                MockBrowser.string_param(params, "camera");
                return {};
            case "browser.stop":
                return this.stop(params);
            case "browser.pages":
                return this.pages(params);
            case "browser.open":
                return this.open(params);
            case "browser.navigate":
                return this.navigate(params);
            case "browser.close":
                return this.close(params);
            case "browser.focus":
                this.page_of(params);
                return {};
            case "browser.bringForward":
                this.show(this.running_profile(params));
                return {};
            case "browser.hide":
                return this.hide(params);
            case "browser.evaluate":
                this.page_of(params);
                MockBrowser.string_param(params, "expression");
                return { value: null };
            case "browser.addScript":
                this.page_of(params);
                MockBrowser.string_param(params, "source");
                return { scriptId: `script-${this.next_script++}` };
            case "browser.addBinding":
                this.page_of(params);
                if (!MockBrowser.BINDING_PATTERN.test(MockBrowser.string_param(params, "name"))) {
                    throw new Error("invalid: a binding's name is letters, digits and underscores, not starting with a digit");
                }
                return {};
            case "browser.click":
                this.page_of(params);
                MockBrowser.number_param(params, "x");
                MockBrowser.number_param(params, "y");
                return {};
            case "browser.insertText":
                this.page_of(params);
                MockBrowser.string_param(params, "text");
                return {};
            case "browser.screenshot":
                this.page_of(params);
                MockBrowser.string_param(params, "path");
                return {};
            case "browser.cookies":
                return this.cookies(params);
            case "browser.deleteCookies":
                return this.delete_cookies(params);
            case "browser.clearCookies":
                return this.clear_cookies(params);
            default:
                throw new Error(`unknown: no method ${method}`);
        }
    }

    private launch(params: Record<string, unknown>): JsonValue {
        const profile = MockBrowser.profile_of(params);
        if (params["camera"] !== undefined) {
            MockBrowser.string_param(params, "camera");
        }
        if (!this.set_running.has(profile)) {
            this.set_running.add(profile);
            if (params["isHidden"] === true) {
                this.set_hidden.add(profile);
            }
            this.emit("browser.state", { profile, isRunning: true, isHidden: this.set_hidden.has(profile) });
        }
        return {};
    }

    private hide(params: Record<string, unknown>): JsonValue {
        const profile = this.running_profile(params);
        if (!this.set_hidden.has(profile)) {
            this.set_hidden.add(profile);
            this.emit("browser.state", { profile, isRunning: true, isHidden: true });
        }
        return {};
    }

    private show(profile: string): void {
        if (this.set_hidden.delete(profile)) {
            this.emit("browser.state", { profile, isRunning: true, isHidden: false });
        }
    }

    private stop(params: Record<string, unknown>): JsonValue {
        const profile = MockBrowser.profile_of(params);
        for (const page of [...this.map_pages.values()]) {
            if (page.profile === profile) {
                this.remove_page(page);
            }
        }
        this.set_hidden.delete(profile);
        if (this.set_running.delete(profile)) {
            this.emit("browser.state", { profile, isRunning: false, isHidden: false });
        }
        return {};
    }

    private pages(params: Record<string, unknown>): JsonValue {
        const profile = MockBrowser.profile_of(params);
        const list_pages: JsonValue[] = [...this.map_pages.values()]
            .filter((page: MockBrowserPage) => page.profile === profile)
            .map((page: MockBrowserPage) => ({ pageId: page.page_id, url: page.url, title: MockBrowser.title_of(page.url) }));
        return { pages: list_pages };
    }

    private open(params: Record<string, unknown>): JsonValue {
        const profile = this.running_profile(params);
        const url = MockBrowser.url_param(params);
        const page: MockBrowserPage = { page_id: `page-${this.next_page++}`, profile, url };
        this.map_pages.set(page.page_id, page);
        this.emit("browser.page", MockBrowser.page_event(page, "opened"));
        return { pageId: page.page_id };
    }

    private navigate(params: Record<string, unknown>): JsonValue {
        const page = this.page_of(params);
        page.url = MockBrowser.url_param(params);
        this.emit("browser.page", MockBrowser.page_event(page, "changed"));
        return {};
    }

    private close(params: Record<string, unknown>): JsonValue {
        this.remove_page(this.page_of(params));
        return {};
    }

    private remove_page(page: MockBrowserPage): void {
        this.map_pages.delete(page.page_id);
        this.emit("browser.page", MockBrowser.page_event(page, "closed"));
    }

    private cookies(params: Record<string, unknown>): JsonValue {
        const list_cookies = this.cookie_jar(MockBrowser.profile_of(params));
        const domains = params["domains"];
        const list_domains = Array.isArray(domains) ? domains.filter((domain: unknown) => typeof domain === "string") : undefined;
        const list_matching = list_domains === undefined
            ? list_cookies
            : list_cookies.filter((cookie: JsonObject) => MockBrowser.is_in_domains(String(cookie["domain"]), list_domains));
        return { cookies: list_matching };
    }

    private delete_cookies(params: Record<string, unknown>): JsonValue {
        const profile = this.running_profile(params);
        const cookies = params["cookies"];
        if (!Array.isArray(cookies)) {
            throw new Error("invalid: cookies must be an array of { name, domain }");
        }
        const list_cookies = this.cookie_jar(profile);
        for (const cookie of cookies) {
            if (!Wire.is_record(cookie)) {
                throw new Error("invalid: cookies must be an array of { name, domain }");
            }
            const index = list_cookies.findIndex(
                (kept: JsonObject) => kept["name"] === cookie["name"] && kept["domain"] === cookie["domain"],
            );
            if (index >= 0) {
                list_cookies.splice(index, 1);
            }
        }
        return {};
    }

    private clear_cookies(params: Record<string, unknown>): JsonValue {
        const profile = this.running_profile(params);
        const domains = params["domains"];
        if (!Array.isArray(domains)) {
            throw new Error("invalid: domains must be an array of strings");
        }
        const list_domains = domains.filter((domain: unknown) => typeof domain === "string");
        const list_cookies = this.cookie_jar(profile);
        const list_kept = list_cookies.filter((cookie: JsonObject) => !MockBrowser.is_in_domains(String(cookie["domain"]), list_domains));
        this.map_cookies.set(profile, list_kept);
        return { count: list_cookies.length - list_kept.length };
    }

    private cookie_jar(profile: string): JsonObject[] {
        let list_cookies = this.map_cookies.get(profile);
        if (list_cookies === undefined) {
            list_cookies = MockBrowser.LIST_SAMPLE_COOKIES.map((cookie: JsonObject) => ({ ...cookie }));
            this.map_cookies.set(profile, list_cookies);
        }
        return list_cookies;
    }

    private running_profile(params: Record<string, unknown>): string {
        const profile = MockBrowser.profile_of(params);
        if (!this.set_running.has(profile)) {
            throw new Error(`failed: the browser ${profile} is not running`);
        }
        return profile;
    }

    private page_of(params: Record<string, unknown>): MockBrowserPage {
        const page_id = MockBrowser.string_param(params, "pageId");
        const page = this.map_pages.get(page_id);
        if (page === undefined) {
            throw new Error(`invalid: no page ${page_id}`);
        }
        return page;
    }

    private static page_event(page: MockBrowserPage, kind: string): JsonObject {
        return {
            profile: page.profile,
            pageId: page.page_id,
            kind,
            url: page.url,
            title: MockBrowser.title_of(page.url),
        };
    }

    private static title_of(url: string): string {
        try {
            return new URL(url).hostname;
        } catch {
            return url;
        }
    }

    private static is_in_domains(domain: string, list_domains: readonly string[]): boolean {
        const bare = domain.replace(/^\./, "");
        return list_domains.some((wanted: string) => {
            const bare_wanted = wanted.replace(/^\./, "");
            return bare === bare_wanted || bare.endsWith(`.${bare_wanted}`);
        });
    }

    private static profile_of(params: Record<string, unknown>): string {
        const profile = params["profile"] ?? MockBrowser.DEFAULT_PROFILE;
        if (typeof profile !== "string" || !MockBrowser.PROFILE_PATTERN.test(profile)) {
            throw new Error("invalid: a profile is lowercase letters, digits and dashes, at most 40");
        }
        return profile;
    }

    private static url_param(params: Record<string, unknown>): string {
        const url = MockBrowser.string_param(params, "url");
        if (url !== "about:blank" && !url.startsWith("https://") && !url.startsWith("http://")) {
            throw new Error("invalid: url is http, https or about:blank");
        }
        return url;
    }

    private static string_param(params: Record<string, unknown>, name: string): string {
        const value = params[name];
        if (typeof value !== "string") {
            throw new Error(`invalid: ${name} must be a string`);
        }
        return value;
    }

    private static number_param(params: Record<string, unknown>, name: string): number {
        const value = params[name];
        if (typeof value !== "number" || !Number.isFinite(value)) {
            throw new Error(`invalid: ${name} must be a number`);
        }
        return value;
    }
}
