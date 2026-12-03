import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Plugin, ResolvedConfig } from "vite";
import { ManifestValidator } from "./manifest.js";

/** Options for the RollRook Vite plugin. */
export interface RollRookViteOptions {
    /** The folder holding `rollrook-plugin.json` and the icon; Vite's root by default. */
    manifest_folder?: string;
}

/**
 * Builds a RollRook plugin with Vite: emits `rollrook-plugin.json` and the
 * icon it names into the output, rebuilds when they change, and stops the
 * build when the manifest has errors.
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
            configResolved(config: ResolvedConfig): void {
                root = resolve(config.root, options.manifest_folder ?? ".");
                public_dir = config.publicDir;
            },
            buildStart(): void {
                const manifest_path = join(root, ManifestValidator.MANIFEST_FILE);
                this.addWatchFile(manifest_path);
                const report = ManifestValidator.read(root);
                for (const problem of report.list_problems) {
                    const line = `${ManifestValidator.MANIFEST_FILE}: ${problem.field}: ${problem.message}`;
                    if (problem.severity === "error") {
                        this.error(line);
                    }
                    this.warn(line);
                }
                const icon = report.manifest?.icon;
                if (icon !== undefined) {
                    this.addWatchFile(join(root, icon));
                }
            },
            generateBundle(): void {
                const report = ManifestValidator.read(root);
                const manifest = report.manifest;
                if (manifest === undefined) {
                    return;
                }
                this.emitFile({
                    type: "asset",
                    fileName: ManifestValidator.MANIFEST_FILE,
                    source: readFileSync(join(root, ManifestValidator.MANIFEST_FILE), "utf8"),
                });
                const icon = manifest.icon;
                if (icon !== undefined && !(public_dir !== "" && existsSync(join(public_dir, icon)))) {
                    this.emitFile({
                        type: "asset",
                        fileName: icon,
                        source: readFileSync(join(root, icon)),
                    });
                }
            },
        };
    }
}
