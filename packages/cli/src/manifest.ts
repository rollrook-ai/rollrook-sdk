import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, isAbsolute, join } from "node:path";

/** Where a view shows in RollRook's stage; a `background` view is a hidden page kept loaded while the plugin is on. */
export type ViewSlot = "dock" | "sidebar" | "footbar" | "popover" | "settings" | "background";

/** One view of a plugin: a page in one place of the stage. */
export interface PluginView {
    id: string;
    slot: ViewSlot;
    /** The page, relative to the plugin's root. */
    entry: string;
    /** A dock or sidebar view's title. */
    title: string | undefined;
    /** A dock or sidebar view's icon, relative to the plugin's root. */
    icon: string | undefined;
    /** A footbar view's width in points, or `fill`; a popover's width. */
    width: number | "fill" | undefined;
    /** A popover's height in points, or a settings view's (320 when not given). */
    height: number | undefined;
    /** Which end of the footbar the view sits at. */
    align: "leading" | "trailing" | undefined;
    /** Where the view sits among the footbar's items, lower first. */
    order: number | undefined;
}

/** The kinds of value a setting holds. */
export type SettingType = "string" | "number" | "boolean" | "enum" | "json";

/** One choice of an `enum` setting. */
export interface SettingOption {
    value: string;
    title: string;
}

/** A setting the manifest declares. */
export interface PluginSetting {
    key: string;
    type: SettingType;
    title: string;
    /** The value before the user sets one, or undefined for the type's own. */
    default_value: unknown;
    list_options: SettingOption[];
    min: number | undefined;
    max: number | undefined;
    step: number | undefined;
}

/** A tool the plugin offers RollRook's assistant, answered in its background view. */
export interface AssistantTool {
    /** snake_case, unique in the plugin. */
    name: string;
    /** What the tool does and when to use it, for the assistant. */
    description: string;
    /** The JSON Schema of its input; `{ type: "object" }` when the manifest gives none. */
    input: Record<string, unknown>;
    /** Whether the user approves each call, after a preview, before it runs. */
    is_confirmed: boolean;
}

/** What a plugin adds to RollRook beyond its views: `contributes` in the manifest. */
export interface PluginContributions {
    /** The plugin's items in RollRook's calendar, under this title; undefined when it shows none. */
    calendar_title: string | undefined;
    /** The tool, one of `list_tools`, that reads an item the user `@` mentions, by `{ id }`; undefined when the plugin offers none. */
    mention_tool: string | undefined;
    /** The title of the counts the plugin shows beside window groups in the sidebar; undefined when it shows none. */
    group_stats_title: string | undefined;
    /** The title of the ticker the plugin shows in window groups' tab bars; undefined when it shows none. */
    group_ticker_title: string | undefined;
    list_tools: AssistantTool[];
    /** A Markdown file inside the plugin teaching the assistant to use the tools. */
    skill: string | undefined;
}

/** A plugin's `rollrook-plugin.json`, with the SDK's names. */
export interface PluginManifest {
    id: string;
    name: string;
    version: string;
    description: string | undefined;
    publisher: string | undefined;
    /** The older form's page; `list_views` holds it as the `main` dock view. */
    main: string | undefined;
    icon: string | undefined;
    /** The views, the older form's `main` included. */
    list_views: PluginView[];
    list_settings: PluginSetting[];
    list_permissions: string[];
    contributes: PluginContributions;
    min_rollrook: string | undefined;
    repository: string | undefined;
}

/** One thing wrong with a manifest. */
export interface ManifestProblem {
    /** The manifest field at fault, or `manifest` for the file as a whole. */
    field: string;
    message: string;
    /** Errors refuse the install; warnings do not. */
    severity: "error" | "warning";
}

/** The outcome of checking a manifest. */
export interface ManifestReport {
    /** The manifest, when it has no errors. */
    manifest: PluginManifest | undefined;
    list_problems: ManifestProblem[];
}

/** Options for checking a manifest. */
export interface ManifestCheckOptions {
    /** The folder the manifest sits in; when given, `main` and `icon` must exist there. */
    folder?: string;
}

/** Checks `rollrook-plugin.json` against the rules RollRook installs by. */
export class ManifestValidator {
    /** The manifest's file name, at the plugin's root. */
    static readonly MANIFEST_FILE = "rollrook-plugin.json";

    /** Two or more dot-separated parts of lowercase letters, digits and dashes. */
    static readonly ID_PATTERN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;

    /** Semantic versioning 2.0.0. */
    static readonly SEMVER_PATTERN =
        /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

