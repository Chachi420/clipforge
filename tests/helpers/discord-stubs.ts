/**
 * Lets node --test load the real Discord handlers with the database, website
 * actions and Discord API swapped for whatever a test puts in
 * globalThis.__stubs. Import this before importing anything from lib/discord.
 */
import * as nodeModule from "node:module";

// Needs Node 22.15 or newer; the installed type definitions don't list it yet.
const { registerHooks } = nodeModule as any;

const STUBBED: Record<string, string[]> = {
  "../actor": ["botActingConfigured", "runAsUser"],
  "./link": ["refreshGuildMembership", "syncMemberRoles", "userIdForDiscord"],
  "./rest": ["sendChannelMessage", "sendDM", "addGuildMember", "addRole", "getGuildMember", "removeRole", "getTokenUserId"],
  "../supabase/service": ["createServiceClient"],
  "../db": ["readUserPayouts", "readPayoutMethods"],
  "../actions": ["connectSocialAccount", "uploadClips"],
  "../reel-actions": ["getMyReel", "getReel"],
  "../admin-actions": ["getPendingPayouts", "markPayoutPaid", "rejectPayoutRequest"],
  "../payout-actions": ["requestPayout"],
  "../payout-owed": ["loadOwed"],
  "@vercel/functions": ["waitUntil"],
};

registerHooks({
  resolve(specifier: string, context: any, next: any) {
    if (!context.parentURL?.includes("/lib/")) return next(specifier, context);
    if (specifier in STUBBED) return { url: `stub:${specifier}`, shortCircuit: true };
    // The app's imports have no extension; Node needs one.
    if (specifier.startsWith(".") && !specifier.endsWith(".ts")) return next(`${specifier}.ts`, context);
    return next(specifier, context);
  },
  load(url: string, context: any, next: any) {
    if (!url.startsWith("stub:")) return next(url, context);
    const source = STUBBED[url.slice("stub:".length)]
      .map((name) => `export const ${name} = (...args) => globalThis.__stubs.${name}(...args);`)
      .join("\n");
    return { format: "module", source, shortCircuit: true };
  },
});
