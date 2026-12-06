import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        canvas: "#F8FAFC",
        surface: "#FFFFFF",
        border: "#E2E8F0",
        navy: {
          DEFAULT: "#0B1E36",
          950: "#071425",
          900: "#0B1E36",
          800: "#122B4A",
          700: "#1B3B63",
          600: "#284E7D",
        },
        ink: {
          DEFAULT: "#0B1E36",
          secondary: "#334155",
          muted: "#64748B",
        },
        cyanVR: {
          50: "#EEF9FE",
          100: "#DAF1FC",
          200: "#B8E4FA",
          300: "#7DD3FC",
          400: "#38BDF8",
          500: "#00A3E0",
          600: "#0284C7",
          700: "#0369A1",
        },
        bordeaux: {
          50: "#FDF2F6",
          100: "#FCE7EF",
          200: "#F9CFE0",
          500: "#9F1239",
          600: "#8B0E3E",
          700: "#6F0A31",
        },
      },
      fontFamily: {
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
        display: ["var(--font-outfit)", "var(--font-inter)", "system-ui", "sans-serif"],
      },
      boxShadow: {
        soft: "0 1px 2px 0 rgba(11, 30, 54, 0.05), 0 6px 20px -6px rgba(11, 30, 54, 0.08)",
        card: "0 1px 3px 0 rgba(11, 30, 54, 0.05), 0 1px 2px -1px rgba(11, 30, 54, 0.04)",
        glow: "0 0 0 1px rgba(0, 163, 224, 0.28), 0 8px 24px -6px rgba(0, 163, 224, 0.35)",
      },
    },
  },
  plugins: [],
};

export default config;
