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
