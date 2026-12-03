import { Bridge } from "./bridge.js";
import type { UsageAccount } from "./types.js";
import { Wire } from "./wire.js";

/** The plan limits of the user's code agent accounts. Needs the `agents.read` permission. */
export class UsageApi {
    /**
     * @returns each signed-in account with its limits
     */
    async list(): Promise<UsageAccount[]> {
        const record = Wire.record(await Bridge.call("usage.list"), "usage.list reply");
        return Wire.array(record, "accounts", "usage.list reply").map((account: unknown) => Wire.usage_account(account));
    }
}
