import { Field, InputType } from '@nestjs/graphql';
import { IsString, Length } from 'class-validator';

/** Your email and password, typed again, so only you, on purpose, can delete your account. */
@InputType()
export class DeleteMyAccountInput {
  @Field()
  @IsString()
  @Length(1, 320, { message: 'Type your email' })
  email!: string;

  @Field()
  @IsString()
  @Length(1, 200, { message: 'Type your password' })
  password!: string;
}
