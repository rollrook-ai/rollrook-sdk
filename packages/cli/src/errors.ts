/** A failure the command line reports to the user and exits on. */
export class CliError extends Error {
    /**
     * @param message - what went wrong, in the user's terms
     * @param options - the underlying cause, if any
     */
    constructor(message: string, options?: { cause?: unknown }) {
        super(message, options);
        this.name = "CliError";
    }
}

/** A request to the plugin market that failed, with the HTTP status when the market answered. */
export class MarketError extends CliError {
    /** The HTTP status of the market's answer; undefined when it could not be reached. */
    readonly status: number | undefined;

    /**
     * @param message - what went wrong, in the user's terms
     * @param options - the HTTP status and the underlying cause, if any
     */
    constructor(message: string, options?: { status?: number; cause?: unknown }) {
        super(message, options?.cause === undefined ? undefined : { cause: options.cause });
        this.name = "MarketError";
        this.status = options?.status;
    }
}
