/* Intro burn ("Der Brandakt") — a WebGL sheet of marketing claims the site
   will never make, ignited at a red boundary rule and consumed radially so
   the homepage appears through the burned hole. One line survives the fire:
   the positive counterpart ("We keep the record."), preserved by a glyph mask
   in the fragment shader, so the brand's own claim is what the burn leaves.

   WebGL1, dependency-free: one fullscreen quad, one texture (the sheet,
   drawn into an offscreen 2D canvas), one burn front in the fragment shader.
   Every frame is a pure function of a single progress uniform; the loop
   stops the moment the sheet is gone. */

export interface BurnPalette {
  paper: string;
  ink: string;
  mut: string;
  pen: string;
  ember: string;
}

export interface BurnOptions {
  palette: BurnPalette;
  handFamily: string;
  bodyFamily: string;
  onFinished: () => void;
}

export interface BurnHandle {
  start: () => void;
  skip: () => void;
  dispose: () => void;
}

const VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const FRAG = `
precision mediump float;
uniform sampler2D uTex;
uniform vec2 uRes;
uniform vec2 uOrigin;
uniform float uProgress;
uniform float uTime;
uniform vec4 uKeep;
varying vec2 vUv;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = p * 2.17 + 11.3;
    a *= 0.5;
  }
  return v;
}

void main() {
  float aspect = uRes.x / max(uRes.y, 1.0);
  vec2 p = vec2(vUv.x * aspect, vUv.y);
  vec2 o = vec2(uOrigin.x * aspect, uOrigin.y);
  float d = distance(p, o);

  /* The front wanders: coarse fbm bends it like real paper, fine grain
     roughens the rim. Burned = between origin and front (edge < 0). */
  float edge = (d + fbm(p * 4.6) * 0.24 + noise(p * 42.0) * 0.012) - uProgress * 1.95;

  /* The keep rectangle is only a glyph mask. It must not hold back the burn
     front: doing so creates a glowing rectangular outline around the scrap.
     The texture alpha below keeps just the lettering alive. */
  vec2 k0 = vec2(uKeep.x * aspect, uKeep.y);
  vec2 k1 = vec2(uKeep.z * aspect, uKeep.w);
  float inKeep = step(k0.x, p.x) * step(p.x, k1.x) * step(k0.y, p.y) * step(p.y, k1.y);

  vec4 tex = texture2D(uTex, vUv);

  /* Char right at the front, ember band on it, untouched paper ahead. */
  float charBand = 1.0 - smoothstep(0.0, 0.08, edge);
  float glow = smoothstep(0.13, 0.0, edge);
  float flicker = 0.72 + 0.55 * noise(p * 26.0 + vec2(uTime * 2.4, -uTime * 1.9));
  vec3 ember = vec3(0.910, 0.329, 0.247); /* #e8543f */
  vec3 hot = vec3(1.0, 0.86, 0.62);
  vec3 charCol = vec3(0.11, 0.075, 0.055);

  vec3 col = mix(tex.rgb, charCol, charBand);
  col = mix(col, ember + hot * 0.55 * flicker, glow * flicker);

  /* Sparks: rare hot dots scattered along the front line. */
  vec2 g = fract(p * 46.0) - 0.5;
  float spark = step(0.992, hash(floor(p * 46.0) + floor(uTime * 8.0))) * smoothstep(0.30, 0.0, length(g));
  col += hot * spark * smoothstep(0.09, 0.0, abs(edge - 0.045)) * 1.3;

  /* The sheet is opaque paper except for the cleared scrap behind the
     surviving line. The burn front continues through the rectangle, while
     the texture alpha preserves only the glyphs there. No rectangular
     background or burn-front rim is left around the text. */
  float burnAlpha = smoothstep(-0.03, 0.02, edge);
  float alpha = tex.a * max(burnAlpha, inKeep);
  col = mix(col, tex.rgb, inKeep);
  gl_FragColor = vec4(col * alpha, alpha);
}`;

/* The refusal sheet (copy review 2026-12): industry hype promises without
   records — deliberately free of security absolutes ("unbreakable",
   "100 % secure", "trustless", …). The brand must not prime those words,
   even to burn them; each line is a trust claim EPHEMØRA refuses because
   it ships no record. */
const CLAIMS = [
  "Autonomous by default.",
  "Trusted by design.",
  "Self-verifying.",
  "Zero risk.",
  "No records needed.",
];

