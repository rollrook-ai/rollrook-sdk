import { BridgeUnavailableError, RollRookError } from "./errors.js";
import type { JsonObject } from "./types.js";
import { Wire } from "./wire.js";

/** What the page posts to RollRook's message handler. */
export interface BridgeMessage {
    method: string;
    params: JsonObject;
}

/** The message handler RollRook installs: `window.webkit.messageHandlers.rollrook`. */
export interface BridgeHandler {
    postMessage(message: BridgeMessage): Promise<unknown>;
}

/**
 * The one channel between a plugin page and RollRook. Every module of the SDK
 * calls through it; plugins rarely need it directly.
 */
export class Bridge {
    /** The name of RollRook's script message handler. */
    static readonly HANDLER_NAME = "rollrook";

    /** The property a mock host sets on its handler, so the SDK can tell it from RollRook. */
    static readonly MOCK_MARKER = "isMock";

    /** The bridge protocol this SDK speaks. */
    static readonly PROTOCOL = 1;

    /**
     * Find RollRook's message handler on the page.
     *
     * @returns the handler, or undefined outside RollRook and without a mock host
     */
    static handler(): BridgeHandler | undefined {
        const webkit: unknown = Reflect.get(globalThis, "webkit");
        if (!Wire.is_record(webkit)) {
            return undefined;
        }
        const map_handlers = webkit["messageHandlers"];
        if (!Wire.is_record(map_handlers)) {
            return undefined;
        }
        const handler = map_handlers[Bridge.HANDLER_NAME];
        return Bridge.is_handler(handler) ? handler : undefined;
    }

    /**
     * Whether the page can reach a host, RollRook's or a mock's.
     *
     * @returns true when a handler is installed
     */
    static is_available(): boolean {
        return Bridge.handler() !== undefined;
    }

    /**
     * Whether the page runs inside RollRook itself, not a mock host.
     *
     * @returns true when RollRook's own handler is installed
     */
    static is_native(): boolean {
        const handler = Bridge.handler();
        return handler !== undefined && Reflect.get(handler, Bridge.MOCK_MARKER) !== true;
    }

    /**
     * Call a bridge method.
     *
     * @param method - the method's name, e.g. `storage.get`
     * @param params - the method's parameters
     * @returns the method's result, unchecked
     * @throws RollRookError, of the subclass matching the host's error code
     */
    static async call(method: string, params: JsonObject = {}): Promise<unknown> {
        const handler = Bridge.handler();
        if (handler === undefined) {
            throw new BridgeUnavailableError(method);
        }
        try {
            return await handler.postMessage({
                method,
                params,
            });
        } catch (err: unknown) {
            if (err instanceof RollRookError) {
                throw err;
            }
            throw RollRookError.from_rejection(err, method);
        }
    }

    private static is_handler(value: unknown): value is BridgeHandler {
        return Wire.is_record(value) && typeof value["postMessage"] === "function";
    }
}
