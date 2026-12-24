# bot-listener — always-on Discord gateway process that nudges unconnected members

`README.md` here is the deploy runbook (Railway or any host that keeps a Node process alive, root dir `bot-listener`, `npm start`). This file is the code contract.

## What it is
- A separate Node ≥ 22 ESM package (`package.json`, own `package-lock.json`, only dependency `discord.js` ^14). Not part of the Next app's dependencies and not deployed on Vercel: Discord delivers ordinary messages only over a live gateway connection, which serverless functions can't hold.
- Uses **its own bot application/token** with only View Channels + Send Messages. It must never get the website's `DISCORD_BOT_TOKEN` (that one manages roles and acts for clippers).
- Intents: `Guilds`, `GuildMessages` only. No Message Content intent: it only needs who posted, not what.
- No database key. Its one question goes to the website.

## Files
- `index.mjs`: reads `DISCORD_BOT_TOKEN`, `DISCORD_GUILD_ID`, `DISCORD_LISTENER_SECRET` (exits if missing) and `SITE_URL` (default `https://wondeed.com`). On `MessageCreate` it calls `shouldNudge(...)` and, when true, replies with a "Start clipping" link button to `${SITE_URL}/dashboard/connect-discord?start=1`, `allowedMentions: { parse: [], repliedUser: true }`. Errors are logged, never crash the process. Handles `SIGTERM`.
- `nudge.mjs` `createNudger({ isLinked, now })`: the pure decision, tested by `tests/discord-listener.test.ts`.
  - Never for other guilds, bots/webhooks, system messages, or staff (`ManageMessages` permission).
  - At most once per `DAY_MS` per user. The slot is claimed *before* awaiting `isLinked`, so a burst of messages gets one reply.
  - Linked users are re-asked after `LINKED_RECHECK_MS` (1 h).
  - If `isLinked` throws, the claim is removed and the error propagates (a failed lookup must not count as "not connected").
  - State is in-memory (`ponytail:` comment): a restart can nudge twice in a day, and only one instance may run.

## Contract with the website
- Request: `GET ${SITE_URL}/api/discord/linked?id=<discord user id>` with `authorization: Bearer ${DISCORD_LISTENER_SECRET}`, 10 s timeout.
- Website side: `app/api/discord/linked/route.ts` → `answerLinked` (`lib/discord/linked-check.ts`): 401 if the secret env is unset or the header differs (constant-time compare); 400 unless `id` matches `/^\d{5,25}$/`; `200 { linked: boolean }` from `userIdForDiscord`; 503 when the lookup throws.
- Listener side treats any non-2xx as an error (`isLinked` throws → no reply, claim released).
- `DISCORD_LISTENER_SECRET` must be identical in Vercel (Production) and the listener host. Changing it means updating both, website first (the listener then gets 401s until it is updated, which only stops nudges).

## Changing it
- Keep decisions in `nudge.mjs` (pure, injectable `now`/`isLinked`) and add cases to `tests/discord-listener.test.ts`; `index.mjs` should stay wiring only.
- The repo's `tsconfig.json` includes `**/*.ts` only, so these `.mjs` files are not type-checked; the test imports `nudge.mjs` through a variable path because it has no type definitions.
- Redeploying the website doesn't redeploy the listener; ship listener changes on its own host.
