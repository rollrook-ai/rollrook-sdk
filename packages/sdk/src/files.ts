import { Bridge } from "./bridge.js";
import type { FileEntry } from "./types.js";
import { Wire } from "./wire.js";

/**
 * Text files in the plugin's own data folder. Paths are relative to that
 * folder; `..`, absolute paths and links out of it are refused.
 */
export class FilesApi {
    /**
     * @param path - the file's path
     * @returns the file's text
     */
    async read(path: string): Promise<string> {
        const record = Wire.record(await Bridge.call("files.read", { path }), "files.read reply");
        return Wire.string(record, "text", "files.read reply");
    }

    /**
     * Write a file, replacing what it held.
     *
     * @param path - the file's path
     * @param text - the file's new text
     */
    async write(path: string, text: string): Promise<void> {
        await Bridge.call("files.write", {
            path,
            text,
        });
    }

    /**
     * @param path - the folder's path, `""` for the data folder itself
     * @returns the folder's entries
     */
    async list(path = ""): Promise<FileEntry[]> {
        const record = Wire.record(await Bridge.call("files.list", { path }), "files.list reply");
        return Wire.array(record, "entries", "files.list reply").map((entry: unknown) => Wire.file_entry(entry));
    }

    /**
     * @param path - the path to delete
     */
    async delete(path: string): Promise<void> {
        await Bridge.call("files.delete", { path });
    }
}
