import { Bridge } from "./bridge.js";
import type { FileBytes, FileEntry, FileStat, JsonObject } from "./types.js";
import { Wire } from "./wire.js";

/**
 * Files in the plugin's own data folder, as text or as bytes. Paths are
 * relative to that folder; `..`, absolute paths and links out of it are
 * refused.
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

    /** The most bytes one `read_bytes` call gives. */
    static readonly READ_MAX_BYTES = 16 * 1024 * 1024;

    /**
     * Read a piece of a file as bytes; loop with `offset` to read a file of
     * any size.
     *
     * @param path - the file's path
     * @param options - where to start (0) and how many bytes to read, at most 16 MB (the rest, up to that)
     * @returns the bytes read and the whole file's size
     */
    async read_bytes(path: string, options: { offset?: number; length?: number } = {}): Promise<FileBytes> {
        const params: JsonObject = { path };
        if (options.offset !== undefined) {
            params["offset"] = options.offset;
        }
        if (options.length !== undefined) {
            params["length"] = options.length;
        }
        return Wire.file_bytes(await Bridge.call("files.readBytes", params));
    }

    /**
     * Write bytes to a file, replacing it or adding to its end; missing
     * folders are made.
     *
     * @param path - the file's path
     * @param bytes - the bytes
     * @param options - `append` to add to the file's end
     * @returns the file's size afterwards
     */
    async write_bytes(path: string, bytes: Uint8Array, options: { append?: boolean } = {}): Promise<number> {
        const record = Wire.record(await Bridge.call("files.writeBytes", {
            path,
            base64: Wire.to_base64(bytes),
            append: options.append === true,
        }), "files.writeBytes reply");
        return Wire.number(record, "size", "files.writeBytes reply");
    }

    /**
     * @param path - a path in the data folder
     * @returns whether it exists, and its size and time
     */
    async stat(path: string): Promise<FileStat> {
        return Wire.file_stat(await Bridge.call("files.stat", { path }));
    }
}
