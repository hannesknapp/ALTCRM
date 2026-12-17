import { useSyncExternalStore } from "react";
import type { TaskCreate } from "@shared/schemas";

/** Tiny global UI state: which overlays are open. */
interface UiState {
  quickAdd: { open: boolean; defaults?: Partial<TaskCreate> };
  palette: boolean;
  /** The welcome tour is showing. */
  tour: boolean;
  /** Page the current tour step is about, highlighted in the sidebar. */
  tourRoute: string | null;
}

let state: UiState = { quickAdd: { open: false }, palette: false, tour: false, tourRoute: null };
const listeners = new Set<() => void>();

export const ui = {
  get: () => state,
  set(patch: Partial<UiState>) {
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
  },
  openQuickAdd(defaults?: Partial<TaskCreate>) {
    ui.set({ quickAdd: { open: true, defaults }, palette: false });
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

export function useUi<T>(select: (s: UiState) => T): T {
  return useSyncExternalStore(ui.subscribe, () => select(state));
}
