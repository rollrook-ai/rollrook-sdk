import { Bridge } from "./bridge.js";
import type { UsageSnapshot } from "./types.js";
import { Wire } from "./wire.js";

/**
 * The plan limits of the user's code agent accounts. Needs the `agents.read`
 * permission. Each read arrives as the `usage.changed` event.
 */
export class UsageApi {
    /**
     * @returns each account with its limits, and when they are read next
     */
    async list(): Promise<UsageSnapshot> {
        return Wire.usage_snapshot(await Bridge.call("usage.list"));
    }

    /** Read the limits again now; the result arrives as `usage.changed`. */
    async refresh(): Promise<void> {
        await Bridge.call("usage.refresh");
    }
}
