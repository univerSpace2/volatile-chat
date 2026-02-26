import type { ErrorCode } from "../chat.types";

export class ChatError extends Error {
  constructor(
    public readonly code: ErrorCode,
    public readonly event: "join" | "send_message" | null,
    message: string
  ) {
    super(message);
  }
}

