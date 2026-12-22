"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import type { User } from "../lib/auth.ts";
import { api, ApiError, jsonBody } from "../lib/client-api.ts";
import { DocumentError, openDocument } from "../lib/document.ts";
import type { Fable, FableSettings } from "../lib/fables.ts";
import type { Floor } from "../lib/floors.ts";
import { buildPlan, UnusablePlanError, type Plan } from "../lib/plan/build.ts";
import type { RawPlan } from "../lib/plan/schema.ts";
import { formatArea, formatLength, type Units } from "../lib/plan/units.ts";
import { SAMPLE_IMAGE, samplePlan } from "../lib/sample.ts";
import { guessPlace } from "../lib/places.ts";
import { defaultSun, type SunSettings } from "../lib/sun.ts";
import { FablesPanel } from "./Fables.tsx";
import { PlanOverlay } from "./PlanOverlay.tsx";
import { SunPanel } from "./SunPanel.tsx";

const Stage = dynamic(() => import("./Stage.tsx").then((m) => m.Stage), { ssr: false });

/** The floor on show. `picture` is what was sent to be read; the sample has none. */
type Home = { title: string; src: string; width: number; height: number; raw: RawPlan; plan: Plan; picture?: Blob };
type Choice = { name: string; picture: Blob; src: string; home?: Home };
/** A document with several floors to pick from. */
type Building = { title: string; note?: string; floors: Choice[] };

const sampleHome = (): Home => ({ title: "Sample apartment", ...SAMPLE_IMAGE, raw: samplePlan, plan: buildPlan(samplePlan) });

/** A failure whose message is written for the person using the app. */
class AppError extends Error {}

async function post(url: string, body: FormData, signal: AbortSignal) {
  let response: Response;
  let result: any;
  try {
    response = await fetch(url, { method: "POST", body, signal });
    result = await response.json();
  } catch (cause) {
    throw new AppError("Couldn't reach the app. Check that it's still running, then try again.", { cause });
  }
  if (!response.ok) throw new AppError(result.error);
  return result;
}

