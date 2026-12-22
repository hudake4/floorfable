import { readFile } from "node:fs/promises";

import { describe, expect, it } from "vitest";

import { errorReplySchema } from "../../../lib/api-replies.ts";
import { fableListReplySchema, fableSchema, OWNER_HEADER, savedFableReplySchema } from "../../../lib/fable.ts";
import { SAMPLE_IMAGE, samplePlan } from "../../../lib/sample.ts";
import { db } from "../../../server/db.ts";
import { MAX_FABLES } from "../../../server/fables.ts";
import { newUser, tempAccounts } from "../../../test/accounts.ts";
import { GET as getPicture } from "./[id]/picture/route.ts";
import { DELETE as deleteFable, GET as getFable, PATCH as changeFable } from "./[id]/route.ts";
import { GET as list, POST } from "./route.ts";

tempAccounts();

type Headers = Record<string, string>;
type Fields = Record<string, unknown>;

const ADDRESS = "http://localhost/api/fables";
const CROSS_SITE = { "sec-fetch-site": "cross-site" };
const settings = { units: "m", sun: { on: false, settings: null } };
const sunSettings = {
  place: { name: "London", latitude: 51.5, longitude: -0.12, zone: "Europe/London" },
  date: "2026-06-21",
  minutes: 720,
  facing: 90,
};
const onMars = { ...sunSettings, place: { ...sunSettings.place, zone: "Mars/Olympus" } };

async function readSample() {
  const picture = await readFile(`public${SAMPLE_IMAGE.src}`);
  return new Uint8Array(picture);
}

async function post(headers: Headers, fields: Fields = {}, file?: File | null) {
  const body = new FormData();
  const { width, height } = SAMPLE_IMAGE;
  const all: Fields = { title: "Flat", plan: samplePlan, settings, width, height, ...fields };
  for (const [name, value] of Object.entries(all)) {
    body.set(name, typeof value === "string" ? value : JSON.stringify(value));
  }
  const picture = file === undefined ? new File([await readSample()], "plan.png", { type: "image/png" }) : file;
  if (picture) {
    body.set("picture", picture);
  }
  return POST(new Request(ADDRESS, { method: "POST", body, headers }));
}

async function save(headers: Headers, fields: Fields = {}) {
  const response = await post(headers, fields);
  return savedFableReplySchema.parse(await response.json()).id;
}

const read = (headers: Headers) => new Request(ADDRESS, { headers });
const remove = (headers: Headers) => new Request(ADDRESS, { method: "DELETE", headers });
const change = (headers: Headers, body: object) =>
  new Request(ADDRESS, { method: "PATCH", body: JSON.stringify(body), headers });
const withId = (id: string) => ({ params: Promise.resolve({ id }) });

async function titles(headers: Headers) {
  const response = await list(read(headers));
  const { fables } = fableListReplySchema.parse(await response.json());
  return fables.map(({ title }) => title);
}

async function open(headers: Headers, id: string) {
  const response = await getFable(read(headers), withId(id));
  return fableSchema.parse(await response.json());
}

async function statusesFor(headers: Headers, id: string) {
  const responses = [
    await getFable(read(headers), withId(id)),
    await getPicture(read(headers), withId(id)),
    await changeFable(change(headers, { title: "Mine now" }), withId(id)),
    await deleteFable(remove(headers), withId(id)),
  ];
  return responses.map(({ status }) => status);
}

describe("saving and opening Fables", () => {
  it("keeps the plan, the picture and the settings for later", async () => {
    const person = await newUser("saver@example.com");
    const withSun = { units: "m", sun: { on: true, settings: sunSettings } };
    const id = await save(person, { title: "  Our flat  ", settings: withSun });
    const { width, height } = SAMPLE_IMAGE;

    await expect(open(person, id)).resolves.toMatchObject({
      id,
      title: "Our flat",
      width,
      height,
      plan: samplePlan,
      settings: withSun,
    });

    const image = await getPicture(read(person), withId(id));

    expect(image.headers.get("content-type")).toBe("image/png");
    expect(image.headers.get("x-content-type-options")).toBe("nosniff");
    expect(new Uint8Array(await image.arrayBuffer())).toStrictEqual(await readSample());
  });

  it("changes the name and settings, and moves the Fable to the top", async () => {
    const person = await newUser("editor@example.com");
    const id = await save(person, { title: "First" });
    await save(person, { title: "Second" });

    await expect(titles(person)).resolves.toStrictEqual(["Second", "First"]);

    const changes = { title: "Renamed", settings: { ...settings, units: "ft" } };
    const changed = await changeFable(change(person, changes), withId(id));

    expect(fableSchema.parse(await changed.json())).toMatchObject({ ...changes, plan: samplePlan });
    await expect(titles(person)).resolves.toStrictEqual(["Renamed", "Second"]);
  });

  it("deletes one Fable and leaves the rest", async () => {
    const person = await newUser("deleter@example.com");
    await save(person, { title: "Keep" });
    const id = await save(person, { title: "Drop" });
    const first = await deleteFable(remove(person), withId(id));
    const second = await deleteFable(remove(person), withId(id));

    expect([first.status, second.status]).toStrictEqual([204, 404]);
    await expect(titles(person)).resolves.toStrictEqual(["Keep"]);
  });
});

