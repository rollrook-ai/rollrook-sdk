import { setTimeout as sleep } from "node:timers/promises";
import { MarketError } from "./errors.js";

/** A device code the market handed out for signing the command line in. */
export interface MarketSignIn {
    /** The secret code the command line polls with. */
    device_code: string;
    /** The code the person compares on the site, as `ABCD-EFGH`. */
    user_code: string;
    /** The page where the person approves the code. */
    verify_url: string;
    /** Seconds between polls. */
    interval: number;
    /** Seconds the code stays valid. */
    expires_in: number;
}

/** The account a token belongs to. */
export interface MarketAccount {
    email: string;
    name: string;
}

/** An approved sign-in: the publish token and its account. */
export interface MarketApproval {
    token: string;
    account: MarketAccount;
}

/** One poll of a device code. */
export type MarketTokenPoll =
    | { status: "pending" }
    | ({ status: "approved" } & MarketApproval)
    | { status: "expired" };

/** The account a token belongs to and the publishers it owns. */
export interface MarketIdentity {
    email: string;
    name: string;
    list_publishers: string[];
}

/** A version the market accepted. */
export interface MarketPublishResult {
    id: string;
    version: string;
    /** The plugin's page on the site, absolute. */
    url: string;
}

/** Talks to the plugin market's API on rollrook.com, or the site `ROLLROOK_SITE` names. */
export class MarketClient {
    /** The market's site when `ROLLROOK_SITE` is not set. */
    static readonly DEFAULT_SITE = "https://rollrook.com";

    /** The environment variable naming another site. */
    static readonly SITE_VARIABLE = "ROLLROOK_SITE";

    /** The largest package the market takes. */
    static readonly MAX_PACKAGE_BYTES = 20 * 1024 * 1024;

    /** The answer to a sign-in request or an approved poll. */
    static readonly STATUS_OK = 200;
    /** A published version. */
    static readonly STATUS_CREATED = 201;
    /** A sign-in still waiting for approval. */
    static readonly STATUS_ACCEPTED = 202;
    /** A package that failed the market's checks. */
    static readonly STATUS_BAD_REQUEST = 400;
    /** A missing or rejected token. */
    static readonly STATUS_UNAUTHORIZED = 401;
    /** A publisher owned by another account, or reserved. */
    static readonly STATUS_FORBIDDEN = 403;
    /** A version not newer than the latest published. */
    static readonly STATUS_CONFLICT = 409;
    /** A device code expired or unknown. */
    static readonly STATUS_GONE = 410;

    /** Milliseconds in a second. */
    static readonly MS_PER_SECOND = 1000;

    /** The site, without a trailing slash. */
    readonly site: string;

    private readonly token: string | undefined;

    /**
     * @param site - the market's site, as `https://rollrook.com`
     * @param token - the publish token, for the calls that need one
     */
    constructor(site: string, token?: string) {
        this.site = MarketClient.normalize_site(site);
        this.token = token;
    }

    /**
     * @param env - the environment to read `ROLLROOK_SITE` from
     * @returns the market's site, without a trailing slash
     */
    static site_from_env(env: NodeJS.ProcessEnv = process.env): string {
        const site = env[MarketClient.SITE_VARIABLE];
        return MarketClient.normalize_site(site !== undefined && site !== "" ? site : MarketClient.DEFAULT_SITE);
    }

    /**
     * @param site - a site URL, perhaps with a trailing slash
     * @returns the site without trailing slashes
     */
    static normalize_site(site: string): string {
        return site.replace(/\/+$/, "");
    }

    /**
     * Ask the market for a device code.
     *
     * @returns the code to show and poll with
     * @throws MarketError when the market cannot be reached or answers oddly
     */
    async start_sign_in(): Promise<MarketSignIn> {
        const response = await this.request({ method: "POST", path: "/api/v1/cli/sign-in" });
        const body = await MarketClient.read_json(response);
        if (response.status !== MarketClient.STATUS_OK) {
            throw MarketClient.failure({ response, body, action: "start signing in" });
        }
        const device_code = MarketClient.string_field(body, "device_code");
        const user_code = MarketClient.string_field(body, "user_code");
        const verify_url = MarketClient.string_field(body, "verify_url");
        const interval = MarketClient.number_field(body, "interval");
        const expires_in = MarketClient.number_field(body, "expires_in");
        if (
            device_code === undefined
            || user_code === undefined
            || verify_url === undefined
            || interval === undefined
            || expires_in === undefined
        ) {
            throw new MarketError(`${this.site} answered the sign-in request with something unexpected`, { status: response.status });
        }
        return {
            device_code,
            user_code,
            verify_url: new URL(verify_url, `${this.site}/`).href,
            interval,
            expires_in,
        };
    }

