import { create } from "zustand";
import { persist } from "zustand/middleware";

export type AppTheme = "light" | "dark";

interface ThemeState {
  theme: AppTheme;
  setTheme: (theme: AppTheme) => void;
  toggleTheme: () => void;
}

function applyDocumentTheme(theme: AppTheme) {
  if (typeof document !== "undefined") {
    document.documentElement.dataset.theme = theme;
  }
}

export const useThemeStore = create<ThemeState>()(
  persist(
    (set, get) => ({
      theme: "light",
      setTheme: (theme) => {
        applyDocumentTheme(theme);
        set({ theme });
      },
      toggleTheme: () => {
        const next: AppTheme = get().theme === "light" ? "dark" : "light";
        applyDocumentTheme(next);
        set({ theme: next });
      },
    }),
    {
      name: "exedra-theme-v1",
      onRehydrateStorage: () => (state) => {
        if (state?.theme) {
          applyDocumentTheme(state.theme);
        }
      },
    }
  )
);