describe("whose Fables they are", () => {
  it("keeps each person's Fables to themselves", async () => {
    const ann = await newUser("ann@example.com");
    const bob = await newUser("bob@example.com");
    const id = await save(ann, { title: "Ann's house" });

    await expect(titles(bob)).resolves.toStrictEqual([]);
    await expect(statusesFor(bob, id)).resolves.toStrictEqual([404, 404, 404, 404]);
    await expect(open(ann, id)).resolves.toMatchObject({ title: "Ann's house" });
  });

  it("answers nothing meant for whoever was signed in before", async () => {
    const bob = await newUser("later@example.com");
    const id = await save(bob);
    const oldTab = { ...bob, [OWNER_HEADER]: "whoever was here before" };
    const saved = await post(oldTab);
    const listed = await list(read(oldTab));

    expect([saved.status, listed.status]).toStrictEqual([401, 401]);
    await expect(statusesFor(oldTab, id)).resolves.toStrictEqual([401, 401, 401, 401]);
    await expect(titles(bob)).resolves.toStrictEqual(["Flat"]);
  });

  it("needs somebody signed in for everything", async () => {
    const id = await save(await newUser("owner@example.com"));
    const listed = await list(read({}));
    const saved = await post({});

    expect([listed.status, saved.status]).toStrictEqual([401, 401]);
    await expect(statusesFor({}, id)).resolves.toStrictEqual([401, 401, 401, 401]);
    await expect(statusesFor({ cookie: "better-auth.session_token=made-up" }, id)).resolves.toStrictEqual([
      401, 401, 401, 401,
    ]);
  });

  it("deletes a person's Fables along with their account", async () => {
    const id = await save(await newUser("leaver@example.com"));
    const database = await db();
    database.prepare("DELETE FROM users WHERE email = ?").run("leaver@example.com");

    expect(database.prepare("SELECT id FROM fables WHERE id = ?").get(id)).toBeUndefined();
  });

  it("refuses changes that come from other websites", async () => {
    const person = await newUser("cross@example.com");
    const id = await save(person);
    const elsewhere = { ...person, ...CROSS_SITE };
    const oldBrowser = { ...person, origin: "http://evil.example", host: "localhost" };
    const responses = [
      await post(elsewhere),
      await deleteFable(remove(elsewhere), withId(id)),
      await changeFable(change(elsewhere, { title: "x" }), withId(id)),
      await deleteFable(remove(oldBrowser), withId(id)),
      await deleteFable(remove({ ...oldBrowser, origin: "null" }), withId(id)),
    ];

    expect(responses.map(({ status }) => status)).toStrictEqual([403, 403, 403, 403, 403]);
    await expect(titles(person)).resolves.toStrictEqual(["Flat"]);
  });
});

describe("bad Fables", () => {
  it.each([
    ["no name", { title: "   " }, "Give the Fable a name."],
    ["a name that's too long", { title: "x".repeat(81) }, "80 characters"],
    ["a plan that isn't one", { plan: { walls: "none" } }, ""],
    ["a plan that isn't JSON", { plan: "{oops" }, ""],
    ["settings with a made-up time zone", { settings: { units: "ft", sun: { on: true, settings: onMars } } }, ""],
    ["unknown units", { settings: { ...settings, units: "yards" } }, ""],
    ["no size", { width: "" }, ""],
  ])("rejects %s", async (name, fields, words) => {
    const person = await newUser(`${name.replaceAll(/\W/gu, "-")}@example.com`);
    const response = await post(person, fields);
    const { error } = errorReplySchema.parse(await response.json());

    expect(response.status).toBe(400);
    expect(error).toContain(words);
    await expect(titles(person)).resolves.toStrictEqual([]);
  });

  it("rejects a file that isn't a picture, or no picture at all", async () => {
    const person = await newUser("notapicture@example.com");
    const drawing = await post(person, {}, new File(["<svg onload=alert(1)>"], "plan.svg", { type: "image/svg+xml" }));
    const nothing = await post(person, {}, null);

    expect([drawing.status, nothing.status]).toStrictEqual([415, 400]);
  });

  it.each([{}, { title: "" }, { plan: { walls: 1 } }])("rejects the change %o", async (changes) => {
    const person = await newUser(`change-${JSON.stringify(changes).length}@example.com`);
    const id = await save(person);
    const response = await changeFable(change(person, changes), withId(id));

    expect(response.status).toBe(400);
  });

  it(`stops at ${MAX_FABLES} Fables`, async () => {
    const person = await newUser("hoarder@example.com");
    await Promise.all(
      Array.from({ length: MAX_FABLES }, async (_, index) => save(person, { title: `Fable ${index}` })),
    );
    const response = await post(person);
    const { error } = errorReplySchema.parse(await response.json());

    expect(response.status).toBe(409);
    expect(error).toContain("Delete one");
  });
});
