import { Field, ID, InputType, Int, ObjectType, registerEnumType } from '@nestjs/graphql';
import {
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Length,
  MaxLength,
} from 'class-validator';
import {
  ContactJobState,
  ContactRoleKind,
  ContactSource,
  EmailState,
  PeopleSearchStatus,
} from '../generated/prisma/client';

registerEnumType(ContactRoleKind, { name: 'ContactRoleKind' });
registerEnumType(ContactJobState, { name: 'ContactJobState' });
registerEnumType(ContactSource, { name: 'ContactSource' });
registerEnumType(EmailState, { name: 'EmailState' });
registerEnumType(PeopleSearchStatus, { name: 'PeopleSearchStatus' });

export enum IndicatorLevel {
  HIGH = 'HIGH',
  MEDIUM = 'MEDIUM',
  LOW = 'LOW',
}
registerEnumType(IndicatorLevel, { name: 'IndicatorLevel' });

export enum FreshnessLevel {
  FRESH = 'FRESH',
  AGING = 'AGING',
  OLD = 'OLD',
}
registerEnumType(FreshnessLevel, { name: 'FreshnessLevel' });

/** One proof for a contact: where it was read, the exact words, and when. */
@ObjectType('ContactEvidence')
export class ContactEvidenceModel {
  @Field(() => Int)
  id!: number;

  @Field(() => ContactSource)
  source!: ContactSource;

  @Field()
  url!: string;

  @Field({ description: 'The exact words read from the page' })
  quote!: string;

  @Field({ description: 'False when the words could not be found in the page again' })
  quoteMatched!: boolean;

  @Field()
  byAi!: boolean;

  @Field()
  readAt!: Date;
}

/** What we know about an email address, per source. "MX found" never means "verified". */
@ObjectType('ContactEmailCheck')
export class ContactEmailCheckModel {
  @Field(() => EmailState)
  state!: EmailState;

  @Field()
  url!: string;

  @Field()
  checkedAt!: Date;
}

/** A person for one job, with the three separate indicators. */
@ObjectType('JobContact')
export class JobContactModel {
  @Field(() => Int)
  id!: number;

  @Field()
  name!: string;

  @Field(() => String, { nullable: true })
  title!: string | null;

  @Field(() => String, { nullable: true })
  email!: string | null;

  @Field(() => ContactRoleKind)
  roleKind!: ContactRoleKind;

  @Field(() => ContactJobState)
  state!: ContactJobState;

  @Field(() => IndicatorLevel, { description: 'How close their role is to this job' })
  roleRelevance!: IndicatorLevel;

  @Field(() => IndicatorLevel, { description: 'How sure we are the person and facts are real' })
  evidenceConfidence!: IndicatorLevel;

  @Field(() => FreshnessLevel, { description: 'Age of the newest proof' })
  freshness!: FreshnessLevel;

  @Field(() => Int)
  freshnessDays!: number;

  @Field(() => [ContactEvidenceModel])
  evidence!: ContactEvidenceModel[];

  @Field(() => [ContactEmailCheckModel])
  emailChecks!: ContactEmailCheckModel[];

  @Field(() => Int, { description: 'Your other jobs this person is linked to' })
  otherJobs!: number;

  @Field(() => Int, { description: 'Your other contacts with the same name (never merged)' })
  possiblySame!: number;

  @Field(() => Date, {
    nullable: true,
    description: 'When it will be deleted; null while an application keeps it',
  })
  keptUntil!: Date | null;
}

@ObjectType('PeopleSearch')
export class PeopleSearchModel {
  @Field(() => PeopleSearchStatus)
  status!: PeopleSearchStatus;

  @Field(() => String, { nullable: true })
  error!: string | null;

  @Field(() => Date, { nullable: true })
  finishedAt!: Date | null;
}

/** The People tab of one job. */
@ObjectType('JobPeople')
export class JobPeopleModel {
  @Field(() => ID)
  jobId!: string;

  @Field(() => PeopleSearchModel, { nullable: true, description: 'Null until you search' })
  search!: PeopleSearchModel | null;

  @Field(() => [JobContactModel])
  contacts!: JobContactModel[];
}

@InputType()
export class SetContactStateInput {
  @Field(() => Int)
  @IsInt()
  contactId!: number;

  @Field(() => ID)
  @IsString()
  jobId!: string;

  @Field(() => ContactJobState)
  @IsIn(Object.values(ContactJobState))
  state!: ContactJobState;
}

/** A person you found yourself, with the page where you found them. */
@InputType()
export class AddContactInput {
  @Field(() => ID)
  @IsString()
  jobId!: string;

  @Field()
  @IsString()
  @Length(3, 120)
  name!: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  title?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsEmail({}, { message: 'Enter a valid email address' })
  @MaxLength(200)
  email?: string;

  @Field({ description: 'Where you found them' })
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(2000)
  url!: string;

  @Field({ nullable: true, description: 'What the page says, in your words or copied' })
  @IsOptional()
  @IsString()
  @MaxLength(400)
  note?: string;
}
