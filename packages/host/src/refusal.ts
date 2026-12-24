/**
 * Thrown by a capability's `scopeOf` when a call can never run (a file that isn't
 * there, a type Totum won't open): the engine fails the call with these words
 * before asking the user anything. The message is host's own, never outside text.
 */
export class CallRefused extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly hint: string,
  ) {
    super(message);
    this.name = "CallRefused";
  }
}

export const NO_SUCH_FILE = () =>
  new CallRefused("file_not_found", "There is no such file in Documents, Downloads or Desktop.", "Use files_search to find it, then its exact path.");