    /** A host name for `net:<host>`, optionally with a leading `*.` for its subdomains. */
    static readonly HOST_PATTERN = /^(\*\.)?([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)*[a-z0-9]([a-z0-9-]*[a-z0-9])?$/;

    /** The permissions a plugin may ask for, besides `net:<host>`. */
    static readonly LIST_KNOWN_PERMISSIONS = [
        "raven",
        "agents.read",
        "audio",
        "video",
        "people.read",
        "people.write",
        "calendar.read",
        "browser",
        "models:speech-to-text",
        "models:llm",
        "stage:focus",
        "stage:window-titles",
        "apps:list",
        "audio:activity",
        "groups.read",
        "camera",
    ];

    /** The kinds of local models a `models:<kind>` permission may name; RollRook refuses others. */
    static readonly LIST_MODEL_KINDS = ["speech-to-text", "llm"];

    /** The prefix of a local model kind's permission. */
    static readonly MODELS_PREFIX = "models:";

    /** What every plugin has without asking; listing them is refused as unknown. */
    static readonly LIST_DEFAULT_PERMISSIONS = ["context", "storage", "files", "settings", "ui", "system", "plugin"];

    /** A view's id: lowercase letters, digits and dashes. */
    static readonly VIEW_ID_PATTERN = /^[a-z0-9-]+$/;

    /** The slots a view may show in. */
    static readonly LIST_SLOTS: readonly ViewSlot[] = ["dock", "sidebar", "footbar", "popover", "settings", "background"];

    /** The fields each slot takes besides `id`, `slot` and `entry`. */
    static readonly map_slot_fields: Record<ViewSlot, string[]> = {
        dock: ["title", "icon"],
        sidebar: ["title", "icon"],
        footbar: ["width", "align", "order"],
        popover: ["width", "height"],
        settings: ["height"],
        background: [],
    };

    /** A tool's name: snake_case words of lowercase letters and digits joined by single underscores, a letter first. */
    static readonly TOOL_NAME_PATTERN = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;

    /** The longest a tool's name may be; RollRook prefixes it with the plugin's name for the assistant. */
    static readonly TOOL_NAME_MAX_LENGTH = 32;

    /** The most tools a plugin may give the assistant. */
    static readonly TOOL_LIMIT = 40;

    /** The longest the calendar layer's title may be. */
    static readonly CALENDAR_TITLE_MAX_LENGTH = 40;

    /** The longest the title of a plugin's group stats or group ticker may be. */
    static readonly GROUP_CONTRIBUTION_TITLE_MAX_LENGTH = 40;

    /** The permission that opens the publishing of group stats and tickers. */
    static readonly GROUPS_PERMISSION = "groups.read";

    /** The fields `contributes` takes. */
    static readonly LIST_CONTRIBUTION_FIELDS = ["calendar", "groupStats", "groupTicker", "mentions", "raven"];

    /** The fields a tool takes. */
    static readonly LIST_TOOL_FIELDS = ["name", "description", "input", "confirm"];

    /** The extension of the assistant's skill file. */
    static readonly SKILL_EXTENSION = ".md";

    /** The slots a plugin needs at least one view in: the others are opened from those. */
    static readonly LIST_STANDING_SLOTS: readonly ViewSlot[] = ["dock", "sidebar", "footbar"];

    /** A settings view's height when the manifest gives none, in points. */
    static readonly SETTINGS_DEFAULT_HEIGHT = 320;

    /** The widest a footbar view may be, in points. */
    static readonly FOOTBAR_MAX_WIDTH = 600;

    /** The largest a popover may be either way, in points. */
    static readonly POPOVER_MAX_SIZE = 800;

    /** The kinds of value a setting holds. */
    static readonly LIST_SETTING_TYPES: readonly SettingType[] = ["string", "number", "boolean", "enum", "json"];

    /** The longest a setting's key may be. */
    static readonly SETTING_KEY_MAX_LENGTH = 200;

    /** The id of the view the older form's `main` page becomes. */
    static readonly MAIN_VIEW_ID = "main";

    /** The prefix of a network permission. */
    static readonly NET_PREFIX = "net:";

    /** The permission to reach any site. */
    static readonly NET_ANY_PERMISSION = "net:*";

    /** The bytes of a PNG up to the end of its size in the IHDR chunk. */
    static readonly PNG_HEADER_LENGTH = 24;

    /** The icon formats RollRook shows. */
    static readonly LIST_ICON_EXTENSIONS = [".png", ".svg"];

    /** The fields the manifest defines. */
    static readonly LIST_FIELDS = [
        "id",
        "name",
        "version",
        "description",
        "publisher",
        "main",
        "icon",
        "views",
        "settings",
        "permissions",
        "contributes",
        "minRollRook",
        "repository",
    ];

    /**
     * Read and check the manifest in a folder.
     *
     * @param folder - the plugin's folder
     * @returns the manifest and its problems
     */
    static read(folder: string): ManifestReport {
        const path = join(folder, ManifestValidator.MANIFEST_FILE);
        if (!existsSync(path)) {
            return ManifestValidator.failed(`no ${ManifestValidator.MANIFEST_FILE} in ${folder}`);
        }
        let raw: unknown;
        try {
            raw = JSON.parse(readFileSync(path, "utf8"));
        } catch (err: unknown) {
            if (err instanceof SyntaxError) {
                return ManifestValidator.failed(`${ManifestValidator.MANIFEST_FILE} is not valid JSON: ${err.message}`);
            }
            throw err;
        }
        return ManifestValidator.check(raw, { folder });
    }

    /**
     * Check a parsed manifest.
     *
     * @param raw - the parsed JSON
     * @param options - the folder to look for `main` and `icon` in
     * @returns the manifest and its problems
     */
    static check(raw: unknown, options: ManifestCheckOptions = {}): ManifestReport {
        if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
            return ManifestValidator.failed("the manifest must be a JSON object");
        }
        return new ManifestValidator({ ...raw }, options.folder).run();
    }

