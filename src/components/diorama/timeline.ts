/* The master clock: a 60-second AI-construction time-lapse that ends on the
   finished ecosystem and stays there (fully deterministic).

   Master timeline T (seconds):
     0…60   build — the scrubbable "development sequence"
     60     end — the finished AI ecosystem holds on screen; the time-lapse
            stops. Pressing play again restarts the build from day 0.
            (The former hold → rewind → loop tail was removed: once built,
            the world stays built.)
   The timeline slider maps to the BUILD range only (0…60).
   Nothing runs on its own: the experience starts paused — the viewer
   scrubs or presses play.

   Phase table (briefing: The Evolution of Artificial Intelligence). Each
   phase carries a plain-language name and a one-sentence `desc` — the UI
   shows both (phase card) so a visitor always knows WHAT they are looking
   at, not just that something is moving:
     P1  0– 4  SITE CONSTRUCTION       the floating site rises
     P2  4–12  INFRASTRUCTURE          foundations, power, cooling, fiber
     P3 12–22  DATA CENTER CONSTRUCTION  halls, towers, substation, network
     P4 22–32  COMPUTE DEPLOYMENT      racks rack-by-rack, robots, workers
     P5 32–40  THE NEURAL NETWORK      thousands of nodes connect above
     P6 40–46  DATA INGESTION          streams pour into the campus
     P7 46–52  AI TRAINING             activation waves, progress rising
     P8 52–56  EVALUATION              monitoring stations, safety checks
     P9 56–59  DEPLOYMENT              terminals on the edge light up
     P10 59–60 THE FINISHED ECOSYSTEM  peak state */

export const BUILD_SECONDS = 60;

/* 180 simulated development days across the 60-second build. */
export const TOTAL_DAYS = 180;

export interface Phase {
  id: number;
  name: string;
  /* One plain-language sentence: what a visitor is looking at right now. */
  desc: string;
  start: number;
  end: number;
}

export const PHASES: Phase[] = [
  {
    id: 1, name: "Site Construction", start: 0, end: 4,
    desc: "The floating site rises from the dark — foundations first, nothing built yet.",
  },
  {
    id: 2, name: "Infrastructure", start: 4, end: 12,
    desc: "Power, cooling and fiber reach the site before any computer does.",
  },
  {
    id: 3, name: "Data Center Construction", start: 12, end: 22,
    desc: "Server halls, towers and the substation are erected — the shell of the AI's home.",
  },
  {
    id: 4, name: "Compute Deployment", start: 22, end: 32,
    desc: "GPU racks land row by row — AGVs and the crew install the machines.",
  },
  {
    id: 5, name: "The Neural Network", start: 32, end: 40,
    desc: "Thousands of nodes connect above the halls: the AI's brain takes shape.",
  },
  {
    id: 6, name: "Data Ingestion", start: 40, end: 46,
    desc: "Streams of data pour into the campus and fill the young network.",
  },
  {
    id: 7, name: "AI Training", start: 46, end: 52,
    desc: "Training sweeps through the layers — the model learns, pass by pass.",
  },
  {
    id: 8, name: "Evaluation", start: 52, end: 56,
    desc: "Monitoring stations check the model: benchmarks, safety, reliability.",
  },
  {
    id: 9, name: "Deployment", start: 56, end: 59,
    desc: "Terminals at the platform edge light up — the finished AI goes to work.",
  },
  {
    id: 10, name: "Finished AI Ecosystem", start: 59, end: 60,
    desc: "The end state: a working AI on campus — and Q-LAB beside it, exploring a second kind of computing.",
  },
];

export function phaseAt(t: number): Phase {
  const tt = Math.max(0, Math.min(BUILD_SECONDS, t));
  for (let i = PHASES.length - 1; i >= 0; i -= 1) {
    if (tt >= PHASES[i].start) return PHASES[i];
  }
  return PHASES[0];
}

export function dayAt(t: number): number {
  /* Ceil so the first day starts as soon as the build moves; t=0 stays 0
     and t=60 clamps to 180. */
  if (t <= 0) return 0;
  return Math.min(TOTAL_DAYS, Math.ceil((t / BUILD_SECONDS) * TOTAL_DAYS));
}

/* Map the master clock to build time. The build is the whole timeline:
   there is no hold/rewind tail — t is the identity, clamped to the build
   range (t >= 60 stays at the finished state). */
export function masterToBuild(T: number): { t: number; mode: "build" } {
  return { t: Math.max(0, Math.min(BUILD_SECONDS, T)), mode: "build" };
}

/* Rapid day/night cycles: exactly 4 cycles across the build (15 s each).
   From t=58 the cycle blends smoothly into a settled permanent night —
   the finale and the hold show the fully glowing night campus. The blend
   is a pure function of t, so scrubbing across 58 plays it both ways. */
export function sunCycle(t: number): {
  dayT: number;
  day: number;
  night: number;
} {
  const cycles = 4;
  const rawDayT = ((Math.max(0, t) / BUILD_SECONDS) * cycles) % 1;
  const settle = Math.max(0, Math.min(1, (t - 58) / 2));
  /* 0.66 sits just past midnight on the cycle → deep, glowing night. */
  const dayT = rawDayT * (1 - settle) + 0.66 * settle;
  const elev = Math.sin(dayT * Math.PI * 2); /* + daylight, − night */
  return {
    dayT,
    day: Math.max(0, elev),
    night: Math.max(0, -elev),
  };
}
