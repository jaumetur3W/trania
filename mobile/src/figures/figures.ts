// Misma lógica que web/src/figures/figures.ts (mantener las dos iguales).
/**
 * Muñecos de ejercicio (estilo Hevy): un esqueleto de palos que se anima entre dos posturas (inicio → final).
 * Todo se calcula por código —sin imágenes ni servicios externos—: cada movimiento es una plantilla con dos poses
 * definidas por ángulos y, opcionalmente, el material (barra, mancuerna, banco, polea…).
 * Vista lateral con la figura mirando a la derecha; los movimientos laterales (elevaciones, aperturas) usan vista frontal.
 */

export type Pt = [number, number];
export type Shape = { t: "p"; pts: Pt[]; cls: string } | { t: "c"; c: Pt; r: number; cls: string };

export const VIEW = { w: 200, h: 150 };
const FLOOR = 124;
const D = Math.PI / 180;
/** Ángulos en grados de pantalla: 0 = derecha, 90 = abajo, 180 = izquierda, -90 = arriba. */
const dir = (a: number): Pt => [Math.cos(a * D), Math.sin(a * D)];
const go = (p: Pt, a: number, l: number): Pt => { const d = dir(a); return [p[0] + d[0] * l, p[1] + d[1] * l]; };
const mix = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

const TORSO = 36, THIGH = 31, SHIN = 30, UA = 21, FA = 20, NECK = 13;

export interface Pose {
  hip: Pt; torso: number; thigh: number; shin: number; arm: number; fore: number;
  /** Pierna y brazo lejanos si difieren de los cercanos. */
  thigh2?: number; shin2?: number; arm2?: number; fore2?: number;
  foot?: number; head?: number;
  /** Apoya la figura en el suelo (ajusta la altura de la cadera). */
  ground?: boolean;
}
interface J { hip: Pt; sh: Pt; el: Pt; wr: Pt; el2: Pt; wr2: Pt; kn: Pt; an: Pt; toe: Pt; kn2: Pt; an2: Pt; toe2: Pt; head: Pt }

function joints(p: Pose, dy = 0): J {
  const hip: Pt = [p.hip[0], p.hip[1] + dy];
  const sh = go(hip, p.torso, TORSO);
  const el = go(sh, p.arm, UA), wr = go(el, p.fore, FA);
  const arm2 = p.arm2 ?? p.arm, fore2 = p.fore2 ?? p.fore;
  const off: Pt = p.arm2 === undefined && p.fore2 === undefined ? [-4, 0] : [0, 0];
  const el2: Pt = go(sh, arm2, UA), wr2: Pt = go(el2, fore2, FA);
  const kn = go(hip, p.thigh, THIGH), an = go(kn, p.shin, SHIN), toe = go(an, p.foot ?? 0, 8);
  const t2 = p.thigh2 ?? p.thigh, s2 = p.shin2 ?? p.shin;
  const offL: Pt = p.thigh2 === undefined && p.shin2 === undefined ? [-4, 0] : [0, 0];
  const kn2 = go(hip, t2, THIGH), an2 = go(kn2, s2, SHIN), toe2 = go(an2, p.foot ?? 0, 8);
  const sh2 = (q: Pt, o: Pt): Pt => [q[0] + o[0], q[1] + o[1]];
  return {
    hip, sh, el, wr, el2: sh2(el2, off), wr2: sh2(wr2, off), kn, an, toe,
    kn2: sh2(kn2, offL), an2: sh2(an2, offL), toe2: sh2(toe2, offL), head: go(sh, p.head ?? p.torso, NECK),
  };
}
function solve(p: Pose): J {
  const j = joints(p);
  if (!p.ground) return j;
  const low = Math.max(j.an[1], j.toe[1], j.an2[1], j.toe2[1]);
  return joints(p, FLOOR - 1 - low);
}