    /**
     * Whether a permission is one RollRook knows.
     *
     * @param permission - the permission as written in the manifest
     * @returns true for `raven`, `agents.read`, `audio`, `video`, `people.read`, `people.write`, `calendar.read`, `browser`, `stage:focus`, `stage:window-titles`, `apps:list`, `audio:activity`, `groups.read`, `camera`, `models:<kind>` of a known kind, `net:*` and a well-formed `net:<host>` with a dot in its host
     */
    static is_known_permission(permission: string): boolean {
        if (
            ManifestValidator.LIST_KNOWN_PERMISSIONS.includes(permission)
            || permission === ManifestValidator.NET_ANY_PERMISSION
        ) {
            return true;
        }
        if (!permission.startsWith(ManifestValidator.NET_PREFIX)) {
            return false;
        }
        const host = permission.slice(ManifestValidator.NET_PREFIX.length);
        const bare_host = host.startsWith("*.") ? host.slice(2) : host;
        return ManifestValidator.HOST_PATTERN.test(host) && bare_host.includes(".");
    }

    private static failed(message: string): ManifestReport {
        return {
            manifest: undefined,
            list_problems: [{ field: "manifest", message, severity: "error" }],
        };
    }

    private readonly record: Record<string, unknown>;
    private readonly folder: string | undefined;
    private readonly list_problems: ManifestProblem[] = [];

    private constructor(record: Record<string, unknown>, folder: string | undefined) {
        this.record = record;
        this.folder = folder;
    }

    private run(): ManifestReport {
        const id = this.text_field("id", true);
        if (id !== undefined && !ManifestValidator.ID_PATTERN.test(id)) {
            this.error("id", "must be two or more dot-separated parts of lowercase letters, digits and dashes, the first the publisher's (e.g. octo.pomodoro)");
        }
        const name = this.text_field("name", true);
        const version = this.text_field("version", true);
        if (version !== undefined && !ManifestValidator.SEMVER_PATTERN.test(version)) {
            this.error("version", `${version} is not a semantic version (e.g. 1.2.0)`);
        }
        const description = this.text_field("description", false);
        const publisher = this.text_field("publisher", false);
        const id_publisher = id?.split(".")[0];
        if (publisher !== undefined && id_publisher !== undefined && id_publisher !== publisher) {
            this.warning("publisher", `the id's first part (${id_publisher}) should be the publisher (${publisher})`);
        }
        const has_views = this.record["views"] !== undefined;
        const main = this.text_field("main", !has_views);
        if (main !== undefined && has_views) {
            this.warning("main", "is ignored when views are given");
        } else if (main !== undefined) {
            this.check_path("main", main);
        }
        const icon = this.text_field("icon", false);
        if (icon !== undefined) {
            if (!ManifestValidator.LIST_ICON_EXTENSIONS.includes(extname(icon).toLowerCase())) {
                this.error("icon", "must be a PNG or an SVG");
            } else if (this.check_path("icon", icon)) {
                this.check_png_square(icon);
            }
        }
        const list_views = has_views ? this.check_views() : [];
        if (!has_views && main !== undefined && name !== undefined) {
            list_views.push({
                id: ManifestValidator.MAIN_VIEW_ID,
                slot: "dock",
                entry: main,
                title: name,
                icon: undefined,
                width: undefined,
                height: undefined,
                align: undefined,
                order: undefined,
            });
        }
        const list_settings = this.check_settings();
        const list_permissions = this.check_permissions();
        const contributes = this.check_contributes(list_views, list_permissions);
        const min_rollrook = this.text_field("minRollRook", false);
        if (min_rollrook !== undefined && !ManifestValidator.SEMVER_PATTERN.test(min_rollrook)) {
            this.error("minRollRook", `${min_rollrook} is not a semantic version`);
        }
        const repository = this.text_field("repository", false);
        if (repository !== undefined && !repository.startsWith("https://")) {
            this.warning("repository", "should be an https URL");
        }
        for (const key of Object.keys(this.record)) {
            if (!ManifestValidator.LIST_FIELDS.includes(key)) {
                this.warning(key, "is not a manifest field and is ignored");
            }
        }
        const has_error = this.list_problems.some((problem: ManifestProblem) => problem.severity === "error");
        if (
            has_error
            || id === undefined
            || name === undefined
            || version === undefined
            || list_views.length === 0
        ) {
            return { manifest: undefined, list_problems: this.list_problems };
        }
        return {
            manifest: {
                id,
                name,
                version,
                description,
                publisher,
                main,
                icon,
                list_views,
                list_settings,
                list_permissions,
                contributes,
                min_rollrook,
                repository,
            },
            list_problems: this.list_problems,
        };
    }

