import { cpSync, rmSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const package_root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(package_root, "..", "..", "templates", "basic");
const target = join(package_root, "template");
const SET_SKIPPED = new Set(["node_modules", "dist", ".DS_Store"]);

rmSync(target, { recursive: true, force: true });
cpSync(source, target, {
    recursive: true,
    filter: (path) => !SET_SKIPPED.has(basename(path)) && !path.endsWith(".rrplugin"),
});
