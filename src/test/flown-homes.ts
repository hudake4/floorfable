import { fly, orbit, TEST_HOMES } from "./flights.ts";

const VIEWS = [0.001, 0.6, 1.2, Math.PI / 2.1].flatMap((polar) =>
  [0, 1, 2, 3, 4, 5, 6].flatMap((azimuth) => [8, 26, 60].map((reach) => orbit(reach, polar, azimuth))),
);

export const FLOWN_HOMES = TEST_HOMES.map(({ name, plan }) => ({
  name,
  plan,
  flights: VIEWS.map((from) => fly(plan, from)),
}));
