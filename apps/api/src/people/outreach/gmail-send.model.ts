import { Field, InputType, Int, ObjectType, registerEnumType } from '@nestjs/graphql';
import { IsIn, IsInt, Min } from 'class-validator';
import { GmailSendStatus } from '../../generated/prisma/client';

registerEnumType(GmailSendStatus, {
  name: 'GmailSendStatus',
  description: 'QUEUED, SENDING, SENT, UNKNOWN (check Sent or ask you) or FAILED (nothing sent)',
});

/** What to do with a send whose result is unknown (G2). */
export const UNKNOWN_ACTIONS = ['WAS_SENT', 'SEND_AGAIN'] as const;
export type UnknownAction = (typeof UNKNOWN_ACTIONS)[number];

@ObjectType('OutreachSendAttempt', {
  description: 'One approved Gmail send of one message version. Never holds the mail text.',
})
export class SendAttemptModel {
  @Field(() => Int)
  id!: number;

  @Field(() => Int)
  threadId!: number;

  @Field(() => Int, { description: 'The message version you approved' })
  messageId!: number;

  @Field(() => Int)
  accountId!: number;

  @Field()
  toAddress!: string;

  @Field(() => GmailSendStatus)
  status!: GmailSendStatus;

  @Field(() => String, { nullable: true, description: 'Why it failed: an error code' })
  errorCode!: string | null;

  @Field(() => Int)
  tries!: number;

  @Field()
  approvedAt!: Date;

  @Field(() => Date, { nullable: true })
  sentAt!: Date | null;
}

@ObjectType('GmailSending', { description: 'Can you send with Gmail now, and how many today' })
export class GmailSendingModel {
  @Field({ description: 'People, Outreach and the Gmail send switch are all on for you' })
  enabled!: boolean;

  @Field(() => Int, { description: 'Mails you may still send today (20 a day)' })
  leftToday!: number;

  @Field(() => Int)
  dailyLimit!: number;
}

@InputType()
export class ApproveSendInput {
  @Field(() => Int, { description: 'The exact message version you checked' })
  @IsInt()
  @Min(1)
  messageId!: number;

  @Field(() => Int, { description: 'The Gmail address to send from (sending allowed on it)' })
  @IsInt()
  @Min(1)
  accountId!: number;
}

@InputType()
export class ResolveSendInput {
  @Field(() => Int)
  @IsInt()
  @Min(1)
  attemptId!: number;

  @Field(() => String, { description: 'WAS_SENT or SEND_AGAIN' })
  @IsIn(UNKNOWN_ACTIONS)
  action!: UnknownAction;
}