    /**
     * Poll a device code once.
     *
     * @param device_code - the code {@link MarketClient.start_sign_in} returned
     * @returns pending, approved with the token, or expired
     * @throws MarketError when the market cannot be reached or answers oddly
     */
    async poll_token(device_code: string): Promise<MarketTokenPoll> {
        const response = await this.request({
            method: "POST",
            path: "/api/v1/cli/token",
            json: { device_code },
        });
        const body = await MarketClient.read_json(response);
        if (response.status === MarketClient.STATUS_ACCEPTED) {
            return { status: "pending" };
        }
        if (response.status === MarketClient.STATUS_GONE) {
            return { status: "expired" };
        }
        if (response.status !== MarketClient.STATUS_OK) {
            throw MarketClient.failure({ response, body, action: "finish signing in" });
        }
        const token = MarketClient.string_field(body, "token");
        const account: unknown = typeof body === "object" && body !== null ? Reflect.get(body, "account") : undefined;
        const email = MarketClient.string_field(account, "email");
        if (token === undefined || email === undefined) {
            throw new MarketError(`${this.site} approved the sign-in without a token`, { status: response.status });
        }
        return {
            status: "approved",
            token,
            account: {
                email,
                name: MarketClient.string_field(account, "name") ?? "",
            },
        };
    }

    /**
     * Poll a device code at its interval until the person approves it.
     *
     * @param sign_in - the device code and its timing
     * @returns the token and its account
     * @throws MarketError when the code expires first
     */
    async wait_for_token(sign_in: MarketSignIn): Promise<MarketApproval> {
        const deadline = Date.now() + sign_in.expires_in * MarketClient.MS_PER_SECOND;
        const interval_ms = Math.max(0, sign_in.interval) * MarketClient.MS_PER_SECOND;
        while (Date.now() <= deadline) {
            const poll = await this.poll_token(sign_in.device_code);
            if (poll.status === "approved") {
                return {
                    token: poll.token,
                    account: poll.account,
                };
            }
            if (poll.status === "expired") {
                break;
            }
            await sleep(interval_ms);
        }
        throw new MarketError("the sign-in code expired before it was approved; run rollrook-plugin login again", {
            status: MarketClient.STATUS_GONE,
        });
    }

    /**
     * @returns the signed-in account and the publishers it owns
     * @throws MarketError when the token is missing or not accepted
     */
    async whoami(): Promise<MarketIdentity> {
        const response = await this.request({ method: "GET", path: "/api/v1/cli/whoami", is_signed: true });
        const body = await MarketClient.read_json(response);
        if (response.status !== MarketClient.STATUS_OK) {
            throw MarketClient.failure({ response, body, action: "read your account" });
        }
        const publishers: unknown = typeof body === "object" && body !== null ? Reflect.get(body, "publishers") : undefined;
        return {
            email: MarketClient.string_field(body, "email") ?? "",
            name: MarketClient.string_field(body, "name") ?? "",
            list_publishers: Array.isArray(publishers)
                ? publishers.filter((publisher: unknown): publisher is string => typeof publisher === "string")
                : [],
        };
    }

    /**
     * Revoke the token on the market.
     *
     * @throws MarketError when the market refuses or cannot be reached
     */
    async revoke(): Promise<void> {
        const response = await this.request({ method: "DELETE", path: "/api/v1/cli/token", is_signed: true });
        const body = await MarketClient.read_json(response);
        if (!response.ok) {
            throw MarketClient.failure({ response, body, action: "sign out" });
        }
    }

    /**
     * Upload a `.rrplugin` package.
     *
     * @param package_bytes - the package's bytes
     * @returns the id, version and page of the published plugin
     * @throws MarketError when the package is too large, fails the market's checks, or is refused
     */
    async publish(package_bytes: Uint8Array): Promise<MarketPublishResult> {
        if (package_bytes.byteLength > MarketClient.MAX_PACKAGE_BYTES) {
            throw new MarketError(`the package is ${package_bytes.byteLength} bytes; the market takes at most ${MarketClient.MAX_PACKAGE_BYTES}`);
        }
        const response = await this.request({
            method: "POST",
            path: "/api/v1/plugins",
            is_signed: true,
            content_type: "application/zip",
            body: new Blob([package_bytes]),
        });
        const body = await MarketClient.read_json(response);
        if (response.status !== MarketClient.STATUS_CREATED) {
            throw MarketClient.failure({ response, body, action: "publish" });
        }
        const id = MarketClient.string_field(body, "id");
        const version = MarketClient.string_field(body, "version");
        const url = MarketClient.string_field(body, "url");
        if (id === undefined || version === undefined || url === undefined) {
            throw new MarketError(`${this.site} accepted the package but answered with something unexpected`, { status: response.status });
        }
        return {
            id,
            version,
            url: new URL(url, `${this.site}/`).href,
        };
    }

