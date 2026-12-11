import {
  BoxGeometry,
  BufferAttribute,
  type BufferGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DodecahedronGeometry,
  Group,
  HemisphereLight,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  Quaternion,
  Scene,
  SphereGeometry,
  type Texture,
  TorusGeometry,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  BLOCK,
  type BlockKind,
  CURB,
  type Hunt,
  type HuntEvent,
  ISLAND_R,
  type Place,
  REVEAL_EACH,
  REVEAL_LEAD,
  SHAPES,
  type Shape,
  type Thing,
  heightOf,
  huntOver,
  missed,
  placeFor,
} from "@frenzy/shared";
import { SEAT_COLORS, createRenderer, createSparks, disposeScene, glowTexture, paint } from "../art";
import type { GameScene } from "../kit";

/** How each stage looks: its sky from top to bottom, the street, the island's side, the sea, how bright it is, and whether its windows and lamps are lit. */
const LOOKS = [
  { sky: ["#6cc4ff", "#fdf1d8"], street: "#6f7480", side: "#8a6a45", sea: "#4aa8d8", light: 3, glow: 2.2, night: false },
  { sky: ["#58b8ff", "#e8f8ff"], street: "#6a6f7c", side: "#6c7380", sea: "#4a9ad8", light: 3, glow: 2.2, night: false },
  { sky: ["#8fa8dc", "#ffe9d0"], street: "#5f6470", side: "#555b66", sea: "#5a86c0", light: 2.9, glow: 2.1, night: false },
  { sky: ["#ff9a6a", "#ffe6b8"], street: "#7a7468", side: "#6a5a48", sea: "#3f8fb8", light: 2.8, glow: 2, night: false },
  { sky: ["#0c0a2a", "#5a2a6a"], street: "#3a3850", side: "#22203a", sea: "#1c1848", light: 1.3, glow: 1.5, night: true },
] as const;

/** The ground of each kind of block. */
const FLOORS: Record<BlockKind, string> = {
  towers: "#c9ccd3",
  shops: "#d9c7a8",
  park: "#7cc86a",
  cafe: "#e3d2b0",
  market: "#c9b79a",
  kampung: "#b9a27a",
  parking: "#8e929b",
  landmark: "#dcd6c8",
  dock: "#a59f95",
  basin: "#3f9be0",
};

const skyTexture = (top: string, bottom: string) =>
  paint(8, 256, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, top);
    g.addColorStop(1, bottom);
    c.fillStyle = g;
    c.fillRect(0, 0, 8, 256);
  });

/** Solids waiting to be joined into one mesh: those the light falls on, and those that shine by themselves. */
interface Bag {
  lit: BufferGeometry[];
  glow: BufferGeometry[];
}
const newBag = (): Bag => ({ lit: [], glow: [] });
const tint = new Color();
const blend = (a: string, b: string, share: number) => `#${new Color(a).lerp(new Color(b), share).getHexString()}`;

const box = (w: number, h: number, d: number) => new BoxGeometry(w, h, d);
const rod = (top: number, foot: number, h: number, sides = 8) => new CylinderGeometry(top, foot, h, sides);
const cone = (r: number, h: number, sides = 8) => new ConeGeometry(r, h, sides);
const orb = (r: number) => new SphereGeometry(r, 8, 6);

