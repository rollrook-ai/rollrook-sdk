import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { zipSync } from "fflate";
import type { Zippable } from "fflate";
import { CliError } from "./errors.js";
import { ManifestValidator } from "./manifest.js";
import type { PluginManifest } from "./manifest.js";

/** What to pack and where. */
export interface PackOptions {
    /** The folder whose contents become the package; it holds the manifest at its root. */
    folder: string;
    /** The `.rrplugin` file to write; `<id>-<version>.rrplugin` beside the folder by default. */
    out_file?: string;
}

/** The written package. */
export interface PackResult {
    out_file: string;
    manifest: PluginManifest;
    /** The files in the package, relative to its root. */
    list_files: string[];
}

/** Zips a plugin folder into a `.rrplugin` package with the manifest at its root. */
export class PluginPacker {
    /** The package's file extension. */
    static readonly EXTENSION = ".rrplugin";

    /** Names never put into a package. */
    static readonly SET_SKIPPED_NAMES = new Set([".DS_Store", ".git", "node_modules", "Thumbs.db"]);

    /** The deflate level the package is compressed with. */
    static readonly COMPRESSION_LEVEL = 9;

    /**
     * Check the folder's manifest and zip the folder.
     *
     * @param options - the folder and the output file
     * @returns the package written
     * @throws CliError when the manifest has errors
     */
    static pack(options: PackOptions): PackResult {
        const folder = resolve(options.folder);
        const report = ManifestValidator.read(folder);
        if (report.manifest === undefined) {
            const list_lines = report.list_problems
                .filter((problem) => problem.severity === "error")
                .map((problem) => `  ${problem.field}: ${problem.message}`);
            throw new CliError(`the manifest in ${folder} has errors:\n${list_lines.join("\n")}`);
        }
        const manifest = report.manifest;
        const out_file = resolve(
            options.out_file ?? join(dirname(folder), PluginPacker.file_name(manifest)),
        );
        const list_files = PluginPacker.list_files(folder).filter(
            (path: string) => resolve(folder, path) !== out_file,
        );
        const zippable: Zippable = {};
        for (const path of list_files) {
            zippable[path] = readFileSync(join(folder, path));
        }
        mkdirSync(dirname(out_file), { recursive: true });
        writeFileSync(out_file, zipSync(zippable, { level: PluginPacker.COMPRESSION_LEVEL }));
        return {
            out_file,
            manifest,
            list_files,
        };
    }

    /**
     * @param manifest - the plugin's manifest
     * @returns `<id>-<version>.rrplugin`
     */
    static file_name(manifest: PluginManifest): string {
        return `${manifest.id}-${manifest.version}${PluginPacker.EXTENSION}`;
    }

    /**
     * List the files a package of the folder holds.
     *
     * @param folder - the plugin's folder
     * @returns the paths, relative to the folder, with `/` separators, sorted
     */
    static list_files(folder: string): string[] {
        const list_paths: string[] = [];
        const list_pending = [folder];
        for (let current = list_pending.pop(); current !== undefined; current = list_pending.pop()) {
            for (const name of readdirSync(current)) {
                const path = join(current, name);
                if (PluginPacker.SET_SKIPPED_NAMES.has(name) || name.endsWith(PluginPacker.EXTENSION)) {
                    continue;
                }
                if (statSync(path).isDirectory()) {
                    list_pending.push(path);
                } else {
                    list_paths.push(relative(folder, path).split(sep).join("/"));
                }
            }
        }
        return list_paths.sort();
    }
}
