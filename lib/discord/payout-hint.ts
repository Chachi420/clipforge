/** What /earnings tells a clipper when it can't offer the Request button. */
import { canRequestPayout, MIN_PAYOUT_USD, type PayoutState } from "../payout-math.ts";

export function payoutHint(state: PayoutState): string {
  if (canRequestPayout(state)) return "";
  if (state.requested > 0) return "Your request is already waiting. We'll pay it before you can send another.";
  if (state.available === null) return "We couldn't work out your balance. Please try again in a minute.";
  if (state.available < MIN_PAYOUT_USD) {
    return "Keep posting: you can request once you reach $" + MIN_PAYOUT_USD + ".";
  }
  return "Add where to send the money with `/payout-method add`.";
}
