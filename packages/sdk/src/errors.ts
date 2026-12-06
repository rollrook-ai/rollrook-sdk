/**
 * The kind of failure a bridge call reports, taken from the code that begins
 * the host's error message. `unavailable` is the SDK's own: the page is not
 * running inside RollRook and no mock host is installed.
 */
export type ErrorCode = "permission" | "invalid" | "unknown" | "failed" | "unavailable";

/**
 * A failed call to RollRook. Every error the SDK throws is one of its
 * subclasses, so a `catch` can narrow on the class or on `code`.
 */
export class RollRookError extends Error {
    /** The failure's code, as the host reported it. */
    readonly code: ErrorCode;

    /** The bridge method that failed, or undefined when the failure is not a call's. */
    readonly method: string | undefined;

    /**
     * @param code - the failure's code
     * @param message - the host's message, without the code
     * @param method - the bridge method that failed
     * @param options - the error's cause, when it has one
     */
    constructor(code: ErrorCode, message: string, method?: string, options?: ErrorOptions) {
        super(message, options);
        this.name = "RollRookError";
        this.code = code;
        this.method = method;
    }

    /**
     * Turn whatever a rejected bridge call delivered into the matching error.
     * The host rejects with a message that begins with `permission:`,
     * `invalid:`, `unknown:` or `failed:`; anything else counts as `failed`.
     *
     * @param reason - the rejection value
     * @param method - the method that was called
     * @returns the typed error
     */
    static from_rejection(reason: unknown, method: string): RollRookError {
        const text = RollRookError.text_of(reason);
        const match = RollRookError.CODE_PATTERN.exec(text);
        const code = match?.[1];
        const detail = (match?.[2] ?? text).trim();
        switch (code) {
            case "permission":
                return new PermissionError(detail, method);
            case "invalid":
                return new InvalidParamsError(detail, method);
            case "unknown":
                return new UnknownMethodError(detail, method);
            default:
                return new FailedError(detail, method);
        }
    }

    private static readonly CODE_PATTERN = /^\s*(permission|invalid|unknown|failed):\s*([\s\S]*)$/;

    private static text_of(reason: unknown): string {
        if (reason instanceof Error) {
            return reason.message;
        }
        if (typeof reason === "string") {
            return reason;
        }
        return String(reason);
    }
}

/** The plugin's manifest does not hold the permission the method needs. */
export class PermissionError extends RollRookError {
    /**
     * @param message - the host's message
     * @param method - the method that was refused
     */
    constructor(message: string, method?: string) {
        super("permission", message, method);
        this.name = "PermissionError";
    }
}

/** The parameters were wrong: a missing field, a bad path, a key too long. */
export class InvalidParamsError extends RollRookError {
    /**
     * @param message - the host's message
     * @param method - the method that was called
     */
    constructor(message: string, method?: string) {
        super("invalid", message, method);
        this.name = "InvalidParamsError";
    }
}

/** The host does not know the method, usually because it is older than the SDK. */
export class UnknownMethodError extends RollRookError {
    /**
     * @param message - the host's message
     * @param method - the method that was called
     */
    constructor(message: string, method?: string) {
        super("unknown", message, method);
        this.name = "UnknownMethodError";
    }
}

/** The call was valid but could not be done, or the host's reply was malformed. */
export class FailedError extends RollRookError {
    /**
     * @param message - the host's message
     * @param method - the method that was called
     * @param options - the error's cause, when it has one
     */
    constructor(message: string, method?: string, options?: ErrorOptions) {
        super("failed", message, method, options);
        this.name = "FailedError";
    }

    /** The start of the message of a local model run RollRook refused for now: Low Power Mode, or battery. */
    static readonly PAUSED_PREFIX = "paused:";

    /** The start of the message of a run the plugin stopped with `models.cancel`. */
    static readonly CANCELLED_PREFIX = "cancelled";

    /**
     * Whether RollRook refused to run a local model for now, as in Low Power
     * Mode; the message says why and can be shown as it is. Run again once
     * `models.policy` allows it.
     */
    get is_paused(): boolean {
        return this.message.startsWith(FailedError.PAUSED_PREFIX);
    }

    /** Whether the run was stopped with `models.cancel`. */
    get is_cancelled(): boolean {
        return this.message.startsWith(FailedError.CANCELLED_PREFIX);
    }
}

/** The page runs outside RollRook and no mock host is installed. */
export class BridgeUnavailableError extends RollRookError {
    /**
     * @param method - the method that could not be called
     */
    constructor(method: string) {
        super(
            "unavailable",
            "not running inside RollRook; install the mock host from @rollrook-ai/sdk/mock to develop in a browser",
            method,
        );
        this.name = "BridgeUnavailableError";
    }
}
