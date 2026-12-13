import { Args, ID, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import type { SessionUser } from '../auth/auth.decorators';
import { CurrentUser } from '../auth/auth.decorators';
import { OfferNoteModel } from './offer-notes.model';
import { OfferNotesService } from './offer-notes.service';

/** Only the logged-in user's own notes: the id comes from the session. */
@Resolver()
export class OfferNotesResolver {
  constructor(private readonly offers: OfferNotesService) {}

  @Query(() => OfferNoteModel, {
    nullable: true,
    description: 'Offer helper: the notes for this job, or null until they are written',
  })
  offerNote(
    @CurrentUser() user: SessionUser,
    @Args('jobId', { type: () => ID }) jobId: string,
  ): Promise<OfferNoteModel | null> {
    return this.offers.note(user.id, jobId);
  }

  @Mutation(() => OfferNoteModel, {
    description: 'Saves the yearly amount they offered (null clears it)',
  })
  setOfferAmount(
    @CurrentUser() user: SessionUser,
    @Args('jobId', { type: () => ID }) jobId: string,
    @Args('amount', { type: () => Int, nullable: true }) amount: number | null,
  ): Promise<OfferNoteModel> {
    return this.offers.setAmount(user.id, jobId, amount ?? null);
  }

  @Mutation(() => OfferNoteModel, { description: 'Writes the offer notes again, now' })
  rewriteOfferNotes(
    @CurrentUser() user: SessionUser,
    @Args('jobId', { type: () => ID }) jobId: string,
  ): Promise<OfferNoteModel> {
    return this.offers.rewrite(user.id, jobId);
  }
}
