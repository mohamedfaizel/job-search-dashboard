import { ConfigService } from '@nestjs/config';
import { Field, ObjectType, Query, Resolver } from '@nestjs/graphql';

/** The newest phone app the server knows about, for the phone's "New app version" banner. */
@ObjectType('PhoneApp')
export class PhoneAppModel {
  @Field(() => String, {
    nullable: true,
    description:
      'The newest app version that needs a fresh install, e.g. "0.3.0" (PHONE_APK_VERSION)',
  })
  latestVersion!: string | null;

  @Field(() => String, {
    nullable: true,
    description: 'Where to download that install file, an https link (PHONE_APK_URL)',
  })
  downloadUrl!: string | null;
}

/** "1.2.3": numbers only, so a typo in .env never shows a banner. */
const VERSION = /^\d+(\.\d+){0,2}$/;

/**
 * Small fixes reach the phone by themselves (Expo updates). Only a change to the phone's own
 * parts needs a new install file: the server says which version that is, so old phones offer it.
 * Any logged-in user may ask; the global AuthGuard rejects anonymous requests.
 */
@Resolver(() => PhoneAppModel)
export class PhoneAppResolver {
  constructor(private readonly config: ConfigService) {}

  @Query(() => PhoneAppModel, { description: 'The newest phone app version and its download link' })
  phoneApp(): PhoneAppModel {
    const version = this.config.get<string>('PHONE_APK_VERSION')?.trim() ?? '';
    const url = this.config.get<string>('PHONE_APK_URL')?.trim() ?? '';
    // Only https links: the phone opens it in the browser to download.
    const ok = VERSION.test(version) && url.startsWith('https://');
    return { latestVersion: ok ? version : null, downloadUrl: ok ? url : null };
  }
}
