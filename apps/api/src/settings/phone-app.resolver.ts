import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  Args,
  Field,
  InputType,
  Mutation,
  ObjectType,
  Query,
  registerEnumType,
  Resolver,
} from '@nestjs/graphql';
import { IsIn, IsString, MaxLength } from 'class-validator';
import { toString as qrSvg } from 'qrcode';
import { Public, Roles } from '../auth/auth.decorators';
import { apiError } from '../common/api-error';
import type { AppSetting } from '../generated/prisma/client';
import { SettingsService } from './settings.service';

export enum PhonePlatform {
  ANDROID = 'ANDROID',
  IOS = 'IOS',
}
registerEnumType(PhonePlatform, { name: 'PhonePlatform' });

/** One platform's download: the version, the link and a QR code of the link. */
@ObjectType('PhoneAppLink')
export class PhoneAppLinkModel {
  @Field(() => String, { description: 'The app version, e.g. "0.3.0"' })
  version!: string;

  @Field(() => String, { description: 'Where to download it, an https link' })
  url!: string;

  @Field(() => String, { description: 'A QR code of the link, as an SVG picture' })
  qrSvg!: string;

  @Field(() => Date, {
    nullable: true,
    description: 'When an admin saved it in Admin › Phone app; null = from .env',
  })
  savedAt!: Date | null;
}

/** The phone apps the server knows about: About us › Get the app and the phone's banner. */
@ObjectType('PhoneApp')
export class PhoneAppModel {
  @Field(() => String, {
    nullable: true,
    description: 'The newest Android version that needs a fresh install, e.g. "0.3.0"',
  })
  latestVersion!: string | null;

  @Field(() => String, {
    nullable: true,
    description: 'Where to download that Android install file, an https link',
  })
  downloadUrl!: string | null;

  @Field(() => PhoneAppLinkModel, { nullable: true, description: 'Android, when a link is set' })
  android!: PhoneAppLinkModel | null;

  @Field(() => PhoneAppLinkModel, { nullable: true, description: 'iPhone, when a link is set' })
  ios!: PhoneAppLinkModel | null;
}

@InputType()
export class SetPhoneAppLinkInput {
  @Field(() => PhonePlatform)
  @IsIn(Object.values(PhonePlatform))
  platform!: PhonePlatform;

  @Field(() => String)
  @IsString()
  @MaxLength(20)
  version!: string;

  @Field(() => String)
  @IsString()
  @MaxLength(2000)
  url!: string;
}

/** "1.2.3": numbers only, so a typo never shows a download. */
const VERSION = /^\d+(\.\d+){0,2}$/;

/** Only https links: the browser or phone opens it to download. */
function isHttps(url: string): boolean {
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}

const valid = (version: string, url: string) => VERSION.test(version) && isHttps(url);

async function toLink(
  version: string,
  url: string,
  savedAt: Date | null,
): Promise<PhoneAppLinkModel> {
  return { version, url, savedAt, qrSvg: await qrSvg(url, { type: 'svg', margin: 1 }) };
}

/**
 * Small fixes reach the phone by themselves (Expo updates). Only a change to the phone's own
 * parts needs a new install file. Admins paste its link in Admin › Phone app; PHONE_APK_VERSION
 * and PHONE_APK_URL in .env still work when nothing is saved there.
 */
@Resolver(() => PhoneAppModel)
export class PhoneAppResolver {
  constructor(
    private readonly config: ConfigService,
    private readonly settings: SettingsService,
  ) {}

  /** Open to visitors too: About us shows it before login. Only public links are in it. */
  @Public()
  @Query(() => PhoneAppModel, { description: 'The newest phone apps and their download links' })
  async phoneApp(): Promise<PhoneAppModel> {
    return this.toModel(await this.settings.get());
  }

  @Roles('ADMIN')
  @Mutation(() => PhoneAppModel, { description: 'Saves one platform’s version and link' })
  async setPhoneAppLink(@Args('input') input: SetPhoneAppLinkInput): Promise<PhoneAppModel> {
    const version = input.version.trim();
    const url = input.url.trim();
    if (!VERSION.test(version)) {
      throw apiError(BadRequestException, 'PHONE_APP_VERSION', 'Version: numbers like 0.3.0');
    }
    if (!isHttps(url)) {
      throw apiError(BadRequestException, 'PHONE_APP_LINK', 'The link must start with https://');
    }
    const now = new Date();
    const data =
      input.platform === PhonePlatform.ANDROID
        ? { phoneAndroidVersion: version, phoneAndroidUrl: url, phoneAndroidSavedAt: now }
        : { phoneIosVersion: version, phoneIosUrl: url, phoneIosSavedAt: now };
    return this.toModel(await this.settings.update(data));
  }

  @Roles('ADMIN')
  @Mutation(() => PhoneAppModel, { description: 'Clears one platform’s link and hides it' })
  async clearPhoneAppLink(
    @Args('platform', { type: () => PhonePlatform }) platform: PhonePlatform,
  ): Promise<PhoneAppModel> {
    const data =
      platform === PhonePlatform.ANDROID
        ? { phoneAndroidVersion: null, phoneAndroidUrl: null, phoneAndroidSavedAt: null }
        : { phoneIosVersion: null, phoneIosUrl: null, phoneIosSavedAt: null };
    return this.toModel(await this.settings.update(data));
  }

  private async toModel(row: AppSetting): Promise<PhoneAppModel> {
    const android = await this.androidLink(row);
    const ios =
      row.phoneIosVersion && row.phoneIosUrl && valid(row.phoneIosVersion, row.phoneIosUrl)
        ? await toLink(row.phoneIosVersion, row.phoneIosUrl, row.phoneIosSavedAt)
        : null;
    return {
      latestVersion: android?.version ?? null,
      downloadUrl: android?.url ?? null,
      android,
      ios,
    };
  }

  /** What Admin › Phone app saved, else the .env lines, else nothing. */
  private async androidLink(row: AppSetting): Promise<PhoneAppLinkModel | null> {
    if (row.phoneAndroidVersion && row.phoneAndroidUrl) {
      return valid(row.phoneAndroidVersion, row.phoneAndroidUrl)
        ? toLink(row.phoneAndroidVersion, row.phoneAndroidUrl, row.phoneAndroidSavedAt)
        : null;
    }
    const version = this.config.get<string>('PHONE_APK_VERSION')?.trim() ?? '';
    const url = this.config.get<string>('PHONE_APK_URL')?.trim() ?? '';
    return valid(version, url) ? toLink(version, url, null) : null;
  }
}
