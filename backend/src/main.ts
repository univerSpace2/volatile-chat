import { ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigService } from "@nestjs/config";
import { AppModule } from "./app.module";
import { DEFAULT_CORS_ORIGIN, DEFAULT_HOST, DEFAULT_PORT } from "./chat/chat.constants";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, {
    cors: false
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true
    })
  );

  app.enableShutdownHooks();

  const configService = app.get(ConfigService);
  const host = configService.get<string>("app.host") ?? DEFAULT_HOST;
  const port = configService.get<number>("app.port") ?? DEFAULT_PORT;
  const corsOrigin = configService.get<string>("app.corsOrigin") ?? DEFAULT_CORS_ORIGIN;

  app.enableCors({
    origin: corsOrigin
  });

  await app.listen(port, host);
}

bootstrap();
