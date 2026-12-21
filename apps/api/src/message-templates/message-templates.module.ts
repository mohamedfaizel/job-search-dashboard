import { Module } from '@nestjs/common';
import { MessageTemplatesResolver } from './message-templates.resolver';
import { MessageTemplatesService } from './message-templates.service';

/** Your message templates for the People tab (connection note, recruiter message, thank-you). */
@Module({ providers: [MessageTemplatesService, MessageTemplatesResolver] })
export class MessageTemplatesModule {}
