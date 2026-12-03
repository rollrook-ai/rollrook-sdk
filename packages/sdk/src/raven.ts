import { Bridge } from "./bridge.js";
import type { Events, Unsubscribe } from "./events.js";
import type { JsonObject, RavenAnswer, RavenTurn } from "./types.js";
import { Wire } from "./wire.js";

/** Options for waiting on Raven's answer. */
export interface RavenWaitOptions {
    /** Stops the wait; the promise then rejects with the signal's reason. */
    signal?: AbortSignal;
    /** Called with each partial answer while Raven works. */
    on_progress?: (answer: RavenAnswer) => void;
}

/**
 * Ask Raven, RollRook's assistant, in conversations the plugin starts or
 * continues. They appear in Raven's list as the plugin's. Needs the `raven`
 * permission.
 */
export class RavenApi {
    /** How often a wait checks the answer, besides listening for `raven.turn`. */
    static readonly POLL_INTERVAL_MS = 3000;

    private readonly events: Events;

    /**
     * @param events - the event hub `raven.turn` arrives on
     */
    constructor(events: Events) {
        this.events = events;
    }

    /**
     * Send a prompt as the user would.
     *
     * @param prompt - what to ask
     * @param conversation_id - a conversation the plugin started, to continue it; a new one otherwise
     * @returns the conversation's id
     */
    async ask(prompt: string, conversation_id?: string): Promise<string> {
        const params: JsonObject = { prompt };
        if (conversation_id !== undefined) {
            params["conversationId"] = conversation_id;
        }
        const record = Wire.record(await Bridge.call("raven.ask", params), "raven.ask reply");
        return Wire.string(record, "conversationId", "raven.ask reply");
    }

    /**
     * @param conversation_id - a conversation the plugin started
     * @returns Raven's last answer in it and whether a turn still runs
     */
    async answer(conversation_id: string): Promise<RavenAnswer> {
        return Wire.raven_answer(await Bridge.call("raven.answer", { conversationId: conversation_id }));
    }

    /**
     * Show the conversation in Raven.
     *
     * @param conversation_id - a conversation the plugin started
     */
    async open(conversation_id: string): Promise<void> {
        await Bridge.call("raven.open", { conversationId: conversation_id });
    }

    /**
     * Wait until Raven finishes the conversation's current turn.
     *
     * @param conversation_id - a conversation the plugin started
     * @param options - an abort signal and a progress callback
     * @returns the finished answer
     */
    wait(conversation_id: string, options: RavenWaitOptions = {}): Promise<RavenAnswer> {
        return new Promise<RavenAnswer>((resolve, reject) => {
            const signal = options.signal;
            if (signal?.aborted === true) {
                reject(signal.reason);
                return;
            }
            let unsubscribe: Unsubscribe | undefined = undefined;
            let poll_timer: ReturnType<typeof setInterval> | undefined = undefined;
            const finish = (): void => {
                unsubscribe?.();
                clearInterval(poll_timer);
                signal?.removeEventListener("abort", on_abort);
            };
            const on_abort = (): void => {
                finish();
                reject(signal?.reason);
            };
            const on_answer = (answer: RavenAnswer): void => {
                options.on_progress?.(answer);
                if (!answer.is_running) {
                    finish();
                    resolve(answer);
                }
            };
            const on_turn = (turn: RavenTurn): void => {
                if (turn.conversation_id === conversation_id) {
                    on_answer({
                        is_running: turn.is_running,
                        answer: turn.answer,
                    });
                }
            };
            const poll = (): void => {
                this.answer(conversation_id).then(on_answer, (err: unknown) => {
                    finish();
                    reject(err);
                });
            };
            signal?.addEventListener("abort", on_abort);
            unsubscribe = this.events.on("raven.turn", on_turn);
            poll_timer = setInterval(poll, RavenApi.POLL_INTERVAL_MS);
        });
    }
}
