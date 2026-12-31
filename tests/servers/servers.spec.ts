import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";
import type { APIRequestContext, Page } from "@playwright/test";
import { z } from "zod";

const UMAMI = "http://127.0.0.1:4500";

const PLAUSIBLE = "http://127.0.0.1:4510";

const TIMESTAMP_LOSS = { path: "timestamp", reason: "unsupported" };

type Sent = {
  user: string | null;
  name: string;
  properties: Record<string, z.core.util.JSONType>;
};

/** Sends the events through Trace on the page and answers with what Trace says of each. */
const send = async (page: Page, website: string | null, events: Sent[]) => {
  const job = encodeURIComponent(JSON.stringify({ website, events }));

  await page.goto(`/#${job}`);

  const output = page.locator("output");

  await expect(output).not.toBeEmpty();

  return z
    .array(z.object({ outcomes: z.object({ site: z.json() }) }))
    .parse(JSON.parse(await output.innerText()))
    .map(({ outcomes }) => outcomes.site);
};

/** Asks a database for rows of JSON, one per line. */
const query = (service: "postgres" | "clickhouse", args: string[]) =>
  execFileSync(
    "docker",
    [
      ...["compose", "-f", "tests/servers/compose.yaml"],
      ...["exec", "-T", service, ...args],
    ],
    { encoding: "utf8" },
  )
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => z.json().parse(JSON.parse(line)));

const askPostgres = (database: "umami" | "plausible", sql: string) =>
  query("postgres", ["psql", "-U", "postgres", "-d", database, "-Atc", sql]);

const createWebsite = async (request: APIRequestContext) => {
  const login = await request.post(`${UMAMI}/api/auth/login`, {
    data: { username: "admin", password: "umami" },
  });

  const { token } = z.object({ token: z.string() }).parse(await login.json());

  const website = await request.post(`${UMAMI}/api/websites`, {
    data: { name: "Trace", domain: "trace.test" },
    headers: { authorization: `Bearer ${token}` },
  });

  return z.object({ id: z.uuid() }).parse(await website.json()).id;
};

const readUmami = (website: string) =>
  askPostgres(
    "umami",
    `select json_build_object(
       'name', event_name,
       'user', distinct_id,
       'data', (
         select json_object_agg(data_key, string_value)
         from event_data where website_event_id = event_id
       )
     )
     from website_event join session using (session_id)
     where website_event.website_id = '${website}'
     order by event_name`,
  );

const readPlausible = (name: string) =>
  query("clickhouse", [
    ...["clickhouse-client", "-d", "plausible_events", "-q"],
    `select mapFromArrays(meta.key, meta.value) as props
     from events_v2 where name = '${name}' format JSONEachRow`,
  ]);

const range = (count: number) =>
  Object.fromEntries(
    Array.from({ length: count }, (_, index) => [
      `k${String(index).padStart(2, "0")}`,
      String(index),
    ]),
  );

test.describe("umami", () => {
  test("stores what the adapter says it keeps", async ({ page, request }) => {
    const website = await createWebsite(request);

    const answers = await send(page, website, [
      {
        user: null,
        name: "Order Completed",
        properties: {
          plan: "pro",
          seats: 3,
          ratio: 3.14159,
          beta: true,
          coupon: null,
          tags: ["a", 1],
          cart: { id: "c1", item: { sku: "s1" } },
          note: "n".repeat(501),
        },
      },
    ]);

    expect(answers).toEqual([
      {
        status: "submitted",
        evidence: "sdk-call-returned",
        event: null,
        losses: [
          { path: "properties.ratio", reason: "truncated" },
          { path: "properties.coupon", reason: "coerced" },
          { path: "properties.tags", reason: "coerced" },
          { path: "properties.note", reason: "truncated" },
          TIMESTAMP_LOSS,
        ],
      },
    ]);
    await expect
      .poll(() => readUmami(website))
      .toEqual([
        {
          name: "Order Completed",
          user: null,
          data: {
            plan: "pro",
            seats: "3.0000",
            ratio: "3.1416",
            beta: "true",
            coupon: "null",
            tags: '["a",1]',
            "cart.id": "c1",
            "cart.item.sku": "s1",
            note: "n".repeat(500),
          },
        },
      ]);
  });

  test("files each event under its own user, and none that its limits refuse", async ({
    page,
    request,
  }) => {
    const website = await createWebsite(request);
    const properties = {};

    const answers = await send(page, website, [
      { user: null, name: "1 anonymous", properties },
      { user: "ada", name: "2 ada", properties },
      { user: "eve", name: "3 eve", properties: range(51) },
      { user: "u".repeat(51), name: "4 long id", properties },
      { user: "ada", name: `5${"n".repeat(50)}`, properties },
      // Umami refuses this name, and its tracker does not say so.
      { user: "ada", name: "=6", properties },
    ]);

    expect(answers).toHaveLength(6);
    expect(answers[2]).toMatchObject({
      losses: [{ path: "properties", reason: "truncated" }, TIMESTAMP_LOSS],
    });
    expect(answers[5]).toMatchObject({ status: "submitted" });
    await expect
      .poll(() => readUmami(website))
      .toEqual([
        { name: "1 anonymous", user: null, data: null },
        { name: "2 ada", user: "ada", data: null },
        { name: "3 eve", user: "eve", data: range(50) },
        { name: "4 long id", user: null, data: null },
        { name: `5${"n".repeat(49)}`, user: "ada", data: null },
      ]);
  });
});

