import { Bridge } from "./bridge.js";
import type { FileBytes, FileEntry, FileGrant, FileStat, GrantListing, JsonObject, PickOptions } from "./types.js";
import { Wire } from "./wire.js";

/**
 * Files in the plugin's own data folder, as text or as bytes. Paths are
 * relative to that folder; `..`, absolute paths and links out of it are
 * refused. Files and folders of the user's own reach a plugin only as grants:
 * what the user picked in `pick`'s open panel.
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

    /** Where RollRook serves the files a grant reaches, under the plugin's own origin. */
    static readonly GRANT_PATH = ".rollrook/grants";

    /**
     * Ask the user to pick files or a folder of their own in an open panel
     * RollRook shows. What they pick, the plugin may read from then on, across
     * launches, until it lets it go with `revoke_grant`; nothing else outside
     * its data folder.
     *
     * @param options - files or a folder, one or several, and which files
     * @returns a grant per file or folder picked; none when the user cancelled
     */
    async pick(options: PickOptions = {}): Promise<FileGrant[]> {
        return Wire.file_grants(await Bridge.call("files.pick", Wire.pick_options_to_wire(options)));
    }

    /**
     * @returns every grant the plugin holds, as picked
     */
    async grants(): Promise<FileGrant[]> {
        return Wire.file_grants(await Bridge.call("files.grants"));
    }

    /**
     * List what a granted folder holds, or the granted file itself.
     *
     * @param id - the grant
     * @param options - a folder inside it (`""`, its root, when left out), and whether to go into its folders
     * @returns its entries, at most 10,000
     */
    async list_grant(id: string, options: { path?: string; is_recursive?: boolean } = {}): Promise<GrantListing> {
        return Wire.grant_listing(await Bridge.call("files.listGrant", {
            id,
            path: options.path ?? "",
            recursive: options.is_recursive === true,
        }));
    }

    /**
     * Let a grant go: the plugin can no longer read what it reached.
     *
     * @param id - the grant
     */
    async revoke_grant(id: string): Promise<void> {
        await Bridge.call("files.revokeGrant", { id });
    }

    /**
     * The URL a granted file is served at, for an `<audio>`, `<video>` or
     * `<img>` on the plugin's page; RollRook answers range requests, so media
     * seek without loading the whole file. Only inside RollRook.
     *
     * @param plugin_id - the plugin's id, from `context.current()`
     * @param id - the grant
     * @param path - the file's path inside a granted folder, `""` for a granted file
     * @returns the file's URL
     */
    static grant_url(plugin_id: string, id: string, path = ""): string {
        const list_parts = path.split("/").filter((part: string) => part !== "").map((part: string) => encodeURIComponent(part));
        const suffix = list_parts.length === 0 ? "" : `/${list_parts.join("/")}`;
        return `rollrook-plugin://${plugin_id}/${FilesApi.GRANT_PATH}/${encodeURIComponent(id)}${suffix}`;
    }
}
