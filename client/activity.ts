import { AppState, Platform } from "react-native";

const REPORT_MS = 3_000;

interface Page {
  document: { hasFocus(): boolean };
  addEventListener(type: string, listener: () => void, capture: true): void;
  removeEventListener(type: string, listener: () => void, capture: true): void;
}

const page = Platform.OS === "web" ? (globalThis as unknown as Page) : null;

export function isActive(): boolean {
  return page ? page.document.hasFocus() : AppState.currentState === "active";
}

/** Calls `report` when the user uses this app, at most every few seconds. Returns the cleanup. */
export function onActivity(report: () => void): () => void {
  let last = 0;
  const listener = () => {
    if (!isActive() || Date.now() - last < REPORT_MS) return;
    last = Date.now();
    report();
  };
  if (!page) {
    const subscription = AppState.addEventListener("change", listener);
    return () => subscription.remove();
  }
  const types = ["focus", "pointerdown", "keydown"];
  types.forEach((type) => page.addEventListener(type, listener, true));
  return () => types.forEach((type) => page.removeEventListener(type, listener, true));
}
