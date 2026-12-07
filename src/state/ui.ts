import { create } from "zustand";

export type SidebarView = "files" | "search" | "session";
export type Overlay = "quickOpen" | "palette" | "theme" | null;

interface UiState {
  sidebarOpen: boolean;
  sidebarView: SidebarView;
  sidebarWidth: number;
  terminalOpen: boolean;
  terminalHeight: number;
  browserOpen: boolean;
  browserWidth: number;
  overlay: Overlay;
  /** Number of open modal dialogs. Native browser tabs are hidden while > 0
   *  because they always render above the app UI. */
  modals: number;
  dragging: boolean;
  searchFocusTick: number;

  showSidebar: (view: SidebarView) => void;
  toggleSidebar: () => void;
  toggleTerminal: () => void;
  toggleBrowser: () => void;
  setOverlay: (o: Overlay) => void;
  pushModal: () => void;
  popModal: () => void;
  setDragging: (d: boolean) => void;
  setSize: (key: "sidebarWidth" | "terminalHeight" | "browserWidth", px: number) => void;
}

const SIZE_KEY = "mono:layout";
const saved = (() => {
  try {
    return JSON.parse(localStorage.getItem(SIZE_KEY) ?? "{}") as Partial<UiState>;
  } catch {
    return {};
  }
})();

function persist(s: UiState) {
  const { sidebarWidth, terminalHeight, browserWidth, sidebarOpen, terminalOpen, browserOpen } = s;
  localStorage.setItem(
    SIZE_KEY,
    JSON.stringify({ sidebarWidth, terminalHeight, browserWidth, sidebarOpen, terminalOpen, browserOpen }),
  );
}

export const useUi = create<UiState>((set, get) => ({
  sidebarOpen: saved.sidebarOpen ?? true,
  sidebarView: "files",
  sidebarWidth: saved.sidebarWidth ?? 260,
  terminalOpen: saved.terminalOpen ?? false,
  terminalHeight: saved.terminalHeight ?? 260,
  browserOpen: saved.browserOpen ?? true,
  browserWidth: saved.browserWidth ?? 620,
  overlay: null,
  modals: 0,
  dragging: false,
  searchFocusTick: 0,

  showSidebar: (view) => {
    const s = get();
    if (s.sidebarOpen && s.sidebarView === view && view !== "search") {
      set({ sidebarOpen: false });
    } else {
      set({
        sidebarOpen: true,
        sidebarView: view,
        searchFocusTick: view === "search" ? s.searchFocusTick + 1 : s.searchFocusTick,
      });
    }
    persist(get());
  },
  toggleSidebar: () => {
    set((s) => ({ sidebarOpen: !s.sidebarOpen }));
    persist(get());
  },
  toggleTerminal: () => {
    set((s) => ({ terminalOpen: !s.terminalOpen }));
    persist(get());
  },
  toggleBrowser: () => {
    set((s) => ({ browserOpen: !s.browserOpen }));
    persist(get());
  },
  setOverlay: (overlay) => set({ overlay }),
  pushModal: () => set((s) => ({ modals: s.modals + 1 })),
  popModal: () => set((s) => ({ modals: Math.max(0, s.modals - 1) })),
  setDragging: (dragging) => set({ dragging }),
  setSize: (key, px) => {
    set({ [key]: Math.round(px) } as Pick<UiState, typeof key>);
    persist(get());
  },
}));
