import localFont from "next/font/local";

/** Fonte manuscrita do Excalidraw, usada no texto das notas (licença em EXCALIFONT-LICENSE.txt). */
export const excalifont = localFont({
  src: "./excalifont-latin.woff2",
  display: "swap",
  variable: "--font-note",
});
