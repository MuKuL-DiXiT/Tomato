import type { Tx } from '../../platform/db.js';
import { paymentEvents } from './payments.tables.js';

export class PaymentsRepository {
  /** False when this event id is already recorded. Waits for a parallel insert to settle. */
  async recordEvent(tx: Tx, event: typeof paymentEvents.$inferInsert): Promise<boolean> {
    const rows = await tx
      .insert(paymentEvents)
      .values(event)
      .onConflictDoNothing({ target: paymentEvents.id })
      .returning({ id: paymentEvents.id });
    return rows.length === 1;
  }
}