function compile(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

/* Word-wrap for the canvas: measure and break so narrow viewports never
   overflow the sheet. Returns the consumed lines. */
function wrapLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  px: number,
  family: string,
): string[] {
  ctx.font = `400 ${px}px ${family}`;
  const words = text.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/* Draw the claims sheet at device-pixel resolution; the paper fills the whole
   viewport so the burn reveals the page living on the same material. Text is
   set in the homepage's handwriting face with a doubled graphite edge, like
   the "HB pencil" pass of the home stylesheet. Returns the canvas plus the
   ignition point (device px, CSS-space y from the top) and the keep rect
   (normalized CSS space) of the surviving line. */
function drawSheet(
  w: number,
  h: number,
  dpr: number,
  palette: BurnPalette,
  handFamily: string,
  bodyFamily: string,
): { canvas: HTMLCanvasElement; origin: [number, number]; keep: [number, number, number, number] } {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) return { canvas: c, origin: [w * 0.5, h * 0.78], keep: [0, 0, 0, 0] };
  ctx.scale(dpr, dpr);
  const W = w / dpr;
  const H = h / dpr;

  ctx.fillStyle = palette.paper;
  ctx.fillRect(0, 0, W, H);

  /* Deterministic fibre flecks — the same paper stock as the page. */
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  ctx.fillStyle = palette.ink;
  ctx.globalAlpha = 0.05;
  for (let i = 0; i < 90; i += 1) {
    ctx.beginPath();
    ctx.arc(rnd() * W, rnd() * H, 0.4 + rnd() * 1.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  /* Handwritten ink with the graphite doubling the home title carries. */
  const pencil = (text: string, x: number, y: number, px: number) => {
    ctx.font = `400 ${px}px ${handFamily}`;
    ctx.fillStyle = palette.pen;
    ctx.globalAlpha = 0.3;
    ctx.fillText(text, x + 0.5, y + 0.6);
    ctx.fillStyle = palette.ink;
    ctx.globalAlpha = 1;
    ctx.fillText(text, x, y);
  };

  const bw = Math.min(680, W * 0.88);
  const bx = (W - bw) / 2;
  ctx.textBaseline = "alphabetic";

  const titlePx = Math.round(Math.min(78, Math.max(40, H * 0.062, W * 0.056)));
  let y = H * 0.26;
  for (const line of wrapLine(ctx, "What we will never claim.", bw, titlePx, handFamily)) {
    pencil(line, bx, y, titlePx);
    y += titlePx * 0.98;
  }

  const claimPx = Math.round(Math.min(34, Math.max(24, H * 0.034)));
  for (const claim of CLAIMS) {
    y += claimPx * 1.3;
    pencil(claim, bx + claimPx * 0.5, y, claimPx);
  }

  const notePx = Math.round(Math.min(24, Math.max(16, H * 0.022)));
  ctx.fillStyle = palette.mut;
  ctx.font = `400 ${notePx}px ${bodyFamily}`;
  y += claimPx * 1.25;
  ctx.fillText("Ephemora · Trust Begins at Execution.", bx + claimPx * 0.5, y);

  /* The boundary rule: where the sheet catches fire. */
  y += Math.max(28, H * 0.05);
  ctx.fillStyle = palette.ember;
  ctx.fillRect(bx, y, bw * 0.62, 2.5);

  /* The surviving line (UX-Review): das positive Gegenstück zur letzten
     Verneinung. Als transparente Textmaske unter der Zündlinie gezeichnet;
     der Shader lässt nur ihre Glyphen übrig. Wachs-Rot wie die Grenzlinie
     selbst: dieselbe Marke, andere Richtung. */
  const keepPx = Math.round(Math.min(30, Math.max(20, H * 0.03)));
  const keepText = "We keep the record.";
  ctx.font = `400 ${keepPx}px ${handFamily}`;
  const keepW = ctx.measureText(keepText).width;
  const scrapX = bx + claimPx * 0.5 - 12;
  const scrapH = keepPx * 1.55;
  /* Sehr niedrige Viewports: der Zettel bleibt auf dem Blatt (die Regel
     rutscht dort ohnehin unter die Falz — der Zettel folgt nicht nach). */
  const scrapY = Math.min(y + 18, H - 8 - scrapH);
  const scrapW = Math.min(keepW + 24, W - scrapX - 14);
  /* Clear the scrap instead of painting another paper rectangle. The
     overlay's brown shows through, while the shader's texture alpha keeps
     only the anti-aliased glyph pixels of this line. */
  ctx.clearRect(scrapX, scrapY, scrapW, scrapH);
  ctx.fillStyle = palette.ember;
  ctx.fillText(keepText, bx + claimPx * 0.5, scrapY + keepPx * 1.18);
  /* The mask covers the complete cleared scrap, including ascenders and
     descenders. It is not a visible rectangle in the shader. */
  const keep: [number, number, number, number] = [
    scrapX / W,
    scrapY / H,
    (scrapX + scrapW) / W,
    (scrapY + scrapH) / H,
  ];

  return { canvas: c, origin: [(bx + bw * 0.31) * dpr, y * dpr], keep };
}

const FADE_IN = 260;
/* HOLD = 0 (UX-Review): der Brandakt startet sofort nach dem Fade-in. Die
   Haltesekunde kostete Orientierungszeit, ohne eine Antwort zu geben — die
   Claims bleiben während des ganzen Brands lesbar (sie liegen am Feuer
   fernen oberen Blattrand und verbrennen zuletzt). */
const HOLD = 0;
const BURN = 3200;
const REST = 200;

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function createIntroBurn(canvas: HTMLCanvasElement, opts: BurnOptions): BurnHandle | null {
  const gl = canvas.getContext("webgl", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    powerPreference: "low-power",
  });
  if (!gl) return null;

  const vs = compile(gl, gl.VERTEX_SHADER, VERT);
  const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
  if (!vs || !fs) return null;
  const prog = gl.createProgram();
  if (!prog) return null;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(prog, "aPos");
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  const uRes = gl.getUniformLocation(prog, "uRes");
  const uOrigin = gl.getUniformLocation(prog, "uOrigin");
  const uProgress = gl.getUniformLocation(prog, "uProgress");
  const uTime = gl.getUniformLocation(prog, "uTime");
  const uKeep = gl.getUniformLocation(prog, "uKeep");
  const tex = gl.createTexture();
  if (!tex) return null;
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.uniform1i(gl.getUniformLocation(prog, "uTex"), 0);
  gl.clearColor(0, 0, 0, 0);

  let dpr = Math.min(2, window.devicePixelRatio || 1);
  let disposed = false;
  let finished = false;
  let raf = 0;
  let startAt = 0;

  const uploadSheet = () => {
    const sheet = drawSheet(canvas.width, canvas.height, dpr, opts.palette, opts.handFamily, opts.bodyFamily);
    gl.uniform2f(uRes, canvas.width, canvas.height);
    gl.uniform2f(uOrigin, sheet.origin[0] / canvas.width, 1 - sheet.origin[1] / canvas.height);
    /* Textmaske in GL-uv (y von unten): x0, y0, x1, y1 — derselbe Flip wie
       beim Origin, damit sie exakt auf der gezeichneten Zeile liegt,
       unabhängig von Canvas-Größe und DPR. */
    gl.uniform4f(
      uKeep,
      sheet.keep[0],
      1 - sheet.keep[3],
      sheet.keep[2],
      1 - sheet.keep[1],
    );
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet.canvas);
  };

  const resize = () => {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * dpr));
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * dpr));
    gl.viewport(0, 0, canvas.width, canvas.height);
    uploadSheet();
  };

  const frame = (now: number) => {
    if (disposed || finished) return;
    const t = now - startAt;
    canvas.style.opacity = String(Math.min(1, t / FADE_IN));
    const tBurn = t - FADE_IN - HOLD;
    const p = tBurn > 0 ? easeInOutCubic(Math.min(1, tBurn / BURN)) : 0;
    gl.uniform1f(uProgress, p);
    gl.uniform1f(uTime, t / 1000);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (tBurn > BURN + REST) {
      finish();
      return;
    }
    raf = requestAnimationFrame(frame);
  };

  const finish = () => {
    if (finished || disposed) return;
    finished = true;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    opts.onFinished();
  };

  /* A resize re-draws the sheet and re-uploads it; the running frame loop
     simply picks the new texture up on its next frame. */
  const onResize = () => {
    if (disposed || finished) return;
    resize();
  };

  return {
    /* Fonts load in while the blank sheet is already covering the page;
       ink goes on as soon as the families are ready (or after 700 ms). */
    start() {
      void (async () => {
        await Promise.race([
          Promise.all([
            document.fonts.load(`400 40px ${opts.handFamily}`),
            document.fonts.load(`600 24px ${opts.handFamily}`),
            document.fonts.load(`400 16px ${opts.bodyFamily}`),
          ]).catch(() => {}),
          new Promise((resolve) => setTimeout(resolve, 700)),
        ]);
        if (disposed || finished) return;
        resize();
        window.addEventListener("resize", onResize);
        startAt = performance.now();
        raf = requestAnimationFrame(frame);
      })();
    },
    skip: finish,
    dispose() {
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      window.removeEventListener("resize", onResize);
      /* No WEBGL_lose_context here: the context is cached on the canvas
         element, and a StrictMode remount of the effect must be able to use
         it again. Dropping the canvas drops the context with it. */
    },
  };
}
