import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  WsException
} from "@nestjs/websockets";
import { Inject, Logger, UseFilters, ValidationPipe } from "@nestjs/common";
import type { Server } from "socket.io";
import {
  CHAT_NAMESPACE,
  DEFAULT_CORS_ORIGIN
} from "./chat.constants";
import { JoinDto } from "./dto/join.dto";
import { SendMessageDto } from "./dto/send-message.dto";
import { WsExceptionFilter } from "./filters/ws-exception.filter";
import { ChatService } from "./chat.service";
import type { ChatServer, ChatSocket } from "./chat.types";

@WebSocketGateway({
  namespace: CHAT_NAMESPACE,
  cors: {
    origin: process.env.CORS_ORIGIN ?? DEFAULT_CORS_ORIGIN
  }
})
@UseFilters(WsExceptionFilter)
export class ChatGateway
  implements OnGatewayInit<Server>, OnGatewayConnection<ChatSocket>, OnGatewayDisconnect<ChatSocket>
{
  private readonly logger = new Logger(ChatGateway.name);

  @WebSocketServer()
  private server!: ChatServer;

  constructor(@Inject(ChatService) private readonly chatService: ChatService) {}

  afterInit(): void {
    this.chatService.setMessageExpiredListener((payload) => {
      this.server.emit("message_expired", payload);
      this.logger.log(
        JSON.stringify({
          event: "message_expired",
          messageId: payload.messageId,
          ts: payload.expiredAt
        })
      );
    });
  }

  handleConnection(client: ChatSocket): void {
    this.logger.log(
      JSON.stringify({
        event: "socket_connected",
        socketId: client.id,
        ts: Date.now()
      })
    );
  }

  handleDisconnect(client: ChatSocket): void {
    const leftEvent = this.chatService.leave(client.id);
    if (!leftEvent) {
      return;
    }
    this.server.emit("participant_left", leftEvent);
    this.logger.log(
      JSON.stringify({
        event: "participant_left",
        clientId: leftEvent.clientId,
        ts: leftEvent.leftAt
      })
    );
  }

  @SubscribeMessage("join")
  handleJoin(
    @ConnectedSocket() client: ChatSocket,
    @MessageBody(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }))
    payload: JoinDto
  ): void {
    if (!payload || typeof payload.nickname !== "string") {
      throw new WsException("nickname is required.");
    }

    const result = this.chatService.join(client.id, payload);
    client.emit("joined", result.joined);

    if (result.joinedNewParticipant) {
      client.broadcast.emit("participant_joined", result.joinedNewParticipant);
    }

    this.logger.log(
      JSON.stringify({
        event: "join_success",
        clientId: result.joined.clientId,
        socketId: client.id,
        ts: result.joined.serverNow
      })
    );
  }

  @SubscribeMessage("send_message")
  handleSendMessage(
    @ConnectedSocket() client: ChatSocket,
    @MessageBody(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }))
    payload: SendMessageDto
  ): void {
    if (!payload || typeof payload.text !== "string" || typeof payload.clientMessageId !== "string") {
      throw new WsException("text and clientMessageId are required.");
    }

    const message = this.chatService.sendMessage(client.id, payload);
    this.server.emit("message_created", message);

    this.logger.log(
      JSON.stringify({
        event: "message_created",
        clientId: message.clientId,
        messageId: message.messageId,
        ts: message.createdAt
      })
    );
  }
}
