import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { ScheduleModule } from "@nestjs/schedule";
import appConfig from "./config/app.config";
import { validateEnvironment } from "./config/env.validation";
import { ChatModule } from "./chat/chat.module";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [appConfig],
      validate: validateEnvironment
    }),
    ScheduleModule.forRoot(),
    ChatModule
  ]
})
export class AppModule {}

