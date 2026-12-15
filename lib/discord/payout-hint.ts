/** What /earnings tells a clipper when it can't offer the Request button. */
import { MIN_PAYOUT_USD, payoutStep, type PayoutState } from "../payout-math.ts";

export function payoutHint(state: PayoutState): string {
  const step = payoutStep(state);
  if (step === "ready") return "";
  if (step === "waiting") return "Your request is already waiting. We'll pay it before you can send another.";
  if (step === "unknown") return "We couldn't load all of your payout details. Your money is safe. Please try again in a minute.";
  if (state.available !== null && state.available < MIN_PAYOUT_USD) {
    return "Keep posting: you can request once you reach $" + MIN_PAYOUT_USD + ".";
  }
  return "Add where to send the money with `/payout-method add`.";
}
