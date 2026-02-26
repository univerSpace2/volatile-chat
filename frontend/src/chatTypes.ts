import type { ChatMessage, ErrorEvent, ParticipantSummary } from "./lib/protocol";

export type ConnectionState = "disconnected" | "connecting" | "connected" | "reconnecting";

export interface ClientState {
  clientId: string;
  nickname: string;
}

export interface ChatStore {
  connection: ConnectionState;
  client: ClientState | null;
  participants: ParticipantSummary[];
  messages: ChatMessage[];
  clockOffsetMs: number;
  errors: ErrorEvent[];
}

