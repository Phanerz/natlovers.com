import localFont from "next/font/local";

// Kept in the project rather than fetched from Google while building: when Google changed its font
// addresses, every deploy failed. Both are variable fonts (Open Font License), one file for all weights.
export const aohDisplay = localFont({
  src: "./fonts/space-grotesk-latin.woff2",
  weight: "500 700",
  variable: "--aoh-font-display"
});

export const aohMono = localFont({
  src: "./fonts/jetbrains-mono-latin.woff2",
  weight: "400 700",
  variable: "--aoh-font-mono",
  fallback: ["monospace"]
});
