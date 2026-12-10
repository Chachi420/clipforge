/**
 * Preloaded with `node --import` so scripts/discord-setup.mjs talks to a
 * pretend server. FAKE_SERVER holds what already exists; every request is
 * printed as "REQ METHOD path".
 */
const server = { channels: [], commands: [], ...JSON.parse(process.env.FAKE_SERVER || "{}") };
let nextId = 100;

globalThis.fetch = async (url, init = {}) => {
  const method = init.method ?? "GET";
  const path = String(url).replace("https://discord.com/api/v10", "").split("?")[0];
  process.stdout.write(`REQ ${method} ${path}\n`);
  const body = init.body ? JSON.parse(init.body) : undefined;
  const reply = (data) => new Response(JSON.stringify(data), { status: 200 });

  if (path === "/users/@me") return reply({ id: "bot", username: "fake" });
  if (/^\/guilds\/\d+$/.test(path)) return reply({ name: "Fake" });
  if (path.endsWith("/roles")) return reply(method === "GET" ? [] : { id: String(nextId++), ...body });
  if (path.endsWith("/channels") && path.startsWith("/guilds/")) {
    return reply(method === "GET" ? server.channels : { id: String(nextId++), ...body });
  }
  if (path.endsWith("/commands")) return reply(method === "GET" ? server.commands : body);
  if (path.endsWith("/invites")) return reply({ code: "abc" });
  if (path.endsWith("/messages")) return reply(method === "GET" ? [] : { id: "msg" });
  if (path.startsWith("/channels/")) return reply({});
  throw new Error(`fake Discord has no route for ${method} ${path}`);
};