/** Builds one thing out of simple solids, facing +Z, standing on the ground. `color` is the paint it wears. */
function shapeParts(shape: Shape, color: string, floors: number, night: boolean): Bag {
  const bag = newBag();
  const add = (solid: BufferGeometry, paint: string, x = 0, y = 0, z = 0, glow = false) => {
    const flat = solid.index ? solid.toNonIndexed() : solid;
    flat.translate(x, y, z);
    const shades = new Float32Array(flat.attributes.position.count * 3);
    tint.set(paint);
    for (let i = 0; i < shades.length; i += 3) shades.set([tint.r, tint.g, tint.b], i);
    flat.setAttribute("color", new BufferAttribute(shades, 3));
    (glow ? bag.glow : bag.lit).push(flat);
  };
  const [wood, dark, white, leaf, glass, stone, skin] = ["#7a5230", "#2a2430", "#fff6e6", "#2f9e5a", "#35506f", "#b9b4ac", "#e8b890"];
  const wheels = (across: number, front: number, r: number) => {
    for (const x of [-across, across]) for (const z of [-front, front]) add(rod(r, r, 0.14, 10).rotateZ(Math.PI / 2), dark, x, r, z);
  };

  if (shape === "tower" || shape === "office") {
    const [w, d] = shape === "tower" ? [3, 3] : [4, 2.4];
    const high = SHAPES[shape].tall * floors;
    add(box(w, high, d), blend(color, "#eef2f8", 0.4), 0, high / 2);
    // A band of windows round every floor; at night some floors are lit.
    for (let floor = 0; floor < floors; floor++) {
      const on = night && (floor * 7 + floors) % 3 !== 0;
      add(box(w + 0.06, 0.3, d + 0.06), on ? "#ffe9a0" : glass, 0, floor * SHAPES[shape].tall + 0.4, 0, on);
    }
    add(box(w + 0.2, 0.16, d + 0.2), dark, 0, high + 0.08);
    add(box(1.1, 0.5, 0.3), color, 0, 0.3, d / 2 + 0.12);
  } else if (shape === "shop") {
    add(box(3.2, 1.9, 2.4), white, 0, 0.95);
    add(cone(2.3, 0.75, 4).rotateY(Math.PI / 4).scale(1, 1, 0.78), color, 0, 2.27);
    for (const x of [-1, 0, 1]) add(box(0.6, 1, 0.1), x ? glass : wood, x, 0.55, 1.22);
    add(box(3.3, 0.16, 0.5), color, 0, 1.3, 1.4);
  } else if (shape === "house") {
    add(box(2, 1.3, 1.8), white, 0, 0.65);
    add(cone(1.7, 0.95, 4).rotateY(Math.PI / 4), color, 0, 1.78);
    add(box(0.45, 0.8, 0.1), wood, 0.35, 0.4, 0.92);
    add(box(0.45, 0.4, 0.1), night ? "#ffe9a0" : "#8fd3ff", -0.5, 0.8, 0.92, night);
  } else if (shape === "warehouse") {
    add(box(4, 1.6, 3), blend(color, "#c9ccd3", 0.5), 0, 0.8);
    add(cone(2.9, 0.8, 4).rotateY(Math.PI / 4).scale(1, 1, 0.75), stone, 0, 2);
    add(box(1.6, 1.2, 0.1), dark, 0, 0.6, 1.52);
    add(box(4.1, 0.2, 0.2), color, 0, 1.5, 1.5);
  } else if (shape === "monument") {
    add(box(2.6, 0.35, 2.6), stone, 0, 0.18);
    add(box(2.7, 0.12, 2.7), color, 0, 0.4);
    add(rod(1.3, 0.75, 0.9, 12), white, 0, 0.9);
    add(rod(0.2, 0.5, 6.6, 4), white, 0, 4.6);
    add(rod(0.42, 0.42, 0.14, 8), stone, 0, 7.95);
    add(cone(0.34, 0.9, 8), "#f5c542", 0, 8.5, 0, night);
  } else if (shape === "fountain") {
    add(rod(1.5, 1.6, 0.4, 16), stone, 0, 0.2);
    add(rod(1.32, 1.32, 0.42, 16), "#5ab8ee", 0, 0.21);
    add(rod(0.16, 0.22, 0.9, 8), stone, 0, 0.75);
    add(rod(0.6, 0.3, 0.16, 12), stone, 0, 1.1);
    add(orb(0.2), color, 0, 1.3);
  } else if (shape === "crane") {
    add(box(0.5, 5.2, 0.5), color, 0, 2.6);
    add(box(0.3, 0.3, 3.6), color, 0, 5.3, 1);
    add(box(0.7, 0.6, 0.7), white, 0, 4.6, 0.1);
    add(rod(0.03, 0.03, 1.6, 4), dark, 0, 4.4, 2.5);
    add(box(0.3, 0.2, 0.3), dark, 0, 3.6, 2.5);
  } else if (shape === "stall") {
    for (const x of [-0.85, 0.85]) for (const z of [-0.6, 0.6]) add(rod(0.06, 0.06, 1.7, 5), wood, x, 0.85, z);
    add(box(2.1, 0.22, 1.6), color, 0, 1.8);
    add(box(2.1, 0.3, 0.1), white, 0, 1.6, 0.8);
    add(box(1.8, 0.7, 0.5), wood, 0, 0.35, 0.45);
    if (night) add(orb(0.12), "#ffe9a0", 0, 1.5, 0.3, true);
  } else if (shape === "billboard") {
    for (const x of [-0.6, 0.6]) add(rod(0.05, 0.05, 0.6, 5), dark, x, 0.3);
    add(box(1.7, 0.9, 0.1), color, 0, 1);
    add(box(1.5, 0.2, 0.06), white, 0, 1.1, 0.07);
  } else if (shape === "bus") {
    add(box(1.1, 1, 2.9), color, 0, 0.72);
    add(box(1.14, 0.36, 2.5), glass, 0, 0.95);
    add(box(1.1, 0.08, 2.9), white, 0, 1.26);
    wheels(0.55, 0.95, 0.24);
    for (const x of [-0.35, 0.35]) add(box(0.2, 0.14, 0.06), "#fff2a8", x, 0.45, 1.46, true);
  } else if (shape === "boat") {
    add(rod(0.55, 0.3, 2.3, 6).rotateX(Math.PI / 2).scale(1, 0.6, 1), color, 0, 0.3);
    add(rod(0.05, 0.05, 1.4, 5), wood, 0, 1.1, 0.2);
    add(cone(0.6, 1.1, 3), white, 0, 1.2, -0.25);
  } else if (shape === "car") {
    add(box(1, 0.42, 1.9), color, 0, 0.45);
    add(box(0.85, 0.36, 0.95), "#cfeaff", 0, 0.84, -0.15);
    wheels(0.5, 0.6, 0.22);
    for (const x of [-0.3, 0.3]) add(box(0.2, 0.14, 0.06), "#fff2a8", x, 0.5, 0.96, true);
  } else if (shape === "cart") {
    add(box(0.8, 0.6, 1.1), color, 0, 0.6);
    for (const x of [-0.35, 0.35]) for (const z of [-0.45, 0.45]) add(rod(0.03, 0.03, 0.6, 4), wood, x, 1.15, z);
    add(box(0.95, 0.06, 1.25), white, 0, 1.42);
    for (const x of [-0.45, 0.45]) add(rod(0.26, 0.26, 0.08, 10).rotateZ(Math.PI / 2), dark, x, 0.26, -0.2);
    add(box(0.6, 0.05, 0.4), wood, 0, 0.75, 0.75);
  } else if (shape === "tree") {
    add(rod(0.16, 0.22, 1.2, 7), wood, 0, 0.6);
    add(new DodecahedronGeometry(0.95), blend(leaf, color, 0.45), 0, 1.85);
  } else if (shape === "palm") {
    add(rod(0.12, 0.2, 2.8, 7), wood, 0, 1.4);
    add(rod(0.24, 0.24, 0.5, 8), color, 0, 1.1);
    for (let k = 0; k < 6; k++) add(cone(0.34, 1.7, 4).rotateX(1.25).rotateY(-k * 1.05 + Math.PI / 2), leaf, Math.cos(k * 1.05) * 0.7, 2.75, Math.sin(k * 1.05) * 0.7);
  } else if (shape === "umbrella") {
    add(rod(0.05, 0.05, 1.8, 5), white, 0, 0.9);
    add(cone(1.05, 0.55, 10), color, 0, 1.75);
  } else if (shape === "tank") {
    for (const x of [-0.25, 0.25]) for (const z of [-0.25, 0.25]) add(rod(0.03, 0.03, 0.3, 4), dark, x, 0.15, z);
    add(rod(0.4, 0.4, 0.6, 10), blend(color, "#dfe6f0", 0.3), 0, 0.6);
  } else if (shape === "antenna") {
    add(rod(0.03, 0.05, 1.7, 5), dark, 0, 0.85);
    for (const y of [1, 1.35]) add(box(0.5, 0.04, 0.04), dark, 0, y);
    add(orb(0.09), color, 0, 1.75, 0, night);
  } else if (shape === "aircon") {
    add(box(0.75, 0.45, 0.5), "#dfe3ea", 0, 0.23);
    add(rod(0.17, 0.17, 0.04, 10).rotateX(Math.PI / 2), dark, -0.12, 0.23, 0.26);
    add(box(0.75, 0.08, 0.52), color, 0, 0.44);
  } else if (shape === "dish") {
    add(rod(0.04, 0.04, 0.4, 5), dark, 0, 0.2);
    add(cone(0.38, 0.2, 12).rotateX(-1.1), blend(color, white, 0.35), 0, 0.5, 0.05);
  } else if (shape === "bike") {
    for (const z of [-0.4, 0.4]) add(rod(0.2, 0.2, 0.08, 10).rotateZ(Math.PI / 2), dark, 0, 0.2, z);
    add(box(0.22, 0.3, 0.8), color, 0, 0.42);
    add(box(0.5, 0.05, 0.05), dark, 0, 0.72, 0.36);
    add(box(0.2, 0.1, 0.35), dark, 0, 0.6, -0.15);
  } else if (shape === "bicycle") {
    for (const z of [-0.36, 0.36]) add(new TorusGeometry(0.2, 0.03, 5, 12).rotateY(Math.PI / 2), dark, 0, 0.23, z);
    add(box(0.05, 0.05, 0.7), color, 0, 0.45);
    add(box(0.05, 0.3, 0.05), color, 0, 0.5, -0.1);
    add(box(0.36, 0.04, 0.04), dark, 0, 0.66, 0.32);
  } else if (shape === "lamp") {
    add(rod(0.05, 0.08, 2.1, 6), dark, 0, 1.05);
    add(orb(0.24), night ? blend(color, "#fff6c0", 0.5) : color, 0, 2.25, 0, night);
  } else if (shape === "sign") {
    add(rod(0.04, 0.04, 1.4, 5), stone, 0, 0.7);
    add(rod(0.3, 0.3, 0.05, 10).rotateX(Math.PI / 2), color, 0, 1.45);
    add(box(0.3, 0.08, 0.02), white, 0, 1.45, 0.04);
  } else if (shape === "cone") {
    add(box(0.36, 0.04, 0.36), dark, 0, 0.02);
    add(cone(0.15, 0.42, 8), color, 0, 0.25);
    add(rod(0.1, 0.12, 0.06, 8), white, 0, 0.24);
  } else if (shape === "bush") {
    add(new DodecahedronGeometry(0.5), blend(leaf, color, 0.4), 0, 0.35);
  } else if (shape === "pot") {
    add(rod(0.22, 0.15, 0.3, 8), color, 0, 0.15);
    add(orb(0.22), leaf, 0, 0.45);
  } else if (shape === "bench") {
    add(box(1.3, 0.1, 0.45), color, 0, 0.42);
    add(box(1.3, 0.4, 0.08), color, 0, 0.7, -0.2);
    for (const x of [-0.55, 0.55]) add(box(0.08, 0.42, 0.4), dark, x, 0.21);
  } else if (shape === "table") {
    add(rod(0.05, 0.08, 0.5, 6), dark, 0, 0.25);
    add(rod(0.45, 0.45, 0.07, 12), color, 0, 0.54);
  } else if (shape === "chair") {
    add(box(0.3, 0.3, 0.3), dark, 0, 0.15);
    add(box(0.36, 0.06, 0.36), color, 0, 0.33);
    add(box(0.36, 0.34, 0.06), color, 0, 0.5, -0.15);
  } else if (shape === "person") {
    add(box(0.22, 0.42, 0.16), dark, 0, 0.21);
    add(box(0.3, 0.4, 0.2), color, 0, 0.62);
    add(orb(0.14), skin, 0, 0.97);
    add(box(0.3, 0.05, 0.2), dark, 0, 1.08, 0.06);
  } else if (shape === "crate") {
    add(box(0.62, 0.44, 0.62), color, 0, 0.22);
    add(box(0.68, 0.07, 0.68), wood, 0, 0.47);
  } else if (shape === "flag") {
    add(rod(0.04, 0.05, 2.2, 5), white, 0, 1.1);
    add(box(0.75, 0.5, 0.05), color, 0.4, 1.9);
  } else {
    add(orb(0.22), color, 0, 0.22);
    add(new TorusGeometry(0.22, 0.03, 5, 14), white, 0, 0.22);
  }
  return bag;
}