    private error(field: string, message: string): void {
        this.list_problems.push({ field, message, severity: "error" });
    }

    private warning(field: string, message: string): void {
        this.list_problems.push({ field, message, severity: "warning" });
    }

    private text_field(key: string, is_required: boolean): string | undefined {
        const value = this.record[key];
        if (value === undefined) {
            if (is_required) {
                this.error(key, "is required");
            }
            return undefined;
        }
        if (typeof value !== "string" || value.trim() === "") {
            this.error(key, "must be a non-empty string");
            return undefined;
        }
        return value;
    }

    private check_path(field: string, path: string): boolean {
        if (isAbsolute(path) || path.split(/[\\/]/).includes("..")) {
            this.error(field, "must be a path inside the plugin's folder");
            return false;
        }
        if (this.folder === undefined) {
            return true;
        }
        const full_path = join(this.folder, path);
        if (!existsSync(full_path) || !statSync(full_path).isFile()) {
            this.error(field, `${path} does not exist in ${this.folder}`);
            return false;
        }
        return true;
    }

    private check_png_square(icon: string): void {
        if (this.folder === undefined || extname(icon).toLowerCase() !== ".png") {
            return;
        }
        const data = readFileSync(join(this.folder, icon));
        if (data.length < ManifestValidator.PNG_HEADER_LENGTH || data.toString("ascii", 12, 16) !== "IHDR") {
            this.error("icon", "is not a PNG file");
            return;
        }
        const width = data.readUInt32BE(16);
        const height = data.readUInt32BE(20);
        if (width !== height) {
            this.error("icon", `must be square, not ${width}×${height}`);
        }
    }

    private check_views(): PluginView[] {
        const raw = this.record["views"];
        if (!Array.isArray(raw) || raw.length === 0) {
            this.error("views", "must be a non-empty array of views");
            return [];
        }
        const list_views: PluginView[] = [];
        const set_ids = new Set<string>();
        for (const [index, item] of raw.entries()) {
            const view = this.check_view(item, index);
            if (view === undefined) {
                continue;
            }
            if (set_ids.has(view.id)) {
                this.error(`views[${index}].id`, `two views are called ${view.id}`);
            }
            set_ids.add(view.id);
            list_views.push(view);
        }
        if (list_views.length > 0 && !list_views.some((view: PluginView) => ManifestValidator.LIST_STANDING_SLOTS.includes(view.slot))) {
            this.error("views", "needs a dock, sidebar or footbar view; popover and settings views are opened from those");
        }
        const list_settings_views = list_views.filter((view: PluginView) => view.slot === "settings");
        if (list_settings_views.length > 1) {
            this.error("views", "may have only one settings view");
        }
        const list_background_views = list_views.filter((view: PluginView) => view.slot === "background");
        if (list_background_views.length > 1) {
            this.error("views", "may have only one background view");
        }
        return list_views;
    }