export function Studio({ user }: { user: User | null }) {
  const [home, setHome] = useState(sampleHome);
  /** The saved Fable that's on show, if there is one. Changes to it are saved over it. */
  const [fable, setFable] = useState<string | null>(null);
  const [saves, setSaves] = useState(0);
  const [building, setBuilding] = useState<Building | null>(null);
  const [mode, setMode] = useState<"model" | "walk">("model");
  const [units, setUnits] = useState<Units>("ft");
  const [busy, setBusy] = useState<{ task: string; patience: string; picture?: Blob } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sunOn, setSunOn] = useState(false);
  const [sun, setSun] = useState<SunSettings | null>(null);
  const [dropping, setDropping] = useState(false);
  const request = useRef<AbortController | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const urls = useRef(new Set<string>());

  function urlFor(picture: Blob) {
    const url = URL.createObjectURL(picture);
    urls.current.add(url);
    return url;
  }

  function toggleSun() {
    setSun((now) => now ?? defaultSun(guessPlace(Intl.DateTimeFormat().resolvedOptions().timeZone)));
    setSunOn((now) => !now);
  }
  const changeSun = useCallback((change: (sun: SunSettings) => SunSettings) => setSun((now) => now && change(now)), []);

  // Free pictures that nothing shows any more.
  useEffect(() => {
    const inUse = new Set([home.src, ...(building?.floors.flatMap((f) => [f.src, f.home?.src]) ?? [])]);
    for (const url of urls.current) {
      if (inUse.has(url)) continue;
      URL.revokeObjectURL(url);
      urls.current.delete(url);
    }
  }, [home, building]);

  /** Runs one job at a time: starting another, or pressing Cancel, stops the one before. */
  async function run(job: (signal: AbortSignal) => Promise<void>) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setError(null);
    try {
      await job(controller.signal);
    } catch (cause) {
      if (controller.signal.aborted) return;
      const explained = cause instanceof AppError || cause instanceof ApiError || cause instanceof DocumentError || cause instanceof UnusablePlanError;
      if (!explained) console.error(cause);
      setError(explained ? cause.message : "Something went wrong while opening that plan. Try again.");
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(null);
      }
    }
  }

  async function read(picture: Blob, title: string, signal: AbortSignal, again = false): Promise<Home> {
    setBusy({ task: `Reading ${title}`, patience: "A detailed plan can take a few minutes.", picture });
    const body = new FormData();
    body.set("plan", picture);
    if (again) body.set("again", "yes");
    const result = await post("/api/read-plan", body, signal);
    const plan = buildPlan(result.plan);
    signal.throwIfAborted();
    return { title, src: urlFor(picture), ...result.image, raw: result.plan, plan, picture };
  }

  /** `same` says the plan is the saved Fable that's already on show, read again. Otherwise it's something new. */
  function show(next: Home, same = false) {
    setHome(next);
    setMode("model");
    if (!same) setFable(null);
  }

  const upload = (file: File) =>
    run(async (signal) => {
      const title = file.name.replace(/\.[^.]+$/, "");
      setBusy({ task: `Looking for floors in ${file.name}`, patience: "This usually takes under 15 seconds." });
      const { isPdf, pageCount, searched, floors } = await findFloors(file, signal);
      const note = searched < pageCount ? `Only the first ${searched} of ${pageCount} pages were searched.` : undefined;

      if (floors.length > 1) {
        setBuilding({ title, note, floors: floors.map((floor) => ({ ...floor, src: urlFor(floor.picture) })) });
        return;
      }
      if (isPdf && !floors[0]) {
        throw new AppError(`No complete floor plan was found in ${file.name}. ${note ?? "Try a different file, or upload a picture of the plan."}`);
      }
      // A picture of a single floor is read as it was uploaded, not from a redrawn copy.
      show(await read(isPdf ? floors[0]!.picture : file, title, signal));
      setBuilding(null);
    });

  const pick = (choice: Choice) => {
    if (choice.home) {
      setError(null);
      show(choice.home);
    } else {
      void run(async (signal) => keep(await read(choice.picture, choice.name, signal)));
    }
  };

  /** Shows a new reading and remembers it, so going back to that floor is instant. */
  function keep(next: Home, same = false) {
    setBuilding((now) => now && { ...now, floors: now.floors.map((f) => (f.picture === next.picture ? { ...f, home: next } : f)) });
    show(next, same);
  }

  const settings = (): FableSettings => ({ units, sun: { on: sunOn, settings: sun } });

  /** Saves what's on show to the account: over the open Fable, or as a new one. */
  async function saveFable(asCopy: boolean) {
    if (fable && !asCopy) {
      await api(`/api/fables/${fable}`, { method: "PATCH", ...jsonBody({ title: home.title.trim(), plan: home.raw, settings: settings() }) });
    } else {
      // The sample apartment has no upload to send, so its picture comes from the page.
      const picture = home.picture ?? (await (await fetch(home.src)).blob());
      const body = new FormData();
      body.set("picture", picture);
      body.set("title", home.title.trim());
      body.set("plan", JSON.stringify(home.raw));
      body.set("settings", JSON.stringify(settings()));
      body.set("width", String(home.width));
      body.set("height", String(home.height));
      setFable((await api<{ id: string }>("/api/fables", { method: "POST", body })).id);
    }
    setSaves((n) => n + 1);
  }

  const openFable = (id: string) =>
    run(async (signal) => {
      setBusy({ task: "Opening your Fable", patience: "This usually takes a second or two." });
      const saved = await api<Fable>(`/api/fables/${id}`, { signal });
      const picture = await fetch(`/api/fables/${id}/picture`, { signal }).then((r) => (r.ok ? r.blob() : Promise.reject(new AppError("That Fable's picture couldn't be loaded. Try again."))));
      const plan = buildPlan(saved.plan);
      signal.throwIfAborted();
      setHome({ title: saved.title, src: urlFor(picture), width: saved.width, height: saved.height, raw: saved.plan, plan, picture });
      setBuilding(null);
      setMode("model");
      setUnits(saved.settings.units);
      setSun(saved.settings.sun.settings);
      setSunOn(saved.settings.sun.on && saved.settings.sun.settings !== null);
      setFable(id);
    });

  // Signing in and out happens elsewhere, and this page stays as it is. Whatever was saved by one person isn't "open" for the next.
  useEffect(() => setFable(null), [user?.id]);

  function cancel() {
    request.current?.abort();
    request.current = null;
    setBusy(null);
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDropping(false);
    const file = event.dataTransfer.files[0];
    if (file) void upload(file);
  }

  const { plan } = home;
  const hasGarage = plan.rooms.some((r) => r.kind === "garage");
  const indoorArea = plan.rooms.filter((r) => r.kind !== "outdoor" && r.kind !== "garage").reduce((sum, r) => sum + r.area, 0);

  return (
    <main
      className="studio"
      onDragOver={(e) => {
        e.preventDefault();
        setDropping(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false);
      }}
      onDrop={onDrop}
    >
      <section className="stage" aria-label={`3D model of ${home.title}`}>
        <Stage key={home.src} plan={plan} mode={mode} units={units} sun={sunOn ? sun : null} onLeaveWalk={() => setMode("model")} />
        <div className="stage-bar">
          <div className="switch" role="group" aria-label="View">
            <button type="button" aria-pressed={mode === "model"} onClick={() => setMode("model")}>
              Look from above
            </button>
            <button type="button" aria-pressed={mode === "walk"} onClick={() => setMode("walk")}>
              Walk through
            </button>
          </div>
          <p className="hint">
            {mode === "model" ? (
              `Drag to turn, scroll to zoom. Each square is ${units === "ft" ? "3 ft" : "1 m"}.`
            ) : (
              <>
                Drag to look around. Move with W A S D or the arrow keys. <span className="skip">Either skips the flight in. </span>Esc to leave.
              </>
            )}
          </p>
        </div>
      </section>

      <SunPanel on={sunOn} sun={sun} onToggle={toggleSun} onChange={changeSun} />

      <aside className="sheet">
        <header>
          <h1>Upload a floor plan and walk through it in 3D.</h1>
        </header>

        <div className="upload">
          {busy ? (
            <Progress key={busy.task} task={busy.task} patience={busy.patience} onCancel={cancel} />
          ) : (
            <>
              <button type="button" className="primary" onClick={() => picker.current?.click()}>
                Upload a floor plan
              </button>
              <p>PDF up to 50 MB, or JPG, PNG, WebP or GIF up to 20 MB. Pictures of the pages are sent to Claude to be read.</p>
            </>
          )}
          <input
            ref={picker}
            type="file"
            accept="application/pdf,image/png,image/jpeg,image/webp,image/gif"
            aria-label="Floor plan file"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void upload(file);
            }}
          />
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </div>

        <FablesPanel
          user={user}
          current={fable}
          title={home.title}
          onTitle={(title) => setHome((now) => ({ ...now, title }))}
          onSave={saveFable}
          onOpen={(id) => void openFable(id)}
          saves={saves}
          busy={busy !== null}
        />

        {building && (
          <section>
            <h2>Floors in {building.title}</h2>
            <p className="floors-help">Pick a floor to build it in 3D. Each new one costs about 3 cents to read.</p>
            <ul className="floors">
              {building.floors.map((floor, i) => {
                const shown = floor.home === home;
                const reading = busy?.picture === floor.picture;
                return (
                  <li key={i}>
                    <button type="button" aria-pressed={shown} disabled={busy !== null} onClick={() => pick(floor)}>
                      <img src={floor.src} alt="" />
                      <strong>{floor.name}</strong>
                      <span>{reading ? "Reading" : shown ? "On show" : floor.home ? "Ready" : "Not read"}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {building.note && <p className="floors-help">{building.note}</p>}
          </section>
        )}

        <section>
          <div className="heading-row">
            <h2>{home.title}</h2>
            <div className="switch small" role="group" aria-label="Units">
              <button type="button" aria-pressed={units === "ft"} onClick={() => setUnits("ft")}>
                Feet
              </button>
              <button type="button" aria-pressed={units === "m"} onClick={() => setUnits("m")}>
                Meters
              </button>
            </div>
          </div>
          <PlanOverlay title={home.title} src={home.src} width={home.width} height={home.height} raw={home.raw} />
          <p className="key">
            <span className="wall">Wall</span> <span className="door">Door or passage</span> <span className="window">Window</span>
          </p>
          {home.picture && !busy && (
            <p className="again">
              Something wrong?{" "}
              <button type="button" onClick={() => void run(async (signal) => keep(await read(home.picture!, home.title, signal, true), true))}>
                Read this plan again
              </button>{" "}
              with a more careful model.
            </p>
          )}
        </section>

        <section>
          <table>
            <caption>
              {formatLength(plan.width, units)} by {formatLength(plan.depth, units)}
              {plan.scale.source === "estimated" ? ", estimated" : ""}
            </caption>
            <tbody>
              {plan.rooms.map((r, i) => (
                <tr key={i}>
                  <th scope="row">{r.name}</th>
                  <td>{formatArea(r.area, units)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">{hasGarage ? "Indoor total without garage" : "Indoor total"}</th>
                <td>{formatArea(indoorArea, units)}</td>
              </tr>
            </tfoot>
          </table>
        </section>

        {plan.warnings.length > 0 && (
          <section>
            <h2>Worth checking</h2>
            <ul>
              {plan.warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          </section>
        )}
      </aside>

      {dropping && <div className="drop">Drop the floor plan to upload it</div>}
    </main>
  );
}

/** Cuts every floor out of an uploaded file, lowest floor first. */
async function findFloors(file: File, signal: AbortSignal) {
  const opened = await openDocument(file);
  try {
    signal.throwIfAborted();
    const body = new FormData();
    for (const page of opened.pages) body.append("page", await page.overview());
    let found: Floor[] = [];
    try {
      found = (await post("/api/find-floors", body, signal)).floors;
    } catch (error) {
      // A picture can still be read whole. That also reports what's wrong if Claude can't be reached.
      if (opened.isPdf || signal.aborted) throw error;
    }
    const floors: { name: string; picture: Blob }[] = [];
    if (opened.isPdf || found.length > 1) {
      for (const { name, page, box } of found) floors.push({ name, picture: await opened.pages[page]!.cut(box) });
    }
    signal.throwIfAborted();
    return { isPdf: opened.isPdf, pageCount: opened.pageCount, searched: opened.pages.length, floors };
  } finally {
    opened.close();
  }
}

function Progress({ task, patience, onCancel }: { task: string; patience: string; onCancel: () => void }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="progress">
      <p role="status">{task}</p>
      <div className="tape" aria-hidden="true" />
      <p>
        <span>
          {seconds} s so far. {patience}
        </span>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </p>
    </div>
  );
}
