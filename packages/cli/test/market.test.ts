import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Cli, CredentialStore, ManifestValidator, MarketClient, MarketError } from "../src/index.js";

vi.mock("node:child_process", async (import_original) => {
    const original = await import_original<typeof import("node:child_process")>();
    return {
        ...original,
        spawn: vi.fn(() => ({ on: vi.fn(), unref: vi.fn() })),
    };
});

const MANIFEST = {
    id: "octo.pomodoro",
    name: "Pomodoro",
    publisher: "octo",
    description: "A tomato timer.",
    version: "1.2.0",
    main: "index.html",
};

const TOKEN = "rrt_secret";

interface RecordedRequest {
    method: string;
    url: string;
    map_headers: Record<string, string | string[] | undefined>;
    body: Buffer;
}

interface Reply {
    status: number;
    body?: unknown;
}

let scratch = "";
let server: Server | undefined;
let site = "";
let list_requests: RecordedRequest[] = [];
let map_saved_env: Record<string, string | undefined> = {};

async function start_market(route: (request: RecordedRequest) => Reply): Promise<void> {
    server = createServer((incoming: IncomingMessage, outgoing: ServerResponse) => {
        const list_chunks: Buffer[] = [];
        incoming.on("data", (chunk: Buffer) => list_chunks.push(chunk));
        incoming.on("end", () => {
            const request: RecordedRequest = {
                method: incoming.method ?? "",
                url: incoming.url ?? "",
                map_headers: incoming.headers,
                body: Buffer.concat(list_chunks),
            };
            list_requests.push(request);
            const reply = route(request);
            outgoing.writeHead(reply.status, { "Content-Type": "application/json" });
            outgoing.end(reply.body === undefined ? "" : JSON.stringify(reply.body));
        });
    });
    await new Promise<void>((resolve_listen) => server?.listen(0, "127.0.0.1", () => resolve_listen()));
    const address: AddressInfo | string | null = server.address();
    if (address === null || typeof address === "string") {
        throw new Error("the test market has no port");
    }
    site = `http://127.0.0.1:${address.port}`;
    process.env["ROLLROOK_SITE"] = site;
}

function sign_in_reply(): Reply {
    return {
        status: 200,
        body: {
            device_code: "device-1",
            user_code: "ABCD-EFGH",
            verify_url: `${site}/cli?code=ABCD-EFGH`,
            interval: 0,
            expires_in: 600,
        },
    };
}

function write_plugin(folder: string, manifest: object): void {
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, ManifestValidator.MANIFEST_FILE), JSON.stringify(manifest));
    writeFileSync(join(folder, "index.html"), "<!doctype html><p>hi</p>");
}

function captured_output(spy: { mock: { calls: unknown[][] } }): string {
    return spy.mock.calls.map((call: unknown[]) => call.join(" ")).join("\n");
}

