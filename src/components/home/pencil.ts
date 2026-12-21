/* The pencil is shared by the homepage and product-page drawing engines.
   Keep the geometry and colours identical: the tip is at (0, 0), the body
   points upwards, and the homepage rotates it by PENCIL_ROTATION. */
export const PENCIL_ROTATION = 38;
/* The tip is positioned in each drawing's coordinate system, but the body
   keeps the same screen size on small card figures and the large cryostat. */
export const PENCIL_SCREEN_SCALE = 1.9;

export const PENCIL_PATHS = [
  { d: "M-3.2-11H3.2V-64H-3.2Z", fill: "#D9B45A" },
  { d: "M-3.2-11 0 0 3.2-11Z", fill: "#E8D3A8" },
  { d: "M-1.2-4 0 0 1.2-4Z", fill: "#3B352B" },
  { d: "M-3.2-70H3.2V-64H-3.2Z", fill: "#A9A9A0" },
  { d: "M-3.2-70V-74Q0-77 3.2-74V-70Z", fill: "#C46A5A" },
] as const;

export const PENCIL_MARKUP = PENCIL_PATHS.map(
  ({ d, fill }) => `<path d="${d}" fill="${fill}"/>`,
).join("");