    private check_view(item: unknown, index: number): PluginView | undefined {
        const field = `views[${index}]`;
        if (typeof item !== "object" || item === null || Array.isArray(item)) {
            this.error(field, "must be an object");
            return undefined;
        }
        const view: Record<string, unknown> = { ...item };
        const id = view["id"];
        if (typeof id !== "string" || !ManifestValidator.VIEW_ID_PATTERN.test(id)) {
            this.error(`${field}.id`, "must be lowercase letters, digits and dashes");
        }
        const slot = ManifestValidator.LIST_SLOTS.find((candidate: ViewSlot) => candidate === view["slot"]);
        if (slot === undefined) {
            this.error(`${field}.slot`, `must be one of ${ManifestValidator.LIST_SLOTS.join(", ")}`);
        }
        const entry = view["entry"];
        if (typeof entry !== "string" || entry === "") {
            this.error(`${field}.entry`, "must be the path of a page inside the plugin");
        } else {
            this.check_path(`${field}.entry`, entry);
        }
        if (typeof id !== "string" || slot === undefined || typeof entry !== "string") {
            return undefined;
        }
        const list_allowed = ["id", "slot", "entry", ...ManifestValidator.map_slot_fields[slot]];
        for (const key of Object.keys(view)) {
            if (!list_allowed.includes(key)) {
                this.warning(`${field}.${key}`, `is not a field of a ${slot} view and is ignored`);
            }
        }
        const title = view["title"];
        if (title !== undefined && (typeof title !== "string" || title.trim() === "")) {
            this.error(`${field}.title`, "must be a non-empty string");
        }
        const icon = view["icon"];
        if (icon !== undefined) {
            if (typeof icon !== "string" || !ManifestValidator.LIST_ICON_EXTENSIONS.includes(extname(icon).toLowerCase())) {
                this.error(`${field}.icon`, "must be a PNG or an SVG");
            } else if (this.check_path(`${field}.icon`, icon)) {
                this.check_png_square(icon);
            }
        }
        const width = view["width"];
        const height = view["height"];
        const align = view["align"];
        const order = view["order"];
        if (slot === "footbar") {
            if (width !== undefined && width !== "fill" && !ManifestValidator.is_size(width, ManifestValidator.FOOTBAR_MAX_WIDTH)) {
                this.error(`${field}.width`, `must be "fill" or a number of points from 1 to ${ManifestValidator.FOOTBAR_MAX_WIDTH}`);
            }
            if (align !== undefined && align !== "leading" && align !== "trailing") {
                this.error(`${field}.align`, "must be leading or trailing");
            }
            if (order !== undefined && (typeof order !== "number" || !Number.isFinite(order))) {
                this.error(`${field}.order`, "must be a number");
            }
        }
        if (slot === "popover") {
            if (!ManifestValidator.is_size(width, ManifestValidator.POPOVER_MAX_SIZE)) {
                this.error(`${field}.width`, `a popover needs a width from 1 to ${ManifestValidator.POPOVER_MAX_SIZE} points`);
            }
            if (!ManifestValidator.is_size(height, ManifestValidator.POPOVER_MAX_SIZE)) {
                this.error(`${field}.height`, `a popover needs a height from 1 to ${ManifestValidator.POPOVER_MAX_SIZE} points`);
            }
        }
        if (slot === "settings" && height !== undefined && !ManifestValidator.is_size(height, ManifestValidator.POPOVER_MAX_SIZE)) {
            this.error(`${field}.height`, `must be a number of points from 1 to ${ManifestValidator.POPOVER_MAX_SIZE}`);
        }
        return {
            id,
            slot,
            entry,
            title: typeof title === "string" ? title : undefined,
            icon: typeof icon === "string" ? icon : undefined,
            width: width === "fill" || typeof width === "number" ? width : undefined,
            height: typeof height === "number"
                ? height
                : slot === "settings" ? ManifestValidator.SETTINGS_DEFAULT_HEIGHT : undefined,
            align: align === "leading" || align === "trailing" ? align : undefined,
            order: typeof order === "number" ? order : undefined,
        };
    }

    private check_settings(): PluginSetting[] {
        const raw = this.record["settings"];
        if (raw === undefined) {
            return [];
        }
        if (!Array.isArray(raw)) {
            this.error("settings", "must be an array of settings");
            return [];
        }
        const list_settings: PluginSetting[] = [];
        const set_keys = new Set<string>();
        for (const [index, item] of raw.entries()) {
            const setting = this.check_setting(item, index);
            if (setting === undefined) {
                continue;
            }
            if (set_keys.has(setting.key)) {
                this.error(`settings[${index}].key`, `two settings are called ${setting.key}`);
            }
            set_keys.add(setting.key);
            list_settings.push(setting);
        }
        return list_settings;
    }

