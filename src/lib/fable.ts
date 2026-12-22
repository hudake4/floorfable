import { z } from "zod";

import { rawPlanSchema } from "./plan/schema.ts";

export const OWNER_HEADER = "x-fable-owner";

export const MAX_TITLE = 80;

const sunSettingsSchema = z.object({
  place: z.object({
    name: z.string().max(100),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    zone: z.string().max(64).refine(isTimeZone),
  }),
  date: z
    .string()
    .regex(/^(?:19[5-9]\d|20[0-4]\d|2050)-\d\d-\d\d$/u)
    .refine((date) => !Number.isNaN(Date.parse(`${date}T12:00:00Z`))),
  minutes: z.number().min(0).max(1440),
  facing: z.number().min(0).max(360),
});

export const fableSettingsSchema = z.object({
  units: z.enum(["ft", "m"]),
  sun: z.object({ on: z.boolean(), settings: sunSettingsSchema.nullable() }),
});

export const fableTitleSchema = z
  .string({ error: "Give the Fable a name." })
  .trim()
  .min(1, "Give the Fable a name.")
  .max(MAX_TITLE, `Use a name of ${MAX_TITLE} characters or fewer.`);

export const fableChangesSchema = z
  .object({ title: fableTitleSchema, plan: rawPlanSchema, settings: fableSettingsSchema })
  .partial()
  .refine((changes) => Object.keys(changes).length > 0, "There was nothing to change.");

const fableSummarySchema = z.object({ id: z.string(), title: z.string(), updatedAt: z.number() });

export const fableSchema = fableSummarySchema.extend({
  plan: rawPlanSchema,
  settings: fableSettingsSchema,
  width: z.number(),
  height: z.number(),
});

export const fableListReplySchema = z.object({ fables: z.array(fableSummarySchema) });
export const savedFableReplySchema = z.object({ id: z.string() });

export type FableSettings = z.infer<typeof fableSettingsSchema>;
export type FableChanges = z.infer<typeof fableChangesSchema>;
export type FableSummary = z.infer<typeof fableSummarySchema>;
export type Fable = z.infer<typeof fableSchema>;

function isTimeZone(zone: string): boolean {
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: zone }).resolvedOptions().timeZone !== "";
  } catch {
    return false;
  }
}
