/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        /* Семантические токены EXEDRA «Травертин и Кортен» (Light + Dark) */
        ex: {
          canvas: "var(--bg-canvas)",
          surface: "var(--bg-surface)",
          well: "var(--bg-well)",
          hover: "var(--bg-hover)",
          ink: "var(--ink-primary)",
          secondary: "var(--ink-secondary)",
          muted: "var(--ink-muted)",
          cta: "var(--cta-bg)",
          ctaHover: "var(--cta-hover)",
          ctaFg: "var(--cta-fg)",
          accent: "var(--accent)",
          accentSoft: "var(--accent-soft)",
          logo: "var(--logo-color)",
          hairline: "var(--border-hairline)",
          control: "var(--border-control)",
          strong: "var(--border-strong)",
          success: "var(--dot-success)",
          warning: "var(--dot-warning)",
          danger: "var(--dot-danger)",
          neutral: "var(--dot-neutral)",
        },
      },
      fontFamily: {
        sans: [
          '"IBM Plex Sans"',
          "-apple-system",
          "BlinkMacSystemFont",
          '"Segoe UI"',
          "Roboto",
          "sans-serif",
        ],
        serif: [
          '"IBM Plex Serif"',
          "Georgia",
          "Cambria",
          '"Times New Roman"',
          "serif",
        ],
        mono: [
          '"IBM Plex Mono"',
          "ui-monospace",
          "SFMono-Regular",
          "monospace",
        ],
      },
      boxShadow: {
        sheet: "var(--shadow-sheet)",
        sheetHover: "var(--shadow-sheet-hover)",
        control: "var(--shadow-control)",
        popover: "var(--shadow-popover)",
        drawer: "var(--shadow-drawer)",
        modal: "var(--shadow-modal)",
      },
      borderRadius: {
        sheet: "10px",
        ctrl: "6px",
      },
    },
  },
  plugins: [],
};
