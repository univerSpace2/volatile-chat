import { Inject, Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { randomUUID } from "node:crypto";
import {
  DEFAULT_CHAT_TTL_MS,
  DEFAULT_EXPIRY_TICK_MS,
  DEFAULT_MAX_MESSAGE_LENGTH,
  DEFAULT_RATE_LIMIT_WINDOW_MS,
  MAX_NICKNAME_LENGTH
} from "./chat.constants";
import { ChatError } from "./errors/chat.error";
import type {
  ChatMessage,
  ExpiryQueueItem,
  JoinedEvent,
  JoinRequest,
  MessageCreatedEvent,
  MessageExpiredEvent,
  Participant,
  ParticipantJoinedEvent,
  ParticipantLeftEvent,
  ParticipantSummary,
  SendMessageRequest
} from "./chat.types";
import { MinHeap } from "./utils/min-heap";

interface JoinResult {
  joined: JoinedEvent;
  joinedNewParticipant: ParticipantJoinedEvent | null;
}

@Injectable()
export class ChatService implements OnModuleInit, OnModuleDestroy {
  private readonly participants = new Map<string, Participant>();
  private readonly messages = new Map<string, ChatMessage>();
  private readonly expiryQueue = new MinHeap<ExpiryQueueItem>((a, b) => a.expiresAt - b.expiresAt);
  private messageExpiredListener?: (payload: MessageExpiredEvent) => void;
  private expiryInterval: NodeJS.Timeout | null = null;

  private readonly ttlMs: number;
  private readonly rateLimitWindowMs: number;
  private readonly maxMessageLength: number;
  private readonly expiryTickMs: number;

  constructor(@Inject(ConfigService) private readonly configService: ConfigService) {
    this.ttlMs = this.configService.get<number>("app.chatTtlMs") ?? DEFAULT_CHAT_TTL_MS;
    this.rateLimitWindowMs =
      this.configService.get<number>("app.rateLimitWindowMs") ?? DEFAULT_RATE_LIMIT_WINDOW_MS;
    this.maxMessageLength =
      this.configService.get<number>("app.maxMessageLength") ?? DEFAULT_MAX_MESSAGE_LENGTH;
    this.expiryTickMs = this.configService.get<number>("app.expiryTickMs") ?? DEFAULT_EXPIRY_TICK_MS;
  }

  onModuleInit(): void {
    this.expiryInterval = setInterval(() => {
      this.onExpiryTick();
    }, this.expiryTickMs);
    this.expiryInterval.unref?.();
  }

  onModuleDestroy(): void {
    if (this.expiryInterval) {
      clearInterval(this.expiryInterval);
      this.expiryInterval = null;
    }
  }

  setMessageExpiredListener(listener: (payload: MessageExpiredEvent) => void): void {
    this.messageExpiredListener = listener;
  }

  join(socketId: string, request: JoinRequest): JoinResult {
    this.pruneExpired(Date.now(), false);

    const existing = this.participants.get(socketId);
    if (existing) {
      return {
        joined: this.buildJoinedEvent(existing.clientId),
        joinedNewParticipant: null
      };
    }

    const nickname = this.validateNickname(request.nickname);
    const joinedAt = Date.now();
    const participant: Participant = {
      socketId,
      clientId: this.generateId("c"),
      nickname,
      joinedAt,
      lastMessageAt: null
    };

    this.participants.set(socketId, participant);

    return {
      joined: this.buildJoinedEvent(participant.clientId),
      joinedNewParticipant: {
        clientId: participant.clientId,
        nickname: participant.nickname,
        joinedAt: participant.joinedAt
      }
    };
  }

  leave(socketId: string): ParticipantLeftEvent | null {
    const participant = this.participants.get(socketId);
    if (!participant) {
      return null;
    }
    this.participants.delete(socketId);
    return {
      clientId: participant.clientId,
      leftAt: Date.now()
    };
  }

  sendMessage(socketId: string, request: SendMessageRequest): MessageCreatedEvent {
    this.pruneExpired(Date.now(), false);

    const participant = this.participants.get(socketId);
    if (!participant) {
      throw new ChatError("NOT_JOINED", "send_message", "You must join before sending a message.");
    }

    const now = Date.now();
    if (participant.lastMessageAt !== null && now - participant.lastMessageAt < this.rateLimitWindowMs) {
      throw new ChatError(
        "RATE_LIMITED",
        "send_message",
        `Only one message per ${this.rateLimitWindowMs / 1000} seconds is allowed.`
      );
    }

    const text = this.validateMessageText(request.text);
    const clientMessageId = this.normalizeClientMessageId(request.clientMessageId);

    const message: ChatMessage = {
      messageId: this.generateId("m"),
      clientMessageId,
      clientId: participant.clientId,
      nickname: participant.nickname,
      text,
      createdAt: now,
      expiresAt: now + this.ttlMs
    };

    participant.lastMessageAt = now;
    this.messages.set(message.messageId, message);
    this.expiryQueue.push({
      messageId: message.messageId,
      expiresAt: message.expiresAt
    });

    return message;
  }

  private onExpiryTick(): void {
    this.pruneExpired(Date.now(), true);
  }

  private pruneExpired(now: number, emit: boolean): void {
    let top = this.expiryQueue.peek();
    while (top && top.expiresAt <= now) {
      const item = this.expiryQueue.pop();
      if (!item) {
        break;
      }

      const message = this.messages.get(item.messageId);
      if (!message) {
        top = this.expiryQueue.peek();
        continue;
      }

      this.messages.delete(item.messageId);

      if (emit && this.messageExpiredListener) {
        this.messageExpiredListener({
          messageId: message.messageId,
          expiredAt: message.expiresAt
        });
      }

      top = this.expiryQueue.peek();
    }
  }

  private buildJoinedEvent(clientId: string): JoinedEvent {
    const serverNow = Date.now();
    return {
      clientId,
      serverNow,
      participants: this.snapshotParticipants(),
      activeMessages: this.snapshotMessages(serverNow)
    };
  }

  private snapshotParticipants(): ParticipantSummary[] {
    return [...this.participants.values()]
      .map((participant) => ({
        clientId: participant.clientId,
        nickname: participant.nickname,
        joinedAt: participant.joinedAt
      }))
      .sort((a, b) => {
        if (a.joinedAt !== b.joinedAt) {
          return a.joinedAt - b.joinedAt;
        }
        return a.clientId.localeCompare(b.clientId);
      });
  }

  private snapshotMessages(now: number): ChatMessage[] {
    return [...this.messages.values()]
      .filter((message) => message.expiresAt > now)
      .sort((a, b) => {
        if (a.createdAt !== b.createdAt) {
          return a.createdAt - b.createdAt;
        }
        return a.messageId.localeCompare(b.messageId);
      });
  }

  private validateNickname(rawNickname: string): string {
    if (typeof rawNickname !== "string") {
      throw new ChatError("INVALID_NICKNAME", "join", "Nickname must be a string.");
    }

    const nickname = rawNickname.trim();
    const hasControlCharacter = /[\x00-\x1F\x7F]/.test(nickname);
    if (nickname.length < 1 || nickname.length > MAX_NICKNAME_LENGTH || hasControlCharacter) {
      throw new ChatError(
        "INVALID_NICKNAME",
        "join",
        `Nickname must be 1-${MAX_NICKNAME_LENGTH} printable characters.`
      );
    }
    return nickname;
  }

  private validateMessageText(rawText: string): string {
    if (typeof rawText !== "string") {
      throw new ChatError("EMPTY_MESSAGE", "send_message", "Message text must be a string.");
    }

    const text = rawText.trim();
    if (text.length < 1) {
      throw new ChatError("EMPTY_MESSAGE", "send_message", "Message cannot be empty.");
    }
    if (text.length > this.maxMessageLength) {
      throw new ChatError(
        "MESSAGE_TOO_LONG",
        "send_message",
        `Message cannot exceed ${this.maxMessageLength} characters.`
      );
    }
    return text;
  }

  private normalizeClientMessageId(rawClientMessageId: string): string {
    if (typeof rawClientMessageId === "string" && rawClientMessageId.trim().length > 0) {
      return rawClientMessageId.trim();
    }
    return this.generateId("cm");
  }

  private generateId(prefix: string): string {
    return `${prefix}_${randomUUID().replace(/-/g, "")}`;
  }
}
