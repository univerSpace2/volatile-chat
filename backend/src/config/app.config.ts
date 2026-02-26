import { registerAs } from "@nestjs/config";
import {
  DEFAULT_CHAT_TTL_MS,
  DEFAULT_CORS_ORIGIN,
  DEFAULT_EXPIRY_TICK_MS,
  DEFAULT_HOST,
  DEFAULT_MAX_MESSAGE_LENGTH,
  DEFAULT_PORT,
  DEFAULT_RATE_LIMIT_WINDOW_MS
} from "../chat/chat.constants";

export interface AppRuntimeConfig {
  host: string;
  port: number;
  corsOrigin: string;
  chatTtlMs: number;
  expiryTickMs: number;
  rateLimitWindowMs: number;
  maxMessageLength: number;
}

export default registerAs(
  "app",
  (): AppRuntimeConfig => ({
    host: process.env.HOST ?? DEFAULT_HOST,
    port: Number(process.env.PORT ?? DEFAULT_PORT),
    corsOrigin: process.env.CORS_ORIGIN ?? DEFAULT_CORS_ORIGIN,
    chatTtlMs: Number(process.env.CHAT_TTL_MS ?? DEFAULT_CHAT_TTL_MS),
    expiryTickMs: Number(process.env.EXPIRY_TICK_MS ?? DEFAULT_EXPIRY_TICK_MS),
    rateLimitWindowMs: Number(process.env.RATE_LIMIT_WINDOW_MS ?? DEFAULT_RATE_LIMIT_WINDOW_MS),
    maxMessageLength: Number(process.env.MAX_MESSAGE_LENGTH ?? DEFAULT_MAX_MESSAGE_LENGTH)
  })
);