    private check_setting(item: unknown, index: number): PluginSetting | undefined {
        const field = `settings[${index}]`;
        if (typeof item !== "object" || item === null || Array.isArray(item)) {
            this.error(field, "must be an object");
            return undefined;
        }
        const setting: Record<string, unknown> = { ...item };
        const key = setting["key"];
        if (typeof key !== "string" || key === "" || key.length > ManifestValidator.SETTING_KEY_MAX_LENGTH) {
            this.error(`${field}.key`, `must be a string of 1 to ${ManifestValidator.SETTING_KEY_MAX_LENGTH} characters`);
        }
        const type = ManifestValidator.LIST_SETTING_TYPES.find((candidate: SettingType) => candidate === setting["type"]);
        if (type === undefined) {
            this.error(`${field}.type`, `must be one of ${ManifestValidator.LIST_SETTING_TYPES.join(", ")}`);
        }
        const title = setting["title"];
        if (typeof title !== "string" || title.trim() === "") {
            this.error(`${field}.title`, "must be a non-empty string");
        }
        if (typeof key !== "string" || type === undefined || typeof title !== "string") {
            return undefined;
        }
        const list_options = type === "enum" ? this.check_options(setting["options"], field) : [];
        if (type !== "enum" && setting["options"] !== undefined) {
            this.warning(`${field}.options`, "applies only to enum settings and is ignored");
        }
        const map_bounds: Record<string, number | undefined> = {};
        for (const bound of ["min", "max", "step"]) {
            const value = setting[bound];
            if (value === undefined) {
                continue;
            }
            if (type !== "number") {
                this.warning(`${field}.${bound}`, "applies only to number settings and is ignored");
            } else if (typeof value !== "number" || !Number.isFinite(value)) {
                this.error(`${field}.${bound}`, "must be a number");
            } else {
                map_bounds[bound] = value;
            }
        }
        const min = map_bounds["min"];
        const max = map_bounds["max"];
        if (min !== undefined && max !== undefined && min > max) {
            this.error(`${field}.min`, "is greater than max");
        }
        const default_value = setting["default"];
        if (default_value !== undefined) {
            this.check_default({
                field: `${field}.default`,
                type,
                value: default_value,
                list_options,
                min,
                max,
            });
        }
        for (const name of Object.keys(setting)) {
            if (!["key", "type", "title", "default", "options", "min", "max", "step"].includes(name)) {
                this.warning(`${field}.${name}`, "is not a field of a setting and is ignored");
            }
        }
        return {
            key,
            type,
            title,
            default_value,
            list_options,
            min,
            max,
            step: map_bounds["step"],
        };
    }

    private check_options(raw: unknown, field: string): SettingOption[] {
        if (!Array.isArray(raw) || raw.length === 0) {
            this.error(`${field}.options`, "an enum setting needs options: [{ value, title }]");
            return [];
        }
        const list_options: SettingOption[] = [];
        for (const option of raw) {
            if (
                typeof option === "object"
                && option !== null
                && typeof option.value === "string"
                && typeof option.title === "string"
            ) {
                list_options.push({ value: option.value, title: option.title });
            } else {
                this.error(`${field}.options`, "each option is { value, title }, both strings");
            }
        }
        return list_options;
    }

    private check_default(check: {
        field: string;
        type: SettingType;
        value: unknown;
        list_options: SettingOption[];
        min: number | undefined;
        max: number | undefined;
    }): void {
        const { field, type, value } = check;
        const is_valid = type === "string" ? typeof value === "string"
            : type === "number" ? typeof value === "number" && Number.isFinite(value)
                : type === "boolean" ? typeof value === "boolean"
                    : type === "enum" ? check.list_options.some((option: SettingOption) => option.value === value)
                        : ManifestValidator.is_json(value);
        if (!is_valid) {
            this.error(field, type === "enum" ? "must be one of the options' values" : `must be a ${type} value`);
            return;
        }
        if (
            typeof value === "number"
            && ((check.min !== undefined && value < check.min) || (check.max !== undefined && value > check.max))
        ) {
            this.warning(field, "lies outside min and max; RollRook clamps it");
        }
    }

    private static is_size(value: unknown, maximum: number): boolean {
        return typeof value === "number" && value >= 1 && value <= maximum;
    }

    private static is_json(value: unknown): boolean {
        if (value === null || typeof value === "string" || typeof value === "boolean") {
            return true;
        }
        if (typeof value === "number") {
            return Number.isFinite(value);
        }
        if (Array.isArray(value)) {
            return value.every((item: unknown) => ManifestValidator.is_json(item));
        }
        return typeof value === "object" && Object.values(value).every((item: unknown) => ManifestValidator.is_json(item));
    }

