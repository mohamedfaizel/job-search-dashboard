import { Field, InputType, Int, ObjectType, registerEnumType } from '@nestjs/graphql';
import {
  ArrayMaxSize,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { VideoLanguage } from '../generated/prisma/client';

/** Most videos the list keeps, so the About us page stays short. */
export const MAX_VIDEOS = 50;
/** Longest title we keep. */
export const MAX_TITLE = 120;

registerEnumType(VideoLanguage, {
  name: 'VideoLanguage',
  description: 'Who sees a video guide: both page languages (ALL), English only or German only',
});

@ObjectType('VideoGuide', { description: 'One YouTube video in "See how it works" on About us' })
export class VideoGuideModel {
  @Field(() => Int)
  id!: number;

  @Field({ description: 'The YouTube video id; the page builds the player link from it' })
  youtubeId!: string;

  @Field()
  title!: string;

  @Field(() => VideoLanguage)
  language!: VideoLanguage;

  @Field({ description: 'False = hidden from About us' })
  visible!: boolean;
}

@InputType({ description: 'A YouTube link to add to the video guides (admins only)' })
export class AddVideoGuideInput {
  @Field({ description: 'youtube.com/watch, youtu.be, /shorts or /embed link' })
  @IsString()
  @MaxLength(500)
  url!: string;

  @Field({ nullable: true, description: 'Empty = take the title from YouTube' })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_TITLE)
  title?: string;

  @Field(() => VideoLanguage, { defaultValue: VideoLanguage.ALL })
  @IsEnum(VideoLanguage)
  language!: VideoLanguage;
}

@InputType({ description: 'Changes to one video guide. Leave out what stays the same' })
export class UpdateVideoGuideInput {
  @Field(() => Int)
  @IsInt()
  id!: number;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_TITLE)
  title?: string;

  @Field(() => VideoLanguage, { nullable: true })
  @IsOptional()
  @IsEnum(VideoLanguage)
  language?: VideoLanguage;

  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  visible?: boolean;
}

@InputType({ description: 'Every video id, in the new order' })
export class OrderVideoGuidesInput {
  @Field(() => [Int])
  @ArrayMaxSize(MAX_VIDEOS)
  @IsInt({ each: true })
  ids!: number[];
}

@InputType({ description: 'Which page language asks for the list' })
export class VideoGuidesFilter {
  @Field({ description: 'en or de' })
  @IsIn(['en', 'de'])
  locale!: string;
}
