import { Query, Resolver } from '@nestjs/graphql';
import type { SessionUser } from '../auth/auth.decorators';
import { CurrentUser } from '../auth/auth.decorators';
import { PeopleService } from './people.service';

@Resolver()
export class PeopleResolver {
  constructor(private readonly people: PeopleService) {}

  @Query(() => Boolean, {
    description: 'True when People Intelligence is on for you (admins first, then everyone)',
  })
  peopleEnabled(@CurrentUser() user: SessionUser): Promise<boolean> {
    return this.people.enabledFor(user.id);
  }
}