beforeEach(() => {
    scratch = mkdtempSync(join(tmpdir(), "rollrook-market-"));
    list_requests = [];
    map_saved_env = {
        XDG_CONFIG_HOME: process.env["XDG_CONFIG_HOME"],
        ROLLROOK_SITE: process.env["ROLLROOK_SITE"],
    };
    process.env["XDG_CONFIG_HOME"] = join(scratch, "config");
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(async () => {
    vi.restoreAllMocks();
    for (const [name, value] of Object.entries(map_saved_env)) {
        if (value === undefined) {
            delete process.env[name];
        } else {
            process.env[name] = value;
        }
    }
    await new Promise<void>((resolve_close) => {
        if (server === undefined) {
            resolve_close();
            return;
        }
        server.close(() => resolve_close());
    });
    server = undefined;
    rmSync(scratch, { recursive: true, force: true });
});

describe("CredentialStore", () => {
    it("finds the file under XDG_CONFIG_HOME, or ~/.config", () => {
        expect(CredentialStore.default_path({ XDG_CONFIG_HOME: "/x" })).toBe("/x/rollrook/plugin-cli.json");
        expect(CredentialStore.default_path({ HOME: "/home/me" })).toBe("/home/me/.config/rollrook/plugin-cli.json");
    });

    it("keeps one token per site in a file only its owner reads", () => {
        const path = join(scratch, "config", "rollrook", "plugin-cli.json");
        const store = new CredentialStore(path);
        expect(store.read("https://rollrook.com")).toBeUndefined();
        store.save("https://rollrook.com", { token: "a", email: "me@example.com" });
        store.save("http://127.0.0.1:8650", { token: "b", email: "dev@example.com" });
        expect(statSync(path).mode & 0o777).toBe(0o600);
        expect(statSync(dirname(path)).mode & 0o777).toBe(0o700);
        expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({
            site: {
                "https://rollrook.com": { token: "a", email: "me@example.com" },
                "http://127.0.0.1:8650": { token: "b", email: "dev@example.com" },
            },
        });
        expect(store.forget("https://rollrook.com")).toBe(true);
        expect(store.forget("https://rollrook.com")).toBe(false);
        expect(store.read("https://rollrook.com")).toBeUndefined();
        expect(store.read("http://127.0.0.1:8650")).toEqual({ token: "b", email: "dev@example.com" });
    });
});

describe("MarketClient", () => {
    it("takes the site from ROLLROOK_SITE without a trailing slash", () => {
        expect(MarketClient.site_from_env({})).toBe("https://rollrook.com");
        expect(MarketClient.site_from_env({ ROLLROOK_SITE: "http://127.0.0.1:8650/" })).toBe("http://127.0.0.1:8650");
    });
});

describe("rollrook-plugin login", () => {
    it("polls until the code is approved and saves the token", async () => {
        let poll_count = 0;
        await start_market((request: RecordedRequest) => {
            if (request.url === "/api/v1/cli/sign-in") {
                return sign_in_reply();
            }
            poll_count += 1;
            expect(JSON.parse(request.body.toString("utf8"))).toEqual({ device_code: "device-1" });
            if (poll_count < 3) {
                return { status: 202, body: { status: "pending" } };
            }
            return { status: 200, body: { status: "approved", token: TOKEN, account: { email: "me@example.com", name: "Me" } } };
        });
        expect(await Cli.run(["login"])).toBe(0);
        expect(poll_count).toBe(3);
        expect(new CredentialStore().read(site)).toEqual({ token: TOKEN, email: "me@example.com" });
        const output = captured_output(vi.mocked(console.log));
        expect(output).toContain("ABCD-EFGH");
        expect(output).toContain(`${site}/cli?code=ABCD-EFGH`);
        const { spawn } = await import("node:child_process");
        expect(vi.mocked(spawn).mock.calls.at(-1)?.[1]).toContain(`${site}/cli?code=ABCD-EFGH`);
    });

    it("stops when the code expires", async () => {
        await start_market((request: RecordedRequest) => {
            if (request.url === "/api/v1/cli/sign-in") {
                return sign_in_reply();
            }
            return { status: 410, body: { error: "expired" } };
        });
        expect(await Cli.run(["login"])).toBe(Cli.EXIT_FAILURE);
        expect(captured_output(vi.mocked(console.error))).toContain("expired");
        expect(existsSync(CredentialStore.default_path())).toBe(false);
    });

    it("signs out by revoking the token and forgetting it", async () => {
        await start_market(() => ({ status: 200, body: { revoked: true } }));
        new CredentialStore().save(site, { token: TOKEN, email: "me@example.com" });
        expect(await Cli.run(["logout"])).toBe(0);
        expect(list_requests[0]?.method).toBe("DELETE");
        expect(list_requests[0]?.map_headers["authorization"]).toBe(`Bearer ${TOKEN}`);
        expect(new CredentialStore().read(site)).toBeUndefined();
    });
});

describe("rollrook-plugin publish", () => {
    it("asks to sign in first", async () => {
        await start_market(() => ({ status: 500 }));
        write_plugin(join(scratch, "plugin"), MANIFEST);
        expect(await Cli.run(["publish", join(scratch, "plugin")])).toBe(Cli.EXIT_FAILURE);
        expect(captured_output(vi.mocked(console.error))).toContain("rollrook-plugin login");
        expect(list_requests).toEqual([]);
    });

    it("uploads the package and prints its page", async () => {
        await start_market(() => ({ status: 201, body: { id: "octo.pomodoro", version: "1.2.0", url: "/plugins/octo.pomodoro" } }));
        new CredentialStore().save(site, { token: TOKEN, email: "me@example.com" });
        write_plugin(join(scratch, "plugin"), MANIFEST);
        expect(await Cli.run(["publish", join(scratch, "plugin")])).toBe(0);
        const request = list_requests[0];
        expect(request?.method).toBe("POST");
        expect(request?.url).toBe("/api/v1/plugins");
        expect(request?.map_headers["authorization"]).toBe(`Bearer ${TOKEN}`);
        expect(request?.map_headers["content-type"]).toBe("application/zip");
        expect(request?.body.subarray(0, 2).toString("latin1")).toBe("PK");
        expect(captured_output(vi.mocked(console.log))).toContain(`${site}/plugins/octo.pomodoro`);
    });

    it("lists the problems the market's checks found", async () => {
        await start_market(() => ({ status: 400, body: { error: "checks failed", problems: ["description is too long", "no view"] } }));
        new CredentialStore().save(site, { token: TOKEN, email: "me@example.com" });
        write_plugin(join(scratch, "plugin"), MANIFEST);
        expect(await Cli.run(["publish", join(scratch, "plugin")])).toBe(Cli.EXIT_FAILURE);
        const output = captured_output(vi.mocked(console.error));
        expect(output).toContain("  - description is too long");
        expect(output).toContain("  - no view");
    });

    it("explains a version that is not newer", async () => {
        await start_market(() => ({ status: 409, body: { error: "1.2.0 is not newer than 1.2.0" } }));
        new CredentialStore().save(site, { token: TOKEN, email: "me@example.com" });
        write_plugin(join(scratch, "plugin"), MANIFEST);
        const client = new MarketClient(site, TOKEN);
        await expect(client.publish(new Uint8Array([1]))).rejects.toMatchObject({ status: 409 });
        await expect(client.publish(new Uint8Array([1]))).rejects.toBeInstanceOf(MarketError);
        expect(await Cli.run(["publish", join(scratch, "plugin")])).toBe(Cli.EXIT_FAILURE);
        expect(captured_output(vi.mocked(console.error))).toContain("not newer than the latest one published");
    });

    it("suggests signing in again when the token is refused", async () => {
        await start_market(() => ({ status: 401, body: { error: "invalid token" } }));
        new CredentialStore().save(site, { token: TOKEN, email: "me@example.com" });
        write_plugin(join(scratch, "plugin"), MANIFEST);
        expect(await Cli.run(["publish", join(scratch, "plugin")])).toBe(Cli.EXIT_FAILURE);
        expect(captured_output(vi.mocked(console.error))).toContain("rollrook-plugin login");
    });
});
