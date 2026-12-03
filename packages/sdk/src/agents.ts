import { Bridge } from "./bridge.js";
import type { AgentSession } from "./types.js";
import { Wire } from "./wire.js";

/** The code agent sessions RollRook watches. Needs the `agents.read` permission. */
export class AgentsApi {
    /**
     * @returns the sessions RollRook knows of
     */
    async list(): Promise<AgentSession[]> {
        const record = Wire.record(await Bridge.call("agents.list"), "agents.list reply");
        return Wire.array(record, "agents", "agents.list reply").map((agent: unknown) => Wire.agent_session(agent));
    }
}
