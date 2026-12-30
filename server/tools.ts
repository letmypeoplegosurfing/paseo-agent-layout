import { realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { z } from "zod";
import type { Caller, Command } from "../shared/layout";
import type { Apps } from "./apps";

export interface ToolCaller extends Caller {
  /** Relative file paths start here. */
  cwd: string;
  /** The folder of the workspace, if it is known. */
  root: string | null;
}

export interface LayoutTool<Input extends z.ZodType = z.ZodType> {
  name: string;
  description: string;
  input: Input;
  command(input: z.output<Input>, caller: ToolCaller): Command | Promise<Command>;
}

const defineTool = <Input extends z.ZodType>(tool: LayoutTool<Input>) =>
  tool as unknown as LayoutTool;

/** Without this, agents look for panes in the terminal app they know, such as iTerm2 or tmux. */
export const guidance =
  "You run inside the Paseo app. Its window shows your chat in a pane, next to files " +
  "and other tabs. To show a file to the user or to split, move or close panes, use the layout_* " +
  "tools (layout_get, layout_open, layout_move, layout_focus, layout_close). Commands for iTerm2, " +
  "tmux or `open` do not reach this window. The user can click file paths in your messages. Paseo " +
  "cannot open a path that leaves the workspace through a symbolic link, so write the real absolute " +
  "path of such a file.";

function isInside(root: string, file: string): boolean {
  const relative = path.relative(root, file);
  return relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

/**
 * Paseo refuses a path in the workspace that leaves it through a link, such as a linked folder of
 * another project, but opens the real path of the same file.
 */
export async function openablePath(root: string | null, file: string): Promise<string> {
  if (!root || !isInside(root, file)) return file;
  const [realRoot, realFile] = await Promise.all([realpath(root), realpath(file)]);
  return isInside(realRoot, realFile) ? file : realFile;
}

const position = z
  .enum(["auto", "tab", "left", "right", "top", "bottom", "explorer"])
  .default("auto")
  .describe(
    "auto: a tab in the pane that already shows documents, code or previews, else a new pane on " +
      "the right of you, or above you if the window is taller than wide. Prefer it unless the user names a side. " +
      "left, right, top, bottom: split a new pane off. tab: a tab in the pane of relativeTo. " +
      "explorer: the right sidebar.",
  );
const relativeTo = z
  .string()
  .optional()
  .describe("Tab or pane id that position refers to. Default: your own pane.");
const size = z
  .number()
  .min(0.1)
  .max(0.9)
  .optional()
  .describe("Share of the split pane that the new pane gets, 0.1 to 0.9.");
const tabId = z.string().describe("Tab id from layout_get.");

export const layoutTools: LayoutTool[] = [
  defineTool({
    name: "layout_get",
    description:
      "Show the panes and tabs of the Paseo workspace you run in, as the user sees them. " +
      "Your own tab has you: true. Panes are in reading order.",
    input: z.object({}),
    command: () => ({ action: "get" }),
  }),
  defineTool({
    name: "layout_open",
    description:
      "Show something to the user in the Paseo workspace you run in: a file (code, Markdown, " +
      "images, PDF, Word, HWP and so on), the git diff, or a terminal or agent. Use it when the " +
      "user asks to see or open something. A tab that is already open is shown again, and moved " +
      "only if you give a position. Returns the new layout.",
    input: z
      .object({
        file: z.string().optional().describe("Path, absolute or relative to your directory."),
        lineStart: z.number().int().positive().optional(),
        lineEnd: z.number().int().positive().optional(),
        view: z.enum(["diff", "pull-request"]).optional(),
        terminalId: z.string().optional(),
        agentId: z.string().optional(),
        position,
        relativeTo,
        size,
        focus: z
          .boolean()
          .default(false)
          .describe("Move the user's focus there. Leave it off unless the user asks."),
      })
      .refine(
        ({ file, view, terminalId, agentId }) =>
          [file, view, terminalId, agentId].filter(Boolean).length === 1,
        "Give exactly one of file, view, terminalId and agentId.",
      ),
    async command(input, { cwd, root }) {
      const open = (panelId: string, params: Record<string, string | number>): Command => ({
        action: "open",
        panelId,
        params,
        place: { position: input.position, relativeTo: input.relativeTo, size: input.size },
        focus: input.focus,
      });
      if (input.view) return open(`paseo/${input.view}`, {});
      if (input.terminalId) return open("paseo/terminal", { terminalId: input.terminalId });
      if (input.agentId) return open("paseo/agent", { agentId: input.agentId });
      const file = path.resolve(cwd, (input.file ?? "").replace(/^~(?=\/|$)/, homedir()));
      const info = await stat(file).catch(() => null);
      if (!info) throw new Error(`There is no file at ${file}.`);
      if (!info.isFile()) throw new Error(`${file} is not a file.`);
      const { lineStart, lineEnd } = input;
      return open("paseo/file", {
        path: await openablePath(root, file),
        ...(lineStart && { lineStart }),
        ...(lineStart && lineEnd && { lineEnd: Math.max(lineStart, lineEnd) }),
      });
    },
  }),
  defineTool({
    name: "layout_move",
    description: "Move an open tab to another pane or into a new split. Returns the new layout.",
    input: z.object({ tabId, position, relativeTo, size }),
    command: ({ tabId, ...place }) => ({ action: "move", tabId, place }),
  }),
  defineTool({
    name: "layout_focus",
    description: "Bring an open tab to the front and give it the focus.",
    input: z.object({ tabId }),
    command: ({ tabId }) => ({ action: "focus", tabId }),
  }),
  defineTool({
    name: "layout_close",
    description:
      "Close a tab, for example a file you opened. Terminals, chats and tabs with unsaved " +
      "changes cannot be closed: ask the user to do it.",
    input: z.object({ tabId }),
    command: ({ tabId }) => ({ action: "close", tabId }),
  }),
];

export async function runTool(
  apps: Apps,
  tool: LayoutTool,
  input: unknown,
  { cwd, root, ...caller }: ToolCaller,
): Promise<string> {
  const parsed = tool.input.safeParse(input);
  if (!parsed.success) throw new Error(z.prettifyError(parsed.error));
  const command = await tool.command(parsed.data, { cwd, root, ...caller });
  const { tabId, layout } = await apps.run(caller, command);
  return JSON.stringify(tabId ? { tabId, layout } : layout);
}
