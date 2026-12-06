import { Field, ID, InputType, Int, ObjectType, registerEnumType } from '@nestjs/graphql';
import {
  IsDate,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  Max,
  ValidateIf,
} from 'class-validator';
import {
  ContactRoleKind,
  OutreachChannel,
  OutreachEventType,
  OutreachOrigin,
  OutreachPurpose,
  OutreachStatus,
} from '../../generated/prisma/client';
import { MAX_BODY, MAX_FOLLOW_UPS, MAX_RELATION_NOTE, MAX_SUBJECT } from './outreach-rules';

registerEnumType(OutreachPurpose, { name: 'OutreachPurpose' });
registerEnumType(OutreachChannel, {
  name: 'OutreachChannel',
  description: 'Where you send it yourself. The app never sends anything.',
});
registerEnumType(OutreachStatus, { name: 'OutreachStatus' });
registerEnumType(OutreachOrigin, {
  name: 'OutreachOrigin',
  description: "Who wrote a version: the app's template, the AI with your key, or you",
});
registerEnumType(OutreachEventType, { name: 'OutreachEventType' });

/** The tone buttons for "Improve with my AI key". No free text, so nothing can be smuggled in. */
export enum OutreachTone {
  SHORTER = 'SHORTER',
  WARMER = 'WARMER',
  FORMAL = 'FORMAL',
}
registerEnumType(OutreachTone, { name: 'OutreachTone' });

/** What the page may offer on a thread now; the server checks each again. */
export enum OutreachAction {
  EDIT = 'EDIT',
  REGENERATE = 'REGENERATE',
  SET_FOLLOW_UP = 'SET_FOLLOW_UP',
  START_FOLLOW_UP = 'START_FOLLOW_UP',
  UNDO = 'UNDO',
}
registerEnumType(OutreachAction, { name: 'OutreachAction' });

/** One saved version of a message. Step 0 is the first message, 1 and 2 are follow-ups. */
@ObjectType('OutreachMessage')
export class OutreachMessageModel {
  @Field(() => Int)
  id!: number;

  @Field(() => Int)
  step!: number;

  @Field(() => Int)
  revision!: number;

  @Field()
  subject!: string;

  @Field()
  body!: string;

  @Field({ description: 'GDPR Art. 14: where their details came from and how to object' })
  sourceLine!: string;

  @Field(() => OutreachOrigin)
  origin!: OutreachOrigin;

  @Field(() => [String], { description: 'Sentences the fact check removed from an AI version' })
  removed!: string[];

  @Field()
  createdAt!: Date;

  @Field(() => Date, { nullable: true, description: 'Set on the version you said you sent' })
  sentAt!: Date | null;
}

@ObjectType('OutreachStep')
export class OutreachStepModel {
  @Field(() => Int)
  step!: number;

  @Field(() => OutreachMessageModel)
  latest!: OutreachMessageModel;

  @Field(() => Int, { description: 'Saved versions of this step (at most 20)' })
  revisions!: number;
}

/** A dated fact in the history timeline. Never holds page text or names. */
@ObjectType('OutreachEvent')
export class OutreachEventModel {
  @Field(() => Int)
  id!: number;

  @Field(() => OutreachEventType)
  type!: OutreachEventType;

  @Field()
  at!: Date;

  @Field(() => OutreachStatus, { nullable: true, description: 'The status after this event' })
  status!: OutreachStatus | null;
}

/** The short form shown on a person's card: kind, status and the next reminder. */
@ObjectType('OutreachThreadSummary')
export class OutreachThreadSummaryModel {
  @Field(() => Int)
  id!: number;

  @Field(() => OutreachPurpose)
  purpose!: OutreachPurpose;

  @Field(() => OutreachChannel)
  channel!: OutreachChannel;

  @Field(() => OutreachStatus)
  status!: OutreachStatus;

  @Field(() => Date, { nullable: true })
  followUpAt!: Date | null;

  @Field(() => Date, { nullable: true, description: 'When you noted that you sent it' })
  sentAt!: Date | null;
}

/** You wrote to this person about another job lately: a soft warning, never a block (W6). */
@ObjectType('RecentOutreach')
export class RecentOutreachModel {
  @Field()
  jobId!: string;

  @Field()
  jobTitle!: string;

  @Field()
  sentAt!: Date;
}

/** One conversation you are preparing with one person about one job. */
@ObjectType('OutreachReplyHint', {
  description: 'An email from this person found in your Gmail after you wrote. You confirm (D5)',
})
export class OutreachReplyHintModel {
  @Field()
  receivedAt!: Date;

  @Field()
  subject!: string;
}

@ObjectType('OutreachThread')
export class OutreachThreadModel extends OutreachThreadSummaryModel {
  @Field(() => Int)
  contactId!: number;

  @Field(() => ID)
  jobId!: string;

  @Field({ description: '"en" or "de"' })
  language!: string;

  @Field(() => String, { nullable: true, description: 'Referrals: how you know them' })
  relationNote!: string | null;

  @Field(() => Int, { description: `Follow-ups you sent (at most ${MAX_FOLLOW_UPS})` })
  followUpCount!: number;

  @Field(() => Date, { nullable: true })
  repliedAt!: Date | null;

  @Field()
  createdAt!: Date;

