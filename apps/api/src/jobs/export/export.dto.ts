import { ArgsType, Field, Int, ObjectType, registerEnumType } from '@nestjs/graphql';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { JobFilterInput, JobSortInput } from '../dto/jobs.args';

export enum ExportFormat {
  XLSX = 'xlsx',
  CSV = 'csv',
  /** Tab-separated text for "Copy as table". */
  TSV = 'tsv',
}
registerEnumType(ExportFormat, { name: 'ExportFormat' });

export enum ExportKind {
  MY_JOBS = 'my-jobs',
  TRACKER = 'tracker',
}
registerEnumType(ExportKind, { name: 'ExportKind' });

@ArgsType()
export class ExportJobsArgs {
  @Field(() => JobFilterInput, { nullable: true })
  @IsOptional()
  @ValidateNested()
  @Type(() => JobFilterInput)
  filter?: JobFilterInput;

  @Field(() => JobSortInput, { nullable: true })
  @IsOptional()
  @ValidateNested()
  @Type(() => JobSortInput)
  sort?: JobSortInput;

  @Field(() => [String], {
    description:
      'The columns you see, by their table id (title, scores, location, postedAt, details, skills, jobFunction, language, workplace, industry, provider, status). Title is always included.',
  })
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  columns!: string[];

  @Field(() => ExportFormat)
  @IsEnum(ExportFormat)
  format!: ExportFormat;

  @Field(() => ExportKind, { defaultValue: ExportKind.MY_JOBS })
  @IsEnum(ExportKind)
  kind: ExportKind = ExportKind.MY_JOBS;

  @Field({ defaultValue: 'en', description: 'Header language: en or de' })
  @IsIn(['en', 'de'])
  language: 'en' | 'de' = 'en';
}

@ObjectType({ description: 'A table file to download or share' })
export class JobExport {
  @Field({ description: 'For example my-jobs-2026-12-16.xlsx' })
  fileName!: string;

  @Field()
  mimeType!: string;

  @Field({ description: 'The file, base64 encoded' })
  base64!: string;

  @Field(() => Int, { description: 'How many jobs are in it' })
  rows!: number;

  @Field({ description: 'True when there were more jobs than the most one file holds' })
  capped!: boolean;
}
