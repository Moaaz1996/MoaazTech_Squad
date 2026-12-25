import type { Db } from './db/types';
import type { LiveAddOn } from './places';

interface AddOnRow {
  id: string;
  place_id: string | null;
  kind: LiveAddOn['kind'];
  quantity: number;
  remaining: number | null;
  expires_at: Date | string;
}

/** RULE-135: the live add-ons this person may see: the owner and the admins all, a member those of the own place. */
export async function liveAddOns(db: Db): Promise<LiveAddOn[]> {
  const rows = await db.query<AddOnRow>(`select * from app.current_addons()`);
  return rows.map((row) => ({
    id: row.id,
    placeId: row.place_id,
    kind: row.kind,
    quantity: row.quantity,
    remaining: row.remaining,
    expiresAt: new Date(row.expires_at).toISOString(),
  }));
}