    private async request(options: {
        method: string;
        path: string;
        is_signed?: boolean;
        json?: Record<string, unknown>;
        content_type?: string;
        body?: Blob;
    }): Promise<Response> {
        const map_headers: Record<string, string> = { "Accept": "application/json" };
        if (options.is_signed === true) {
            if (this.token === undefined) {
                throw new MarketError(`not signed in to ${this.site}; run rollrook-plugin login`, {
                    status: MarketClient.STATUS_UNAUTHORIZED,
                });
            }
            map_headers["Authorization"] = `Bearer ${this.token}`;
        }
        let body: Blob | string | undefined = options.body;
        if (options.json !== undefined) {
            map_headers["Content-Type"] = "application/json";
            body = JSON.stringify(options.json);
        } else if (options.content_type !== undefined) {
            map_headers["Content-Type"] = options.content_type;
        }
        try {
            return await fetch(`${this.site}${options.path}`, {
                method: options.method,
                headers: map_headers,
                ...(body === undefined ? {} : { body }),
            });
        } catch (err: unknown) {
            if (err instanceof TypeError) {
                const reason = err.cause instanceof Error ? err.cause.message : err.message;
                throw new MarketError(`could not reach ${this.site}: ${reason}`, { cause: err });
            }
            throw err;
        }
    }

    private static async read_json(response: Response): Promise<unknown> {
        const text = await response.text();
        if (text === "") {
            return undefined;
        }
        try {
            return JSON.parse(text);
        } catch (err: unknown) {
            if (err instanceof SyntaxError) {
                return undefined;
            }
            throw err;
        }
    }

    private static failure(options: { response: Response; body: unknown; action: string }): MarketError {
        const status = options.response.status;
        const server_error = MarketClient.string_field(options.body, "error");
        const reason = server_error === undefined ? "" : `: ${server_error}`;
        let message: string;
        switch (status) {
            case MarketClient.STATUS_BAD_REQUEST: {
                const problems: unknown = typeof options.body === "object" && options.body !== null
                    ? Reflect.get(options.body, "problems")
                    : undefined;
                const list_lines = Array.isArray(problems) ? problems.map((problem: unknown) => `  - ${MarketClient.describe_problem(problem)}`) : [];
                message = list_lines.length > 0
                    ? `the market's checks refused the package${reason}\n${list_lines.join("\n")}`
                    : `the market refused to ${options.action}${reason}`;
                break;
            }
            case MarketClient.STATUS_UNAUTHORIZED:
                message = `the market did not accept your sign-in${reason}; run rollrook-plugin login`;
                break;
            case MarketClient.STATUS_FORBIDDEN:
                message = server_error ?? `the market does not let your account ${options.action} this; the publisher belongs to another account or is reserved`;
                break;
            case MarketClient.STATUS_CONFLICT:
                message = server_error ?? "this version is not newer than the latest one published; raise version in rollrook-plugin.json";
                break;
            default:
                message = `the market could not ${options.action} (HTTP ${status})${reason}`;
        }
        return new MarketError(message, { status });
    }

    private static describe_problem(problem: unknown): string {
        if (typeof problem === "string") {
            return problem;
        }
        const message = MarketClient.string_field(problem, "message");
        const field = MarketClient.string_field(problem, "field") ?? MarketClient.string_field(problem, "path");
        if (message !== undefined) {
            return field === undefined ? message : `${field}: ${message}`;
        }
        return JSON.stringify(problem);
    }

    private static string_field(record: unknown, key: string): string | undefined {
        const value: unknown = typeof record === "object" && record !== null ? Reflect.get(record, key) : undefined;
        return typeof value === "string" ? value : undefined;
    }

    private static number_field(record: unknown, key: string): number | undefined {
        const value: unknown = typeof record === "object" && record !== null ? Reflect.get(record, key) : undefined;
        return typeof value === "number" && Number.isFinite(value) ? value : undefined;
    }
}
