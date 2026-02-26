import { describe, expect, it } from "vitest";
import type { ChatStore } from "../chatTypes";
import type { ChatMessage } from "../lib/protocol";
import {
  chatReducer,
  createLocalJoinedEvent,
  createLocalSendResult,
  resolveChatMode
} from "./useChatClient";

function createInitialStore(): ChatStore {
  return {
    connection: "disconnected",
    client: null,
    participants: [],
    messages: [],
    clockOffsetMs: 0,
    errors: []
  };
}

function createMessage(input: Partial<ChatMessage> & Pick<ChatMessage, "messageId" | "createdAt" | "expiresAt">): ChatMessage {
  return {
    messageId: input.messageId,
    clientMessageId: input.clientMessageId ?? `cm_${input.messageId}`,
    clientId: input.clientId ?? "c_local",
    nickname: input.nickname ?? "tester",
    text: input.text ?? "hello",
    createdAt: input.createdAt,
    expiresAt: input.expiresAt
  };
}

describe("resolveChatMode", () => {
  it("defaults to socket and supports local mode", () => {
    expect(resolveChatMode(undefined)).toBe("socket");
    expect(resolveChatMode("")).toBe("socket");
    expect(resolveChatMode("socket")).toBe("socket");
    expect(resolveChatMode("LOCAL")).toBe("local");
    expect(resolveChatMode("local")).toBe("local");
    expect(resolveChatMode("invalid")).toBe("socket");
  });
});

describe("local mode helpers", () => {
  it("initializes client and participants on local join", () => {
    const now = 2_000;
    const joined = createLocalJoinedEvent({
      now,
      clientId: "c_local",
      nickname: "우주를줄까나",
      joinedAt: 1_800,
      messages: [
        createMessage({ messageId: "m_alive", createdAt: 1_900, expiresAt: 3_000 }),
        createMessage({ messageId: "m_expired", createdAt: 1_500, expiresAt: 1_700 })
      ]
    });

    const next = chatReducer(createInitialStore(), {
      type: "joined",
      payload: joined,
      nickname: "우주를줄까나"
    });

    expect(next.connection).toBe("connected");
    expect(next.client).toEqual({
      clientId: "c_local",
      nickname: "우주를줄까나"
    });
    expect(next.participants).toHaveLength(1);
    expect(next.participants[0]).toEqual({
      clientId: "c_local",
      nickname: "우주를줄까나",
      joinedAt: 1_800
    });
    expect(next.messages).toHaveLength(1);
    expect(next.messages[0].messageId).toBe("m_alive");
  });

  it("creates a local message with ttl metadata", () => {
    const now = 10_000;
    const result = createLocalSendResult({
      now,
      client: {
        clientId: "c_local",
        nickname: "tester"
      },
      lastMessageAt: null,
      rawText: "  hello local  "
    });

    expect("error" in result).toBe(false);
    if ("error" in result) {
      return;
    }

    expect(result.message.messageId).toMatch(/^m_/);
    expect(result.message.clientMessageId.length).toBeGreaterThan(0);
    expect(result.message.clientId).toBe("c_local");
    expect(result.message.nickname).toBe("tester");
    expect(result.message.text).toBe("hello local");
    expect(result.message.createdAt).toBe(now);
    expect(result.message.expiresAt).toBe(now + 60_000);
    expect(result.nextLastMessageAt).toBe(now);
  });

  it("returns NOT_JOINED when sending before join", () => {
    const result = createLocalSendResult({
      now: 1_000,
      client: null,
      lastMessageAt: null,
      rawText: "hello"
    });

    expect("error" in result).toBe(true);
    if ("error" in result) {
      expect(result.error.code).toBe("NOT_JOINED");
      expect(result.error.event).toBe("send_message");
    }
  });

  it("returns RATE_LIMITED when messages are sent too quickly", () => {
    const now = 20_000;
    const result = createLocalSendResult({
      now,
      client: {
        clientId: "c_local",
        nickname: "tester"
      },
      lastMessageAt: now - 200,
      rawText: "hello"
    });

    expect("error" in result).toBe(true);
    if ("error" in result) {
      expect(result.error.code).toBe("RATE_LIMITED");
      expect(result.error.event).toBe("send_message");
    }
  });

  it("prunes expired messages from the store", () => {
    const state = createInitialStore();
    const withMessages: ChatStore = {
      ...state,
      messages: [
        createMessage({ messageId: "m_1", createdAt: 100, expiresAt: 300 }),
        createMessage({ messageId: "m_2", createdAt: 100, expiresAt: 500 })
      ]
    };

    const next = chatReducer(withMessages, { type: "prune_expired", now: 400 });

    expect(next.messages).toHaveLength(1);
    expect(next.messages[0].messageId).toBe("m_2");
  });
});
