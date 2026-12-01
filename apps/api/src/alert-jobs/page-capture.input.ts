import { Field, ID, InputType } from '@nestjs/graphql';
import { ArrayMaxSize, IsOptional, IsString, IsUrl, MaxLength } from 'class-validator';

/** What the "+ Job Hunter" button sends from the job page open in your browser. */
@InputType()
export class PageCaptureInput {
  @Field({ description: 'The page you were on' })
  @IsUrl({ require_protocol: true, protocols: ['http', 'https'] })
  @MaxLength(2000)
  url!: string;

  @Field({ description: "The page's title" })
  @IsString()
  @MaxLength(500)
  title!: string;

  @Field({ description: "The page's visible text" })
  @IsString()
  @MaxLength(40_000)
  text!: string;

  @Field(() => [String], { description: 'The JSON-LD blocks of the page (job info built in)' })
  @IsString({ each: true })
  @MaxLength(50_000, { each: true })
  @ArrayMaxSize(10)
  jsonLd!: string[];

  @Field(() => String, { nullable: true, description: "The page's main heading" })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  heading?: string;

  @Field(() => String, { nullable: true, description: 'The company name as the job site shows it' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  company?: string;

  @Field(() => String, { nullable: true, description: 'The place as the job site shows it' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  place?: string;

  @Field(() => ID, {
    nullable: true,
    description: 'The email job whose "Get it now" you pressed just before, if any',
  })
  @IsOptional()
  @IsString()
  forJobId?: string;
}
