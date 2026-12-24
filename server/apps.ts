import { randomUUID } from "node:crypto";
import type { Caller, Command, Result } from "../shared/layout";

interface App {
  push(event: { id: string; caller: Caller; command: Command }): Promise<void>;
  /** When the user last used it. */
  activeAt: number;
}

const ANSWER_MS = 4_000;

/** The open Paseo apps. A command goes to the one the user used last that knows the workspace. */
export class Apps {
  private readonly apps = new Map<string, App>();
  private readonly waiting = new Map<string, (result: Result) => void>();

  add(clientId: string, active: boolean, push: App["push"]): () => void {
    const app = { push, activeAt: active ? Date.now() : 0 };
    this.apps.set(clientId, app);
    return () => {
      if (this.apps.get(clientId) === app) this.apps.delete(clientId);
    };
  }

  markActive(clientId: string): void {
    const app = this.apps.get(clientId);
    if (app) app.activeAt = Date.now();
  }

  settle(id: string, result: Result): void {
    this.waiting.get(id)?.(result);
  }

  async run(caller: Caller, command: Command): Promise<Extract<Result, { status: "done" }>> {
    const apps = [...this.apps.values()].sort((a, b) => b.activeAt - a.activeAt);
    if (apps.length === 0) throw new Error("No Paseo app is open, so there is no layout to use.");
    let answered = false;
    for (const app of apps) {
      const result = await this.ask(app, caller, command);
      if (result?.status === "done") return result;
      if (result?.status === "failed") throw new Error(result.error);
      answered ||= result !== undefined;
    }
    throw new Error(
      answered
        ? `No open Paseo app has the workspace ${caller.workspaceId}.`
        : "The Paseo app did not answer. It may be in the background.",
    );
  }

  private ask(app: App, caller: Caller, command: Command): Promise<Result | undefined> {
    const id = randomUUID();
    return new Promise((resolve) => {
      const settle = (result?: Result) => {
        clearTimeout(timer);
        this.waiting.delete(id);
        resolve(result);
      };
      const timer = setTimeout(settle, ANSWER_MS);
      this.waiting.set(id, settle);
      app.push({ id, caller, command }).catch(() => settle());
    });
  }
}
