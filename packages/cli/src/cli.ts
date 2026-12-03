import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { CredentialStore } from "./credentials.js";
import { CliError, MarketError } from "./errors.js";
import { ManifestValidator } from "./manifest.js";
import type { ManifestProblem } from "./manifest.js";
import { MarketClient } from "./market.js";
import { PluginPacker } from "./packer.js";
import type { PackResult } from "./packer.js";
import { PluginProject } from "./project.js";
import { Scaffolder } from "./scaffold.js";
import type { CreateOptions } from "./scaffold.js";

/** The `rollrook-plugin` command line. */
export class Cli {
    /** The command's name. */
    static readonly COMMAND = "rollrook-plugin";

    /** The exit status of a failed command. */
    static readonly EXIT_FAILURE = 1;

    /** The help text. */
    static readonly USAGE = `Usage: rollrook-plugin <command> [options]

Commands:
  create <dir> [--name <name>] [--id <id>]   Create a plugin from the template
  dev [dir]                                  Build on every change and link the build into RollRook
  build [dir]                                Build the plugin into dist/
  pack [dir] [--out <file>] [--no-build]     Check the manifest and write <id>-<version>.rrplugin
  validate [dir]                             Check rollrook-plugin.json
  login                                      Sign in to the plugin market in the browser
  logout                                     Sign out of the plugin market
  whoami                                     Show the account signed in to the plugin market
  publish [dir] [--no-build]                 Build, check, pack and publish to the plugin market

Options:
  -h, --help       Show this help
  -v, --version    Show the version

The plugin market is https://rollrook.com unless ROLLROOK_SITE names another site.`;

    /** The command that opens a URL in the browser, by platform. */
    static readonly map_openers: Partial<Record<NodeJS.Platform, { command: string; list_args: string[] }>> = {
        darwin: { command: "open", list_args: [] },
        linux: { command: "xdg-open", list_args: [] },
        win32: { command: "cmd", list_args: ["/c", "start", ""] },
    };

    /**
     * Run one command.
     *
     * @param list_args - the arguments after the command's name
     * @returns the exit status
     */
    static async run(list_args: string[]): Promise<number> {
        try {
            return await Cli.dispatch(list_args);
        } catch (err: unknown) {
            if (err instanceof CliError) {
                console.error(`${Cli.COMMAND}: ${err.message}`);
                return Cli.EXIT_FAILURE;
            }
            throw err;
        }
    }

    private static async dispatch(list_args: string[]): Promise<number> {
        const { values, positionals } = parseArgs({
            args: list_args,
            allowPositionals: true,
            options: {
                "help": { type: "boolean", short: "h" },
                "version": { type: "boolean", short: "v" },
                "name": { type: "string" },
                "id": { type: "string" },
                "out": { type: "string" },
                "no-build": { type: "boolean" },
            },
        });
        const [command, target] = positionals;
        if (values.version === true) {
            console.log(Scaffolder.own_version());
            return 0;
        }
        if (values.help === true || command === undefined || command === "help") {
            console.log(Cli.USAGE);
            return 0;
        }
        const dir = target ?? ".";
        switch (command) {
            case "create":
                if (target === undefined) {
                    throw new CliError("create needs a folder: rollrook-plugin create <dir>");
                }
                return Cli.create({
                    dir: target,
                    ...(values.name === undefined ? {} : { name: values.name }),
                    ...(values.id === undefined ? {} : { id: values.id }),
                });
            case "dev":
                return Cli.dev(dir);
            case "build":
                return Cli.build(dir);
            case "pack":
                return Cli.pack({ dir, out_file: values.out, should_build: values["no-build"] !== true });
            case "validate":
                return Cli.validate(dir);
            case "login":
                return Cli.login();
            case "logout":
                return Cli.logout();
            case "whoami":
                return Cli.whoami();
            case "publish":
                return Cli.publish({ dir, should_build: values["no-build"] !== true });
            default:
                throw new CliError(`unknown command ${command}\n\n${Cli.USAGE}`);
        }
    }

    private static create(options: CreateOptions): number {
        const result = Scaffolder.create(options);
        const shown_dir = relative(process.cwd(), result.dir) || ".";
        console.log(`Created ${result.name} (${result.id}) in ${result.dir}

Next:
  cd ${shown_dir}
  npm install
  npm run dev        develop in the browser against the mock host
  npm run link       build on every change and link the plugin into RollRook
  npm run pack       write the .rrplugin package

To publish to the plugin market, sign in once with npx rollrook-plugin login,
then run npm run publish:market.`);
        return 0;
    }

    private static async dev(dir: string): Promise<number> {
        const project = new PluginProject(dir);
        project.manifest();
        const url = project.link_url();
        const stop = await project.watch({
            on_built: (is_first: boolean) => {
                if (!is_first) {
                    console.log("Rebuilt; RollRook reloads the plugin.");
                    return;
                }
                console.log(`Built into ${project.package_folder()}`);
                Cli.open_link(url);
            },
            on_error: (error: Error) => console.error(`${Cli.COMMAND}: build failed: ${error.message}`),
        });
        await new Promise<void>((resolve_wait) => {
            process.once("SIGINT", () => resolve_wait());
            process.once("SIGTERM", () => resolve_wait());
        });
        await stop();
        return 0;
    }

