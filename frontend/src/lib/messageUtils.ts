import type { ChatMessage, ParticipantSummary } from "./protocol";

export function compareMessages(a: ChatMessage, b: ChatMessage): number {
  if (a.createdAt !== b.createdAt) {
    return a.createdAt - b.createdAt;
  }
  return a.messageId.localeCompare(b.messageId);
}

export function sortMessages(messages: ChatMessage[]): ChatMessage[] {
  return [...messages].sort(compareMessages);
}

export function upsertMessage(messages: ChatMessage[], incoming: ChatMessage): ChatMessage[] {
  const index = messages.findIndex((item) => item.messageId === incoming.messageId);
  if (index < 0) {
    return sortMessages([...messages, incoming]);
  }
  const next = [...messages];
  next[index] = incoming;
  return sortMessages(next);
}

export function removeMessage(messages: ChatMessage[], messageId: string): ChatMessage[] {
  return messages.filter((item) => item.messageId !== messageId);
}

export function compareParticipants(a: ParticipantSummary, b: ParticipantSummary): number {
  if (a.joinedAt !== b.joinedAt) {
    return a.joinedAt - b.joinedAt;
  }
  return a.clientId.localeCompare(b.clientId);
}

export function sortParticipants(participants: ParticipantSummary[]): ParticipantSummary[] {
  return [...participants].sort(compareParticipants);
}

export function upsertParticipant(
  participants: ParticipantSummary[],
  incoming: ParticipantSummary
): ParticipantSummary[] {
  const index = participants.findIndex((item) => item.clientId === incoming.clientId);
  if (index < 0) {
    return sortParticipants([...participants, incoming]);
  }
  const next = [...participants];
  next[index] = incoming;
  return sortParticipants(next);
}

