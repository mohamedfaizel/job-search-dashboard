import { Field, InputType, Int, ObjectType } from '@nestjs/graphql';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
} from 'class-validator';
import { ImportSource } from './import-source';

/** The job types JobHunter's employment_type_or accepts. */
const EMPLOYMENT_TYPES = ['full-time', 'part-time', 'contract', 'internship'] as const;

/** What to fetch from JobHunter. Also the shape a scheduled search will reuse later. */
@InputType()
export class SyncJobsInput {
  @Field(() => ImportSource, {
    defaultValue: ImportSource.JOBHUNTER,
    description:
      'Where to look. ARBEITSAGENTUR, COMPANY_BOARDS and ARBEITNOW are free and use titles, locations, job type, remote, age and excludeTitles; COMPANY_BOARDS also needs boards. ADZUNA uses your own Adzuna key, 1 call per title. THEJOBSAPI uses your own The Jobs API key: up to 100 jobs a search, only in the US, Canada, the UK, Australia and Germany.',
  })
  @IsEnum(ImportSource)
  source: ImportSource = ImportSource.JOBHUNTER;

  @Field(() => [ImportSource], {
    nullable: true,
    description:
      'More places the same search looks in, after `source`, e.g. [ARBEITSAGENTUR, ADZUNA]. Each runs as its own import; one with no key or credits is skipped and named in bySource.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsEnum(ImportSource, { each: true })
  extraSources?: ImportSource[];

  @Field(() => [String], {
    nullable: true,
    description:
      'COMPANY_BOARDS only: the career pages to read, e.g. ["greenhouse:stripe", "lever:netflix", "ashby:ramp"] or their addresses',
  })
  @IsOptional()
  @IsArray()
  // Room for the whole company list on the import page (about 100) and some of your own.
  @ArrayMaxSize(150, { message: 'Add at most 150 company boards' })
  @IsString({ each: true })
  @Length(1, 200, { each: true })
  boards?: string[];

  @Field(() => [String], { description: 'Match any of these job titles, e.g. ["frontend"]' })
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  titles!: string[];

  @Field(() => [String], {
    nullable: true,
    description: 'Match any of these skills, e.g. ["react"]',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  skills?: string[];

  @Field(() => [String], { nullable: true, description: 'ISO country codes, e.g. ["DE"]' })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Length(2, 2, { each: true })
  countryCodes?: string[];

  @Field(() => [String], {
    nullable: true,
    description: 'Cities or regions, e.g. ["Berlin", "Bavaria"]. Combine with countryCodes.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  locations?: string[];

  @Field(() => [String], {
    nullable: true,
    description:
      'Languages the posting is written in, ISO 639-1 codes, e.g. ["en", "de"]. Unlabelled postings are kept.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @Length(2, 2, { each: true })
  languages?: string[];

  @Field(() => Boolean, {
    defaultValue: false,
    description:
      'Skip postings that ask for fluent German (fließende Deutschkenntnisse and the like)',
  })
  @IsBoolean()
  skipFluentGerman = false;

  @Field(() => Boolean, { defaultValue: false, description: 'Only postings flagged remote' })
  @IsBoolean()
  remoteOnly = false;

  @Field(() => [String], {
    nullable: true,
    description: 'Skip postings whose title contains any of these, e.g. ["Werkstudent"]',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  excludeTitles?: string[];

  @Field(() => [String], {
    nullable: true,
    description: `Any of ${EMPLOYMENT_TYPES.join(', ')}. Postings with no type are kept.`,
  })
  @IsOptional()
  @IsArray()
  @IsIn(EMPLOYMENT_TYPES, { each: true })
  employmentTypes?: string[];

  @Field(() => Int, {
    nullable: true,
    description: 'Only postings whose posted salary reaches this many euros a year',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  minSalaryEur?: number | null;

  @Field(() => Int, { defaultValue: 7, description: 'Only postings from the last N days' })
  @IsInt()
  @Min(1)
  @Max(90)
  maxAgeDays = 7;

  @Field(() => Int, {
    defaultValue: 25,
    description:
      'Jobs per page (each job costs a credit). JobHunter caps it by plan: Free 25, Builder/Growth 100, Scale/Business 500.',
  })
  @IsInt()
  @Min(1)
  @Max(500)
  pageSize = 25;

  @Field(() => Int, {
    defaultValue: 1,
    description: 'Stop after this many pages to protect credits',
  })
  @IsInt()
  @Min(1)
  @Max(50)
  maxPages = 1;

  @Field(() => Boolean, {
    defaultValue: true,
    description: 'Only ask for postings JobHunter found since the last complete run of this search',
  })
  @IsBoolean()
  onlyNew = true;

  @Field(() => Boolean, {
    defaultValue: false,
    description: 'Continue the last import of this search from the page where it stopped',
  })
  @IsBoolean()
  resume = false;
}

/** What one place of a many-place run found, or why it was skipped. */
@ObjectType()
export class SourceCount {
  @Field(() => ImportSource)
  source!: ImportSource;

  @Field(() => Int)
  fetched!: number;

  @Field(() => Int)
  created!: number;

  @Field(() => Int)
  merged!: number;

  @Field(() => String, {
    nullable: true,
    description: 'Why this place was skipped, as an error code, e.g. ADZUNA_KEY_MISSING',
  })
  skipped!: string | null;

  @Field({
    defaultValue: false,
    description:
      'True when this place had more jobs than one search fetches; continue it with resume',
  })
  hasMore!: boolean;
}

@ObjectType()
export class SyncJobsResult {
  @Field(() => Int)
  pages!: number;

  @Field(() => Int)
  fetched!: number;

  @Field(() => Int)
  created!: number;

  @Field(() => Int)
  updated!: number;

  @Field(() => Int, { nullable: true, description: 'Total matches JobHunter reported' })
  totalAvailable!: number | null;

  @Field({ description: 'True when more pages were left unfetched' })
  hasMore!: boolean;

  @Field(() => Int, { nullable: true })
  creditsRemaining!: number | null;

  @Field(() => Int, { description: 'Credits this run used' })
  creditsCharged!: number;

  @Field(() => Int, {
    description: 'Jobs that were free because they were already paid this month',
  })
  jobsAlreadyPaid!: number;

  @Field(() => Date, {
    nullable: true,
    description:
      'With onlyNew: postings found since this time were asked for. Null on a first run.',
  })
  newSince!: Date | null;

  @Field({ description: 'True when this run continued an earlier import from its saved cursor' })
  resumed!: boolean;

  @Field(() => [String], {
    description: 'Things worth knowing, e.g. a company board that could not be read',
  })
  warnings!: string[];

  @Field(() => Int, {
    nullable: true,
    description:
      'New postings that were a job already saved from another board (same company, title and city), so kept once',
  })
  merged?: number | null;

  @Field(() => [SourceCount], {
    nullable: true,
    description: 'A saved search that looks in several places: what each place found',
  })
  bySource?: SourceCount[] | null;
}