type Muscle = string;
function highlight(j: J, m: Muscle): Shape {
  const seg = (a: Pt, b: Pt, t0: number, t1: number, cls = "accent"): Shape => ({ t: "p", pts: [mix(a, b, t0), mix(a, b, t1)], cls });
  switch (m) {
    case "chest": return seg(j.hip, j.sh, 0.55, 0.92, "accent torso");
    case "abs": return seg(j.hip, j.sh, 0.08, 0.55, "accent torso");
    case "lats": case "upper_back": case "back": return seg(j.hip, j.sh, 0.4, 0.92, "accent torso");
    case "shoulders": case "rear_delts": return seg(j.sh, j.sh, 0, 0, "accent dot");
    case "biceps": case "triceps": return seg(j.sh, j.el, 0.12, 0.88);
    case "quads": case "hamstrings": return seg(j.hip, j.kn, 0.1, 0.92);
    case "glutes": return seg(j.hip, j.hip, 0, 0, "accent dot");
    case "calves": return seg(j.kn, j.an, 0.15, 0.9);
    default: return seg(j.hip, j.hip, 0, 0, "accent dot");
  }
}

// ---------- material ----------
const bar = (p: Pt): Shape[] => [{ t: "c", c: p, r: 9, cls: "ring" }, { t: "c", c: p, r: 2.5, cls: "pfill" }];
const db = (p: Pt): Shape[] => [{ t: "c", c: p, r: 5.5, cls: "pfill" }];
const line = (pts: Pt[], cls = "gear"): Shape => ({ t: "p", pts, cls });
const cable = (anchor: Pt, to: Pt): Shape[] => [line([anchor, to], "cable"), { t: "c", c: anchor, r: 3.5, cls: "ring thin" }];
const bench = (x1: number, x2: number, y: number, legs = true): Shape[] => [line([[x1, y], [x2, y]]), legs ? line([[x1 + 6, y + 3], [x1 + 6, FLOOR], [x2 - 6, FLOOR], [x2 - 6, y + 3]], "gear thin") : line([[0, 0], [0, 0]], "gear thin")];
const hands = (j: J, kind: "bar" | "db"): Shape[] => (kind === "bar" ? bar(j.wr) : db(j.wr));

type Props = (j: J, f: 0 | 1) => Shape[];
interface Side { a: Pose; b: Pose; props?: Props; zoom?: number; floor?: boolean }
interface FrontPose { ua: number; fa: number; ground?: boolean }
interface Front { front: true; a: FrontPose; b: FrontPose; props?: (w: [Pt, Pt], f: 0 | 1) => Shape[] }
export type Arch = Side | Front;
const isFront = (a: Arch): a is Front => (a as Front).front === true;

const H = (x: number, y: number): Pt => [x, y];
const stand = (o: Partial<Pose> = {}): Pose => ({ hip: H(100, 60), torso: -90, thigh: 90, shin: 90, arm: 90, fore: 90, ground: true, ...o });

