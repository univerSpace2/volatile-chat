import type { Socket, Server } from "socket.io";

export type TimestampMs = number;
export type ClientId = string;
export type MessageId = string;
export type ClientMessageId = string;

export type ErrorCode =
  | "INVALID_NICKNAME"
  | "RATE_LIMITED"
  | "MESSAGE_TOO_LONG"
  | "EMPTY_MESSAGE"
  | "NOT_JOINED";

export interface ParticipantSummary {
  clientId: ClientId;
  nickname: string;
  joinedAt: TimestampMs;
}

export interface Participant extends ParticipantSummary {
  socketId: string;
  lastMessageAt: TimestampMs | null;
}

export interface ChatMessage {
  messageId: MessageId;
  clientMessageId: ClientMessageId;
  clientId: ClientId;
  nickname: string;
  text: string;
  createdAt: TimestampMs;
  expiresAt: TimestampMs;
}

export interface JoinRequest {
  nickname: string;
}

export interface SendMessageRequest {
  clientMessageId: string;
  text: string;
}

export interface JoinedEvent {
  clientId: ClientId;
  serverNow: TimestampMs;
  participants: ParticipantSummary[];
  activeMessages: ChatMessage[];
}

export type ParticipantJoinedEvent = ParticipantSummary;

export interface ParticipantLeftEvent {
  clientId: ClientId;
  leftAt: TimestampMs;
}

export type MessageCreatedEvent = ChatMessage;

export interface MessageExpiredEvent {
  messageId: MessageId;
  expiredAt: TimestampMs;
}

export interface ErrorEvent {
  code: ErrorCode;
  message: string;
  event: "join" | "send_message" | null;
  ts: TimestampMs;
}

export interface ClientToServerEvents {
  join: (payload: JoinRequest) => void;
  send_message: (payload: SendMessageRequest) => void;
}

export interface ServerToClientEvents {
  joined: (payload: JoinedEvent) => void;
  participant_joined: (payload: ParticipantJoinedEvent) => void;
  participant_left: (payload: ParticipantLeftEvent) => void;
  message_created: (payload: MessageCreatedEvent) => void;
  message_expired: (payload: MessageExpiredEvent) => void;
  error: (payload: ErrorEvent) => void;
}

export type ChatServer = Server<ClientToServerEvents, ServerToClientEvents>;
export type ChatSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

export interface ExpiryQueueItem {
  messageId: MessageId;
  expiresAt: TimestampMs;
}

