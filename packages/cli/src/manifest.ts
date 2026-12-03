import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, isAbsolute, join } from "node:path";

/** A plugin's `rollrook-plugin.json`, with the SDK's names. */
export interface PluginManifest {
    id: string;
    name: string;
    version: string;
    description: string | undefined;
    publisher: string | undefined;
    main: string;
    icon: string | undefined;
    list_permissions: string[];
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
    static readonly LIST_KNOWN_PERMISSIONS = ["raven", "agents.read"];

    /** What every plugin has without asking; listing them is refused as unknown. */
    static readonly LIST_DEFAULT_PERMISSIONS = ["storage", "files", "ui", "context"];

    /** The prefix of a network permission. */
    static readonly NET_PREFIX = "net:";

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
        "permissions",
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
     * @returns true for `raven`, `agents.read` and a well-formed `net:<host>`
     */
    static is_known_permission(permission: string): boolean {
        if (ManifestValidator.LIST_KNOWN_PERMISSIONS.includes(permission)) {
            return true;
        }
        if (!permission.startsWith(ManifestValidator.NET_PREFIX)) {
            return false;
        }
        const host = permission.slice(ManifestValidator.NET_PREFIX.length);
        return ManifestValidator.HOST_PATTERN.test(host);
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
        const main = this.text_field("main", true);
        if (main !== undefined) {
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
        const list_permissions = this.check_permissions();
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
            || main === undefined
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
                list_permissions,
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
                this.error("permissions", `${permission} is not a known permission (raven, agents.read, net:<host>)`);
            } else if (list_permissions.includes(permission)) {
                this.warning("permissions", `${permission} is listed twice`);
            } else {
                list_permissions.push(permission);
            }
        }
        return list_permissions;
    }
}