// ---------- plantillas por movimiento ----------
const A: Record<string, Side> = {
  benchPress: {
    a: { hip: H(104, 99), torso: 180, thigh: 0, shin: 78, arm: 15, fore: -90 },
    b: { hip: H(104, 99), torso: 180, thigh: 0, shin: 78, arm: -90, fore: -90 },
    props: (j) => [...bench(40, 150, 104), ...hands(j, "bar")],
  },
  inclinePress: {
    a: { hip: H(106, 100), torso: -140, thigh: 0, shin: 78, arm: 25, fore: -90 },
    b: { hip: H(106, 100), torso: -140, thigh: 0, shin: 78, arm: -78, fore: -78 },
    props: (j) => [line([[110, 108], [66, 68]]), line([[110, 108], [136, 108]]), line([[124, 111], [124, FLOOR]], "gear thin"), ...hands(j, "db")],
  },
  chestPressMachine: {
    a: stand({ hip: H(96, 92), torso: -92, thigh: 0, shin: 90, arm: 25, fore: 0, ground: false }),
    b: stand({ hip: H(96, 92), torso: -92, thigh: 0, shin: 90, arm: 0, fore: 0, ground: false }),
    props: (j) => [line([[84, 98], [84, 52]]), line([[84, 100], [118, 100]]), ...db(j.wr)],
  },
  pushUp: {
    a: { hip: H(104, 101), torso: 193, thigh: 10, shin: 10, arm: 60, fore: 120, foot: 70 },
    b: { hip: H(104, 88), torso: 192, thigh: 10, shin: 10, arm: 90, fore: 90, foot: 70 },
    props: () => [],
  },
  dip: {
    zoom: 0.8, floor: false,
    a: { hip: H(104, 82), torso: -72, thigh: 95, shin: 160, arm: 90, fore: 90 },
    b: { hip: H(104, 112), torso: -66, thigh: 95, shin: 160, arm: 125, fore: 80 },
    props: (j) => [line([[j.wr[0] - 34, j.wr[1] + 1], [j.wr[0] + 30, j.wr[1] + 1]], "gear"), ...db(j.wr)],
  },
  pulldown: {
    a: stand({ hip: H(96, 92), torso: -96, thigh: 0, shin: 90, arm: -80, fore: -82, ground: false }),
    b: stand({ hip: H(96, 92), torso: -102, thigh: 0, shin: 90, arm: 110, fore: -60, ground: false }),
    props: (j) => [line([[80, 100], [116, 100]]), line([[112, 6], [74, 6]]), ...cable(H(96, 6), j.wr)],
  },
  pullUp: {
    zoom: 0.8, floor: false,
    a: { hip: H(100, 100), torso: -90, thigh: 90, shin: 150, arm: -80, fore: -80, head: -84 },
    b: { hip: H(100, 62), torso: -90, thigh: 90, shin: 150, arm: 105, fore: -70, head: -84 },
    props: (j) => [line([[70, j.wr[1]], [130, j.wr[1]]], "gear")],
  },
  straightArm: {
    zoom: 0.82,
    a: stand({ torso: -80, arm: -50, fore: -50 }),
    b: stand({ torso: -80, arm: 75, fore: 75 }),
    props: (j) => cable(H(140, 6), j.wr),
  },
  seatedRow: {
    a: stand({ hip: H(88, 94), torso: -88, thigh: 0, shin: 60, arm: 5, fore: 0, ground: false }),
    b: stand({ hip: H(88, 94), torso: -95, thigh: 0, shin: 60, arm: 150, fore: 5, ground: false }),
    props: (j) => [line([[70, 100], [100, 100]]), ...cable(H(176, 96), j.wr)],
  },
  facePull: {
    a: stand({ torso: -92, arm: 8, fore: 0 }),
    b: stand({ torso: -92, arm: 190, fore: -10 }),
    props: (j) => cable(H(176, 36), j.wr),
  },
  ohPress: {
    zoom: 0.78,
    a: stand({ arm: 75, fore: -80 }),
    b: stand({ arm: -84, fore: -84 }),
    props: (j) => hands(j, "bar"),
  },
  ohPressSeat: {
    zoom: 0.8,
    a: stand({ hip: H(98, 92), thigh: 0, shin: 90, arm: 75, fore: -80, ground: false }),
    b: stand({ hip: H(98, 92), thigh: 0, shin: 90, arm: -84, fore: -84, ground: false }),
    props: (j) => [line([[84, 98], [84, 46]]), line([[82, 99], [120, 99]]), ...hands(j, "db")],
  },
  curl: {
    a: stand({ arm: 92, fore: 90 }),
    b: stand({ arm: 92, fore: -70 }),
    props: (j) => hands(j, "db"),
  },
  curlCable: {
    a: stand({ arm: 92, fore: 90 }),
    b: stand({ arm: 92, fore: -70 }),
    props: (j) => cable(H(150, 122), j.wr),
  },
  pushdown: {
    a: stand({ torso: -86, arm: 92, fore: -25 }),
    b: stand({ torso: -86, arm: 92, fore: 80 }),
    props: (j) => cable(H(120, 8), j.wr),
  },
  ohExtension: {
    zoom: 0.8,
    a: stand({ torso: -92, arm: -78, fore: 150 }),
    b: stand({ torso: -92, arm: -78, fore: -85 }),
    props: (j) => cable(H(60, 122), j.wr),
  },
  skull: {
    a: { hip: H(104, 99), torso: 180, thigh: 0, shin: 78, arm: -90, fore: 200 },
    b: { hip: H(104, 99), torso: 180, thigh: 0, shin: 78, arm: -90, fore: -90 },
    props: (j) => [...bench(40, 150, 104), ...hands(j, "bar")],
  },
  benchDip: {
    a: { hip: H(106, 87), torso: -100, thigh: 20, shin: 20, arm: 90, fore: 90, foot: 0 },
    b: { hip: H(119, 98), torso: -100, thigh: 20, shin: 20, arm: 150, fore: 75, foot: 0 },
    props: () => [...bench(56, 104, 92)],
  },
  squat: {
    a: stand({ arm: 110, fore: -85 }),
    b: stand({ torso: -60, thigh: 12, shin: 108, arm: 110, fore: -85 }),
    props: (j) => bar([j.sh[0] - 5, j.sh[1] - 2]),
  },
  goblet: {
    a: stand({ arm: 70, fore: -70 }),
    b: stand({ torso: -68, thigh: 12, shin: 108, arm: 80, fore: -60 }),
    props: (j) => db(j.wr),
  },
  bodySquat: {
    a: stand({ arm: 0, fore: 0 }),
    b: stand({ torso: -62, thigh: 12, shin: 108, arm: 0, fore: 0 }),
    props: () => [],
  },
  legPress: {
    a: { hip: H(80, 100), torso: -135, thigh: -45, shin: -45, arm: 40, fore: 20 },
    b: { hip: H(80, 100), torso: -135, thigh: -100, shin: 14, arm: 40, fore: 20 },
    props: (j) => [line([[88, 108], [48, 68]]), line([[88, 108], [106, 108]]), line([[j.an[0] - 11, j.an[1] - 11], [j.an[0] + 11, j.an[1] + 11]], "gear")],
  },
  legExtension: {
    a: stand({ hip: H(88, 92), torso: -100, thigh: 0, shin: 90, arm: 80, fore: 20, ground: false }),
    b: stand({ hip: H(88, 92), torso: -100, thigh: 0, shin: -5, arm: 80, fore: 20, ground: false }),
    props: (j) => [line([[72, 99], [112, 99]]), line([[78, 99], [70, 52]]), line([[j.an[0] - 6, j.an[1] + 3], [j.an[0] + 4, j.an[1] + 3]], "gear")],
  },
  lunge: {
    a: stand({ hip: H(100, 60), arm: 90, fore: 90, thigh: 60, shin: 100, thigh2: 120, shin2: 85 }),
    b: stand({ hip: H(100, 60), torso: -85, arm: 90, fore: 90, thigh: 5, shin: 95, thigh2: 150, shin2: 95 }),
    props: (j) => hands(j, "db"),
  },
  hinge: {
    a: stand({ arm: 90, fore: 90 }),
    b: stand({ hip: H(88, 60), torso: -25, thigh: 70, shin: 100, arm: 95, fore: 85 }),
    props: (j) => hands(j, "bar"),
  },
  deadlift: {
    a: stand({ hip: H(86, 60), torso: -32, thigh: 55, shin: 100, arm: 95, fore: 85 }),
    b: stand({ arm: 90, fore: 90 }),
    props: (j) => hands(j, "bar"),
  },
  seatedLegCurl: {
    a: stand({ hip: H(88, 92), torso: -100, thigh: 0, shin: -5, arm: 80, fore: 20, ground: false }),
    b: stand({ hip: H(88, 92), torso: -100, thigh: 0, shin: 115, arm: 80, fore: 20, ground: false }),
    props: (j) => [line([[72, 99], [112, 99]]), line([[78, 99], [70, 52]]), line([[j.an[0] - 4, j.an[1] - 8], [j.an[0] + 4, j.an[1] - 8]], "gear")],
  },
  lyingLegCurl: {
    a: { hip: H(104, 99), torso: 180, thigh: 0, shin: -3, arm: 175, fore: 175 },
    b: { hip: H(104, 99), torso: 180, thigh: 0, shin: -112, arm: 175, fore: 175 },
    props: () => bench(40, 160, 106, true),
  },
  hipThrust: {
    a: { hip: H(106, 114), torso: -150, thigh: -35, shin: 80, arm: 20, fore: 20 },
    b: { hip: H(106, 94), torso: 180, thigh: 0, shin: 90, arm: 20, fore: 20 },
    props: (j) => [...bench(38, 74, 104), ...bar(H(j.hip[0], j.hip[1] - 4))],
  },
  bridge: {
    a: { hip: H(100, 118), torso: 180, thigh: -55, shin: 85, arm: 20, fore: 20 },
    b: { hip: H(98, 98), torso: 148, thigh: -8, shin: 90, arm: 20, fore: 20 },
    props: () => [],
  },
  kickback: {
    a: stand({ hip: H(96, 60), torso: -62, thigh: 92, shin: 92, thigh2: 90, shin2: 90, arm: 0, fore: 0 }),
    b: stand({ hip: H(96, 60), torso: -62, thigh: 138, shin: 130, thigh2: 90, shin2: 90, arm: 0, fore: 0 }),
    props: (j) => [...cable(H(150, 122), j.an), line([[j.wr[0], j.wr[1] - 3], [j.wr[0] + 10, j.wr[1] + 20]], "gear thin")],
  },
  calf: {
    a: stand({ arm: 92, fore: 90, foot: 0 }),
    b: stand({ arm: 92, fore: 90, foot: 68 }),
    props: () => [],
  },
  calfSeated: {
    a: stand({ thigh: 0, shin: 90, arm: 60, fore: 20, foot: 0 }),
    b: stand({ thigh: 0, shin: 90, arm: 60, fore: 20, foot: 55 }),
    props: (j) => [line([[j.kn[0] - 7, j.kn[1] - 4], [j.kn[0] + 7, j.kn[1] - 4]], "gear"), line([[j.hip[0] - 10, j.hip[1] + 7], [j.hip[0] + 8, j.hip[1] + 7]])],
  },
  plank: {
    a: { hip: H(106, 107), torso: 193, thigh: 13, shin: 13, arm: 90, fore: 0, foot: 70 },
    b: { hip: H(106, 104), torso: 191, thigh: 11, shin: 11, arm: 90, fore: 0, foot: 70 },
    props: () => [],
  },
  deadBug: {
    a: { hip: H(106, 117), torso: 180, thigh: -90, shin: 0, thigh2: -90, shin2: 0, arm: -90, fore: -90, arm2: -90, fore2: -90 },
    b: { hip: H(106, 117), torso: 180, thigh: -90, shin: 0, thigh2: -8, shin2: -8, arm: 168, fore: 168, arm2: -90, fore2: -90 },
    props: () => [],
  },
  cableCrunch: {
    floor: true,
    a: { hip: H(110, 89), torso: -100, thigh: 90, shin: 180, arm: -20, fore: -160 },
    b: { hip: H(110, 89), torso: -35, thigh: 90, shin: 180, arm: 45, fore: -95 },
    props: (j) => cable(H(146, 8), j.wr),
  },
  hangRaise: {
    zoom: 0.8, floor: false,
    a: { hip: H(100, 92), torso: -90, thigh: 90, shin: 90, arm: -80, fore: -80, head: -84 },
    b: { hip: H(100, 92), torso: -90, thigh: -15, shin: 85, arm: -80, fore: -80, head: -84 },
    props: (j) => [line([[70, j.wr[1]], [130, j.wr[1]]], "gear")],
  },
};
// plantillas de vista frontal
const F: Record<string, Front> = {
  lateral: { front: true, a: { ua: 100, fa: 100 }, b: { ua: 182, fa: 172 }, props: (w) => [...db(w[0]), ...db(w[1])] },
  fly: { front: true, a: { ua: 175, fa: 172 }, b: { ua: 28, fa: -8 }, props: (w) => [...db(w[0]), ...db(w[1])] },
  flyCable: { front: true, a: { ua: 175, fa: 172 }, b: { ua: 28, fa: -8 }, props: (w) => [line([[28, 10], w[0]], "cable"), line([[172, 10], w[1]], "cable"), ...db(w[0]), ...db(w[1])] },
  rearFly: { front: true, a: { ua: 28, fa: -8 }, b: { ua: 175, fa: 172 }, props: (w) => [...db(w[0]), ...db(w[1])] },
};

