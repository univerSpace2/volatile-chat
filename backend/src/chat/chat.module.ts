import { Module } from "@nestjs/common";
import { ChatGateway } from "./chat.gateway";
import { ChatService } from "./chat.service";
import { WsExceptionFilter } from "./filters/ws-exception.filter";

@Module({
  providers: [ChatGateway, ChatService, WsExceptionFilter]
})
export class ChatModule {}

