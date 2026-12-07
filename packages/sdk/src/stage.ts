import { Bridge } from "./bridge.js";
import type { StageFocus } from "./types.js";
import { Wire } from "./wire.js";

/**
 * Where the user is in RollRook: the app's window or the RollRook page in
 * front of the stage. Needs `stage:focus`; window titles need
 * `stage:window-titles` as well. RollRook pushes each change as the
 * `stage.focus` event, only when the value it gives this plugin changes, so
 * a plugin never needs to poll.
 */
export class StageApi {
    /**
     * @returns what is in front of the stage now
     */
    async focus(): Promise<StageFocus> {
        return Wire.stage_focus(await Bridge.call("stage.focus"));
    }

    /**
     * Whether two focus values say the same; what `stage.focus` already
     * spares a plugin, for comparing values it keeps.
     *
     * @param first - one value
     * @param second - the other
     * @returns true when they name the same window or page
     */
    static is_same(first: StageFocus, second: StageFocus): boolean {
        if (first.kind === "window" && second.kind === "window") {
            return first.bundle_id === second.bundle_id && first.app_name === second.app_name && first.title === second.title;
        }
        if (first.kind === "page" && second.kind === "page") {
            return first.page === second.page
                && first.agent_id === second.agent_id
                && first.plugin_id === second.plugin_id
                && first.view_id === second.view_id;
        }
        return first.kind === second.kind;
    }
}