  @Field(() => [OutreachStepModel])
  steps!: OutreachStepModel[];

  @Field(() => [OutreachEventModel], { description: 'Newest first' })
  events!: OutreachEventModel[];

  @Field(() => [OutreachStatus], { description: 'Statuses you may set now' })
  allowedStatuses!: OutreachStatus[];

  @Field(() => [OutreachAction])
  allowedActions!: OutreachAction[];

  @Field(() => OutreachReplyHintModel, {
    nullable: true,
    description: 'Looks like they answered: mark Replied yourself. Never changes the status',
  })
  replyHint!: OutreachReplyHintModel | null;

  @Field({
    description: 'No answer 14 days after your last message: suggest No response (D3)',
  })
  noResponseHint!: boolean;
}

@ObjectType('StartOutreachResult')
export class StartOutreachResultModel {
  @Field(() => OutreachThreadModel)
  thread!: OutreachThreadModel;

  @Field({ description: 'True when this message already existed: it is opened, not doubled' })
  existing!: boolean;
}

/** A reminder that is due (or soon), for the bell list and the dot on My Jobs. */
@ObjectType('OutreachFollowUp')
export class OutreachFollowUpModel {
  @Field(() => Int)
  threadId!: number;

  @Field(() => ID)
  jobId!: string;

  @Field()
  jobTitle!: string;

  @Field(() => Int)
  contactId!: number;

  @Field()
  contactName!: string;

  @Field(() => OutreachPurpose)
  purpose!: OutreachPurpose;

  @Field(() => OutreachStatus)
  status!: OutreachStatus;

  @Field()
  followUpAt!: Date;
}

@InputType()
export class StartOutreachInput {
  @Field(() => Int)
  @IsInt()
  contactId!: number;

  @Field(() => ID)
  @IsString()
  jobId!: string;

  @Field(() => OutreachPurpose)
  @IsIn(Object.values(OutreachPurpose))
  purpose!: OutreachPurpose;

  @Field(() => OutreachChannel)
  @IsIn(Object.values(OutreachChannel))
  channel!: OutreachChannel;

  @Field(() => String, { nullable: true, description: '"en" or "de"; empty = the ad\'s language' })
  @IsOptional()
  @IsIn(['en', 'de'])
  language?: string;

  @Field(() => String, {
    nullable: true,
    description: 'Referrals only: how you know them, in your own words',
  })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_RELATION_NOTE)
  relationNote?: string;
}

@InputType()
export class SaveOutreachRevisionInput {
  @Field(() => Int)
  @IsInt()
  threadId!: number;

  @Field(() => Int)
  @IsInt()
  @Min(0)
  @Max(MAX_FOLLOW_UPS)
  step!: number;

  @Field({ defaultValue: '' })
  @IsString()
  @MaxLength(MAX_SUBJECT * 2)
  subject!: string;

  @Field()
  @IsString()
  // Checked exactly after cleaning; this only stops a huge text early.
  @MaxLength(MAX_BODY * 2)
  body!: string;
}

@InputType()
export class SetOutreachStatusInput {
  @Field(() => Int)
  @IsInt()
  threadId!: number;

  @Field(() => OutreachStatus)
  @IsIn(Object.values(OutreachStatus).filter((s) => s !== 'FOLLOW_UP_DUE'))
  status!: OutreachStatus;

  @Field(() => Date, {
    nullable: true,
    description: 'When you sent it or got the reply (default now; not in the future)',
  })
  @IsOptional()
  @IsDate()
  at?: Date;

  @Field(() => Int, { nullable: true, description: 'The version you sent (default the newest)' })
  @IsOptional()
  @IsInt()
  messageId?: number;
}

@InputType()
export class SetOutreachFollowUpInput {
  @Field(() => Int)
  @IsInt()
  threadId!: number;

  @Field(() => Date, { nullable: true, description: 'Null clears the reminder' })
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsDate()
  followUpAt!: Date | null;
}

@InputType()
export class SetContactRoleInput {
  @Field(() => Int)
  @IsInt()
  contactId!: number;

  @Field(() => ID)
  @IsString()
  jobId!: string;

  @Field(() => ContactRoleKind, {
    nullable: true,
    description: 'Your correction for this job only; null goes back to what the proof says',
  })
  @IsOptional()
  @IsIn(Object.values(ContactRoleKind).filter((k) => k !== 'LEGAL'))
  roleKind?: ContactRoleKind | null;
}

@InputType()
export class ImproveOutreachInput {
  @Field(() => Int)
  @IsInt()
  threadId!: number;

  @Field(() => Int)
  @IsInt()
  @Min(0)
  @Max(MAX_FOLLOW_UPS)
  step!: number;

  @Field(() => OutreachTone, { nullable: true })
  @IsOptional()
  @IsIn(Object.values(OutreachTone))
  tone?: OutreachTone | null;
}

@ObjectType('ImprovedRevision')
export class ImprovedRevisionModel {
  @Field(() => OutreachMessageModel, { description: 'The new "AI" version, already saved' })
  revision!: OutreachMessageModel;

  @Field(() => [String], { description: 'Sentences the checks removed; shown to you' })
  removed!: string[];

  @Field(() => Int, { description: '"Improve with my AI key" uses left today after this one' })
  aiLeftToday!: number;
}
