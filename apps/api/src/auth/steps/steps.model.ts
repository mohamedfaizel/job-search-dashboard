import { ArgsType, Field, ObjectType, registerEnumType } from '@nestjs/graphql';
import { IsString, Length, Matches } from 'class-validator';
import { UserModel } from '../auth.model';

/** What a login needs next. */
export enum AuthNext {
  /** You are logged in. */
  DONE = 'DONE',
  /** Type the 6-digit code we emailed you. */
  EMAIL_CODE = 'EMAIL_CODE',
  /** Type the code from your authenticator app (2-step login). */
  TWO_STEP = 'TWO_STEP',
}
registerEnumType(AuthNext, { name: 'AuthNext' });

@ObjectType({ description: 'The result of a login step: logged in, or one more code to type' })
export class AuthStep {
  @Field(() => AuthNext)
  next!: AuthNext;

  @Field(() => UserModel, { nullable: true, description: 'Set when next is DONE' })
  user!: UserModel | null;

  @Field(() => String, {
    nullable: true,
    description: 'Pass it back with the code. It works for 15 minutes and only for this login',
  })
  ticket!: string | null;

  @Field(() => String, { nullable: true, description: 'Where the code went, like mo…@gmail.com' })
  sentTo!: string | null;

  @Field(() => Number, {
    nullable: true,
    description: 'Seconds until "Send again" works (email codes)',
  })
  resendIn!: number | null;
}

@ArgsType()
export class CodeArgs {
  @Field()
  @IsString()
  @Length(10, 2000)
  ticket!: string;

  @Field({ description: 'The 6 digits, or a backup code like k7m2-q9xd for 2-step login' })
  @IsString()
  @Length(6, 12)
  @Matches(/^[\w\s-]+$/)
  code!: string;
}

@ObjectType({ description: '2-step login in Settings › Account' })
export class TwoStepStatus {
  @Field()
  on!: boolean;

  @Field(() => Date, { nullable: true })
  since!: Date | null;

  @Field({ description: 'Backup codes not used yet' })
  backupLeft!: number;
}

@ObjectType({ description: 'A new 2-step secret to scan, until its first code is typed' })
export class TwoStepSetup {
  @Field({ description: 'The secret in base32, for typing it in by hand' })
  secret!: string;

  @Field({ description: 'The otpauth:// link: opens an authenticator app on this phone' })
  link!: string;

  @Field({ description: 'The same link as a QR code (SVG)' })
  qrSvg!: string;
}

@ObjectType()
export class GoogleLoginLink {
  @Field(() => String, { nullable: true, description: 'Null when Google sign-in is not set up' })
  url!: string | null;
}
