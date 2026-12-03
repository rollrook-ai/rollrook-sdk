import { Cli } from "./cli.js";

process.exitCode = await Cli.run(process.argv.slice(2));
