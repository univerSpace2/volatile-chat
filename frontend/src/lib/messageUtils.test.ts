import { describe, expect, it } from "vitest";
import { compareMessages, sortMessages, upsertMessage } from "./messageUtils";
import type { ChatMessage } from "./protocol";

function createMessage(input: Partial<ChatMessage> & Pick<ChatMessage, "messageId" | "createdAt">): ChatMessage {
  return {
    messageId: input.messageId,
    clientMessageId: input.clientMessageId ?? `${input.messageId}-client`,
    clientId: input.clientId ?? "client-1",
    nickname: input.nickname ?? "tester",
    text: input.text ?? "hello",
    createdAt: input.createdAt,
    expiresAt: input.expiresAt ?? input.createdAt + 60_000
  };
}

describe("messageUtils", () => {
  it("sorts by createdAt then messageId", () => {
    const input = [
      createMessage({ messageId: "m3", createdAt: 1_000 }),
      createMessage({ messageId: "m1", createdAt: 500 }),
      createMessage({ messageId: "m2", createdAt: 500 })
    ];
    const result = sortMessages(input);
    expect(result.map((item) => item.messageId)).toEqual(["m1", "m2", "m3"]);
  });

  it("upserts by messageId", () => {
    const current = [createMessage({ messageId: "m1", createdAt: 1_000, text: "old" })];
    const next = upsertMessage(current, createMessage({ messageId: "m1", createdAt: 1_000, text: "new" }));
    expect(next).toHaveLength(1);
    expect(next[0].text).toBe("new");
  });

  it("compareMessages uses messageId as tie-breaker", () => {
    const a = createMessage({ messageId: "a", createdAt: 1_000 });
    const b = createMessage({ messageId: "b", createdAt: 1_000 });
    expect(compareMessages(a, b)).toBeLessThan(0);
  });
});

