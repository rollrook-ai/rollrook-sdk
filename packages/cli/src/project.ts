import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { build } from "vite";
import type { InlineConfig } from "vite";
import { CliError } from "./errors.js";
import { ManifestValidator } from "./manifest.js";
import type { PluginManifest } from "./manifest.js";
import { RollRookVite } from "./vite.js";

/** Options for watching a project. */
export interface WatchOptions {
    /** Called after every build, the first one included. */
    on_built: (is_first: boolean) => void;
    /** Called when a build fails; the watch goes on. */
    on_error: (error: Error) => void;
}

/**
 * A plugin's source folder: `rollrook-plugin.json` at its root, built with
 * Vite into `dist/` when it has a Vite setup, and packaged as it is otherwise.
 */
export class PluginProject {
    /** The folder Vite builds into. */
    static readonly OUT_DIR = "dist";

    /** The Vite config files a project may have. */
    static readonly LIST_VITE_CONFIGS = [
        "vite.config.ts",
        "vite.config.mts",
        "vite.config.js",
        "vite.config.mjs",
    ];

    /** The project's root folder. */
    readonly root: string;

    /**
     * @param root - the project's root folder
     * @throws CliError when it holds no manifest
     */
    constructor(root: string) {
        this.root = resolve(root);
        if (!existsSync(join(this.root, ManifestValidator.MANIFEST_FILE))) {
            throw new CliError(`no ${ManifestValidator.MANIFEST_FILE} in ${this.root}; run this in a plugin's folder`);
        }
    }

    /**
     * @returns the folder that becomes the plugin: `dist/` for a Vite project, the root otherwise
     */
    package_folder(): string {
        return this.uses_vite() ? join(this.root, PluginProject.OUT_DIR) : this.root;
    }

    /**
     * @returns whether the project builds with Vite
     */
    uses_vite(): boolean {
        if (PluginProject.LIST_VITE_CONFIGS.some((name: string) => existsSync(join(this.root, name)))) {
            return true;
        }
        const package_path = join(this.root, "package.json");
        if (!existsSync(package_path)) {
            return false;
        }
        const text = readFileSync(package_path, "utf8");
        return /"vite"\s*:/.test(text);
    }

    /**
     * Read the source manifest.
     *
     * @returns the manifest
     * @throws CliError when it has errors
     */
    manifest(): PluginManifest {
        const report = ManifestValidator.read(this.root);
        if (report.manifest === undefined) {
            const list_lines = report.list_problems
                .filter((problem) => problem.severity === "error")
                .map((problem) => `  ${problem.field}: ${problem.message}`);
            throw new CliError(`${ManifestValidator.MANIFEST_FILE} has errors:\n${list_lines.join("\n")}`);
        }
        return report.manifest;
    }

    /**
     * Build the plugin once into `dist/`, with the manifest and icon beside the page.
     *
     * @throws CliError when the project has no Vite setup
     */
    async build(): Promise<void> {
        if (!this.uses_vite()) {
            throw new CliError(`${this.root} has no Vite setup to build; it is packed as it is`);
        }
        await build(this.vite_config(false));
        this.copy_manifest_files();
    }

    /**
     * Build the plugin into `dist/` and again whenever its sources change.
     *
     * @param options - what to do after each build and on failures
     * @returns a function that stops watching
     */
    async watch(options: WatchOptions): Promise<() => Promise<void>> {
        if (!this.uses_vite()) {
            throw new CliError(`${this.root} has no Vite setup to watch; link the folder itself instead`);
        }
        const result = await build(this.vite_config(true));
        if (!("on" in result)) {
            throw new CliError("Vite did not start watching");
        }
        let build_count = 0;
        result.on("event", async (event) => {
            if (event.code === "BUNDLE_END") {
                await event.result.close();
            } else if (event.code === "ERROR") {
                await event.result.close();
                options.on_error(event.error);
            } else if (event.code === "END") {
                this.copy_manifest_files();
                build_count += 1;
                options.on_built(build_count === 1);
            }
        });
        return () => result.close();
    }

    /**
     * @returns the URL that asks RollRook to link the built folder
     */
    link_url(): string {
        return `rollrook://plugins/link?path=${encodeURIComponent(this.package_folder())}`;
    }

    private vite_config(is_watching: boolean): InlineConfig {
        const manifest = this.manifest();
        return {
            root: this.root,
            mode: "production",
            build: {
                outDir: PluginProject.OUT_DIR,
                emptyOutDir: true,
                watch: is_watching ? {} : null,
                rolldownOptions: {
                    input: RollRookVite.inputs(manifest, this.root),
                },
            },
        };
    }

    private copy_manifest_files(): void {
        const out_dir = this.package_folder();
        const list_names = [
            ManifestValidator.MANIFEST_FILE,
            ...RollRookVite.files(ManifestValidator.read(this.root).manifest),
        ];
        for (const name of list_names) {
            const target = join(out_dir, name);
            const source = join(this.root, name);
            if (!existsSync(target) && existsSync(source)) {
                mkdirSync(dirname(target), { recursive: true });
                copyFileSync(source, target);
            }
        }
    }
}
