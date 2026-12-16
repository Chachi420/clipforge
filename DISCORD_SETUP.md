# Wondeed Discord — setup

The Wondeed Discord server and the website share one database. Anything done
in Discord shows up on the site and the other way round. Clippers sign in with
Google and then connect Discord (`/dashboard/connect-discord`), and **must have
Discord linked and be in the server before they can post clips** (checked in
the app and in the database). People who only ever signed in with Discord can
still use `/login?discord=1`.

## How it works

| Direction | What happens |
|---|---|
| Discord → site | Slash commands and buttons call the **same server actions** as the website, acting as the linked user (`lib/actor.ts`), so the same rules and row-level security apply. Endpoint: `/api/discord/interactions` (runs on Vercel, no extra server). |
| Site → Discord | Every website notification is also sent as a **DM**. New review items (clips, accounts, campaigns, brand requests, top-ups, payouts) are posted to **#admin-review** with Approve/Reject buttons. Approved campaigns are announced in **#campaigns** with a Join button. Approved clips are posted to **#clip-feed**. Roles stay in sync: Clipper, Verified Clipper and Brand. |
| Login | Clippers and brands sign in with Google. Clippers then connect Discord (`/dashboard/connect-discord`, or **Settings → Discord**), which also adds them to the server. A Discord is only attached when its owner authorizes it from the signed-in account (`syncDiscordIdentity` in `lib/discord/link.ts`). |

### Commands
`/link` `/campaigns` `/join` `/submit` `/clips` `/earnings` `/accounts list|connect`
`/payout-method list|add` `/notifications` `/profile` `/leaderboard`
`/brand stats|campaigns` (brand accounts only)
`/admin overview|clips|verifications|campaigns|payouts|brand-requests`. Only server admins see this command, and it only works for the Wondeed admin account (the Google admin email with Discord linked).

## One-time setup (≈15 minutes)

1. **Create the server.** In Discord, create a server named "Wondeed" (any template).
   Turn on Developer Mode (User Settings → Advanced), then right-click the server and choose **Copy Server ID**. That is `DISCORD_GUILD_ID`.
2. **Create the app.** Go to <https://discord.com/developers/applications> → **New Application** → "Wondeed".
   - General Information: copy the **Application ID** (`DISCORD_APP_ID`) and **Public Key** (`DISCORD_PUBLIC_KEY`).
   - Bot: **Reset Token** → copy it (`DISCORD_BOT_TOKEN`). Keep it secret.
   - OAuth2: copy the **Client Secret**. Under **Redirects**, add
     `https://<your-supabase-ref>.supabase.co/auth/v1/callback`.
3. **Invite the bot.** Open this link (replace APP_ID) and pick the Wondeed server:
   `https://discord.com/oauth2/authorize?client_id=APP_ID&scope=bot%20applications.commands&permissions=268520465`
4. **Supabase.**
   - Auth → Providers → **Discord**: turn it on and paste the Client ID (= Application ID) and Client Secret.
   - Auth → Settings: turn on **Manual linking**. Google users need it to link Discord.
   - **Resetting the Client Secret later?** Paste the new one here straight away. Supabase is the only
     place that uses it, and until it matches, every Discord sign-in and link fails with
     "Unable to exchange external code" (found 13 Dec 2026).
   - SQL editor: run `supabase/migrations/023_discord.sql`.
   - Project Settings → JWT Keys: copy the **legacy JWT secret** (`SUPABASE_JWT_SECRET`). The bot uses it to act as the linked user with normal permissions.
5. **Run the server setup script** from the project folder. Put the three
   `DISCORD_*` values from steps 1–2 in `.env.local` first:
   ```
   node scripts/discord-setup.mjs
   ```
   It creates the roles, channels, private #admin-review, slash commands, a permanent invite and a welcome message. It then prints the remaining env vars.

   It only adds. Roles and channels that already exist by name keep their
   permissions, so check the bot can view and send in #campaigns, #clip-feed
   and #admin-review. If the server has another bot's slash commands, none are
   registered until you pass `--replace-commands`. Run the script again after
   any change to `lib/discord/commands.json`.
6. **Vercel env vars** (Production + Preview), then redeploy:
   ```
   DISCORD_APP_ID=  DISCORD_PUBLIC_KEY=  DISCORD_BOT_TOKEN=  DISCORD_GUILD_ID=
   DISCORD_CHANNEL_CAMPAIGNS=  DISCORD_CHANNEL_CLIP_FEED=  DISCORD_CHANNEL_ADMIN_REVIEW=
   DISCORD_ROLE_CLIPPER=  DISCORD_ROLE_VERIFIED=  DISCORD_ROLE_BRAND=
   NEXT_PUBLIC_DISCORD_INVITE_URL=  SUPABASE_JWT_SECRET=
   ```
7. **Point Discord at the site.** In the developer portal → General Information → **Interactions Endpoint URL**:
   `https://wondeed.com/api/discord/interactions`. Discord tests the URL when you save, and the save only succeeds once the deploy is live.
8. **Finish in Discord.**
   - Server Settings → Roles: drag the bot's role **above** Clipper / Verified Clipper / Brand.
   - Give yourself **Wondeed Staff**.
   - Sign in to wondeed.com with your admin Google account, then go to Settings → Discord → **Link Discord**. After that, the admin buttons work for you.

## Rollout note
Once migration 023 is live, **existing clippers can't post until they link
Discord and join the server**. The dashboard shows them a banner with
Link / Join buttons. Announce it before deploying.
