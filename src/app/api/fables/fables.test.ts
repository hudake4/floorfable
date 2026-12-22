import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { MAX_FABLES } from "../../../lib/fables.ts";
import { samplePlan, SAMPLE_IMAGE } from "../../../lib/sample.ts";
import { newUser, tempAccounts } from "../../../test/accounts.ts";
import { DELETE, GET, PATCH } from "./[id]/route.ts";
import { GET as getPicture } from "./[id]/picture/route.ts";
import { GET as list, POST } from "./route.ts";

tempAccounts();

const settings = { units: "m", sun: { on: false, settings: null } };
const sunSettings = { place: { name: "London", latitude: 51.5, longitude: -0.12, zone: "Europe/London" }, date: "2026-06-21", minutes: 720, facing: 90 };
const picture = async () => new File([new Uint8Array(await readFile(`public${SAMPLE_IMAGE.src}`))], "plan.png", { type: "image/png" });

async function save(cookie: string | null, fields: Record<string, unknown> = {}, file?: File | null, headers: Record<string, string> = {}) {
  const body = new FormData();
  const all: Record<string, unknown> = { title: "Flat", plan: samplePlan, settings, width: SAMPLE_IMAGE.width, height: SAMPLE_IMAGE.height, ...fields };
  for (const [name, value] of Object.entries(all)) if (value !== undefined) body.set(name, typeof value === "object" ? JSON.stringify(value) : String(value));
  const file_ = file === undefined ? await picture() : file;
  if (file_) body.set("picture", file_);
  const response = await POST(new Request("http://localhost/api/fables", { method: "POST", body, headers: { ...(cookie ? { cookie } : {}), ...headers } }));
  return { status: response.status, body: await response.json() };
}

const as = (cookie: string | null, method = "GET", body?: unknown, headers: Record<string, string> = {}) =>
  new Request("http://localhost/api/fables", {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: { ...(cookie ? { cookie } : {}), ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers },
  });
const withId = (id: string) => ({ params: Promise.resolve({ id }) });

describe("saving and opening Fables", () => {
  it("keeps the plan, the picture and the settings for later", async () => {
    const { cookie } = await newUser("saver@example.com");
    const saved = await save(cookie, { title: "  Our flat  ", settings: { units: "m", sun: { on: true, settings: sunSettings } } });
    expect(saved.status).toBe(201);

    const opened = await GET(as(cookie), withId(saved.body.id));
    const fable = await opened.json();
    expect(fable).toMatchObject({ id: saved.body.id, title: "Our flat", width: SAMPLE_IMAGE.width, height: SAMPLE_IMAGE.height });
    expect(fable.plan).toEqual(samplePlan);
    expect(fable.settings).toEqual({ units: "m", sun: { on: true, settings: sunSettings } });

    const image = await getPicture(as(cookie), withId(saved.body.id));
    expect(image.headers.get("content-type")).toBe("image/png");
    expect(image.headers.get("x-content-type-options")).toBe("nosniff");
    expect(Buffer.from(await image.arrayBuffer()).equals(await readFile(`public${SAMPLE_IMAGE.src}`))).toBe(true);
  });

  it("lists them newest first, without their pictures", async () => {
    const { cookie } = await newUser("lister@example.com");
    const first = await save(cookie, { title: "First" });
    const second = await save(cookie, { title: "Second" });
    const { fables } = await (await list(as(cookie))).json();
    expect(fables.map((f: { title: string }) => f.title)).toEqual(["Second", "First"]);
    expect(Object.keys(fables[0]).sort()).toEqual(["id", "title", "updatedAt"]);
    expect([second.body.id, first.body.id]).toEqual(fables.map((f: { id: string }) => f.id));
  });

  it("changes the name, plan and settings, and moves the Fable to the top", async () => {
    const { cookie } = await newUser("editor@example.com");
    const a = await save(cookie, { title: "A" });
    await save(cookie, { title: "B" });
    const changed = await PATCH(as(cookie, "PATCH", { title: "Renamed", settings: { units: "ft", sun: { on: false, settings: null } } }), withId(a.body.id));
    expect(changed.status).toBe(200);
    expect(await changed.json()).toMatchObject({ title: "Renamed", settings: { units: "ft" }, plan: samplePlan });
    const { fables } = await (await list(as(cookie))).json();
    expect(fables.map((f: { title: string }) => f.title)).toEqual(["Renamed", "B"]);
  });

  it("deletes one Fable and leaves the rest", async () => {
    const { cookie } = await newUser("deleter@example.com");
    const keep = await save(cookie, { title: "Keep" });
    const drop = await save(cookie, { title: "Drop" });
    expect((await DELETE(as(cookie, "DELETE"), withId(drop.body.id))).status).toBe(204);
    expect((await GET(as(cookie), withId(drop.body.id))).status).toBe(404);
    expect((await DELETE(as(cookie, "DELETE"), withId(drop.body.id))).status).toBe(404);
    expect((await GET(as(cookie), withId(keep.body.id))).status).toBe(200);
  });
});

