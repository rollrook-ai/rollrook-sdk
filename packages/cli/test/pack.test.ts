import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { unzipSync } from "fflate";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CliError, ManifestValidator, PluginPacker, Scaffolder } from "../src/index.js";

const MANIFEST = {
    id: "octo.pomodoro",
    name: "Pomodoro",
    version: "1.2.0",
    main: "index.html",
    icon: "icon.svg",
};

let scratch = "";

function write_plugin(folder: string, manifest: object): void {
    mkdirSync(join(folder, "assets"), { recursive: true });
    mkdirSync(join(folder, "node_modules", "junk"), { recursive: true });
    writeFileSync(join(folder, ManifestValidator.MANIFEST_FILE), JSON.stringify(manifest));
    writeFileSync(join(folder, "index.html"), "<!doctype html><script src=assets/app.js></script>");
    writeFileSync(join(folder, "icon.svg"), "<svg xmlns=\"http://www.w3.org/2000/svg\"/>");
    writeFileSync(join(folder, "assets", "app.js"), "console.log('hi')");
    writeFileSync(join(folder, ".DS_Store"), "");
    writeFileSync(join(folder, "node_modules", "junk", "index.js"), "");
}

beforeEach(() => {
    scratch = mkdtempSync(join(tmpdir(), "rollrook-pack-"));
});

afterEach(() => {
    rmSync(scratch, { recursive: true, force: true });
});

describe("PluginPacker", () => {
    it("zips the folder with the manifest at the root", () => {
        const folder = join(scratch, "plugin");
        write_plugin(folder, MANIFEST);
        const result = PluginPacker.pack({ folder });
        expect(result.out_file).toBe(join(scratch, "octo.pomodoro-1.2.0.rrplugin"));
        const map_entries = unzipSync(readFileSync(result.out_file));
        expect(Object.keys(map_entries).sort()).toEqual([
            "assets/app.js",
            "icon.svg",
            "index.html",
            "rollrook-plugin.json",
        ]);
        const manifest_bytes = map_entries["rollrook-plugin.json"];
        expect(manifest_bytes).toBeDefined();
        expect(JSON.parse(Buffer.from(manifest_bytes ?? new Uint8Array()).toString("utf8"))).toEqual(MANIFEST);
    });

    it("writes a zip the system unzip reads", () => {
        const folder = join(scratch, "plugin");
        write_plugin(folder, MANIFEST);
        const out_file = join(folder, "out.rrplugin");
        PluginPacker.pack({ folder, out_file });
        const listing = execFileSync("unzip", ["-l", out_file], { encoding: "utf8" });
        expect(listing).toContain("rollrook-plugin.json");
        expect(listing).toMatch(/\s4 files/);
    });

    it("refuses a folder whose manifest has errors", () => {
        const folder = join(scratch, "plugin");
        write_plugin(folder, { ...MANIFEST, main: "missing.html" });
        expect(() => PluginPacker.pack({ folder })).toThrow(CliError);
        expect(existsSync(join(scratch, "octo.pomodoro-1.2.0.rrplugin"))).toBe(false);
    });
});

describe("Scaffolder", () => {
    it("creates a plugin whose manifest is valid", () => {
        const result = Scaffolder.create({ dir: join(scratch, "My Timer"), id: "octo.timer" });
        expect(result).toMatchObject({ id: "octo.timer", name: "My Timer" });
        const report = ManifestValidator.read(result.dir);
        expect(report.list_problems).toEqual([]);
        expect(report.manifest).toMatchObject({ id: "octo.timer", publisher: "octo", name: "My Timer" });
        expect(existsSync(join(result.dir, ".gitignore"))).toBe(true);
        const package_json: unknown = JSON.parse(readFileSync(join(result.dir, "package.json"), "utf8"));
        expect(package_json).toMatchObject({
            name: "octo-timer",
            dependencies: { "@rollrook/sdk": `^${Scaffolder.own_version()}` },
        });
        expect(readFileSync(join(result.dir, "index.html"), "utf8")).toContain("<title>My Timer</title>");
    });

    it("derives the id from the folder and refuses a non-empty folder", () => {
        const result = Scaffolder.create({ dir: join(scratch, "weather-board"), name: "Weather" });
        expect(result.id).toBe("local.weather-board");
        expect(() => Scaffolder.create({ dir: result.dir })).toThrow(CliError);
        expect(() => Scaffolder.create({ dir: join(scratch, "x"), id: "Bad Id" })).toThrow(CliError);
    });
});
