import { Bridge } from "./bridge.js";
import type { BindingOptions, BrowserCookie, BrowserPage, BrowserStatus, JsonObject, JsonValue } from "./types.js";
import { Wire } from "./wire.js";

/**
 * A Chrome of the plugin's own, apart from the user's: Google Chrome started
 * again as a separate instance with a profile folder RollRook keeps for the
 * plugin, a stand-in camera showing a picture the plugin gives, a silent
 * microphone and no sound. RollRook drives it; the plugin opens pages,
 * evaluates script in them, injects scripts and bindings, clicks and types
 * into them, and reads and deletes its cookies by name. Several can run at
 * once, each named by a profile (`default` when left out). Needs the
 * `browser` permission. Changes arrive as `browser.state`, `browser.page`,
 * `browser.console` and `browser.binding`.
 */
export class BrowserApi {
    /**
     * @param profile - the browser's profile
     * @returns whether Chrome is installed, and whether the browser runs and is hidden
     */
    async status(profile?: string): Promise<BrowserStatus> {
        return Wire.browser_status(await Bridge.call("browser.status", BrowserApi.profile_params(profile)));
    }

    /**
     * Start the browser, unless it runs already. Started hidden, none of its
     * windows shows or takes focus until it is brought forward; its pages
     * keep their timers, media and WebRTC running, but may be reported
     * hidden and not painted.
     *
     * @param options - its profile, the camera's picture (a PNG's path in the data folder), and whether it starts hidden
     */
    async launch(options: { profile?: string; camera?: string; is_hidden?: boolean } = {}): Promise<void> {
        const params = BrowserApi.profile_params(options.profile);
        if (options.camera !== undefined) {
            params["camera"] = options.camera;
        }
        if (options.is_hidden === true) {
            params["isHidden"] = true;
        }
        await Bridge.call("browser.launch", params);
    }

    /**
     * Hide the browser until it is brought forward again, by the plugin or
     * the user.
     *
     * @param profile - the browser's profile
     * @throws FailedError while it does not run
     */
    async hide(profile?: string): Promise<void> {
        await Bridge.call("browser.hide", BrowserApi.profile_params(profile));
    }

    /**
     * Change the camera's picture, which pages get from the next time they
     * start the camera.
     *
     * @param camera - a PNG's path in the data folder, drawn the right way round
     * @param profile - the browser's profile
     */
    async set_camera(camera: string, profile?: string): Promise<void> {
        await Bridge.call("browser.setCamera", {
            ...BrowserApi.profile_params(profile),
            camera,
        });
    }

    /**
     * Quit the browser, waiting until it has.
     *
     * @param profile - the browser's profile
     */
    async stop(profile?: string): Promise<void> {
        await Bridge.call("browser.stop", BrowserApi.profile_params(profile));
    }

    /**
     * @param profile - the browser's profile
     * @returns its open pages
     */
    async pages(profile?: string): Promise<BrowserPage[]> {
        const record = Wire.record(await Bridge.call("browser.pages", BrowserApi.profile_params(profile)), "browser.pages reply");
        return Wire.array(record, "pages", "browser.pages reply").map((page: unknown) => Wire.browser_page(page));
    }

    /**
     * Open a page in a new window of the browser.
     *
     * @param url - an http, https or `about:blank` address
     * @param options - the profile, and whether the window stays behind the user's
     * @returns the page's id
     */
    async open(url: string, options: { profile?: string; is_background?: boolean } = {}): Promise<string> {
        const record = Wire.record(await Bridge.call("browser.open", {
            ...BrowserApi.profile_params(options.profile),
            url,
            isBackground: options.is_background === true,
        }), "browser.open reply");
        return Wire.string(record, "pageId", "browser.open reply");
    }

    /**
     * @param page_id - the page
     * @param url - the address to load
     */
    async navigate(page_id: string, url: string): Promise<void> {
        await Bridge.call("browser.navigate", {
            pageId: page_id,
            url,
        });
    }

    /**
     * @param page_id - the page to close
     */
    async close(page_id: string): Promise<void> {
        await Bridge.call("browser.close", { pageId: page_id });
    }

    /**
     * Bring a page's window in front, with the browser.
     *
     * @param page_id - the page
     */
    async focus(page_id: string): Promise<void> {
        await Bridge.call("browser.focus", { pageId: page_id });
    }

    /**
     * Bring the browser's windows in front of the user's, unhiding it.
     *
     * @param profile - the browser's profile
     */
    async bring_forward(profile?: string): Promise<void> {
        await Bridge.call("browser.bringForward", BrowserApi.profile_params(profile));
    }