describe("whose Fables they are", () => {
  it("keeps each person's Fables to themselves", async () => {
    const ann = await newUser("ann@example.com");
    const bob = await newUser("bob@example.com");
    const private_ = await save(ann.cookie, { title: "Ann's house" });
    const id = private_.body.id;

    expect((await (await list(as(bob.cookie))).json()).fables).toEqual([]);
    expect((await GET(as(bob.cookie), withId(id))).status).toBe(404);
    expect((await getPicture(as(bob.cookie), withId(id))).status).toBe(404);
    expect((await PATCH(as(bob.cookie, "PATCH", { title: "Mine now" }), withId(id))).status).toBe(404);
    expect((await DELETE(as(bob.cookie, "DELETE"), withId(id))).status).toBe(404);
    // After all that, it's untouched.
    expect(await (await GET(as(ann.cookie), withId(id))).json()).toMatchObject({ title: "Ann's house" });
  });

  it("needs somebody signed in for everything", async () => {
    const { cookie } = await newUser("owner@example.com");
    const { body } = await save(cookie);
    expect((await list(as(null))).status).toBe(401);
    expect((await save(null)).status).toBe(401);
    expect((await GET(as(null), withId(body.id))).status).toBe(401);
    expect((await getPicture(as(null), withId(body.id))).status).toBe(401);
    expect((await PATCH(as(null, "PATCH", { title: "x" }), withId(body.id))).status).toBe(401);
    expect((await DELETE(as(null, "DELETE"), withId(body.id))).status).toBe(401);
    expect((await list(as("floorfable_session=made-up"))).status).toBe(401);
  });

  it("deletes a person's Fables along with their account", async () => {
    const { db } = await import("../../../lib/db.ts");
    const { cookie } = await newUser("leaver@example.com");
    await save(cookie);
    db().prepare("DELETE FROM users WHERE email = ?").run("leaver@example.com");
    expect(db().prepare("SELECT COUNT(*) AS n FROM fables f LEFT JOIN users u ON u.id = f.user_id WHERE u.id IS NULL").get()).toEqual({ n: 0 });
  });

  it("refuses changes that come from other websites", async () => {
    const { cookie } = await newUser("cross@example.com");
    const { body } = await save(cookie);
    const cross = { "sec-fetch-site": "cross-site" };
    expect((await save(cookie, {}, undefined, cross)).status).toBe(403);
    expect((await DELETE(as(cookie, "DELETE", undefined, cross), withId(body.id))).status).toBe(403);
    expect((await PATCH(as(cookie, "PATCH", { title: "x" }, cross), withId(body.id))).status).toBe(403);
    expect((await GET(as(cookie), withId(body.id))).status).toBe(200);
  });
});

describe("bad Fables", () => {
  it.each([
    ["no name", { title: "   " }, "Give the Fable a name."],
    ["a name that's too long", { title: "x".repeat(81) }, "80 characters"],
    ["a plan that isn't one", { plan: { walls: "none" } }, null],
    ["a plan that isn't JSON", { plan: "{oops" }, null],
    ["settings with a made-up time zone", { settings: { units: "ft", sun: { on: true, settings: { ...sunSettings, place: { ...sunSettings.place, zone: "Mars/Olympus" } } } } }, null],
    ["unknown units", { settings: { units: "yards", sun: { on: false, settings: null } } }, null],
    ["no size", { width: undefined }, null],
  ])("rejects %s", async (_, fields, words) => {
    const { cookie } = await newUser(`bad-${Math.random()}@example.com`);
    const result = await save(cookie, fields as Record<string, unknown>);
    expect(result.status).toBe(400);
    if (words) expect(result.body.error).toContain(words);
    expect((await (await list(as(cookie))).json()).fables).toEqual([]);
  });

  it("rejects a file that isn't a picture, or no picture at all", async () => {
    const { cookie } = await newUser("notapicture@example.com");
    expect((await save(cookie, {}, new File(["<svg onload=alert(1)>"], "plan.svg", { type: "image/svg+xml" }))).status).toBe(415);
    expect((await save(cookie, {}, null)).status).toBe(400);
  });

  it("rejects bad changes to a Fable that exists", async () => {
    const { cookie } = await newUser("badchange@example.com");
    const { body } = await save(cookie);
    expect((await PATCH(as(cookie, "PATCH", {}), withId(body.id))).status).toBe(400);
    expect((await PATCH(as(cookie, "PATCH", { title: "" }), withId(body.id))).status).toBe(400);
    expect((await PATCH(as(cookie, "PATCH", { plan: { walls: 1 } }), withId(body.id))).status).toBe(400);
    expect((await GET(as(cookie), withId("not-an-id"))).status).toBe(404);
    expect((await GET(as(cookie), withId("00000000-0000-4000-8000-000000000000"))).status).toBe(404);
  });

  it(`stops at ${MAX_FABLES} Fables`, async () => {
    const { cookie } = await newUser("hoarder@example.com");
    const tiny = await picture();
    for (let i = 0; i < MAX_FABLES; i++) expect((await save(cookie, { title: `Fable ${i}` }, tiny)).status).toBe(201);
    const over = await save(cookie, {}, tiny);
    expect(over.status).toBe(409);
    expect(over.body.error).toContain("Delete one");
    // Someone else can still save.
    expect((await save((await newUser("neighbour@example.com")).cookie)).status).toBe(201);
  });
});
