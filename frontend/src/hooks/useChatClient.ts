import { useCallback, useEffect, useReducer, useRef } from "react";
import { io, type Socket } from "socket.io-client";
import type { ChatStore, ConnectionState } from "../chatTypes";
import {
  DEFAULT_CHAT_SERVER_URL,
  MESSAGE_TTL_MS,
  MAX_MESSAGE_LENGTH,
  buildSocketUrl,
  type ChatMessage,
  type ClientToServerEvents,
  type ErrorCode,
  type ErrorEvent,
  type JoinedEvent,
  type MessageCreatedEvent,
  type MessageExpiredEvent,
  type ParticipantJoinedEvent,
  type ParticipantLeftEvent,
  type ServerToClientEvents
} from "../lib/protocol";
import { removeMessage, sortMessages, sortParticipants, upsertMessage, upsertParticipant } from "../lib/messageUtils";

type Action =
  | { type: "set_connection"; payload: ConnectionState }
  | { type: "joined"; payload: JoinedEvent; nickname: string }
  | { type: "participant_joined"; payload: ParticipantJoinedEvent }
  | { type: "participant_left"; payload: ParticipantLeftEvent }
  | { type: "message_created"; payload: MessageCreatedEvent }
  | { type: "message_expired"; payload: MessageExpiredEvent }
  | { type: "error"; payload: ErrorEvent }
  | { type: "prune_expired"; now: number }
  | { type: "clear_errors" };

export type ChatRuntimeMode = "socket" | "local";

const DEFAULT_CHAT_MODE: ChatRuntimeMode = "socket";
const MAX_ERROR_ITEMS = 8;
const NICKNAME_MAX_LENGTH = 20;
const LOCAL_RATE_LIMIT_WINDOW_MS = 400;

const INVALID_NICKNAME_MESSAGE = "닉네임은 제어문자 없이 1~20자여야 합니다.";
const NOT_JOINED_MESSAGE = "먼저 입장한 뒤 메시지를 전송해 주세요.";
const EMPTY_MESSAGE_MESSAGE = "메시지 내용이 비어 있습니다.";
const RATE_LIMITED_MESSAGE = `전송 간격이 너무 짧습니다. ${(
  LOCAL_RATE_LIMIT_WINDOW_MS / 1000
).toFixed(1)}초 후 다시 시도해 주세요.`;

const configuredServerUrl = import.meta.env.VITE_CHAT_SERVER_URL?.trim();
const socketEndpoint = buildSocketUrl(configuredServerUrl && configuredServerUrl.length > 0 ? configuredServerUrl : DEFAULT_CHAT_SERVER_URL);
const chatMode = resolveChatMode(import.meta.env.VITE_CHAT_MODE);

export function resolveChatMode(rawMode: string | undefined): ChatRuntimeMode {
  if (rawMode?.trim().toLowerCase() === "local") {
    return "local";
  }
  return DEFAULT_CHAT_MODE;
}

const initialStore: ChatStore = {
  connection: "disconnected",
  client: null,
  participants: [],
  messages: [],
  clockOffsetMs: 0,
  errors: []
};

export function chatReducer(state: ChatStore, action: Action): ChatStore {
  switch (action.type) {
    case "set_connection": {
      if (state.connection === action.payload) {
        return state;
      }
      return { ...state, connection: action.payload };
    }
    case "joined": {
      const serverNow = action.payload.serverNow;
      const nextMessages = sortMessages(
        action.payload.activeMessages.filter((message) => message.expiresAt > serverNow)
      );
      return {
        ...state,
        connection: "connected",
        client: {
          clientId: action.payload.clientId,
          nickname: action.nickname
        },
        participants: sortParticipants(action.payload.participants),
        messages: nextMessages,
        clockOffsetMs: serverNow - Date.now()
      };
    }
    case "participant_joined": {
      return {
        ...state,
        participants: upsertParticipant(state.participants, action.payload)
      };
    }
    case "participant_left": {
      const nextParticipants = state.participants.filter(
        (participant) => participant.clientId !== action.payload.clientId
      );
      if (nextParticipants.length === state.participants.length) {
        return state;
      }
      return {
        ...state,
        participants: nextParticipants
      };
    }
    case "message_created": {
      return {
        ...state,
        messages: upsertMessage(state.messages, action.payload)
      };
    }
    case "message_expired": {
      const nextMessages = removeMessage(state.messages, action.payload.messageId);
      if (nextMessages.length === state.messages.length) {
        return state;
      }
      return {
        ...state,
        messages: nextMessages
      };
    }
    case "error": {
      const nextErrors = [...state.errors, action.payload].slice(-MAX_ERROR_ITEMS);
      return {
        ...state,
        errors: nextErrors
      };
    }
    case "prune_expired": {
      const nextMessages = state.messages.filter((message) => message.expiresAt > action.now);
      if (nextMessages.length === state.messages.length) {
        return state;
      }
      return {
        ...state,
        messages: nextMessages
      };
    }
    case "clear_errors": {
      if (state.errors.length === 0) {
        return state;
      }
      return {
        ...state,
        errors: []
      };
    }
    default: {
      return state;
    }
  }
}

