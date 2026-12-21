import { readFile } from "node:fs/promises";
import { join } from "node:path";

/* ImageResponse does not inherit next/font's CSS variables and its renderer
   does not accept WOFF2. These TTF copies are converted from the same three
   local files used by the site; they stay outside public/ and add no browser
   font request or additional family. */
const font = (file: string) => readFile(join(process.cwd(), "assets", "fonts", file));

export const ogFonts = [
  {
    name: "Newsreader",
    data: await font("newsreader-400-var.ttf"),
    style: "normal" as const,
    weight: 400 as const,
  },
  {
    name: "IBM Plex Mono",
    data: await font("ibm-plex-mono-500.ttf"),
    style: "normal" as const,
    weight: 500 as const,
  },
  {
    name: "Caveat",
    data: await font("caveat-600-var.ttf"),
    style: "normal" as const,
    weight: 600 as const,
  },
];

export const ogFontFamily = {
  display: '"Newsreader", Georgia, serif',
  mono: '"IBM Plex Mono", ui-monospace, monospace',
  hand: '"Caveat", cursive',
} as const;
