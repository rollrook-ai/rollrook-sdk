import { Bridge } from "./bridge.js";
import type { FetchRequest, FetchResponse, JsonObject } from "./types.js";
import { Wire } from "./wire.js";

/**
 * Fetch over https through RollRook. The page itself cannot reach the
 * network; each host must be granted with a `net:<host>` permission.
 */
export class NetApi {
    /**
     * @param request - the request to send
     * @returns the response, its body as text
     */
    async fetch(request: FetchRequest): Promise<FetchResponse> {
        const params: JsonObject = { url: request.url };
        if (request.method !== undefined) {
            params["method"] = request.method;
        }
        if (request.map_headers !== undefined) {
            params["headers"] = { ...request.map_headers };
        }
        if (request.body !== undefined) {
            params["body"] = request.body;
        }
        return Wire.fetch_response(await Bridge.call("net.fetch", params));
    }
}
