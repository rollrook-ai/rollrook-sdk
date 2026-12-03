import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ManifestValidator } from "../src/index.js";

const VALID = {
    id: "octo.pomodoro",
    name: "Pomodoro",
    version: "1.2.0",
    description: "A focus timer.",
    publisher: "octo",
    main: "index.html",
    icon: "icon.svg",
    permissions: ["raven", "agents.read", "net:api.github.com", "net:*.example.com"],
    minRollRook: "0.7.0",
    repository: "https://github.com/octo/pomodoro",
};

function errors_of(raw: unknown, folder?: string): string[] {
    return ManifestValidator.check(raw, folder === undefined ? {} : { folder })
        .list_problems
        .filter((problem) => problem.severity === "error")
        .map((problem) => problem.field);
}

let folder = "";

beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "rollrook-manifest-"));
});

afterEach(() => {
    rmSync(folder, { recursive: true, force: true });
});

describe("ManifestValidator", () => {
    it("accepts the documented example", () => {
        const report = ManifestValidator.check(VALID);
        expect(report.list_problems).toEqual([]);
        expect(report.manifest).toMatchObject({
            id: "octo.pomodoro",
            min_rollrook: "0.7.0",
            list_permissions: ["raven", "agents.read", "net:api.github.com", "net:*.example.com"],
        });
    });

    it.each([
        ["pomodoro"],
        ["Octo.Pomodoro"],
        ["octo..pomodoro"],
        ["octo.pomo_doro"],
        [".octo.pomodoro"],
    ])("refuses the id %s", (id) => {
        expect(errors_of({ ...VALID, id })).toEqual(["id"]);
    });

    it.each([["1.2"], ["v1.2.0"], ["01.2.0"], ["1.2.0-"]])("refuses the version %s", (version) => {
        expect(errors_of({ ...VALID, version })).toEqual(["version"]);
    });

    it("accepts prerelease and build versions", () => {
        expect(errors_of({ ...VALID, version: "1.0.0-beta.2+build.7" })).toEqual([]);
    });

    it.each([
        ["storage"],
        ["agents.write"],
        ["net:"],
        ["net:https://api.github.com"],
        ["net:*"],
        ["net:API.github.com"],
    ])("refuses the permission %s", (permission) => {
        expect(errors_of({ ...VALID, permissions: [permission] })).toEqual(["permissions"]);
    });

    it("requires id, name, version and main", () => {
        expect(errors_of({})).toEqual(["id", "name", "version", "main"]);
    });

    it("refuses main and icon outside the folder", () => {
        expect(errors_of({ ...VALID, main: "../index.html", icon: "/tmp/icon.png" })).toEqual(["main", "icon"]);
    });

    it("refuses an icon that is not PNG or SVG", () => {
        expect(errors_of({ ...VALID, icon: "icon.jpg" })).toEqual(["icon"]);
    });

    it("checks that main and icon exist in the folder", () => {
        expect(errors_of(VALID, folder)).toEqual(["main", "icon"]);
        writeFileSync(join(folder, "index.html"), "<!doctype html>");
        writeFileSync(join(folder, "icon.svg"), "<svg/>");
        expect(errors_of(VALID, folder)).toEqual([]);
    });

    it("refuses a PNG icon that is not square", () => {
        const png = Buffer.alloc(24);
        png.write("\x89PNG\r\n\x1a\n", 0, "latin1");
        png.write("IHDR", 12, "ascii");
        png.writeUInt32BE(64, 16);
        png.writeUInt32BE(32, 20);
        writeFileSync(join(folder, "index.html"), "");
        writeFileSync(join(folder, "icon.png"), png);
        expect(errors_of({ ...VALID, icon: "icon.png" }, folder)).toEqual(["icon"]);
        png.writeUInt32BE(64, 20);
        writeFileSync(join(folder, "icon.png"), png);
        expect(errors_of({ ...VALID, icon: "icon.png" }, folder)).toEqual([]);
    });

    it("warns about a publisher that is not the id's first part and unknown fields", () => {
        const report = ManifestValidator.check({ ...VALID, publisher: "someone", extra: true });
        expect(report.manifest).toBeDefined();
        expect(report.list_problems.map((problem) => `${problem.severity}:${problem.field}`)).toEqual([
            "warning:publisher",
            "warning:extra",
        ]);
    });

    it("reports a file that is not JSON", () => {
        writeFileSync(join(folder, ManifestValidator.MANIFEST_FILE), "{ nope");
        const report = ManifestValidator.read(folder);
        expect(report.manifest).toBeUndefined();
        expect(report.list_problems[0]?.field).toBe("manifest");
    });
});
