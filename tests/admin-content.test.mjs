// Run after building with NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import { fieldValue, formRow, sections } from "../src/app/admin/dashboard/forms.ts";

const fixture = {
  title: "First title", description: "A description", content: "# Hello", company: "Example",
  role: "Engineer", timeframe: "2022", sort_order: "0", achievements: "One\nTwo", tags: "A, B",
  github_url: "", live_url: "", alt: "A photo", orientation: "horizontal",
};

test("admin create and edit through Next.js and the Supabase client", async t => {
  const requests = [];
  const db = createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    let body = "";
    for await (const chunk of req) body += chunk;
    requests.push({ method: req.method, url, body: body && JSON.parse(body) });
    res.setHeader("Content-Type", "application/json");
    const id = url.searchParams.get("id");
    const rows = Array.from({ length: 11 }, (_, i) => ({ id: i, ...fixture }));
    res.end(JSON.stringify(req.method === "GET" ? rows : id === "eq.item-1" ? [{ id: "item-1" }] : []));
  });
  db.listen(54321, "127.0.0.1");
  await once(db, "listening");
  t.after(() => db.close());
  const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "3197"], {
    env: {
      ...process.env, NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1",
      NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321", SUPABASE_SECRET_KEY: "local-test-key",
      ADMIN_EMAIL: "test@example.invalid", ADMIN_PASSWORD: "test-password", ADMIN_SESSION_SECRET: "test-session",
    },
    stdio: "inherit",
  });
  t.after(() => app.kill());
  const api = "http://127.0.0.1:3197/api";
  for (let i = 0; i < 100; i++) {
    assert.equal(app.exitCode, null);
    if (await fetch(api + "/admin-verify").catch(() => null)) break;
    await delay(200);
  }

  let cookie = "";
  function content(method, body, params = "") {
    return fetch(api + "/admin-content" + params, {
      method, headers: { cookie, "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
  }
  for (const method of ["GET", "POST", "PATCH"]) {
    assert.equal((await content(method)).status, 401);
  }
  const login = await fetch(api + "/admin-login", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "test@example.invalid", password: "test-password" }),
  });
  assert.equal(login.status, 200);
  cookie = login.headers.get("set-cookie").split(";")[0];
  for (const table of ["__proto__", "users", "constructor"]) {
    assert.equal((await content("GET", undefined, "?table=" + table)).status, 400);
  }
  for (const body of [
    { table: "blogs", row: { title: "Missing ID" } },
    { table: "projects", id: {}, row: { title: "Bad ID" } },
    { table: "blogs", id: "x", row: { published: true } },
    { table: "blogs", id: "x", row: { slug: "new" } },
    { table: "projects", id: "x", row: { id: "y" } },
    { table: "projects", id: "x", row: { tags: "string" } },
    { table: "gallery", id: "x", row: { orientation: "other" } },
    { table: "technical_skills", id: "x", row: {} },
  ]) assert.equal((await content("PATCH", body)).status, 400);
  assert.equal(requests.length, 0);

  for (const section of sections) {
    const { table, image, fields } = section;
    const response = await content("GET", undefined, "?table=" + table);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control"), /no-store/);
    const page = await response.json();
    assert.equal(page.entries.length, 10);
    assert.equal(page.nextOffset, 10);
    assert.equal(requests.at(-1).url.pathname, "/rest/v1/" + table);
    assert.equal(requests.at(-1).url.searchParams.get("limit"), "11");
    await content("GET", undefined, "?table=" + table + "&offset=" + page.nextOffset);
    assert.equal(requests.at(-1).url.searchParams.get("offset"), "10");

    const row = { ...formRow(section, fixture, null), [image]: "https://example.invalid/image.png" };
    if (table === "blogs") assert.equal(row.slug, "first-title");
    assert.equal((await content("POST", { table, row })).status, 201);
    assert.deepEqual(requests.at(-1).body, row);
    const entry = { ...row, id: "item-1" };
    const values = Object.fromEntries(fields.map(({ key }) => [key, fieldValue(key, entry)]));
    assert.deepEqual(formRow(section, values, entry), {});
    values[fields[0].key] = "Changed";
    const patch = formRow(section, values, entry);
    assert.deepEqual(patch, { [fields[0].key]: "Changed" });
    assert.equal((await content("PATCH", { table, id: entry.id, row: patch })).status, 200);
    const last = requests.at(-1);
    assert.equal(last.method, "PATCH");
    assert.equal(last.url.pathname, "/rest/v1/" + table);
    assert.equal(last.url.searchParams.get("id"), "eq.item-1");
    assert.deepEqual(last.body, patch);
  }
  assert.equal((await content("PATCH", { table: "gallery", id: 0, row: { alt: "Gone" } })).status, 404);
  const replacement = { src: "https://example.invalid/replacement.png" };
  assert.equal((await content("PATCH", { table: "gallery", id: "item-1", row: replacement })).status, 200);
  assert.deepEqual(requests.at(-1).body, replacement);
});