    /**
     * Evaluate an expression in a page, awaiting a promise.
     *
     * @param page_id - the page
     * @param expression - the JavaScript
     * @param options - how long to wait, in seconds (10, at most 120)
     * @returns its value as JSON, null for what is not
     * @throws FailedError with the page's exception
     */
    async evaluate(page_id: string, expression: string, options: { timeout?: number } = {}): Promise<JsonValue> {
        const params: JsonObject = {
            pageId: page_id,
            expression,
        };
        if (options.timeout !== undefined) {
            params["timeout"] = options.timeout;
        }
        const record = Wire.record(await Bridge.call("browser.evaluate", params), "browser.evaluate reply");
        const value = record["value"];
        return value !== undefined && Wire.is_json(value) ? value : null;
    }

    /**
     * Run a script before the page's own in every document it loads from now
     * on, in every frame of it.
     *
     * @param page_id - the page
     * @param source - the script
     * @returns the script's id
     */
    async add_script(page_id: string, source: string): Promise<string> {
        const record = Wire.record(await Bridge.call("browser.addScript", {
            pageId: page_id,
            source,
        }), "browser.addScript reply");
        return Wire.string(record, "scriptId", "browser.addScript reply");
    }

    /**
     * Define a function on the page's `window`, in every frame of
     * it from the next document on, which the page calls with a JSON object
     * that has a `type`. RollRook keeps the calls in files, sends them on as
     * `browser.binding` events, or both, as the options say.
     *
     * @param page_id - the page
     * @param name - the function's name: letters, digits and underscores, not starting with a digit
     * @param options - where the calls go
     */
    async add_binding(page_id: string, name: string, options: BindingOptions = {}): Promise<void> {
        await Bridge.call("browser.addBinding", {
            pageId: page_id,
            name,
            ...Wire.binding_options_to_wire(options),
        });
    }

    /**
     * Click in a page, sent to that page alone, never to the Mac's pointer.
     *
     * @param page_id - the page
     * @param x - CSS pixels from the viewport's left
     * @param y - CSS pixels from the viewport's top
     */
    async click(page_id: string, x: number, y: number): Promise<void> {
        await Bridge.call("browser.click", {
            pageId: page_id,
            x,
            y,
        });
    }

    /**
     * Type into the page's focused field.
     *
     * @param page_id - the page
     * @param text - the text
     */
    async insert_text(page_id: string, text: string): Promise<void> {
        await Bridge.call("browser.insertText", {
            pageId: page_id,
            text,
        });
    }

    /**
     * Save a JPEG of the page in the data folder.
     *
     * @param page_id - the page
     * @param path - where, in the data folder
     * @param options - the JPEG's quality, 1 to 100 (60)
     */
    async screenshot(page_id: string, path: string, options: { quality?: number } = {}): Promise<void> {
        const params: JsonObject = {
            pageId: page_id,
            path,
        };
        if (options.quality !== undefined) {
            params["quality"] = options.quality;
        }
        await Bridge.call("browser.screenshot", params);
    }

    /**
     * The browser's cookies by name and domain, never their values: from the
     * running browser, or from its profile while it does not run.
     *
     * @param options - the profile, and only these domains and their subdomains
     * @returns the cookies
     */
    async cookies(options: { profile?: string; list_domains?: string[] } = {}): Promise<BrowserCookie[]> {
        const params = BrowserApi.profile_params(options.profile);
        if (options.list_domains !== undefined) {
            params["domains"] = [...options.list_domains];
        }
        const record = Wire.record(await Bridge.call("browser.cookies", params), "browser.cookies reply");
        return Wire.array(record, "cookies", "browser.cookies reply").map((cookie: unknown) => Wire.browser_cookie(cookie));
    }

    /**
     * Delete cookies of the running browser, each by its name and exact domain.
     *
     * @param list_cookies - the cookies
     * @param profile - the browser's profile
     */
    async delete_cookies(list_cookies: readonly { name: string; domain: string }[], profile?: string): Promise<void> {
        await Bridge.call("browser.deleteCookies", {
            ...BrowserApi.profile_params(profile),
            cookies: list_cookies.map((cookie: { name: string; domain: string }) => ({
                name: cookie.name,
                domain: cookie.domain,
            })),
        });
    }

    /**
     * Delete every cookie of some domains and their subdomains from the running browser.
     *
     * @param list_domains - the domains
     * @param profile - the browser's profile
     * @returns how many were deleted
     */
    async clear_cookies(list_domains: readonly string[], profile?: string): Promise<number> {
        const record = Wire.record(await Bridge.call("browser.clearCookies", {
            ...BrowserApi.profile_params(profile),
            domains: [...list_domains],
        }), "browser.clearCookies reply");
        return Wire.number(record, "count", "browser.clearCookies reply");
    }

    private static profile_params(profile: string | undefined): JsonObject {
        return profile === undefined ? {} : { profile };
    }
}
