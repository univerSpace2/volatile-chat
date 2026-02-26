import { IsString } from "class-validator";

export class SendMessageDto {
  @IsString()
  clientMessageId!: string;

  @IsString()
  text!: string;
}

