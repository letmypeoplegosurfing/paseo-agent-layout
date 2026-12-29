import type {
  PluginTabPlacement,
  PluginWorkspaceLayout,
  PluginWorkspaceLayoutState,
} from "@getpaseo/plugin/client";
import type { Caller, Command, Place, Result } from "../shared/layout";

/** Closing one of these ends or hides work. */
const KEPT = ["paseo/terminal", "paseo/agent", "paseo/subagent", "paseo/draft", "paseo/browser"];

/** Panes that show one of these are for talking and commands, not for documents, code and previews. */
const TALK = ["paseo/terminal", "paseo/agent", "paseo/subagent", "paseo/draft"];

const CLOSE_MS = 1_500;

export async function arrange(
  layout: PluginWorkspaceLayout,
  directory: string | null,
  caller: Caller,
  command: Command,
  /** The window is taller than wide, so panes fit better above each other. */
  isTall: boolean,
): Promise<Result> {
  const before = layout.get();
  if (before.panes.length === 0) return { status: "unknown-workspace" };
  try {
    const tabId = run(layout, before, caller, inWorkspace(command, directory), isTall);
    if (command.action === "close") await closed(layout, command.tabId);
    return { status: "done", tabId, layout: describe(layout.get(), caller) };
  } catch (error) {
    return { status: "failed", error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Paseo knows a file by the path it was opened with, and opens those of the workspace by their
 * relative path. Using the same one finds the tab that the user has open.
 */
function inWorkspace(command: Command, directory: string | null): Command {
  if (command.action !== "open" || !directory) return command;
  const { path } = command.params;
  const start = `${directory.replace(/\/+$/, "")}/`;
  if (typeof path !== "string" || !path.startsWith(start)) return command;
  return { ...command, params: { ...command.params, path: path.slice(start.length) } };
}

/** A tab closes a moment after the call, or stays if the user is asked and declines. */
async function closed(layout: PluginWorkspaceLayout, tabId: string): Promise<void> {
  const end = Date.now() + CLOSE_MS;
  while (layout.get().tabs.some(({ id }) => id === tabId)) {
    if (Date.now() > end) throw new Error("The tab is still open. Paseo may be asking the user.");
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

function run(
  layout: PluginWorkspaceLayout,
  before: PluginWorkspaceLayoutState,
  caller: Caller,
  command: Command,
  isTall: boolean,
): string | undefined {
  if (command.action === "get") return undefined;
  if (command.action === "open") {
    const { panelId, params, place, focus } = command;
    const known = new Set(before.tabs.map(({ id }) => id));
    const placement = placementOf(before, caller, place, panelId, isTall);
    const { tabId } = layout.open({ panelId, params }, { placement });
    if (known.has(tabId) && place.position !== "auto") layout.move(tabId, placement);
    if (!focus) keepFocus(layout, before, tabId);
    if (place.position === "explorer") layout.explorer.show();
    return tabId;
  }
  const tab = before.tabs.find(({ id }) => id === command.tabId);
  if (!tab) throw new Error(`There is no tab ${command.tabId}. Call layout_get for the open tabs.`);
  if (command.action === "focus") {
    layout.focus(tab.id);
  } else if (command.action === "move") {
    layout.move(tab.id, placementOf(before, caller, command.place, tab.panelId, isTall));
    keepFocus(layout, before, tab.id);
  } else {
    if (KEPT.includes(tab.panelId)) throw new Error("Only the user can close terminals and chats.");
    if (tab.modified) throw new Error("This tab has unsaved changes. Only the user can close it.");
    layout.close(tab.id);
    return undefined;
  }
  return tab.id;
}

/** Gives the focus back to where the user was, unless that would hide the tab again. */
function keepFocus(
  layout: PluginWorkspaceLayout,
  before: PluginWorkspaceLayoutState,
  shownTabId: string,
): void {
  const { tabs } = layout.get();
  const paneOf = (id: string | null) => tabs.find((tab) => tab.id === id)?.paneId;
  const previous = before.focusedTabId;
  if (previous && paneOf(previous) && paneOf(previous) !== paneOf(shownTabId)) {
    layout.focus(previous);
  }
}

function placementOf(
  { panes, tabs, focusedPaneId }: PluginWorkspaceLayoutState,
  caller: Caller,
  { position, relativeTo, size }: Place,
  /** What is placed. */
  panelId: string,
  isTall: boolean,
): PluginTabPlacement {
  if (position === "explorer") return { type: "explorer" };
  const main = panes.filter(({ kind }) => kind === "main");
  const isMain = (id: string | null | undefined) => main.some((pane) => pane.id === id);
  const paneOf = (id: string) => tabs.find((tab) => tab.id === id)?.paneId ?? id;
  if (relativeTo && !isMain(paneOf(relativeTo))) {
    throw new Error(`There is no main pane or tab ${relativeTo}. Call layout_get for the ids.`);
  }
  const own = tabs.find((tab) => isOwn(tab, caller))?.paneId;
  const paneId = [relativeTo && paneOf(relativeTo), own, focusedPaneId, main[0]?.id].find(isMain);
  if (!paneId) return { type: "focused" };
  if (position === "tab") return { type: "pane", paneId };
  if (position !== "auto") return { type: "split", paneId, side: position, size };
  const index = main.findIndex(({ id }) => id === paneId);
  const [next, previous] = [main[index + 1], main[index - 1]];
  const beside = TALK.includes(panelId)
    ? isTall
      ? (previous ?? next)
      : (next ?? previous)
    : nearest(
        main.filter((pane) => {
          // The pane to be beside of, and the chat of the agent, stay as they are.
          if (pane.id === own || (relativeTo && pane.id === paneId)) return false;
          const shown = tabs.find(({ id }) => id === pane.activeTabId);
          return !shown || !TALK.includes(shown.panelId);
        }),
        (pane) => main.indexOf(pane) - index,
        isTall,
      );
  return beside
    ? { type: "pane", paneId: beside.id }
    : { type: "split", paneId, side: isTall ? "top" : "right", size };
}

/** The pane with the least distance. Of two, the one before in a tall window, else the one after. */
function nearest<Pane>(panes: Pane[], distanceOf: (pane: Pane) => number, isTall: boolean): Pane | undefined {
  const rank = (pane: Pane) => {
    const distance = distanceOf(pane);
    return Math.abs(distance) + (distance < 0 === isTall ? 0 : 0.5);
  };
  return [...panes].sort((a, b) => rank(a) - rank(b))[0];
}

function isOwn(tab: PluginWorkspaceLayoutState["tabs"][number], caller: Caller): boolean {
  return tab.panelId === "paseo/agent" && tab.params.agentId === caller.agentId;
}

/** What the agent reads: the panes with their tabs. */
function describe(state: PluginWorkspaceLayoutState, caller: Caller) {
  return {
    panes: state.panes.map((pane) => ({
      id: pane.id,
      kind: pane.kind,
      ...(pane.id === state.focusedPaneId && { focused: true }),
      tabs: state.tabs
        .filter(({ paneId }) => paneId === pane.id)
        .map((tab) => ({
          id: tab.id,
          panel: tab.panelId,
          title: tab.title,
          params: tab.params,
          ...(tab.id === pane.activeTabId && { shown: true }),
          ...(tab.modified && { modified: true }),
          ...(isOwn(tab, caller) && { you: true }),
        })),
    })),
  };
}
