import * as z from "zod/v4";
import { DATE_KINDS } from "./types.ts";

// What the model must return. Sent to the API as a JSON schema through
// structured outputs, then checked again with zod before anything is saved.
export const ExtractedDate = z.object({
  kind: z.enum(DATE_KINDS),
  label: z.string().describe("Short label, e.g. 'Submission deadline'"),
  local_datetime: z
    .string()
    .describe("Wall-clock time as the page states it, format YYYY-MM-DDTHH:mm"),
  timezone: z
    .string()
    .nullable()
    .describe("IANA zone the page states for this date, e.g. America/Los_Angeles; null if none"),
  source_text: z.string().describe("The exact words on the page this date came from"),
  confidence: z.enum(["high", "medium", "low"]),
});

export const Extracted = z.object({
  name: z.string(),
  organizer: z.string().nullable(),
  timezone: z.string().nullable().describe("IANA zone the page uses overall"),
  team_size_max: z.number().nullable(),
  eligibility: z.string().nullable().describe("One or two sentences"),
  prizes: z.string().nullable().describe("Short summary of the top prizes"),
  dates: z.array(ExtractedDate),
  submission_requirements: z
    .array(z.string())
    .describe("Short, concrete items a participant must hand in"),
});

export type ExtractedHackathon = z.infer<typeof Extracted>;
export type ExtractedDateT = z.infer<typeof ExtractedDate>;
