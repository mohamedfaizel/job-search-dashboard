import { Field, Int, ObjectType } from '@nestjs/graphql';

/** Admin › People › Gmail sending: counts only, never who got a mail or what it said. */
@ObjectType('AdminGmailSending')
export class AdminGmailSendingModel {
  @Field(() => Int, { description: 'Accounts that allowed sending on at least one address' })
  usersAllowed!: number;

  @Field(() => Int, { description: 'Mails sent today (UTC day), all users together' })
  sentToday!: number;

  @Field(() => Int, { description: 'Sends with an unknown result, waiting for their user' })
  unknown!: number;
}