// Remo con el torso inclinado hacia delante (cadera atrás)
A.bentRow = {
  a: stand({ hip: H(92, 60), torso: -22, thigh: 75, shin: 98, arm: 95, fore: 90, head: -38 }),
  b: stand({ hip: H(92, 60), torso: -22, thigh: 75, shin: 98, arm: 150, fore: 20, head: -38 }),
  props: (j) => hands(j, "bar"),
};
A.oneArmRow = {
  a: stand({ hip: H(96, 60), torso: -25, thigh: 70, shin: 100, arm: 95, fore: 90, arm2: 40, fore2: 40, head: -40 }),
  b: stand({ hip: H(96, 60), torso: -25, thigh: 70, shin: 100, arm: 150, fore: 20, arm2: 40, fore2: 40, head: -40 }),
  props: (j) => [...bench(52, 120, 100), ...db(j.wr)],
};

/** Slug del catálogo → plantilla. */
const BY_SLUG: Record<string, string> = {
  "barbell-bench-press": "benchPress", "dumbbell-incline-press": "inclinePress", "machine-chest-press": "chestPressMachine", "push-up": "pushUp",
  "cable-fly": "flyCable", "pec-deck": "fly", "parallel-bar-dip": "dip",
  "lat-pulldown": "pulldown", "assisted-pull-up": "pullUp", "pull-up": "pullUp", "straight-arm-pulldown": "straightArm",
  "seated-cable-row": "seatedRow", "chest-supported-row": "seatedRow", "barbell-row": "bentRow", "one-arm-dumbbell-row": "oneArmRow",
  "face-pull": "facePull", "reverse-pec-deck": "rearFly",
  "barbell-overhead-press": "ohPress", "dumbbell-shoulder-press": "ohPressSeat", "machine-shoulder-press": "ohPressSeat",
  "dumbbell-lateral-raise": "lateral", "cable-lateral-raise": "lateral",
  "dumbbell-curl": "curl", "barbell-curl": "curl", "hammer-curl": "curl", "cable-curl": "curlCable",
  "triceps-pushdown": "pushdown", "overhead-cable-extension": "ohExtension", "ez-skull-crusher": "skull", "bench-dip": "benchDip",
  "barbell-back-squat": "squat", "goblet-squat": "goblet", "leg-press": "legPress", "hack-squat": "squat", "bodyweight-squat": "bodySquat",
  "leg-extension": "legExtension", "walking-lunge": "lunge", "bulgarian-split-squat": "lunge",
  "barbell-romanian-deadlift": "hinge", "dumbbell-romanian-deadlift": "hinge", "conventional-deadlift": "deadlift",
  "seated-leg-curl": "seatedLegCurl", "lying-leg-curl": "lyingLegCurl",
  "barbell-hip-thrust": "hipThrust", "glute-bridge": "bridge", "cable-glute-kickback": "kickback",
  "standing-calf-raise": "calf", "seated-calf-raise": "calfSeated", "bodyweight-calf-raise": "calf",
  plank: "plank", "cable-crunch": "cableCrunch", "hanging-knee-raise": "hangRaise", "dead-bug": "deadBug",
};
/** Patrón de movimiento → plantilla (para ejercicios propios del gimnasio o nuevos del catálogo). */
const BY_PATTERN: Record<string, string> = {
  horizontal_push: "pushUp", vertical_push: "ohPress", horizontal_pull: "bentRow", vertical_pull: "pullUp", elbow_flexion: "curl", elbow_extension: "pushdown",
  squat: "squat", hinge: "hinge", lunge: "lunge", hip_extension: "bridge", plantar_flexion: "calf", fly: "fly", shoulder_abduction: "lateral",
  shoulder_horizontal_abduction: "rearFly", shoulder_extension: "straightArm", knee_extension: "legExtension", knee_flexion: "seatedLegCurl",
  trunk_stability: "plank", trunk_flexion: "cableCrunch",
};

