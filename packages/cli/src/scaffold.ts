import { cpSync, existsSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CliError } from "./errors.js";
import { ManifestValidator } from "./manifest.js";

/** What to create. */
export interface CreateOptions {
    /** The new plugin's folder; it must not exist or be empty. */
    dir: string;
    /** The plugin's display name; derived from the folder's name by default. */
    name?: string;
    /** The plugin's id; `local.<folder name>` by default. */
    id?: string;
}

/** The plugin that was created. */
export interface CreateResult {
    dir: string;
    id: string;
    name: string;
}

/** Creates a plugin project from the basic template. */
export class Scaffolder {
    /** The publisher part of the default id. */
    static readonly DEFAULT_PUBLISHER = "local";

    /** Files stored under another name in the template, because npm drops them from packages. */
    static readonly map_renamed_files: Record<string, string> = {
        "_gitignore": ".gitignore",
    };

    /** The SDK's packages a new plugin depends on, with the section each is in; they move in lockstep. */
    static readonly map_pinned_packages: Record<string, string> = {
        "@rollrook-ai/sdk": "dependencies",
        "@rollrook-ai/plugin-cli": "devDependencies",
    };

    /**
     * Copy the template into a new folder and name the plugin.
     *
     * @param options - the folder, name and id
     * @returns the plugin created
     * @throws CliError when the folder is not empty or the id is malformed
     */
    static create(options: CreateOptions): CreateResult {
        const dir = resolve(options.dir);
        if (existsSync(dir) && readdirSync(dir).length > 0) {
            throw new CliError(`${dir} is not empty`);
        }
        const slug = Scaffolder.slug(basename(dir));
        const name = options.name ?? Scaffolder.title(slug);
        const id = options.id ?? `${Scaffolder.DEFAULT_PUBLISHER}.${slug}`;
        if (!ManifestValidator.ID_PATTERN.test(id)) {
            throw new CliError(`${id} is not a plugin id: use two or more dot-separated parts of lowercase letters, digits and dashes, e.g. octo.pomodoro`);
        }
        cpSync(Scaffolder.template_dir(), dir, { recursive: true });
        for (const [stored, real] of Object.entries(Scaffolder.map_renamed_files)) {
            if (existsSync(join(dir, stored))) {
                renameSync(join(dir, stored), join(dir, real));
            }
        }
        Scaffolder.edit_json(join(dir, ManifestValidator.MANIFEST_FILE), (record) => {
            record["id"] = id;
            record["name"] = name;
            record["publisher"] = id.split(".")[0] ?? Scaffolder.DEFAULT_PUBLISHER;
            record["version"] = "0.1.0";
            const views = record["views"];
            const first_view: unknown = Array.isArray(views) ? views[0] : undefined;
            if (typeof first_view === "object" && first_view !== null && "title" in first_view) {
                Reflect.set(first_view, "title", name);
            }
        });
        const version = Scaffolder.own_version();
        Scaffolder.edit_json(join(dir, "package.json"), (record) => {
            record["name"] = id.replaceAll(".", "-");
            record["version"] = "0.1.0";
            Scaffolder.pin(record, `^${version}`);
        });
        const index_path = join(dir, "index.html");
        if (existsSync(index_path)) {
            const html = readFileSync(index_path, "utf8");
            writeFileSync(index_path, html.replace(/<title>[^<]*<\/title>/, `<title>${Scaffolder.escape_html(name)}</title>`));
        }
        return {
            dir,
            id,
            name,
        };
    }

    /**
     * @returns the template's folder: shipped inside the package, or the repository's when run from source
     */
    static template_dir(): string {
        const list_candidates = [
            fileURLToPath(new URL("../template/", import.meta.url)),
            fileURLToPath(new URL("../../../templates/basic/", import.meta.url)),
        ];
        const found = list_candidates.find((candidate: string) => existsSync(join(candidate, ManifestValidator.MANIFEST_FILE)));
        if (found === undefined) {
            throw new CliError("the plugin template is missing from this installation");
        }
        return found;
    }

    /**
     * @returns this package's version, which the SDK shares
     */
    static own_version(): string {
        const raw: unknown = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
        if (typeof raw === "object" && raw !== null && "version" in raw && typeof raw.version === "string") {
            return raw.version;
        }
        throw new CliError("this installation's package.json has no version");
    }

    /**
     * @param text - a folder name
     * @returns the name as lowercase letters, digits and dashes
     */
    static slug(text: string): string {
        const slug = text.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").replace(/-{2,}/g, "-");
        return slug === "" ? "plugin" : slug;
    }

    private static title(slug: string): string {
        return slug.split("-").filter((word: string) => word !== "").map(
            (word: string) => word.charAt(0).toUpperCase() + word.slice(1),
        ).join(" ");
    }

    private static escape_html(text: string): string {
        return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    }

    private static pin(record: Record<string, unknown>, range: string): void {
        for (const [name, section] of Object.entries(Scaffolder.map_pinned_packages)) {
            const map_dependencies = record[section];
            if (typeof map_dependencies === "object" && map_dependencies !== null && name in map_dependencies) {
                Reflect.set(map_dependencies, name, range);
            }
        }
    }

    private static edit_json(path: string, edit: (record: Record<string, unknown>) => void): void {
        const raw: unknown = JSON.parse(readFileSync(path, "utf8"));
        if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
            throw new CliError(`${path} in the template is not a JSON object`);
        }
        const record: Record<string, unknown> = { ...raw };
        edit(record);
        writeFileSync(path, `${JSON.stringify(record, null, 2)}\n`);
    }
}
