import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import type { SessionUser } from '../auth/auth.decorators';
import { CurrentUser } from '../auth/auth.decorators';
import { MessageTemplateInput, MessageTemplateModel } from './message-template.model';
import { MessageTemplatesService } from './message-templates.service';

@Resolver()
export class MessageTemplatesResolver {
  constructor(private readonly service: MessageTemplatesService) {}

  @Query(() => [MessageTemplateModel], { description: 'Your saved message templates' })
  messageTemplates(@CurrentUser() user: SessionUser): Promise<MessageTemplateModel[]> {
    return this.service.list(user.id);
  }

  @Mutation(() => [MessageTemplateModel], {
    description: 'Saves one message template (empty text = the app’s own wording). Returns all',
  })
  saveMessageTemplate(
    @CurrentUser() user: SessionUser,
    @Args('input') input: MessageTemplateInput,
  ): Promise<MessageTemplateModel[]> {
    return this.service.save(user.id, input);
  }
}