test.describe("plausible", () => {
  test.beforeAll(async ({ request }) => {
    test.setTimeout(90_000);
    // Again after a test that failed, in a new process.
    askPostgres(
      "plausible",
      `with team as (
         insert into teams (name, trial_expiry_date, inserted_at, updated_at)
         values ('Trace', '2099-01-01', now(), now()) returning id
       ), site as (
         insert into sites (domain, timezone, team_id, inserted_at, updated_at)
         select 'trace.test', 'UTC', id, now(), now() from team
         on conflict do nothing returning id
       )
       select json_build_object('site', id) from site`,
    );

    // It answers 202 to an event of a site it does not know yet, and looks for new ones every now and then.
    const getDropped = async () => {
      const answer = await request.post(`${PLAUSIBLE}/api/event`, {
        data: { name: "Ready", domain: "trace.test", url: "http://trace.test" },
        headers: { "user-agent": "Mozilla/5.0 Chrome/143.0.0.0 Safari/537.36" },
      });

      return answer.headers()["x-plausible-dropped"];
    };

    await expect.poll(getDropped, { timeout: 80_000 }).toBeUndefined();
  });

  test("stores what the adapter says it keeps, in bytes", async ({ page }) => {
    const longestName = "ї".repeat(150);

    const answers = await send(page, null, [
      {
        user: "ada",
        name: "Order Completed",
        properties: {
          plan: "pro",
          seats: 3,
          beta: false,
          coupon: null,
          latin: "n".repeat(2001),
          ukrainian: "ї".repeat(1500),
          emoji: "😀".repeat(501),
          [longestName]: "kept",
          [`${longestName}ї`]: "left out",
        },
      },
      { user: null, name: "Many", properties: range(31) },
    ]);

    expect(answers[0]).toEqual({
      status: "submitted",
      evidence: "sdk-callback-completed",
      event: null,
      losses: [
        // Trace's own limit of 2000 characters comes first.
        { path: "properties.latin", reason: "truncated" },
        { path: "properties.seats", reason: "coerced" },
        { path: "properties.beta", reason: "coerced" },
        { path: "properties.coupon", reason: "unsupported" },
        { path: "properties.ukrainian", reason: "truncated" },
        { path: "properties.emoji", reason: "truncated" },
        { path: `properties.${longestName}ї`, reason: "invalid" },
        TIMESTAMP_LOSS,
      ],
    });
    // Plausible writes its events every five seconds.
    await expect
      .poll(() => readPlausible("Order Completed"), { timeout: 15_000 })
      .toEqual([
        {
          props: {
            plan: "pro",
            seats: "3",
            beta: "false",
            latin: "n".repeat(2000),
            ukrainian: "ї".repeat(1000),
            emoji: "😀".repeat(500),
            [longestName]: "kept",
          },
        },
      ]);
    expect(readPlausible("Many")).toEqual([{ props: range(30) }]);
  });

  test("stores an event whose text was cut in the middle of an emoji", async ({
    page,
  }) => {
    await send(page, null, [
      {
        user: null,
        name: "Halves",
        properties: {
          cut: `x${"😀".repeat(1000)}`,
          half: "Ada \uD83D",
          "key \uD83D": "kept",
        },
      },
    ]);

    await expect
      .poll(() => readPlausible("Halves"), { timeout: 15_000 })
      .toMatchObject([{ props: { half: "Ada \uFFFD", "key \uFFFD": "kept" } }]);
  });

  test("an event it refuses has failed", async ({ page }) => {
    const properties = {};

    const answers = await send(page, null, [
      { user: null, name: "n".repeat(120), properties },
      { user: null, name: "n".repeat(121), properties },
      { user: null, name: "engagement", properties },
    ]);

    expect(answers).toMatchObject([
      { status: "submitted" },
      { status: "failed" },
      { status: "failed" },
    ]);
  });
});