export interface SpotScene extends GameScene<Hunt, HuntEvent> {
  /** Turns the view round the city and tips it up or down. */
  orbit(round: number, up: number): void;
  /** Moves the view nearer (below 1) or further (above 1), toward the point of the play area given, in CSS pixels from its top left. */
  zoom(by: number, x?: number, y?: number): void;
  /** Slides the view over the city by a drag of this many pixels. */
  pan(dx: number, dy: number): void;
  /** The thing nearest a point on the play area, in CSS pixels from its top left, or -1 when nothing is near. */
  pick(x: number, y: number): number;
}

/** Two copies of one city, drawn with the same camera so they are always seen from the same side. */
export function createScene(canvas: HTMLCanvasElement, _seats: number, calm: boolean): SpotScene {
  const renderer = createRenderer(canvas, true);
  renderer.setScissorTest(true);
  const scene = new Scene();
  const camera = new PerspectiveCamera(40, 1, 0.5, 400);

  const skylight = new HemisphereLight("#ffffff", "#8a93a8", 2.2);
  const sun = new DirectionalLight("#fff4dc", 3);
  sun.position.set(-22, 40, 18);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 110 });
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.05;
  scene.add(skylight, sun);

  const streetPaint = new MeshStandardMaterial({ roughness: 0.95 });
  const sidePaint = new MeshStandardMaterial({ roughness: 1, flatShading: true });
  const island = new Mesh(new CylinderGeometry(ISLAND_R + 0.5, ISLAND_R - 2, 3, 48).translate(0, -1.5, 0), [sidePaint, streetPaint, sidePaint]);
  island.receiveShadow = true;
  const seaPaint = new MeshBasicMaterial();
  const sea = new Mesh(new CircleGeometry(400, 40), seaPaint);
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -3;
  scene.add(island, sea);

  const lit = new MeshStandardMaterial({ vertexColors: true, roughness: 0.8, flatShading: true });
  const shining = new MeshBasicMaterial({ vertexColors: true });
  // Everything the two copies share is drawn for both; only the things that differ take turns, one copy for each half of the screen.
  const common = new Group();
  const copies = [new Group(), new Group()];
  const marks = new Group();
  scene.add(common, ...copies, marks);
  const sparks = createSparks(glowTexture());
  scene.add(sparks.points);

  let place: Place | null = null;
  let [stage, seed] = [-1, -1];
  /** By copy, then by thing: where it stands and how big it is there. */
  let shown: { x: number; y: number; size: number }[][] = [[], []];
  /** One for each difference: a ring round it and an arrow above, in the colour of whoever found it, or white once it is shown as missed. */
  let pins: { pin: Group; paint: MeshBasicMaterial; reach: number; age: number }[] = [];
  let [width, height, time, shake, farthest] = [1, 1, 0, 0, 60];
  /** The view: which way round, how steep, how far back, and the spot on the ground it looks at. `goal` is where it is heading; `view` follows it smoothly. */
  const goal = { round: 0.6, tip: 0.72, back: 50, x: 0, z: 0 };
  const view = { ...goal };
  /** When the stage's time ran out with differences left, the moment that was noticed. */
  let revealing: number | null = null;
  const spot = new Vector3();
  const top = new Vector3();
  const place4 = new Matrix4();
  const turned = new Quaternion();
  const up = new Vector3(0, 1, 0);

  const empty = (group: Group) => {
    group.traverse((thing) => (thing as Mesh).geometry?.dispose());
    group.clear();
  };
  /** Joins a bag of solids into at most two meshes and adds them to a group. */
  const pour = (bag: Bag, into: Group) => {
    for (const [solids, material] of [[bag.lit, lit], [bag.glow, shining]] as const) {
      if (!solids.length) continue;
      const mesh = new Mesh(mergeGeometries(solids), material);
      mesh.castShadow = mesh.receiveShadow = material === lit;
      into.add(mesh);
      for (const solid of solids) solid.dispose();
    }
  };

  /** Builds both copies of a city: the same things, but for each difference one copy has it changed. */
  function build(world: Hunt) {
    [stage, seed] = [world.stage, world.seed];
    canvas.dataset.seed = String(seed);
    place = placeFor(stage, seed);
    const city = place;
    for (const group of [common, ...copies, marks]) empty(group);
    const look = LOOKS[Math.min(stage, LOOKS.length - 1)];
    (scene.background as Texture | null)?.dispose();
    scene.background = skyTexture(look.sky[0], look.sky[1]);
    streetPaint.color.set(look.street);
    sidePaint.color.set(look.side);
    seaPaint.color.set(look.sea);
    sun.intensity = look.light;
    skylight.intensity = look.glow;

    /** Puts one thing's solids where it stands, into a bag. */
    const stand = (thing: Thing, into: Bag, color: number, turn: number, size: number, x: number, y: number) => {
      const parts = shapeParts(thing.shape, city.colors[color % city.colors.length], thing.floors, look.night);
      place4.compose(spot.set(x, thing.h, y), turned.setFromAxisAngle(up, (turn * Math.PI) / 2), top.set(size, size, size));
      for (const kind of ["lit", "glow"] as const) for (const solid of parts[kind]) into[kind].push(solid.applyMatrix4(place4));
    };

    const shared = newBag();
    // The blocks: a slab of pavement, grass or planks each, or a basin of water set into the street.
    for (const block of city.blocks) {
      const wet = block.kind === "basin";
      const slab = box(BLOCK, wet ? 0.3 : CURB, BLOCK).toNonIndexed().translate(block.x, wet ? -0.14 : CURB / 2, block.y);
      const shades = new Float32Array(slab.attributes.position.count * 3);
      tint.set(blend(FLOORS[block.kind], "#1c1a3a", look.night ? 0.35 : 0));
      for (let i = 0; i < shades.length; i += 3) shades.set([tint.r, tint.g, tint.b], i);
      slab.setAttribute("color", new BufferAttribute(shades, 3));
      shared.lit.push(slab);
    }

    shown = [[], []];
    const changed = [newBag(), newBag()];
    city.things.forEach((thing, i) => {
      const change = city.differences.find((d) => d.thing === i);
      for (const side of [0, 1]) {
        const kind = change?.side === side ? change.kind : null;
        // A slight change is a near shade, a little bigger, or barely moved.
        const far = kind === "move" ? (change!.subtle ? 0.45 : 0.9) : 0;
        const at = { x: thing.x + (change?.dx ?? 0) * far, y: thing.y + (change?.dy ?? 0) * far, size: kind === "size" ? (change!.subtle ? 1.18 : 1.4) : 1 };
        shown[side].push(at);
        if (!change && side) continue;
        if (kind === "gone") continue;
        const parts = change ? changed[side] : shared;
        const color = kind === "color" ? thing.color + (change!.subtle ? 1 : 2) : thing.color;
        stand(thing, parts, color, thing.turn + (kind === "turn" ? 1 : 0), at.size, at.x, at.y);
      }
    });
    pour(shared, common);
    changed.forEach((bag, side) => pour(bag, copies[side]));

    pins = city.differences.map((d) => {
      const thing = city.things[d.thing];
      const paint = new MeshBasicMaterial({ color: "#fff" });
      const pin = new Group();
      const ring = new Mesh(new TorusGeometry(1, 0.09, 6, 40).rotateX(Math.PI / 2), paint);
      ring.position.y = 0.12;
      const arrow = new Mesh(new ConeGeometry(0.32, 0.7, 4).rotateX(Math.PI), paint);
      arrow.position.y = heightOf(thing) * 1.4 + 1;
      pin.add(ring, arrow);
      pin.position.set(thing.x, thing.h, thing.y);
      pin.visible = false;
      marks.add(pin);
      return { pin, paint, reach: SHAPES[thing.shape].r + 0.45, age: 0 };
    });

    // A new stage is first seen whole.
    Object.assign(goal, { round: 0.6, tip: 0.72, back: farthest * 0.9, x: 0, z: 0 });
    Object.assign(view, goal);
    revealing = null;
  }

  /** The two halves of the screen, in CSS pixels from the bottom left: the first copy, then the second. */
  const halves = () =>
    height > width
      ? [[0, height / 2, width, height / 2], [0, 0, width, height / 2]]
      : [[0, 0, width / 2, height], [width / 2, 0, width / 2, height]];
  /** Which half a point of the play area is in, and where in that half it is, from -1 to 1 across and up. */
  const half = (x: number, y: number) => {
    const tall = height > width;
    const [w, h] = tall ? [width, height / 2] : [width / 2, height];
    const [lx, ly] = tall ? [x, y % h] : [x % w, y];
    return { side: (tall ? y >= h : x >= w) ? 1 : 0, w, h, lx, ly };
  };
  /** The spot on the ground under a point of the play area, if there is one. */
  const groundAt = (x: number, y: number) => {
    const { w, h, lx, ly } = half(x, y);
    spot.set((lx / w) * 2 - 1, 1 - (ly / h) * 2, 0.5).unproject(camera).sub(camera.position);
    if (spot.y >= -0.01) return null;
    return spot.multiplyScalar(-camera.position.y / spot.y).add(camera.position);
  };
  /** Keeps the view over the city: the further back it is, the nearer the middle it has to look. */
  const settle = () => {
    goal.back = Math.max(5, Math.min(farthest, goal.back));
    const reach = ISLAND_R * Math.max(0, 1 - (goal.back - 8) / (farthest - 8));
    const out = Math.hypot(goal.x, goal.z);
    if (out > reach) [goal.x, goal.z] = [(goal.x / out) * reach, (goal.z / out) * reach];
  };

  // For the browser tests, which cannot see into a canvas: the stage's seed, and where a thing is on screen in the second copy.
  Object.assign(canvas, {
    locate(thing: number) {
      const at = place!.things[thing];
      spot.set(shown[1][thing].x, at.h + heightOf(at) / 2, shown[1][thing].y).project(camera);
      const [x, y, w, h] = halves()[1];
      return [x + ((spot.x + 1) / 2) * w, height - y - h + ((1 - spot.y) / 2) * h];
    },
  });

  return {
    resize(w, h) {
      [width, height] = [w, h];
      renderer.setSize(w, h, false);
      const [, , vw, vh] = halves()[0];
      camera.aspect = vw / vh;
      camera.updateProjectionMatrix();
      // Far enough back to see the whole city in the narrower direction.
      const was = farthest;
      farthest = (ISLAND_R + 3) / (Math.tan((camera.fov * Math.PI) / 360) * Math.min(camera.aspect, 1.25));
      goal.back *= farthest / was;
      settle();
    },

    orbit(by, tip) {
      if (revealing !== null) return;
      goal.round -= by;
      goal.tip = Math.max(0.2, Math.min(1.4, goal.tip + tip));
    },

    zoom(by, x, y) {
      if (revealing !== null) return;
      const before = goal.back;
      goal.back = Math.max(5, Math.min(farthest, goal.back * by));
      const under = x === undefined || y === undefined ? null : groundAt(x, y);
      // Zooming keeps the spot under the finger where it is.
      if (under) [goal.x, goal.z] = [under.x + (goal.x - under.x) * (goal.back / before), under.z + (goal.z - under.z) * (goal.back / before)];
      settle();
    },

    pan(dx, dy) {
      if (revealing !== null) return;
      const each = (goal.back * 2 * Math.tan((camera.fov * Math.PI) / 360)) / half(0, 0).h;
      const deep = (dy * each) / Math.max(Math.sin(goal.tip), 0.35);
      goal.x += -Math.cos(goal.round) * dx * each - Math.sin(goal.round) * deep;
      goal.z += Math.sin(goal.round) * dx * each - Math.cos(goal.round) * deep;
      settle();
    },

    pick(x, y) {
      if (!place) return -1;
      const { side, w, h, lx, ly } = half(x, y);
      let [best, nearest] = [-1, 1];
      place.things.forEach((thing, i) => {
        const at = shown[side][i];
        const tall = heightOf(thing) * at.size;
        spot.set(at.x, thing.h + tall / 2, at.y).project(camera);
        top.set(at.x, thing.h + tall, at.y).project(camera);
        if (spot.z > 1) return;
        const [sx, sy] = [((spot.x + 1) / 2) * w, ((1 - spot.y) / 2) * h];
        // A thing can be tapped anywhere on it, and a small one a little way off it.
        const reach = Math.max(24, Math.hypot(((top.x - spot.x) / 2) * w, ((top.y - spot.y) / 2) * h) * 1.15);
        const off = Math.hypot(sx - lx, sy - ly) / reach;
        if (off < nearest) [best, nearest] = [i, off];
      });
      return best;
    },

    event(event) {
      const thing = place?.things[event.thing];
      if (!thing) return;
      const high = thing.h + heightOf(thing);
      if (event.kind === "found") {
        const color = SEAT_COLORS[event.seat % SEAT_COLORS.length];
        sparks.spark(thing.x, high + 0.4, thing.y, color, 26, 6, 0.8);
        sparks.spark(thing.x, high + 0.4, thing.y, "#fff", 10, 9, 0.5);
      } else {
        sparks.spark(thing.x, high, thing.y, "#ff4d4d", 14, 4, 0.5);
        if (!calm) shake = 0.5;
      }
    },

    render(world, _me, dt) {
      time += dt;
      if (world.stage !== stage || world.seed !== seed) build(world);
      const city = place!;

      // Time is up with differences left: the view goes to each in turn, close, and rings it.
      const left = huntOver(world) ? missed(world) : [];
      if (!left.length) revealing = null;
      else revealing ??= time;
      const turn = revealing === null ? -1 : Math.floor((time - revealing - REVEAL_LEAD) / REVEAL_EACH);
      if (revealing !== null) {
        const now = city.things[city.differences[left[turn]]?.thing ?? -1];
        if (now && turn >= 0) {
          Object.assign(goal, { x: now.x, z: now.y, back: Math.max(9, Math.min(26, 8 + heightOf(now) * 1.5 + SHAPES[now.shape].r * 3)), tip: 0.85 });
          if (!calm) goal.round += dt * 0.2;
        } else Object.assign(goal, { x: 0, z: 0, back: farthest * 0.85, tip: 0.8 });
      }

      pins.forEach((one, i) => {
        const finder = world.found[i];
        const told = finder < 0 && left.indexOf(i) >= 0 && left.indexOf(i) <= turn;
        one.pin.visible = finder >= 0 || told;
        if (!one.pin.visible) return void (one.age = 0);
        one.age = Math.min(one.age + dt * 2.5, 1);
        one.paint.color.set(finder >= 0 ? SEAT_COLORS[finder % SEAT_COLORS.length] : "#fff");
        // The ring is never too small to see from where the view is, lands with a bounce, and breathes while it is being shown.
        const [ring, arrow] = one.pin.children;
        const wide = Math.max(one.reach, view.back * 0.035) * (1 + Math.sin(one.age * Math.PI) * 0.35 + (told && !calm ? Math.sin(time * 6) * 0.06 : 0));
        ring.scale.setScalar(wide);
        arrow.scale.setScalar(Math.max(1, view.back * 0.05));
      });
      sparks.update(dt);

      // The view glides to where it is heading; slower when it is being led round the missed ones.
      const ease = 1 - Math.exp(-dt * (revealing === null ? 11 : 3.2));
      for (const key of ["round", "tip", "back", "x", "z"] as const) view[key] += (goal[key] - view[key]) * ease;
      shake *= Math.exp(-dt * 9);
      const jolt = shake * Math.sin(time * 70) * 0.4;
      camera.position.set(view.x + Math.sin(view.round) * Math.cos(view.tip) * view.back + jolt, Math.sin(view.tip) * view.back + 1, view.z + Math.cos(view.round) * Math.cos(view.tip) * view.back);
      camera.lookAt(view.x, 1, view.z);
      camera.updateMatrixWorld();
      halves().forEach(([x, y, w, h], side) => {
        copies[0].visible = side === 0;
        copies[1].visible = side === 1;
        renderer.setViewport(x, y, w, h);
        renderer.setScissor(x, y, w, h);
        renderer.render(scene, camera);
      });
    },

    tag: () => null,

    dispose: () => disposeScene(scene, renderer),
  };
}
