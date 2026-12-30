export class CustomError extends Error {
  readonly #status: number;

  constructor(message: string, status = 500) {
    super(message);
    this.#status = status;
  }

  get status() {
    return this.#status;
  }

  toResponse() {
    return { status: this.status, message: this.message || "Internal server error" };
  }
}

export class RoomError extends CustomError {
  constructor(
    message: string,
    readonly roomCode?: string,
    readonly action?: string,
    status = 404,
  ) {
    super(message, status);
    this.name = "RoomError";
  }

  override toResponse() {
    // Only the operation belongs in the response. Keep diagnostic context local.
    return { ...super.toResponse(), action: this.action };
  }
}