    private check_contributes(list_views: PluginView[], list_permissions: string[]): PluginContributions {
        const contributes: PluginContributions = {
            calendar_title: undefined,
            mention_tool: undefined,
            group_stats_title: undefined,
            group_ticker_title: undefined,
            list_tools: [],
            skill: undefined,
        };
        const raw = this.record["contributes"];
        if (raw === undefined) {
            return contributes;
        }
        if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
            this.error("contributes", "must be an object");
            return contributes;
        }
        const record: Record<string, unknown> = { ...raw };
        for (const key of Object.keys(record)) {
            if (!ManifestValidator.LIST_CONTRIBUTION_FIELDS.includes(key)) {
                this.warning(`contributes.${key}`, "is not something a plugin contributes and is ignored");
            }
        }
        const has_background = list_views.some((view: PluginView) => view.slot === "background");
        const calendar = record["calendar"];
        if (calendar !== undefined) {
            const title = typeof calendar === "object" && calendar !== null && !Array.isArray(calendar)
                ? Reflect.get(calendar, "title")
                : undefined;
            if (typeof title !== "string" || title.trim() === "" || title.length > ManifestValidator.CALENDAR_TITLE_MAX_LENGTH) {
                this.error("contributes.calendar", `must be { title }, 1 to ${ManifestValidator.CALENDAR_TITLE_MAX_LENGTH} characters, the layer RollRook shows the plugin's items under`);
            } else {
                contributes.calendar_title = title;
                if (!has_background) {
                    this.warning("contributes.calendar", "has no background view to follow calendar.move and keep the items published while no view shows");
                }
            }
        }
        const raven = record["raven"];
        if (raven !== undefined) {
            if (typeof raven !== "object" || raven === null || Array.isArray(raven)) {
                this.error("contributes.raven", "must be { tools, skill? }");
            } else {
                const raven_record: Record<string, unknown> = { ...raven };
                contributes.list_tools = this.check_tools(raven_record["tools"]);
                contributes.skill = this.check_skill(raven_record["skill"]);
                if (contributes.list_tools.length > 0 && !has_background) {
                    this.error("contributes.raven.tools", "are answered in a background view; add a view with \"slot\": \"background\"");
                }
                for (const key of Object.keys(raven_record)) {
                    if (key !== "tools" && key !== "skill") {
                        this.warning(`contributes.raven.${key}`, "is not a field of contributes.raven and is ignored");
                    }
                }
            }
        }
        contributes.mention_tool = this.check_mentions(record["mentions"], contributes.list_tools, has_background);
        const has_groups = list_permissions.includes(ManifestValidator.GROUPS_PERMISSION);
        contributes.group_stats_title = this.check_group_contribution("groupStats", record["groupStats"], "counts beside window groups in the sidebar", has_groups);
        contributes.group_ticker_title = this.check_group_contribution("groupTicker", record["groupTicker"], "a ticker in window groups' tab bars", has_groups);
        return contributes;
    }

    private check_group_contribution(key: string, raw: unknown, shown: string, has_groups: boolean): string | undefined {
        const field = `contributes.${key}`;
        if (raw === undefined) {
            return undefined;
        }
        const title = typeof raw === "object" && raw !== null && !Array.isArray(raw) ? Reflect.get(raw, "title") : undefined;
        const max_length = ManifestValidator.GROUP_CONTRIBUTION_TITLE_MAX_LENGTH;
        if (typeof title !== "string" || title.trim() === "" || title.length > max_length) {
            this.error(field, `must be { title }, 1 to ${max_length} characters, naming the ${shown} the plugin shows`);
            return undefined;
        }
        if (!has_groups) {
            this.error(field, `needs the ${ManifestValidator.GROUPS_PERMISSION} permission; RollRook refuses to show ${shown} without it`);
            return undefined;
        }
        return title;
    }

    private check_mentions(raw: unknown, list_tools: AssistantTool[], has_background: boolean): string | undefined {
        const field = "contributes.mentions";
        if (raw === undefined) {
            return undefined;
        }
        const tool = typeof raw === "object" && raw !== null && !Array.isArray(raw) ? Reflect.get(raw, "tool") : undefined;
        if (typeof tool !== "string") {
            this.error(field, "must be { tool }, the name of the plugin's tool in contributes.raven.tools that reads an item by { id }");
            return undefined;
        }
        const declared = list_tools.find((candidate: AssistantTool) => candidate.name === tool);
        if (declared === undefined) {
            this.error(`${field}.tool`, `names ${tool}, which is not among contributes.raven.tools`);
            return undefined;
        }
        const properties = Reflect.get(declared.input, "properties");
        const has_id = typeof properties === "object" && properties !== null && Reflect.has(properties, "id");
        if (!has_id) {
            this.warning(`${field}.tool`, `${tool} takes no id property; RollRook's assistant calls it with { id }`);
        }
        if (declared.is_confirmed) {
            this.warning(`${field}.tool`, `${tool} asks the user to confirm each call; a tool that only reads an item should not`);
        }
        if (!has_background) {
            this.warning(field, "has no background view to keep the items published while no view shows");
        }
        return tool;
    }

    private check_tools(raw: unknown): AssistantTool[] {
        const field = "contributes.raven.tools";
        if (raw === undefined) {
            return [];
        }
        if (!Array.isArray(raw)) {
            this.error(field, "must be an array of tools");
            return [];
        }
        if (raw.length > ManifestValidator.TOOL_LIMIT) {
            this.error(field, `may hold at most ${ManifestValidator.TOOL_LIMIT} tools`);
        }
        const list_tools: AssistantTool[] = [];
        const set_names = new Set<string>();
        for (const [index, item] of raw.entries()) {
            const tool_field = `${field}[${index}]`;
            if (typeof item !== "object" || item === null || Array.isArray(item)) {
                this.error(tool_field, "must be { name, description, input, confirm? }");
                continue;
            }
            const tool: Record<string, unknown> = { ...item };
            const name = tool["name"];
            const description = tool["description"];
            const input = tool["input"] ?? { type: "object" };
            const confirm = tool["confirm"];
            let is_valid = true;
            if (
                typeof name !== "string"
                || !ManifestValidator.TOOL_NAME_PATTERN.test(name)
                || name.length > ManifestValidator.TOOL_NAME_MAX_LENGTH
            ) {
                this.error(`${tool_field}.name`, `must be snake_case (words of lowercase letters and digits joined by single underscores, a letter first), at most ${ManifestValidator.TOOL_NAME_MAX_LENGTH} characters`);
                is_valid = false;
            } else if (set_names.has(name)) {
                this.error(`${tool_field}.name`, `two tools are called ${name}`);
            }
            if (typeof description !== "string" || description.trim() === "") {
                this.error(`${tool_field}.description`, "must say what the tool does and when to use it");
                is_valid = false;
            }
            if (typeof input !== "object" || input === null || Array.isArray(input)) {
                this.error(`${tool_field}.input`, "must be a JSON Schema object");
                is_valid = false;
            } else if (Reflect.get(input, "type") !== "object") {
                this.error(`${tool_field}.input`, "must be a JSON Schema of an object: { \"type\": \"object\", \"properties\": { ... } }");
                is_valid = false;
            } else if (!ManifestValidator.is_json(input)) {
                this.error(`${tool_field}.input`, "must be JSON");
                is_valid = false;
            }
            if (confirm !== undefined && typeof confirm !== "boolean") {
                this.error(`${tool_field}.confirm`, "must be true or false");
            }
            for (const key of Object.keys(tool)) {
                if (!ManifestValidator.LIST_TOOL_FIELDS.includes(key)) {
                    this.warning(`${tool_field}.${key}`, "is not a field of a tool and is ignored");
                }
            }
            if (!is_valid || typeof name !== "string" || typeof description !== "string" || typeof input !== "object" || input === null) {
                continue;
            }
            set_names.add(name);
            list_tools.push({
                name,
                description,
                input: { ...input },
                is_confirmed: confirm === true,
            });
        }
        return list_tools;
    }

    private check_skill(raw: unknown): string | undefined {
        const field = "contributes.raven.skill";
        if (raw === undefined) {
            return undefined;
        }
        if (typeof raw !== "string" || extname(raw).toLowerCase() !== ManifestValidator.SKILL_EXTENSION) {
            this.error(field, "must be the path of a Markdown file inside the plugin");
            return undefined;
        }
        return this.check_path(field, raw) ? raw : undefined;
    }

    private check_permissions(): string[] {
        const raw = this.record["permissions"];
        if (raw === undefined) {
            return [];
        }
        if (!Array.isArray(raw)) {
            this.error("permissions", "must be an array of strings");
            return [];
        }
        const list_permissions: string[] = [];
        for (const permission of raw) {
            if (typeof permission !== "string") {
                this.error("permissions", "must be an array of strings");
            } else if (ManifestValidator.LIST_DEFAULT_PERMISSIONS.includes(permission)) {
                this.error("permissions", `${permission} is granted to every plugin; remove it, RollRook refuses permissions it does not know`);
            } else if (!ManifestValidator.is_known_permission(permission)) {
                const known = "raven, agents.read, audio, audio:activity, video, people.read, people.write, calendar.read, browser, stage:focus, stage:window-titles, apps:list, groups.read, camera, models:<kind>, net:<host>, net:*";
                const detail = permission.startsWith(ManifestValidator.MODELS_PREFIX)
                    ? `${permission} names no kind of model RollRook knows (${ManifestValidator.LIST_MODEL_KINDS.join(", ")})`
                    : `${permission} is not a known permission (${known})`;
                this.error("permissions", detail);
            } else if (list_permissions.includes(permission)) {
                this.warning("permissions", `${permission} is listed twice`);
            } else {
                list_permissions.push(permission);
            }
        }
        return list_permissions;
    }
}
