import { z } from "zod";

import { floorsSchema } from "./floors.ts";
import { rawPlanSchema } from "./plan/schema.ts";

export const findFloorsReplySchema = z.object({ floors: floorsSchema });

export const readPlanReplySchema = z.object({
  plan: rawPlanSchema,
  image: z.object({ width: z.number(), height: z.number() }),
});

export const errorReplySchema = z.object({ error: z.string() });

export type FindFloorsReply = z.infer<typeof findFloorsReplySchema>;
export type ReadPlanReply = z.infer<typeof readPlanReplySchema>;
export type ErrorReply = z.infer<typeof errorReplySchema>;
