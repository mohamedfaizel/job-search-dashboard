import { Field, InputType, ObjectType } from '@nestjs/graphql';

@ObjectType('MessageTemplate', {
  description: 'Your own text for one message the People tab fills for each job',
})
export class MessageTemplateModel {
  @Field({ description: '"connect" (LinkedIn note), "recruiter" or "thanks"' })
  kind!: string;

  @Field({ description: '"en" or "de"' })
  language!: string;

  @Field({ description: 'The text, with placeholders like {company} and {title}' })
  body!: string;

  @Field()
  updatedAt!: Date;
}

@InputType('MessageTemplateInput', {
  description: 'Saves one template. An empty body goes back to the app’s own wording',
})
export class MessageTemplateInput {
  @Field()
  kind!: string;

  @Field()
  language!: string;

  @Field()
  body!: string;
}
