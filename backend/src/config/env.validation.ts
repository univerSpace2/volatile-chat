import {
  DEFAULT_CHAT_TTL_MS,
  DEFAULT_CORS_ORIGIN,
  DEFAULT_EXPIRY_TICK_MS,
  DEFAULT_HOST,
  DEFAULT_MAX_MESSAGE_LENGTH,
  DEFAULT_PORT,
  DEFAULT_RATE_LIMIT_WINDOW_MS
} from "../chat/chat.constants";

const POSITIVE_INT_RULES = [
  { key: "PORT", fallback: DEFAULT_PORT },
  { key: "CHAT_TTL_MS", fallback: DEFAULT_CHAT_TTL_MS },
  { key: "EXPIRY_TICK_MS", fallback: DEFAULT_EXPIRY_TICK_MS },
  { key: "RATE_LIMIT_WINDOW_MS", fallback: DEFAULT_RATE_LIMIT_WINDOW_MS },
  { key: "MAX_MESSAGE_LENGTH", fallback: DEFAULT_MAX_MESSAGE_LENGTH }
] as const;

function parsePositiveInteger(key: string, rawValue: unknown, fallback: number): number {
  if (rawValue === undefined || rawValue === null || rawValue === "") {
    return fallback;
  }

  const parsed = Number(rawValue);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${key} must be a positive integer.`);
  }
  return parsed;
}

export function validateEnvironment(env: Record<string, unknown>): Record<string, unknown> {
  const validated: Record<string, unknown> = { ...env };

  for (const rule of POSITIVE_INT_RULES) {
    validated[rule.key] = parsePositiveInteger(rule.key, env[rule.key], rule.fallback);
  }

  const corsOrigin = typeof env.CORS_ORIGIN === "string" && env.CORS_ORIGIN.trim().length > 0
    ? env.CORS_ORIGIN.trim()
    : DEFAULT_CORS_ORIGIN;
  const host = typeof env.HOST === "string" && env.HOST.trim().length > 0
    ? env.HOST.trim()
    : DEFAULT_HOST;

  validated.CORS_ORIGIN = corsOrigin;
  validated.HOST = host;
  return validated;
}
