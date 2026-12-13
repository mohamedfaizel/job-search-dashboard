import { Module } from '@nestjs/common';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { OutboxModule } from '../outbox/outbox.module';
import { SalaryModule } from '../salary/salary.module';
import { OfferNotesResolver } from './offer-notes.resolver';
import { OfferNotesService } from './offer-notes.service';

/** Offer helper: salary and negotiation notes when a job moves to Offer. */
@Module({
  imports: [ApiKeysModule, NotificationsModule, OutboxModule, SalaryModule],
  providers: [OfferNotesService, OfferNotesResolver],
})
export class OfferNotesModule {}
