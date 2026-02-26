import {
  ArgumentsHost,
  BadRequestException,
  Catch,
  ExceptionFilter,
  Logger
} from "@nestjs/common";
import { WsException } from "@nestjs/websockets";
import { ChatError } from "../errors/chat.error";
import type { ChatSocket, ErrorCode, ErrorEvent } from "../chat.types";

function resolveEventName(pattern: unknown): "join" | "send_message" | null {
  return pattern === "join" || pattern === "send_message" ? pattern : null;
}

function resolveValidationCode(
  event: "join" | "send_message" | null,
  message: string
): ErrorCode {
  if (event === "join") {
    return "INVALID_NICKNAME";
  }

  if (event === "send_message") {
    const lower = message.toLowerCase();
    if (lower.includes("long") || lower.includes("max")) {
      return "MESSAGE_TOO_LONG";
    }
    if (lower.includes("join")) {
      return "NOT_JOINED";
    }
    return "EMPTY_MESSAGE";
  }

  return "INVALID_NICKNAME";
}

function pickMessage(error: unknown): string {
  if (typeof error === "string") {
    return error;
  }
  if (error && typeof error === "object") {
    if ("message" in error) {
      const value = (error as { message: unknown }).message;
      if (typeof value === "string") {
        return value;
      }
      if (Array.isArray(value) && value.length > 0) {
        return String(value[0]);
      }
    }
  }
  return "Invalid websocket request.";
}

@Catch()
export class WsExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(WsExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const wsHost = host.switchToWs();
    const client = wsHost.getClient<ChatSocket>();
    const event = resolveEventName(wsHost.getPattern());

    if (exception instanceof ChatError) {
      const payload: ErrorEvent = {
        code: exception.code,
        message: exception.message,
        event: exception.event ?? event,
        ts: Date.now()
      };
      client.emit("error", payload);
      return;
    }

    if (exception instanceof WsException) {
      const message = pickMessage(exception.getError());
      client.emit("error", {
        code: resolveValidationCode(event, message),
        message,
        event,
        ts: Date.now()
      } satisfies ErrorEvent);
      return;
    }

    if (exception instanceof BadRequestException) {
      const response = exception.getResponse();
      const message = pickMessage(response);
      client.emit("error", {
        code: resolveValidationCode(event, message),
        message,
        event,
        ts: Date.now()
      } satisfies ErrorEvent);
      return;
    }

    const fallback: ErrorEvent = {
      code: event === "send_message" ? "EMPTY_MESSAGE" : "INVALID_NICKNAME",
      message: "Unexpected websocket error.",
      event,
      ts: Date.now()
    };
    this.logger.error(
      `Unexpected websocket error: ${exception instanceof Error ? exception.stack : String(exception)}`
    );
    client.emit("error", fallback);
  }
}

