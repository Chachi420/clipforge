# Discord listener

Replies with a **Start clipping** button when someone who isn't connected to
Wondeed types in the server. At most once a day per person; never to staff
(anyone who can manage messages) or bots.

It is separate from the website because Discord only delivers ordinary
messages over a connection that stays open. Run **one** instance.

## Deploy (Railway or any host that keeps a Node process running)

Give it **its own bot**, not the website's: the website's token can manage
roles and act for clippers, and this only needs to reply. In the Discord
developer portal create a new application, add it to the server with just
**View Channels** and **Send Messages**, and use that bot's token below.

1. Make a long random secret: `openssl rand -hex 32`
2. In Vercel, add `DISCORD_LISTENER_SECRET` with that value and redeploy the site.
3. New service from this repo, root directory `bot-listener`, start command `npm start`.
4. Give the service these variables:

| Variable | Value |
|---|---|
| `DISCORD_BOT_TOKEN` | the listener bot's own token |
| `DISCORD_GUILD_ID` | same as the website's |
| `DISCORD_LISTENER_SECRET` | the secret from step 1 |
| `SITE_URL` | `https://wondeed.com` (default) |

5. The log should say `Listening as …`. Test from an account that isn't
   connected and isn't a moderator.

It does not need the Message Content intent or any database key.
