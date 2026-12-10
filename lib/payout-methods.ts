/**
 * Where each clipper's payout should be sent: their default payment method,
 * else the newest one.
 *
 * One bounded read per clipper: a clipper can have any number of saved
 * methods and only one is needed.
 */

export interface PayoutMethod {
  method: string;
  address: string;
}

const PARALLEL_READS = 25;

export async function loadPayoutMethods(
  db: { from: (table: string) => any },
  userIds: readonly string[]
): Promise<Map<string, PayoutMethod>> {
  const out = new Map<string, PayoutMethod>();
  const readOne = async (userId: string): Promise<void> => {
    const { data, error } = await db
      .from("payment_methods")
      .select("type, identifier")
      .eq("user_id", userId)
      .order("is_default", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(1);
    if (error) throw new Error(`payment methods fetch failed: ${error.message}`);
    const best = data?.[0];
    if (best) out.set(userId, { method: best.type, address: best.identifier });
  };
  for (let i = 0; i < userIds.length; i += PARALLEL_READS) {
    await Promise.all(userIds.slice(i, i + PARALLEL_READS).map(readOne));
  }
  return out;
}
