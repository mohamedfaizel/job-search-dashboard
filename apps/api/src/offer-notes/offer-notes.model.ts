import { Field, GraphQLISODateTime, ID, Int, ObjectType } from '@nestjs/graphql';

@ObjectType('OfferNote', {
  description: 'Offer helper: salary and negotiation notes, written when the job moved to Offer',
})
export class OfferNoteModel {
  @Field(() => ID)
  jobId!: string;

  @Field({ description: 'The notes, as Markdown' })
  notes!: string;

  @Field({ description: 'True when your AI key wrote them; false for the standard fixed tips' })
  aiWritten!: boolean;

  @Field(() => Int, { nullable: true, description: 'The yearly amount they offered, if typed' })
  offerAmount!: number | null;

  @Field(() => String, {
    nullable: true,
    description: 'Where the offer sits in the market: LOW, BELOW_MIDDLE, ABOVE_MIDDLE or HIGH',
  })
  place!: string | null;

  @Field(() => GraphQLISODateTime)
  writtenAt!: Date;
}