export function archetypeKey(slug?: string | null, pattern?: string | null): string | null {
  return (slug && BY_SLUG[slug]) || (pattern && BY_PATTERN[pattern]) || null;
}
const ALL: Record<string, Arch> = { ...A, ...F };
export const ARCHETYPES = Object.keys(ALL);

// ---------- dibujo de una pose ----------
function sideShapes(s: Side, f: 0 | 1, muscle: string): Shape[] {
  const p = f === 0 ? s.a : s.b;
  const j = solve(p);
  const out: Shape[] = [];
  if (s.floor !== false) out.push(line([[16, FLOOR], [184, FLOOR]], "floor"));
  out.push({ t: "p", pts: [j.hip, j.kn2, j.an2, j.toe2], cls: "far" });
  out.push({ t: "p", pts: [j.sh, j.el2, j.wr2], cls: "far" });
  out.push({ t: "p", pts: [j.hip, j.sh], cls: "body torso" });
  out.push({ t: "p", pts: [j.hip, j.kn, j.an, j.toe], cls: "body" });
  out.push({ t: "p", pts: [j.sh, j.el, j.wr], cls: "body" });
  out.push({ t: "c", c: j.head, r: 7.5, cls: "head" });
  out.push(highlight(j, muscle));
  if (s.props) out.push(...s.props(j, f));
  return zoom(out, s.zoom ?? 1);
}
function frontShapes(fr: Front, f: 0 | 1, muscle: string): Shape[] {
  const p = f === 0 ? fr.a : fr.b;
  const L: Pt = [86, 52], R: Pt = [114, 52];
  const elL = go(L, p.ua, UA), wrL = go(elL, p.fa, FA);
  const elR = go(R, 180 - p.ua, UA), wrR = go(elR, 180 - p.fa, FA);
  const hip: Pt = [100, 88];
  const out: Shape[] = [line([[16, FLOOR], [184, FLOOR]], "floor")];
  out.push({ t: "p", pts: [hip, [90, FLOOR - 1]], cls: "body" }, { t: "p", pts: [hip, [110, FLOOR - 1]], cls: "body" });
  out.push({ t: "p", pts: [[100, 88], [100, 56]], cls: "body torso" });
  out.push({ t: "p", pts: [L, elL, wrL], cls: "body" }, { t: "p", pts: [R, elR, wrR], cls: "body" });
  out.push({ t: "c", c: [100, 40], r: 7.5, cls: "head" });
  out.push(muscle === "shoulders" || muscle === "rear_delts"
    ? { t: "p", pts: [L, R], cls: "accent dot wide" }
    : muscle === "chest" ? { t: "p", pts: [[100, 66], [100, 58]], cls: "accent torso" } : { t: "p", pts: [[100, 66], [100, 66]], cls: "accent dot" });
  if (fr.props) out.push(...fr.props([wrL, wrR], f));
  return out;
}
function zoom(shapes: Shape[], z: number): Shape[] {
  if (z === 1) return shapes;
  const m = (q: Pt): Pt => [100 + (q[0] - 100) * z, 76 + (q[1] - 76) * z];
  return shapes.map((s) => (s.t === "p" ? { ...s, pts: s.pts.map(m) } : { ...s, c: m(s.c), r: s.r * z }));
}

/** Las dos poses (inicio y final) de un ejercicio, con las mismas formas en el mismo orden para poder animarlas. */
export function figureFrames(key: string, muscle = ""): [Shape[], Shape[]] | null {
  const a = ALL[key];
  if (!a) return null;
  return isFront(a) ? [frontShapes(a, 0, muscle), frontShapes(a, 1, muscle)] : [sideShapes(a, 0, muscle), sideShapes(a, 1, muscle)];
}
export const pathOf = (pts: Pt[]): string => pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" ");
