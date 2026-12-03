import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { CliError } from "./errors.js";

/** The publish token the command line holds for one market site. */
export interface MarketCredential {
    /** The bearer token. */
    token: string;
    /** The email of the account the token belongs to. */
    email: string;
}

/**
 * The command line's credentials file, `$XDG_CONFIG_HOME/rollrook/plugin-cli.json`,
 * holding one publish token per market site as `{"site": {"<site>": {"token", "email"}}}`.
 */
export class CredentialStore {
    /** The folder under the config home that holds the file. */
    static readonly CONFIG_FOLDER = "rollrook";

    /** The file's name. */
    static readonly FILE_NAME = "plugin-cli.json";

    /** The file's mode: readable and writable by its owner only. */
    static readonly FILE_MODE = 0o600;

    /** The folder's mode when the store creates it. */
    static readonly FOLDER_MODE = 0o700;

    /** The file's path. */
    readonly path: string;

    /**
     * @param path - the file's path; {@link CredentialStore.default_path} by default
     */
    constructor(path?: string) {
        this.path = path ?? CredentialStore.default_path();
    }

    /**
     * @param env - the environment to read `XDG_CONFIG_HOME` and `HOME` from
     * @returns the credentials file's path
     */
    static default_path(env: NodeJS.ProcessEnv = process.env): string {
        const config_home = env["XDG_CONFIG_HOME"];
        const base = config_home !== undefined && config_home !== "" ? config_home : join(env["HOME"] ?? homedir(), ".config");
        return join(base, CredentialStore.CONFIG_FOLDER, CredentialStore.FILE_NAME);
    }

    /**
     * @param site - the market site, as `https://rollrook.com`
     * @returns the credential kept for the site, or undefined when signed out
     * @throws CliError when the file is not readable JSON
     */
    read(site: string): MarketCredential | undefined {
        return this.read_sites()[site];
    }

    /**
     * Keep a credential for a site, replacing any earlier one.
     *
     * @param site - the market site
     * @param credential - the token and the account's email
     * @throws CliError when the file is not readable JSON
     */
    save(site: string, credential: MarketCredential): void {
        const map_sites = this.read_sites();
        map_sites[site] = {
            token: credential.token,
            email: credential.email,
        };
        this.write_sites(map_sites);
    }

    /**
     * Drop the credential kept for a site.
     *
     * @param site - the market site
     * @returns whether there was one
     * @throws CliError when the file is not readable JSON
     */
    forget(site: string): boolean {
        const map_sites = this.read_sites();
        if (!(site in map_sites)) {
            return false;
        }
        delete map_sites[site];
        this.write_sites(map_sites);
        return true;
    }

    private read_sites(): Record<string, MarketCredential> {
        if (!existsSync(this.path)) {
            return {};
        }
        let raw: unknown;
        try {
            raw = JSON.parse(readFileSync(this.path, "utf8"));
        } catch (err: unknown) {
            if (err instanceof SyntaxError) {
                throw new CliError(`${this.path} is not JSON; delete it and sign in again`, { cause: err });
            }
            throw err;
        }
        const map_sites: Record<string, MarketCredential> = {};
        const sites: unknown = typeof raw === "object" && raw !== null ? Reflect.get(raw, "site") : undefined;
        if (typeof sites !== "object" || sites === null) {
            return map_sites;
        }
        for (const [site, entry] of Object.entries(sites)) {
            if (CredentialStore.is_credential(entry)) {
                map_sites[site] = {
                    token: entry.token,
                    email: entry.email,
                };
            }
        }
        return map_sites;
    }

    private write_sites(map_sites: Record<string, MarketCredential>): void {
        mkdirSync(dirname(this.path), { recursive: true, mode: CredentialStore.FOLDER_MODE });
        const temporary_path = `${this.path}.${process.pid}.tmp`;
        writeFileSync(temporary_path, `${JSON.stringify({ site: map_sites }, null, 2)}\n`, { mode: CredentialStore.FILE_MODE });
        chmodSync(temporary_path, CredentialStore.FILE_MODE);
        renameSync(temporary_path, this.path);
    }

    private static is_credential(value: unknown): value is MarketCredential {
        return typeof value === "object"
            && value !== null
            && "token" in value
            && typeof value.token === "string"
            && "email" in value
            && typeof value.email === "string";
    }
}