function hasControlCharacter(value: string): boolean {
  return /[\x00-\x1F\x7F]/.test(value);
}

function createEntityId(prefix: "c" | "m"): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, "")}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function createClientMessageId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `cmsg_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function createLocalError(
  code: ErrorCode,
  event: "join" | "send_message" | null,
  message: string,
  now = Date.now()
): ErrorEvent {
  return {
    code,
    event,
    message,
    ts: now
  };
}

function validateNickname(rawNickname: string, now: number): { nickname: string } | { error: ErrorEvent } {
  const nickname = rawNickname.trim();
  if (nickname.length < 1 || nickname.length > NICKNAME_MAX_LENGTH || hasControlCharacter(nickname)) {
    return {
      error: createLocalError("INVALID_NICKNAME", "join", INVALID_NICKNAME_MESSAGE, now)
    };
  }
  return { nickname };
}

function validateMessage(rawText: string, now: number): { text: string } | { error: ErrorEvent } {
  const text = rawText.trim();

  if (text.length < 1) {
    return {
      error: createLocalError("EMPTY_MESSAGE", "send_message", EMPTY_MESSAGE_MESSAGE, now)
    };
  }

  if (text.length > MAX_MESSAGE_LENGTH) {
    return {
      error: createLocalError(
        "MESSAGE_TOO_LONG",
        "send_message",
        `메시지는 최대 ${MAX_MESSAGE_LENGTH}자까지 보낼 수 있습니다.`,
        now
      )
    };
  }

  return { text };
}

interface LocalJoinedEventInput {
  now: number;
  clientId: string;
  nickname: string;
  joinedAt: number;
  messages: ReadonlyArray<ChatMessage>;
}

export function createLocalJoinedEvent(input: LocalJoinedEventInput): JoinedEvent {
  const activeMessages = sortMessages(input.messages.filter((message) => message.expiresAt > input.now));
  return {
    clientId: input.clientId,
    serverNow: input.now,
    participants: [
      {
        clientId: input.clientId,
        nickname: input.nickname,
        joinedAt: input.joinedAt
      }
    ],
    activeMessages
  };
}

interface LocalSendResultInput {
  now: number;
  client: ChatStore["client"];
  lastMessageAt: number | null;
  rawText: string;
}

type LocalSendResult =
  | { message: MessageCreatedEvent; nextLastMessageAt: number }
  | { error: ErrorEvent; nextLastMessageAt: number | null };

export function createLocalSendResult(input: LocalSendResultInput): LocalSendResult {
  if (!input.client) {
    return {
      error: createLocalError("NOT_JOINED", "send_message", NOT_JOINED_MESSAGE, input.now),
      nextLastMessageAt: input.lastMessageAt
    };
  }

  const messageValidation = validateMessage(input.rawText, input.now);
  if ("error" in messageValidation) {
    return {
      error: messageValidation.error,
      nextLastMessageAt: input.lastMessageAt
    };
  }

  if (
    input.lastMessageAt !== null &&
    input.now - input.lastMessageAt < LOCAL_RATE_LIMIT_WINDOW_MS
  ) {
    return {
      error: createLocalError("RATE_LIMITED", "send_message", RATE_LIMITED_MESSAGE, input.now),
      nextLastMessageAt: input.lastMessageAt
    };
  }

  const message: MessageCreatedEvent = {
    messageId: createEntityId("m"),
    clientMessageId: createClientMessageId(),
    clientId: input.client.clientId,
    nickname: input.client.nickname,
    text: messageValidation.text,
    createdAt: input.now,
    expiresAt: input.now + MESSAGE_TTL_MS
  };

  return {
    message,
    nextLastMessageAt: input.now
  };
}

export interface UseChatClientResult {
  store: ChatStore;
  join: (rawNickname: string) => void;
  sendMessage: (rawText: string) => void;
  pruneExpired: (now?: number) => void;
  reconnect: () => void;
  clearErrors: () => void;
  socketEndpoint: string;
}

export function useChatClient(): UseChatClientResult {
  const [store, dispatch] = useReducer(chatReducer, initialStore);
  const socketRef = useRef<Socket<ServerToClientEvents, ClientToServerEvents> | null>(null);
  const desiredNicknameRef = useRef<string>("");
  const localClientIdRef = useRef<string>("");
  const localJoinedAtRef = useRef<number | null>(null);
  const localLastMessageAtRef = useRef<number | null>(null);

  const ensureSocket = useCallback(() => {
    if (socketRef.current) {
      return socketRef.current;
    }

    const socket = io(socketEndpoint, {
      autoConnect: false,
      reconnection: true,
      transports: ["websocket"]
    });

    socket.on("connect", () => {
      dispatch({ type: "set_connection", payload: "connected" });
      const nickname = desiredNicknameRef.current;
      if (nickname) {
        socket.emit("join", { nickname });
      }
    });

    socket.on("disconnect", () => {
      dispatch({ type: "set_connection", payload: "disconnected" });
    });

    socket.io.on("reconnect_attempt", () => {
      dispatch({ type: "set_connection", payload: "reconnecting" });
    });

    socket.on("joined", (payload) => {
      dispatch({ type: "joined", payload, nickname: desiredNicknameRef.current });
    });

    socket.on("participant_joined", (payload) => {
      dispatch({ type: "participant_joined", payload });
    });

    socket.on("participant_left", (payload) => {
      dispatch({ type: "participant_left", payload });
    });

    socket.on("message_created", (payload) => {
      dispatch({ type: "message_created", payload });
    });

    socket.on("message_expired", (payload) => {
      dispatch({ type: "message_expired", payload });
    });

    socket.on("error", (payload) => {
      dispatch({ type: "error", payload });
    });

    socketRef.current = socket;
    return socket;
  }, []);

  const join = useCallback((rawNickname: string) => {
    const now = Date.now();
    const nicknameValidation = validateNickname(rawNickname, now);
    if ("error" in nicknameValidation) {
      dispatch({
        type: "error",
        payload: nicknameValidation.error
      });
      return;
    }

    const nickname = nicknameValidation.nickname;
    desiredNicknameRef.current = nickname;
    dispatch({ type: "set_connection", payload: "connecting" });

    if (chatMode === "local") {
      if (!localClientIdRef.current) {
        localClientIdRef.current = createEntityId("c");
      }
      if (localJoinedAtRef.current === null) {
        localJoinedAtRef.current = now;
      }

      dispatch({
        type: "joined",
        payload: createLocalJoinedEvent({
          now,
          clientId: localClientIdRef.current,
          nickname,
          joinedAt: localJoinedAtRef.current,
          messages: store.messages
        }),
        nickname
      });
      return;
    }

    const socket = ensureSocket();
    if (!socket.connected) {
      socket.connect();
      return;
    }
    socket.emit("join", { nickname });
  }, [ensureSocket, store.messages]);

  const sendMessage = useCallback((rawText: string) => {
    const now = Date.now();
    if (chatMode === "local") {
      const localResult = createLocalSendResult({
        now,
        client: store.client,
        lastMessageAt: localLastMessageAtRef.current,
        rawText
      });

      if ("error" in localResult) {
        dispatch({
          type: "error",
          payload: localResult.error
        });
        return;
      }

      localLastMessageAtRef.current = localResult.nextLastMessageAt;
      dispatch({
        type: "message_created",
        payload: localResult.message
      });
      return;
    }

    const socket = socketRef.current;
    if (!store.client || !socket || !socket.connected) {
      dispatch({
        type: "error",
        payload: createLocalError("NOT_JOINED", "send_message", NOT_JOINED_MESSAGE, now)
      });
      return;
    }

    const messageValidation = validateMessage(rawText, now);
    if ("error" in messageValidation) {
      dispatch({
        type: "error",
        payload: messageValidation.error
      });
      return;
    }

    socket.emit("send_message", {
      clientMessageId: createClientMessageId(),
      text: messageValidation.text
    });
  }, [store.client]);

  const reconnect = useCallback(() => {
    if (chatMode === "local") {
      dispatch({
        type: "set_connection",
        payload: store.client ? "connected" : "disconnected"
      });
      return;
    }

    dispatch({ type: "set_connection", payload: "connecting" });
    const socket = ensureSocket();
    if (!socket.connected) {
      socket.connect();
      return;
    }
    if (desiredNicknameRef.current) {
      socket.emit("join", { nickname: desiredNicknameRef.current });
    }
  }, [ensureSocket, store.client]);

  const clearErrors = useCallback(() => {
    dispatch({ type: "clear_errors" });
  }, []);

  const pruneExpired = useCallback((now?: number) => {
    dispatch({
      type: "prune_expired",
      now: now ?? Date.now() + store.clockOffsetMs
    });
  }, [store.clockOffsetMs]);

  useEffect(() => {
    if (store.messages.length === 0) {
      return undefined;
    }
    const intervalId = window.setInterval(() => {
      pruneExpired();
    }, 100);

    return () => window.clearInterval(intervalId);
  }, [store.messages.length, pruneExpired]);

  useEffect(() => {
    if (chatMode !== "socket") {
      return undefined;
    }

    return () => {
      const socket = socketRef.current;
      if (!socket) {
        return;
      }
      socket.removeAllListeners();
      socket.io.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, []);

  return {
    store,
    join,
    sendMessage,
    pruneExpired,
    reconnect,
    clearErrors,
    socketEndpoint: chatMode === "local" ? "local://volatile-chat" : socketEndpoint
  };
}