    private static async build(dir: string): Promise<number> {
        const project = new PluginProject(dir);
        project.manifest();
        await project.build();
        return Cli.print_report(ManifestValidator.read(project.package_folder()).list_problems);
    }

    private static async pack(options: { dir: string; out_file: string | undefined; should_build: boolean }): Promise<number> {
        const result = await Cli.pack_project(options);
        console.log(`Packed ${result.list_files.length} files into ${result.out_file}`);
        return 0;
    }

    private static async pack_project(options: { dir: string; out_file: string | undefined; should_build: boolean }): Promise<PackResult> {
        const project = new PluginProject(options.dir);
        const manifest = project.manifest();
        if (options.should_build && project.uses_vite()) {
            await project.build();
        }
        const folder = project.package_folder();
        if (!existsSync(folder)) {
            throw new CliError(`${folder} does not exist; build the plugin first`);
        }
        const out_file = resolve(options.out_file ?? join(project.root, PluginPacker.file_name(manifest)));
        const result = PluginPacker.pack({ folder, out_file });
        Cli.print_report(ManifestValidator.read(folder).list_problems);
        return result;
    }

    private static validate(dir: string): number {
        const project = new PluginProject(dir);
        let status = Cli.print_report(ManifestValidator.read(project.root).list_problems);
        const folder = project.package_folder();
        if (folder !== project.root && existsSync(join(folder, ManifestValidator.MANIFEST_FILE))) {
            status = Math.max(status, Cli.print_report(ManifestValidator.read(folder).list_problems));
        }
        if (status === 0) {
            console.log(`${ManifestValidator.MANIFEST_FILE} is valid.`);
        }
        return status;
    }

    private static async login(): Promise<number> {
        const store = new CredentialStore();
        const client = new MarketClient(MarketClient.site_from_env());
        const sign_in = await client.start_sign_in();
        console.log(`Signing in to ${client.site}.

Your code: ${sign_in.user_code}

Approve it at ${sign_in.verify_url}`);
        Cli.open_in_browser(sign_in.verify_url);
        console.log("Waiting for approval...");
        const approval = await client.wait_for_token(sign_in);
        store.save(client.site, {
            token: approval.token,
            email: approval.account.email,
        });
        console.log(`Signed in to ${client.site} as ${approval.account.email}.`);
        return 0;
    }

    private static async logout(): Promise<number> {
        const store = new CredentialStore();
        const site = MarketClient.site_from_env();
        const credential = store.read(site);
        if (credential === undefined) {
            console.log(`Not signed in to ${site}.`);
            return 0;
        }
        try {
            await new MarketClient(site, credential.token).revoke();
        } catch (err: unknown) {
            if (!(err instanceof MarketError)) {
                throw err;
            }
            if (err.status !== MarketClient.STATUS_UNAUTHORIZED) {
                console.warn(`${Cli.COMMAND}: the token was forgotten here but may still be valid on the market: ${err.message}`);
            }
        } finally {
            store.forget(site);
        }
        console.log(`Signed out of ${site} (${credential.email}).`);
        return 0;
    }

    private static async whoami(): Promise<number> {
        const client = Cli.signed_in_client();
        const identity = await client.whoami();
        const name = identity.name === "" ? "" : ` (${identity.name})`;
        const publishers = identity.list_publishers.length === 0 ? "none yet" : identity.list_publishers.join(", ");
        console.log(`${identity.email}${name} on ${client.site}
Publishers: ${publishers}`);
        return 0;
    }

    private static async publish(options: { dir: string; should_build: boolean }): Promise<number> {
        const client = Cli.signed_in_client();
        const result = await Cli.pack_project({ ...options, out_file: undefined });
        console.log(`Packed ${result.list_files.length} files into ${result.out_file}`);
        console.log(`Publishing ${result.manifest.id} ${result.manifest.version} to ${client.site}...`);
        const published = await client.publish(readFileSync(result.out_file));
        console.log(`Published ${published.id} ${published.version}: ${published.url}`);
        return 0;
    }

    private static signed_in_client(): MarketClient {
        const site = MarketClient.site_from_env();
        const credential = new CredentialStore().read(site);
        if (credential === undefined) {
            throw new CliError(`not signed in to ${site}; run rollrook-plugin login first`);
        }
        return new MarketClient(site, credential.token);
    }

    private static open_in_browser(url: string): void {
        const opener = Cli.map_openers[process.platform];
        if (opener === undefined) {
            return;
        }
        const child = spawn(opener.command, [...opener.list_args, url], { stdio: "ignore", detached: true });
        child.on("error", () => console.log("Open the link above in a browser."));
        child.unref();
    }

    private static print_report(list_problems: ManifestProblem[]): number {
        for (const problem of list_problems) {
            const line = `${problem.severity}: ${problem.field}: ${problem.message}`;
            if (problem.severity === "error") {
                console.error(line);
            } else {
                console.warn(line);
            }
        }
        return list_problems.some((problem: ManifestProblem) => problem.severity === "error") ? Cli.EXIT_FAILURE : 0;
    }

    private static open_link(url: string): void {
        if (process.platform !== "darwin") {
            console.log(`Open this link on the Mac running RollRook:\n  ${url}`);
            return;
        }
        console.log("Linking into RollRook; allow the plugin's permissions there.");
        const child = spawn("open", [url], { stdio: "inherit" });
        child.on("error", (error: Error) => console.error(`${Cli.COMMAND}: could not open ${url}: ${error.message}`));
    }
}
