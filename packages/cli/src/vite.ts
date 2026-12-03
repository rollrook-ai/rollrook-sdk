import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Plugin, ResolvedConfig, UserConfig } from "vite";
import { ManifestValidator } from "./manifest.js";
import type { PluginManifest } from "./manifest.js";

/** Options for the RollRook Vite plugin. */
export interface RollRookViteOptions {
    /** The folder holding `rollrook-plugin.json` and the icons; Vite's root by default. */
    manifest_folder?: string;
}

/**
 * Builds a RollRook plugin with Vite: takes every view's entry page as an
 * input, emits `rollrook-plugin.json`, the icons and the assistant's skill
 * file it names into the output, rebuilds when they change, and stops the build when the manifest
 * has errors.
 */
export class RollRookVite {
    /** The plugin's name, as Vite reports it. */
    static readonly PLUGIN_NAME = "rollrook-plugin";

    /**
     * @param options - where the manifest lives
     * @returns the Vite plugin
     */
    static plugin(options: RollRookViteOptions = {}): Plugin {
        let root = process.cwd();
        let public_dir = "";
        return {
            name: RollRookVite.PLUGIN_NAME,
            apply: "build",
            config(config: UserConfig): UserConfig {
                const folder = resolve(config.root ?? process.cwd(), options.manifest_folder ?? ".");
                const manifest = ManifestValidator.read(folder).manifest;
                if (manifest === undefined) {
                    return {};
                }
                return {
                    build: {
                        rolldownOptions: {
                            input: RollRookVite.inputs(manifest, folder),
                        },
                    },
                };
            },
            configResolved(config: ResolvedConfig): void {
                root = resolve(config.root, options.manifest_folder ?? ".");
                public_dir = config.publicDir;
            },
            buildStart(): void {
                this.addWatchFile(join(root, ManifestValidator.MANIFEST_FILE));
                const report = ManifestValidator.read(root);
                for (const problem of report.list_problems) {
                    const line = `${ManifestValidator.MANIFEST_FILE}: ${problem.field}: ${problem.message}`;
                    if (problem.severity === "error") {
                        this.error(line);
                    }
                    this.warn(line);
                }
                for (const file of RollRookVite.files(report.manifest)) {
                    this.addWatchFile(join(root, file));
                }
            },
            generateBundle(): void {
                const manifest = ManifestValidator.read(root).manifest;
                if (manifest === undefined) {
                    return;
                }
                this.emitFile({
                    type: "asset",
                    fileName: ManifestValidator.MANIFEST_FILE,
                    source: readFileSync(join(root, ManifestValidator.MANIFEST_FILE), "utf8"),
                });
                for (const file of RollRookVite.files(manifest)) {
                    if (!(public_dir !== "" && existsSync(join(public_dir, file)))) {
                        this.emitFile({
                            type: "asset",
                            fileName: file,
                            source: readFileSync(join(root, file)),
                        });
                    }
                }
            },
        };
    }

    /**
     * The pages Vite builds: each view's entry, named by the entry's path.
     *
     * @param manifest - the plugin's manifest
     * @param folder - the folder the entries are relative to
     * @returns the inputs, by name
     */
    static inputs(manifest: PluginManifest, folder: string): Record<string, string> {
        const map_inputs: Record<string, string> = {};
        for (const view of manifest.list_views) {
            const name = view.entry.replace(/\.html?$/i, "").replaceAll("/", "-");
            map_inputs[name] = resolve(folder, view.entry);
        }
        return map_inputs;
    }

    /**
     * @param manifest - the plugin's manifest, or undefined
     * @returns the files besides the pages the package needs: the icons and the assistant's skill, each once
     */
    static files(manifest: PluginManifest | undefined): string[] {
        const list_files = RollRookVite.icons(manifest);
        const skill = manifest?.contributes.skill;
        if (skill !== undefined && !list_files.includes(skill)) {
            list_files.push(skill);
        }
        return list_files;
    }

    /**
     * @param manifest - the plugin's manifest, or undefined
     * @returns the plugin's icon and its views' icons, each once
     */
    static icons(manifest: PluginManifest | undefined): string[] {
        if (manifest === undefined) {
            return [];
        }
        const set_icons = new Set<string>();
        if (manifest.icon !== undefined) {
            set_icons.add(manifest.icon);
        }
        for (const view of manifest.list_views) {
            if (view.icon !== undefined) {
                set_icons.add(view.icon);
            }
        }
        return [...set_icons];
    }
}
