import { defineRpc, defineSubscription } from "@getpaseo/plugin";
import { z } from "zod";

/** The agent that asks, so that the app can find its tab. */
const callerSchema = z.object({
  workspaceId: z.string(),
  agentId: z.string(),
});

const placeSchema = z.object({
  position: z.enum(["auto", "tab", "left", "right", "top", "bottom", "explorer"]),
  relativeTo: z.string().optional(),
  size: z.number().optional(),
});

export const commandSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("get") }),
  z.object({
    action: z.literal("open"),
    panelId: z.string(),
    params: z.record(z.string(), z.union([z.string(), z.number()])),
    place: placeSchema,
    focus: z.boolean(),
  }),
  z.object({ action: z.literal("move"), tabId: z.string(), place: placeSchema }),
  z.object({ action: z.literal("focus"), tabId: z.string() }),
  z.object({ action: z.literal("close"), tabId: z.string() }),
]);

const resultSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("done"), layout: z.unknown(), tabId: z.string().optional() }),
  z.object({ status: z.literal("failed"), error: z.string() }),
  /** This app does not show the workspace, so another one may. */
  z.object({ status: z.literal("unknown-workspace") }),
]);

export type Caller = z.infer<typeof callerSchema>;
export type Place = z.infer<typeof placeSchema>;
export type Command = z.infer<typeof commandSchema>;
export type Result = z.infer<typeof resultSchema>;

/** Commands for one open Paseo app. */
export const commandsSubscription = defineSubscription({
  name: "layout.commands",
  input: z.object({ clientId: z.string(), active: z.boolean() }),
  event: z.object({ id: z.string(), caller: callerSchema, command: commandSchema }),
});

export const resultRpc = defineRpc({
  name: "layout.result",
  input: z.object({ id: z.string(), result: resultSchema }),
  output: z.object({}),
});

/** Tells that the user is using this app now. */
export const activeRpc = defineRpc({
  name: "layout.active",
  input: z.object({ clientId: z.string() }),
  output: z.object({}),
});
