import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DodecahedronGeometry,
  DoubleSide,
  Fog,
  Group,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PointLight,
  Points,
  PointsMaterial,
  type Texture,
  RepeatWrapping,
  RingGeometry,
  Scene,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  TorusGeometry,
  Vector3,
} from "three";
import {
  BLAST_R,
  type Carry,
  type CarryEvent,
  type Course,
  DEER_R,
  ITEMS,
  MOCHI_TICKS,
  PATCH_R,
  ROCK_R,
  ROLLER_R,
  SEGMENT,
  SEGMENTS,
  type Shrine,
  TICK_RATE,
  courseFor,
  deerAt,
  halfAt,
  islandAt,
  middleAt,
  quakeAt,
  rollerAt,
  throwFrom,
  waver,
} from "@frenzy/shared";
import { SEAT_COLORS, buildTorii, createPuffs, createRenderer, createSparks, disposeScene, glowTexture, lanternPaper, paint } from "../art";
import type { GameScene } from "../kit";

/** Where each carrier stands around a shrine: across, then along (behind is positive). */
const POSTS = [
  [-1.3, 1.25],
  [1.3, 1.25],
  [-1.3, -1.25],
  [1.3, -1.25],
  [0, 2.1],
];
const BANNERS = ["#d8362c", "#fff4dc", "#2a4d8f", "#f5c542"];
/** How high the kerb stands, and how wide it is. */
const KERB = 0.5;
const KERB_WIDE = 0.7;

/**
 * How each stage looks. `sky` runs from the top to the horizon. `land` is the ground beside the
 * street: how far out from the kerb, then how high it stands on the left and on the right.
 * `floor` is how low the far ground lies. `sun` is where the light comes from, and `air` what drifts in it.
 */
const PLACES = [
  // The festival street at sunset, between low hills.
  {
    sky: ["#27356f", "#8a4f9e", "#f0755a", "#ffc56b", "#ffe9a8"], haze: "#ffb87a", far: 150, ground: "#4a8f5c", stone: "#e6cfa6", joint: "#c9ad7e", curb: "#b9a58a",
    light: "#ffe2c0", dusk: "#4a6a5a", glow: 2, sunColor: "#ffc98a", sunPower: 3.2, sun: [-16, 20, -30], floor: -0.3,
    land: [[1.6, 0.1, 0.1], [7, 0.9, 0.7], [18, 2.6, 3.4], [44, 7, 5], [120, 12, 10]],
    lining: "banners", air: "#ffc4d6", cloud: "#ffd9c9", stars: 0,
  },
  // The deer forest after rain, in the last light.
  {
    sky: ["#0d2233", "#17454f", "#2f7a72", "#8fd0a8", "#c9efcf"], haze: "#7fbfa6", far: 100, ground: "#2a6146", stone: "#b89a6a", joint: "#94784c", curb: "#5d6b4f",
    light: "#cfeedd", dusk: "#1f3a2f", glow: 1.7, sunColor: "#e4fff0", sunPower: 2.4, sun: [14, 26, -12], floor: -0.3,
    land: [[1.6, 0.2, 0.2], [7, 1.8, 1.4], [18, 3.2, 4.4], [44, 6, 8], [120, 11, 12]],
    lining: "trees", air: "#e2ff9a", cloud: "#9fd8c4", stars: 0.5,
  },
  // The mountain pass at night, under a restless volcano: a cliff on one side and a drop on the other.
  {
    sky: ["#0c0714", "#2a0d1c", "#7a1a1e", "#e8521f", "#ffb14a"], haze: "#5a1a1c", far: 115, ground: "#3a2c36", stone: "#8f8a97", joint: "#6c6775", curb: "#55464f",
    light: "#ffc9a8", dusk: "#3a1418", glow: 1.5, sunColor: "#ff9a6a", sunPower: 2.6, sun: [-14, 22, 10], floor: -34,
    land: [[1.6, 0.6, -0.5], [7, 5, -4], [18, 13, -11], [44, 24, -22], [120, 38, -34]],
    lining: "torches", air: "#ff8a3a", cloud: "#4a1c22", stars: 1,
  },
] as const;
type Place = (typeof PLACES)[number];

const skyTexture = (place: Place) =>
  paint(8, 512, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 512);
    [0, 0.28, 0.44, 0.56, 0.62].forEach((stop, i) => g.addColorStop(stop, place.sky[i]));
    g.addColorStop(1, place.sky[4]);
    c.fillStyle = g;
    c.fillRect(0, 0, 8, 512);
  });

const pavingTexture = (place: Place) => {
  const paving = paint(128, 128, (c) => {
    c.fillStyle = place.stone;
    c.fillRect(0, 0, 128, 128);
    c.strokeStyle = place.joint;
    c.lineWidth = 3;
    for (const y of [0, 64]) {
      c.strokeRect(-2, y, 132, 64);
      for (let x = y ? 32 : 0; x < 128; x += 64) c.strokeRect(x, y, 64, 64);
    }
  });
  paving.wrapT = RepeatWrapping;
  return paving;
};

/** A fast strip: arrows pointing up the street. They flow, so it wraps. */
const arrowTexture = () => {
  const arrows = paint(64, 64, (c) => {
    c.fillStyle = "#ffe14d";
    c.fillRect(0, 0, 64, 64);
    c.strokeStyle = "#ff7a1f";
    c.lineWidth = 8;
    for (const y of [16, 48]) {
      c.beginPath();
      c.moveTo(12, y + 9);
      c.lineTo(32, y - 9);
      c.lineTo(52, y + 9);
      c.stroke();
    }
  });
  arrows.wrapS = arrows.wrapT = RepeatWrapping;
  return arrows;
};

/** A carrier, with the parts that move: its tail swings as it runs and its ears go back as the shrine tilts. */
interface Carrier {
  figure: Group;
  tail: Group;
  ears: Mesh[];
}

/** A fox for our team, wearing its player's colour as a scarf. It faces up the street, so the camera sees its tail. */
function buildFox(scarf: string): Carrier {
  const figure = new Group();
  const fur = new MeshStandardMaterial({ color: "#f08a2e", roughness: 0.8 });
  const white = new MeshStandardMaterial({ color: "#fff6e6", roughness: 0.8 });
  const dark = new MeshStandardMaterial({ color: "#3a2418", roughness: 0.8 });
  const body = new Mesh(new CylinderGeometry(0.26, 0.4, 0.85, 12), fur);
  body.position.y = 0.5;
  const head = new Mesh(new SphereGeometry(0.34, 14, 12), fur);
  head.position.y = 1.22;
  const snout = new Mesh(new ConeGeometry(0.16, 0.4, 8), white);
  snout.rotation.x = -Math.PI / 2;
  snout.position.set(0, 1.15, -0.4);
  const collar = new Mesh(new TorusGeometry(0.27, 0.09, 6, 16), new MeshBasicMaterial({ color: scarf }));
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.93;
  const ears = [-1, 1].map((side) => {
    const ear = new Mesh(new ConeGeometry(0.14, 0.4, 4), dark);
    ear.position.set(side * 0.2, 1.62, 0);
    figure.add(ear);
    return ear;
  });
  // A bushy tail with a white tip, held up behind.
  const tail = new Group();
  const brush = new Mesh(new SphereGeometry(0.24, 10, 8), fur);
  brush.scale.set(1, 1, 2.2);
  brush.position.z = 0.5;
  const tip = new Mesh(new SphereGeometry(0.2, 10, 8), white);
  tip.position.z = 0.98;
  tail.add(brush, tip);
  tail.position.set(0, 0.45, 0.25);
  tail.rotation.x = -0.6;
  figure.add(body, head, snout, collar, tail);
  return { figure, tail, ears };
}

/** A tanuki for the rival: round and brown, with a stubby striped tail and a leaf on its head. */
function buildTanuki(): Carrier {
  const figure = new Group();
  const fur = new MeshStandardMaterial({ color: "#8a6a45", roughness: 0.9 });
  const dark = new MeshStandardMaterial({ color: "#3d2c1c", roughness: 0.9 });
  const body = new Mesh(new SphereGeometry(0.46, 14, 12), fur);
  body.scale.y = 1.1;
  body.position.y = 0.5;
  const belly = new Mesh(new SphereGeometry(0.34, 12, 10), new MeshStandardMaterial({ color: "#f3e2c0", roughness: 0.9 }));
  belly.position.set(0, 0.45, -0.2);
  const head = new Mesh(new SphereGeometry(0.36, 14, 12), fur);
  head.position.y = 1.15;
  const mask = new Mesh(new BoxGeometry(0.62, 0.16, 0.3), dark);
  mask.position.set(0, 1.2, -0.24);
  const leaf = new Mesh(new CircleGeometry(0.2, 8), new MeshBasicMaterial({ color: "#5fc27a" }));
  leaf.rotation.x = -Math.PI / 2.4;
  leaf.position.y = 1.55;
  const ears = [-1, 1].map((side) => {
    const ear = new Mesh(new SphereGeometry(0.12, 8, 6), dark);
    ear.position.set(side * 0.27, 1.45, 0);
    figure.add(ear);
    return ear;
  });
  const tail = new Group();
  const stub = new Mesh(new SphereGeometry(0.26, 10, 8), fur);
  stub.scale.set(1, 1, 1.5);
  stub.position.z = 0.3;
  const band = new Mesh(new SphereGeometry(0.22, 10, 8), dark);
  band.position.z = 0.58;
  tail.add(stub, band);
  tail.position.set(0, 0.4, 0.3);
  tail.rotation.x = -0.4;
  figure.add(body, belly, head, mask, leaf, tail);
  return { figure, tail, ears };
}

/** A shrine on its poles with carriers under it. `lifted` is the part that sways and drops; `tassels` hang from its eaves and swing. */
function buildShrine(body: string, roof: string, carriers: Carrier[]) {
  const group = new Group();
  const lifted = new Group();
  const wood = new MeshStandardMaterial({ color: "#3a2418", roughness: 0.7 });
  for (const side of [-1, 1]) {
    const pole = new Mesh(new CylinderGeometry(0.11, 0.11, 4.8, 8), wood);
    pole.rotation.x = Math.PI / 2;
    pole.position.set(side * 0.8, 1.55, 0.2);
    lifted.add(pole);
  }
  const trim = new MeshStandardMaterial({ color: "#f5c542", roughness: 0.35, metalness: 0.4 });
  const parts: [Mesh, number][] = [
    [new Mesh(new BoxGeometry(2, 0.25, 2), new MeshStandardMaterial({ color: "#1c1420", roughness: 0.4 })), 1.8],
    [new Mesh(new BoxGeometry(1.3, 1.1, 1.3), new MeshStandardMaterial({ color: body, roughness: 0.5 })), 2.45],
    [new Mesh(new ConeGeometry(1.45, 0.95, 4), new MeshStandardMaterial({ color: roof, roughness: 0.35, metalness: 0.3 })), 3.45],
    [new Mesh(new SphereGeometry(0.2, 12, 10), trim), 4.05],
  ];
  for (const [part, y] of parts) {
    part.position.y = y;
    lifted.add(part);
  }
  parts[2][0].rotation.y = Math.PI / 4;
  // Wide eaves under the roof, a rope around the body, and a gold tassel hanging from each corner.
  const eaves = new Mesh(new CylinderGeometry(1.2, 1.85, 0.28, 4), new MeshStandardMaterial({ color: roof, roughness: 0.35, metalness: 0.3 }));
  eaves.position.y = 3.05;
  eaves.rotation.y = Math.PI / 4;
  const rope = new Mesh(new TorusGeometry(0.95, 0.07, 6, 4), new MeshStandardMaterial({ color: "#fff4dc", roughness: 0.9 }));
  rope.rotation.set(Math.PI / 2, 0, Math.PI / 4);
  rope.position.y = 2.6;
  lifted.add(eaves, rope);
  for (const side of [-1, 1]) {
    const bar = new Mesh(new CylinderGeometry(0.09, 0.09, 2.4, 8), wood);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 1.55, side * 1.5 + 0.2);
    lifted.add(bar);
  }
  const tassels = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => {
    const tassel = new Group();
    const cord = new Mesh(new CylinderGeometry(0.03, 0.03, 0.5, 5).translate(0, -0.25, 0), trim);
    const bob = new Mesh(new SphereGeometry(0.13, 8, 6).translate(0, -0.55, 0), trim);
    tassel.add(cord, bob);
    tassel.position.set(x * 1.25, 2.95, z * 1.25);
    lifted.add(tassel);
    return tassel;
  });
  carriers.forEach(({ figure }, i) => {
    figure.position.set(POSTS[i % POSTS.length][0], 0, POSTS[i % POSTS.length][1]);
    group.add(figure);
  });
  const shield = new Mesh(new SphereGeometry(2.6, 20, 14), new MeshBasicMaterial({ color: "#8fd3ff", transparent: true, opacity: 0.25, depthWrite: false }));
  shield.position.y = 1.8;
  group.add(lifted);
  group.traverse((thing) => (thing.castShadow = true));
  group.add(shield);
  // How the shrine is moving, kept from frame to frame so it turns, leans and swings smoothly.
  const motion = { yaw: 0, stride: 0, vx: 0, vy: 0, pushX: 0, pushY: 0, swingX: 0, swingZ: 0, turnX: 0, turnZ: 0, dust: 0 };
  return { group, lifted, carriers, shield, tassels, motion };
}

/** The oni: a great red head with horns and burning eyes, bounding down the street. */
function buildOni() {
  const oni = new Group();
  const skin = new MeshStandardMaterial({ color: "#c2211c", roughness: 0.6 });
  const head = new Mesh(new SphereGeometry(2.6, 24, 18), skin);
  head.position.y = 2.8;
  oni.add(head);
  for (const side of [-1, 1]) {
    const horn = new Mesh(new ConeGeometry(0.5, 1.8, 10), new MeshStandardMaterial({ color: "#f5e6b8", roughness: 0.5 }));
    horn.position.set(side * 1.3, 5.3, -0.4);
    horn.rotation.z = -side * 0.35;
    const eye = new Mesh(new SphereGeometry(0.42, 12, 10), new MeshBasicMaterial({ color: "#ffe14d" }));
    eye.position.set(side * 0.95, 3.3, -2.3);
    const brow = new Mesh(new BoxGeometry(1.2, 0.3, 0.3), new MeshBasicMaterial({ color: "#1c1420" }));
    brow.position.set(side * 0.95, 3.95, -2.35);
    brow.rotation.z = side * 0.4;
    oni.add(horn, eye, brow);
  }
  const mouth = new Mesh(new BoxGeometry(2, 0.5, 0.3), new MeshBasicMaterial({ color: "#fff4dc" }));
  mouth.position.set(0, 1.9, -2.35);
  oni.add(mouth);
  oni.traverse((thing) => (thing.castShadow = true));
  return oni;
}

function buildDeer() {
  const deer = new Group();
  const hide = new MeshStandardMaterial({ color: "#b07a45", roughness: 0.8 });
  const body = new Mesh(new BoxGeometry(0.6, 0.6, 1.3), hide);
  body.position.y = 0.95;
  const head = new Mesh(new BoxGeometry(0.4, 0.45, 0.5), hide);
  head.position.set(0, 1.55, -0.75);
  deer.add(body, head);
  for (const [x, z] of [[-0.2, -0.45], [0.2, -0.45], [-0.2, 0.45], [0.2, 0.45]]) {
    const leg = new Mesh(new BoxGeometry(0.14, 0.7, 0.14), hide);
    leg.position.set(x, 0.35, z);
    deer.add(leg);
  }
  for (const side of [-1, 1]) {
    const antler = new Mesh(new ConeGeometry(0.06, 0.5, 5), new MeshStandardMaterial({ color: "#f5e6b8" }));
    antler.position.set(side * 0.15, 2, -0.7);
    antler.rotation.z = -side * 0.4;
    deer.add(antler);
  }
  deer.traverse((thing) => (thing.castShadow = true));
  return deer;
}

/**
 * The ground of a stage: the street's line cut into rows half a stretch apart and running on past
 * the gate, with a kerb down each side and the land rising or falling away beyond it.
 */
function layOut(course: Course, place: Place, stage: number) {
  const { points } = course;
  const [end, before] = [points[SEGMENTS], points[SEGMENTS - 1]];
  const rows = Array.from({ length: SEGMENTS * 2 + 11 }, (_, r) => {
    const along = r / 2;
    const i = Math.min(Math.floor(along), SEGMENTS - 1);
    const part = Math.min(along, SEGMENTS) - i;
    const over = (Math.max(along - SEGMENTS, 0) * SEGMENT) / Math.hypot(end.x - before.x, end.y - before.y);
    return {
      x: points[i].x + (points[i + 1].x - points[i].x) * part + (end.x - before.x) * over,
      z: points[i].y + (points[i + 1].y - points[i].y) * part + (end.y - before.y) * over,
      half: halfAt(course, Math.min(along, SEGMENTS)),
      nx: 1,
      nz: 0,
      travelled: 0,
    };
  });
  rows.forEach((row, r) => {
    const [a, b] = [rows[Math.max(r - 1, 0)], rows[Math.min(r + 1, rows.length - 1)]];
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    [row.nx, row.nz] = [-(b.z - a.z) / length, (b.x - a.x) / length];
    if (r) row.travelled = rows[r - 1].travelled + Math.hypot(row.x - rows[r - 1].x, row.z - rows[r - 1].z);
  });

  /** How high the land stands at one of the place's distances out. No two rows are quite alike. */
  const rise = (r: number, side: number, c: number) => place.land[c][side < 0 ? 1 : 2] * (0.6 + 0.4 * waver(r, c * 13 + (side > 0 ? 57 : 3) + stage * 101));
  /** The spot `out` beyond the kerb beside a row, on the ground. */
  const beside = (r: number, side: number, out: number) => {
    const row = rows[Math.min(r, rows.length - 1)];
    let [from, low, y] = [0, KERB, rise(r, side, place.land.length - 1)];
    for (let c = 0; c < place.land.length; c++) {
      const [to, high] = [place.land[c][0], rise(r, side, c)];
      if (out <= to) {
        y = low + ((high - low) * (out - from)) / (to - from);
        break;
      }
      [from, low] = [to, high];
    }
    const reach = row.half + KERB_WIDE;
    return { x: row.x + row.nx * side * reach + side * out, y, z: row.z + row.nz * side * reach };
  };

  // The paving: a ribbon down the middle, wider through each fork.
  const [spots, marks, faces]: number[][] = [[], [], []];
  rows.forEach((row, r) => {
    for (const side of [-1, 1]) {
      spots.push(row.x + row.nx * side * row.half, 0, row.z + row.nz * side * row.half);
      marks.push(side < 0 ? 0 : 1, row.travelled / 5);
    }
    if (r) faces.push(r * 2 - 2, r * 2 - 1, r * 2, r * 2 - 1, r * 2 + 1, r * 2);
  });
  const ribbon = new BufferGeometry();
  ribbon.setAttribute("position", new BufferAttribute(new Float32Array(spots), 3));
  ribbon.setAttribute("uv", new BufferAttribute(new Float32Array(marks), 2));
  ribbon.setIndex(faces);
  ribbon.computeVertexNormals();
  const paving = new Mesh(ribbon, new MeshStandardMaterial({ map: pavingTexture(place), roughness: 0.85 }));
  paving.receiveShadow = true;

  // The kerbs and the land, in flat facets so the light picks out every slope.
  const [corners, shades]: number[][] = [[], []];
  const [kerb, grass, tint] = [new Color(place.curb), new Color(place.ground), new Color()];
  const corner = (r: number, side: number, c: number) => {
    const row = rows[r];
    if (c < 2) return [row.x + row.nx * side * row.half, c * KERB, row.z + row.nz * side * row.half];
    const at = beside(r, side, c === 2 ? 0 : place.land[c - 3][0]);
    return [at.x, at.y, at.z];
  };
  for (let r = 0; r < rows.length - 1; r++) {
    for (const side of [-1, 1]) {
      for (let c = 0; c < place.land.length + 2; c++) {
        const [a, b, d, e] = [corner(r, side, c), corner(r, side, c + 1), corner(r + 1, side, c), corner(r + 1, side, c + 1)];
        corners.push(...(side > 0 ? [a, b, d, b, e, d] : [a, d, b, b, d, e]).flat());
        tint.copy(c < 2 ? kerb : grass).multiplyScalar(c < 2 ? 1 : 0.86 + 0.14 * waver(r * 31 + c, side + 7));
        for (let n = 0; n < 6; n++) shades.push(tint.r, tint.g, tint.b);
      }
    }
  }
  const facets = new BufferGeometry();
  facets.setAttribute("position", new BufferAttribute(new Float32Array(corners), 3));
  facets.setAttribute("color", new BufferAttribute(new Float32Array(shades), 3));
  facets.computeVertexNormals();
  const land = new Mesh(facets, new MeshStandardMaterial({ vertexColors: true, roughness: 1, side: DoubleSide }));
  land.receiveShadow = true;

  return { paving, land, beside };
}

/** Everything that belongs to one stage's street. Rebuilt when the stage changes. */
function buildStreet(stage: number) {
  const course = courseFor(stage);
  const place = PLACES[Math.min(stage, PLACES.length - 1)];
  const group = new Group();
  const set = new Matrix4();
  const tint = new Color();
  const { paving, land, beside } = layOut(course, place, stage);
  group.add(paving, land);

  /** Many copies of one shape, which all cast shadows. `put` says where copy `k` goes where it belongs. */
  const many = (shape: BufferGeometry, material: MeshStandardMaterial | MeshBasicMaterial, count: number, put: (k: number) => Matrix4, color?: (k: number) => string) => {
    const copies = new InstancedMesh(shape, material, Math.max(count, 1));
    copies.count = count;
    for (let k = 0; k < count; k++) {
      copies.setMatrixAt(k, put(k));
      if (color) copies.setColorAt(k, tint.set(color(k)));
    }
    copies.castShadow = copies.receiveShadow = true;
    group.add(copies);
    return copies;
  };
  /** One spot per side of each stretch of street, `out` beyond the kerb. */
  const edges = (out: (k: number) => number) =>
    Array.from({ length: (SEGMENTS + 1) * 2 }, (_, k) => beside((k >> 1) * 2, k % 2 ? 1 : -1, out(k)));

  // What lines the street: festival banners and houses, forest trees, or torches under the cliff.
  if (place.lining === "banners") {
    const posts = edges(() => 0.5);
    many(new BoxGeometry(0.12, 2.6, 0.9), new MeshStandardMaterial({ roughness: 0.8 }), posts.length, (k) => set.makeTranslation(posts[k].x, posts[k].y + 2.9, posts[k].z), (k) => BANNERS[(k >> 1) % BANNERS.length]);
    many(new CylinderGeometry(0.06, 0.06, 4.6, 6), new MeshStandardMaterial({ color: "#3a2418" }), posts.length, (k) => set.makeTranslation(posts[k].x, posts[k].y + 2.1, posts[k].z + 0.5));
    const lanterns = many(new SphereGeometry(0.42, 10, 8), lanternPaper(), posts.length / 2, (k) => set.makeScale(1, 1.25, 1).setPosition(posts[k * 2].x, posts[k * 2].y + 4.5, posts[k * 2].z + 0.5));
    lanterns.castShadow = false;
    const homes = edges((k) => 7 + ((k * 7) % 4) * 2.2);
    const turn = (k: number) => set.makeRotationY(k * 1.3).setPosition(homes[k].x, homes[k].y - 0.4, homes[k].z + ((k * 5) % 3) * 2);
    many(new BoxGeometry(4, 3.4, 4).translate(0, 1.7, 0), new MeshStandardMaterial({ roughness: 0.9 }), homes.length, turn, (k) => ["#f3e2c0", "#e8c9a0", "#fff4dc"][k % 3]);
    many(new ConeGeometry(3.7, 2.2, 4).rotateY(Math.PI / 4).translate(0, 4.5, 0), new MeshStandardMaterial({ roughness: 0.6, flatShading: true }), homes.length, turn, (k) => ["#5a4a8a", "#8a3a3a", "#3d3566"][k % 3]);
  } else if (place.lining === "trees") {
    const trees = [...edges((k) => 1.6 + ((k * 7) % 3) * 0.7), ...edges((k) => 6 + ((k * 5) % 4) * 1.3), ...edges((k) => 13 + ((k * 3) % 5) * 2)];
    const tall = (k: number) => 0.8 + ((k * 5) % 4) * 0.2;
    const shift = (k: number) => ((k * 11) % 5) - 2;
    many(new CylinderGeometry(0.28, 0.4, 2.4, 6), new MeshStandardMaterial({ color: "#4a3122", roughness: 1 }), trees.length, (k) => set.makeTranslation(trees[k].x, trees[k].y + 1, trees[k].z + shift(k)));
    const leaves = new MeshStandardMaterial({ roughness: 1, flatShading: true });
    for (const [wide, high, up] of [[2, 3.4, 3.2], [1.5, 3, 5], [0.95, 2.4, 6.6]]) {
      many(new ConeGeometry(wide, high, 7), leaves, trees.length, (k) => set.makeScale(tall(k), tall(k), tall(k)).setPosition(trees[k].x, trees[k].y + up * tall(k), trees[k].z + shift(k)), (k) => ["#1f5c40", "#2a7a52", "#17503a"][k % 3]);
    }
  } else {
    const posts = edges(() => 0.3);
    many(new CylinderGeometry(0.1, 0.14, 2.4, 6), new MeshStandardMaterial({ color: "#2a2028" }), posts.length, (k) => set.makeTranslation(posts[k].x, posts[k].y + 1.2, posts[k].z));
    const flames = many(new SphereGeometry(0.34, 8, 6), new MeshBasicMaterial({ color: "#ffb14a" }), posts.length, (k) => set.makeScale(1, 1.5, 1).setPosition(posts[k].x, posts[k].y + 2.7, posts[k].z));
    flames.castShadow = false;
    const crags = [...edges((k) => 4 + ((k * 7) % 4) * 1.5), ...edges((k) => 14 + ((k * 3) % 5) * 3)];
    many(new ConeGeometry(2.4, 6, 5), new MeshStandardMaterial({ color: "#4a3f52", roughness: 1, flatShading: true }), crags.length, (k) => set.makeRotationY(k).scale(new Vector3(1, 0.6 + ((k * 3) % 5) * 0.25, 1)).setPosition(crags[k].x, crags[k].y + 1.4, crags[k].z + ((k * 5) % 4)));
  }

  // The island in each fork: stalls, a thicket or a ridge, by the place.
  const lumps: Matrix4[] = [];
  for (const fork of course.forks) {
    for (let along = fork.from + 0.12; along < fork.to; along += 0.16) {
      const y = -along * SEGMENT;
      lumps.push(new Matrix4().makeScale(islandAt(course, along), 1, 0.85).setPosition(middleAt(course, y), 0, y));
    }
  }
  const lump =
    place.lining === "banners" ? new BoxGeometry(2, 2.2, 2).translate(0, 1.1, 0)
    : place.lining === "trees" ? new SphereGeometry(1.15, 9, 7).translate(0, 1, 0)
    : new ConeGeometry(1.2, 3.4, 5).translate(0, 1.7, 0);
  const lumpColor = place.lining === "banners" ? "#d8362c" : place.lining === "trees" ? "#2a7a52" : "#5a5560";
  many(lump, new MeshStandardMaterial({ color: lumpColor, roughness: 0.9, flatShading: true }), lumps.length, (k) => lumps[k]);
  // Each stall gets a striped awning.
  if (place.lining === "banners") many(new BoxGeometry(2.3, 0.25, 2.3).translate(0, 2.4, 0), new MeshStandardMaterial({ roughness: 0.8 }), lumps.length, (k) => lumps[k], (k) => (k % 2 ? "#fff4dc" : "#f5c542"));

  // Mud stands a little proud of the paving; water lies flat and catches the light.
  many(new SphereGeometry(PATCH_R, 20, 8), new MeshStandardMaterial({ color: "#5c3a1e", roughness: 0.55 }), course.mud.length, (k) => set.makeScale(1, 0.07, 1).setPosition(course.mud[k].x, 0.02, course.mud[k].y)).castShadow = false;
  const flat = (list: { x: number; y: number }[], material: MeshStandardMaterial, height: number) =>
    (many(new CircleGeometry(PATCH_R, 32), material, list.length, (k) => set.makeRotationX(-Math.PI / 2).setPosition(list[k].x, height, list[k].y)).castShadow = false);
  flat(course.water, new MeshStandardMaterial({ color: "#3f9be0", roughness: 0.05, metalness: 0.35, transparent: true, opacity: 0.88 }), 0.05);
  const arrows = arrowTexture();
  flat(course.boosts, new MeshStandardMaterial({ map: arrows, emissive: "#ffb020", emissiveMap: arrows, emissiveIntensity: 0.7, roughness: 0.6 }), 0.06);

  many(new DodecahedronGeometry(ROCK_R * 1.15), new MeshStandardMaterial({ color: "#8a8791", roughness: 1, flatShading: true }), course.rocks.length, (k) => set.makeRotationY(k * 1.7).setPosition(course.rocks[k].x, ROCK_R * 0.7, course.rocks[k].y));

  const boulder = new MeshStandardMaterial({ color: "#6a4a3a", roughness: 1, flatShading: true });
  const rollers = course.rollers.map(() => {
    const roller = new Mesh(new DodecahedronGeometry(ROLLER_R * 1.2), boulder);
    roller.castShadow = true;
    group.add(roller);
    return roller;
  });

  const deer = course.deer.map(() => {
    const one = buildDeer();
    one.scale.setScalar((DEER_R / 0.65) * 0.9);
    group.add(one);
    return one;
  });

  // Gift boxes: a red cube tied with a gold ribbon.
  const wrap = new MeshStandardMaterial({ color: "#e5484d", roughness: 0.5 });
  const ribbon = new MeshStandardMaterial({ color: "#ffd23f", emissive: "#ffb020", emissiveIntensity: 0.5 });
  const boxes = course.boxes.map((at) => {
    const box = new Group();
    box.add(new Mesh(new BoxGeometry(0.9, 0.9, 0.9), wrap), new Mesh(new BoxGeometry(0.95, 0.95, 0.2), ribbon), new Mesh(new BoxGeometry(0.2, 0.95, 0.95), ribbon));
    box.traverse((thing) => (thing.castShadow = true));
    box.position.set(at.x, 1, at.y);
    group.add(box);
    return box;
  });

  const end = course.points[SEGMENTS];
  const gate = buildTorii();
  gate.scale.setScalar(0.75);
  gate.position.set(end.x, 0, end.y);
  gate.traverse((thing) => (thing.castShadow = true));
  group.add(gate);

  return { group, deer, boxes, rollers, place, arrows };
}

/** How high a thrown power is, `part` of the way through a flight of `reach`: out of the carriers' hands, up, and down to the ground. */
const arc = (reach: number, part: number) => 2.4 * (1 - part) + 0.4 * part + (2.5 + reach * 0.28) * 4 * part * (1 - part);
const DOTS = 18;
const SHADOW_REACH = 30;
const SHADOW_MAP = 2048;

/** The race, seen low from behind our shrine. Each stage is a different place. */
export function createScene(canvas: HTMLCanvasElement, seats: number, calm: boolean): GameScene<Carry, CarryEvent> {
  const renderer = createRenderer(canvas, true);
  const scene = new Scene();
  const fog = new Fog("#ffb87a", 40, 140);
  scene.fog = fog;
  const camera = new PerspectiveCamera(60, 1, 0.5, 700);
  const glow = glowTexture();

  const daylight = new HemisphereLight("#ffe2c0", "#4a6a5a", 2);
  scene.add(daylight);
  // The sun follows our shrine, so its shadows are sharp where the race is.
  const sun = new DirectionalLight("#ffd9a0", 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP);
  Object.assign(sun.shadow.camera, { left: -SHADOW_REACH, right: SHADOW_REACH, top: SHADOW_REACH, bottom: -SHADOW_REACH, near: 1, far: 140 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.05;
  scene.add(sun, sun.target);

  const earth = new MeshBasicMaterial({ color: "#3f7d5c" });
  const ground = new Mesh(new CircleGeometry(800, 32), earth);
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  // Far ahead, keeping their distance from the camera: a sun or moon in its own glow, a mountain
  // with ridges in front of it, clouds and stars. The mountain has snow at sunset, stands dark
  // over the forest, and burns at its top above the pass.
  const horizon = new Group();
  const far = (color: string, glowing = 0.35) => new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: glowing, roughness: 1, flatShading: true, fog: false });
  const orbPaint = new MeshBasicMaterial({ color: "#fff1c4", fog: false });
  const orb = new Mesh(new CircleGeometry(30, 40), orbPaint);
  orb.position.set(-70, 46, -470);
  const halo = new Sprite(new SpriteMaterial({ map: glow, color: "#fff1c4", blending: AdditiveBlending, depthWrite: false, fog: false, opacity: 0.8 }));
  halo.scale.setScalar(260);
  halo.position.set(-70, 46, -476);
  const peakPaint = far("#5a4a8a");
  const peak = new Mesh(new ConeGeometry(140, 130, 9), peakPaint);
  peak.position.set(80, 62, -440);
  const capPaint = far("#fff4ea", 0.6);
  const cap = new Mesh(new ConeGeometry(47.5, 44, 9), capPaint);
  cap.position.set(80, 105.5, -440);
  const ridgePaint = far("#3a2f66", 0.25);
  const ridges = [[-230, 70, -380], [-110, 42, -330], [210, 56, -350], [320, 84, -400], [-360, 96, -420]].map(([x, tall, z], i) => {
    const ridge = new Mesh(new ConeGeometry(tall * 1.9, tall, 6), ridgePaint);
    ridge.position.set(x, tall / 2 - 2, z);
    ridge.rotation.y = i;
    return ridge;
  });
  const cloudPaint = new MeshBasicMaterial({ color: "#ffd9c9", fog: false, transparent: true, opacity: 0.85 });
  const clouds = new Group();
  for (let i = 0; i < 9; i++) {
    for (let n = 0; n < 3; n++) {
      const puff = new Mesh(new SphereGeometry(16 + ((i * 7 + n * 5) % 9), 10, 8), cloudPaint);
      puff.scale.set(2.4, 0.5, 1);
      const turn = -1.1 + i * 0.28;
      puff.position.set(Math.sin(turn) * 420 + n * 26, 120 + ((i * 37) % 70) + (n % 2) * 6, -Math.cos(turn) * 420);
      clouds.add(puff);
    }
  }
  const dots = new Float32Array(240 * 3);
  for (let i = 0; i < 240; i++) {
    const [turn, up] = [Math.random() * Math.PI - Math.PI / 2, 0.12 + Math.random() * 0.8];
    dots.set([Math.sin(turn) * 560 * Math.cos(up), 560 * Math.sin(up), -Math.cos(turn) * 560 * Math.cos(up)], i * 3);
  }
  const starPaint = new PointsMaterial({ color: "#fff", size: 2, sizeAttenuation: false, fog: false, transparent: true, opacity: 0 });
  const stars = new Points(new BufferGeometry().setAttribute("position", new BufferAttribute(dots, 3)), starPaint);
  horizon.add(stars, orb, halo, peak, cap, ...ridges, clouds);
  scene.add(horizon);
  const FAR = [
    { orb: "#fff1c4", peak: "#5a4a8a", cap: "#fff4ea", ridge: "#4a3f7a" },
    { orb: "#e9fff2", peak: "#123a3a", cap: "#1f5a52", ridge: "#0f2f33" },
    { orb: "#ff7a2a", peak: "#1a0f1c", cap: "#ff5a1f", ridge: "#241018" },
  ];

  const ours = buildShrine("#d8362c", "#f5c542", SEAT_COLORS.slice(0, seats).map(buildFox));
  const theirs = buildShrine("#3d3566", "#b9b3d6", Array.from({ length: 4 }, buildTanuki));
  const arrows = SEAT_COLORS.slice(0, seats).map((color) => {
    const arrow = new Mesh(new ConeGeometry(0.24, 0.8, 3), new MeshBasicMaterial({ color }));
    arrow.rotation.order = "YXZ";
    ours.group.add(arrow);
    return arrow;
  });
  const mark = new Mesh(new RingGeometry(0.55, 0.72, 28), new MeshBasicMaterial({ color: "#fff", transparent: true, depthWrite: false }));
  mark.rotation.x = -Math.PI / 2;
  ours.group.add(mark);
  const oni = buildOni();
  const dread = new PointLight("#ff3a2a", 600, 60);
  dread.position.y = 6;
  oni.add(dread);
  scene.add(ours.group, theirs.group, oni);

  // Thrown powers in the air: a firework ball with a gold band, or a soft ball of mochi.
  const shots = Array.from({ length: 4 }, () => {
    const shot = new Group();
    const firework = new Group();
    firework.add(
      new Mesh(new SphereGeometry(0.5, 16, 12), new MeshStandardMaterial({ color: "#e5362c", emissive: "#ff3a1a", emissiveIntensity: 0.5, roughness: 0.4 })),
      new Mesh(new TorusGeometry(0.5, 0.07, 6, 20), new MeshStandardMaterial({ color: "#ffd23f", emissive: "#ffb020", emissiveIntensity: 0.6 })),
    );
    const mochi = new Mesh(new SphereGeometry(0.55, 16, 12), new MeshStandardMaterial({ color: "#ffe3ee", roughness: 0.35 }));
    shot.add(firework, mochi);
    shot.traverse((thing) => (thing.castShadow = true));
    scene.add(shot);
    return { shot, firework, mochi };
  });
  const mochi = Array.from({ length: 4 }, () => {
    const patch = new Mesh(new SphereGeometry(PATCH_R, 24, 10), new MeshStandardMaterial({ color: "#ffe3ee", roughness: 0.3 }));
    patch.receiveShadow = true;
    scene.add(patch);
    return patch;
  });

  // The aim of a power being pulled back: a line of dots along the arc it would fly, and a ring where it would land.
  const aimPaint = new MeshBasicMaterial({ color: "#fff", fog: false, transparent: true, opacity: 0.95 });
  const trail = new InstancedMesh(new SphereGeometry(0.24, 8, 6), aimPaint, DOTS);
  trail.frustumCulled = false;
  const target = new Mesh(new RingGeometry(0.82, 1, 48), new MeshBasicMaterial({ color: "#fff", fog: false, transparent: true, opacity: 0.9, depthWrite: false, side: DoubleSide }));
  target.rotation.x = -Math.PI / 2;
  target.position.y = 0.12;
  scene.add(trail, target);
  let pull: { x: number; y: number } | null = null;

  const sparks = createSparks(glow);
  const puffs = createPuffs(glow);
  scene.add(sparks.points, puffs.points);
  // A ring that spreads over the ground from a heave or a blast, and the light of a blast.
  const ring = () => {
    const wave = new Mesh(new RingGeometry(0.86, 1, 48), new MeshBasicMaterial({ color: "#fff", transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending }));
    wave.rotation.x = -Math.PI / 2;
    scene.add(wave);
    return { wave, age: 1 };
  };
  const [heave, blast] = [ring(), ring()];
  const flash = new PointLight("#ffb14a", 0, 70);
  scene.add(flash);

  let street: ReturnType<typeof buildStreet> | null = null;
  let stage = -1;
  let [time, shake, punch, tall, tallPx, baseFov] = [0, 0, 0, false, 600, 56];
  const eye = new Vector3();
  const look = new Vector3();
  const gaze = new Vector3();
  const spot = new Vector3();
  const set = new Matrix4();
  // The light's own left-right and up-down, so its shadows can be kept still on the ground as it follows the race.
  const [beam, across, upward] = [new Vector3(), new Vector3(), new Vector3()];

  /** Moves one shrine's model to where the rules say it is, turning, leaning and swinging as it goes. */
  function pose(model: ReturnType<typeof buildShrine>, shrine: Shrine, lead: number, dt: number) {
    const down = shrine.stun > 0;
    const m = model.motion;
    const [x, z] = down ? [shrine.x, shrine.y] : [shrine.x + shrine.vx * lead, shrine.y + shrine.vy * lead];
    const { position } = model.group;
    const ease = Math.min(dt * 20, 1);
    // A new stage starts back at the top of the street: jump there instead of sliding.
    const jumped = Math.abs(z - position.z) > 20;
    if (jumped) position.set(x, 0, z);
    else position.set(position.x + (x - position.x) * ease, 0, position.z + (z - position.z) * ease);

    // What it feels: the change in its speed, smoothed, pushes the body one way and swings what hangs the other.
    const soft = Math.min(dt * 6, 1);
    const [pushX, pushY] = jumped || !dt ? [0, 0] : [(shrine.vx - m.vx) / dt, (shrine.vy - m.vy) / dt];
    [m.vx, m.vy] = [shrine.vx, shrine.vy];
    m.pushX += (Math.max(-40, Math.min(40, pushX)) - m.pushX) * soft;
    m.pushY += (Math.max(-40, Math.min(40, pushY)) - m.pushY) * soft;
    // The tassels are pendulums: pulled back by a spring, slowed by the air, driven by the push.
    m.turnZ += (-70 * m.swingZ - 5 * m.turnZ + m.pushX * 1.1) * dt;
    m.turnX += (-70 * m.swingX - 5 * m.turnX - m.pushY * 1.1) * dt;
    m.swingZ = Math.max(-0.9, Math.min(0.9, m.swingZ + m.turnZ * dt));
    m.swingX = Math.max(-0.9, Math.min(0.9, m.swingX + m.turnX * dt));
    for (const tassel of model.tassels) tassel.rotation.set(m.swingX, 0, m.swingZ);

    const speed = Math.sqrt(shrine.vx * shrine.vx + shrine.vy * shrine.vy);
    // It faces the way it is going, within reason, and does not spin when it is knocked back.
    if (speed > 1.5 && shrine.vy < 0) m.yaw += (Math.max(-0.5, Math.min(0.5, Math.atan2(-shrine.vx, -shrine.vy))) - m.yaw) * Math.min(dt * 5, 1);
    model.group.rotation.y = m.yaw;
    m.stride += dt * (2 + speed * 1.1);

    const wobble = Math.min(shrine.tilt, 1);
    model.lifted.rotation.z = down ? 0.5 : wobble * 0.45 * Math.sin(time * 8) - m.pushX * 0.006 + m.swingZ * 0.12;
    model.lifted.rotation.x = down ? 0.15 : wobble * 0.2 * Math.cos(time * 6.5) + m.pushY * 0.005 + m.swingX * 0.12;
    model.lifted.position.y += ((down ? -1.1 : calm ? 0 : Math.abs(Math.sin(m.stride)) * 0.1) - model.lifted.position.y) * Math.min(dt * 12, 1);
    model.carriers.forEach(({ figure, tail, ears }, i) => {
      figure.position.y = down || calm ? 0 : Math.abs(Math.sin(m.stride * 2 + i * 1.6)) * (0.05 + Math.min(speed, 10) * 0.012);
      figure.rotation.x = down ? 0 : -Math.min(speed, 10) * 0.022;
      tail.rotation.y = calm ? 0 : Math.sin(m.stride * 1.4 + i * 1.3) * 0.45;
      for (const ear of ears) ear.rotation.x = wobble * 0.9;
    });
    model.shield.visible = shrine.shield > 0;
    model.shield.scale.setScalar(1 + Math.sin(time * 5) * 0.03);
    model.group.visible = !shrine.out;
    return speed;
  }

  /** What a shrine kicks up as it goes: spray in water, clods in mud, dust on the paving. */
  function kick(model: ReturnType<typeof buildShrine>, shrine: Shrine, course: Course, speed: number, dt: number) {
    if (calm || shrine.stun > 0 || shrine.out || speed < 2.5) return;
    const m = model.motion;
    m.dust += dt * speed * 1.6;
    if (m.dust < 1) return;
    m.dust = 0;
    const inside = (p: { x: number; y: number }) => (p.x - shrine.x) ** 2 + (p.y - shrine.y) ** 2 < PATCH_R * PATCH_R;
    const { x, z } = model.group.position;
    const [side, back] = [(Math.random() - 0.5) * 2.6, 1 + Math.random()];
    if (course.water.some(inside)) for (let n = 0; n < 3; n++) puffs.puff(x + side, 0.2, z + back, "#cfeaff", 0.35, 0.6, (Math.random() - 0.5) * 5, 3 + Math.random() * 3, 2, 0, 0.9, 14);
    else if (course.mud.some(inside)) puffs.puff(x + side, 0.2, z + back, "#5c3a1e", 0.45, 0.6, (Math.random() - 0.5) * 3, 2 + Math.random() * 2, 1.5, 0, 0.95, 12);
    else puffs.puff(x + side, 0.25, z + back, street!.place.stone, 0.7, 0.9, (Math.random() - 0.5) * 0.8, 0.7, 1.2, 2.2, 0.32);
  }

  return {
    resize(width, height) {
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      tall = camera.aspect < 0.8;
      baseFov = camera.fov = tall ? 72 : 56;
      tallPx = renderer.domElement.height;
      camera.updateProjectionMatrix();
    },

    aim(next) {
      pull = next;
    },

    event(event) {
      const mine = event.who === 0;
      const jolt = (amount: number) => !calm && mine && (shake = Math.max(shake, amount));
      if (event.kind === "knock" || event.kind === "ram") {
        sparks.spark(event.x, 1.4, event.y, "#fff1c4", 14, 7, 0.4);
        for (let n = 0; n < 4; n++) puffs.puff(event.x, 0.6, event.y, "#e8dcc4", 0.8, 0.7, (Math.random() - 0.5) * 3, 1 + Math.random(), (Math.random() - 0.5) * 3, 2.5, 0.4);
        jolt(Math.min(event.power / 9, 0.7));
      } else if (event.kind === "heave") {
        if (mine) {
          heave.age = 0;
          heave.wave.position.set(event.x, 0.1, event.y);
          if (!calm) punch = 9;
        }
        sparks.spark(event.x, 1, event.y, "#ffd23f", 24, 9, 0.5);
        for (let n = 0; n < 8; n++) puffs.puff(event.x + (Math.random() - 0.5) * 3, 0.3, event.y + 1.5, "#f3e6cc", 1, 1, (Math.random() - 0.5) * 4, 0.8, 3 + Math.random() * 2, 3, 0.4);
      } else if (event.kind === "drop") {
        for (let n = 0; n < 14; n++) puffs.puff(event.x, 0.3, event.y, "#d9c9a8", 1, 1.1, (Math.random() - 0.5) * 7, 0.6 + Math.random(), (Math.random() - 0.5) * 7, 3, 0.5);
        jolt(0.8);
      } else if (event.kind === "box") sparks.spark(event.x, 1.6, event.y, "#ffd23f", 16, 5, 0.6);
      else if (event.kind === "throw") sparks.spark(event.x, 2.4, event.y, "#ff9f3a", 10, 4, 0.35);
      else if (event.kind === "boom") {
        // A burst of colour, a ball of smoke that rolls up and thins, a ring over the ground and a flash of light.
        for (const color of ["#ff5a36", "#ffd23f", "#fff", "#8fd3ff"]) sparks.spark(event.x, 1.8, event.y, color, 22, 13, 0.8);
        for (let n = 0; n < 12; n++) puffs.puff(event.x + (Math.random() - 0.5) * 2, 0.8 + Math.random(), event.y + (Math.random() - 0.5) * 2, n % 3 ? "#5a5058" : "#ffb86a", 1.6, 1.3 + Math.random() * 0.6, (Math.random() - 0.5) * 4, 2 + Math.random() * 2.5, (Math.random() - 0.5) * 4, 4, 0.55);
        blast.age = 0;
        blast.wave.position.set(event.x, 0.12, event.y);
        flash.position.set(event.x, 3, event.y);
        flash.intensity = 900;
        // Felt in the camera if it hit us, and a little if it only landed close.
        const near = Math.hypot(event.x - ours.group.position.x, event.y - ours.group.position.z);
        if (!calm) shake = Math.max(shake, mine && event.power ? 1 : near < 12 ? 0.35 : 0);
      } else if (event.kind === "block" || event.kind === "charm") sparks.spark(event.x, 2.2, event.y, "#8fd3ff", 22, 6, 0.6);
      else if (event.kind === "mochi") {
        for (let n = 0; n < 10; n++) puffs.puff(event.x, 0.3, event.y, "#ffe3ee", 0.5, 0.6, (Math.random() - 0.5) * 8, 2 + Math.random() * 3, (Math.random() - 0.5) * 8, 0, 0.95, 14);
      } else if (event.kind === "salt") {
        sparks.spark(oni.position.x, 3, oni.position.z, "#fff", 40, 10, 0.8);
        for (let n = 0; n < 10; n++) puffs.puff(oni.position.x + (Math.random() - 0.5) * 4, 2 + Math.random() * 3, oni.position.z, "#fff", 1.4, 1.2, (Math.random() - 0.5) * 3, 1.5, 4, 3, 0.6);
      } else if (event.kind === "caught") {
        sparks.spark(event.x, 2, event.y, "#c2211c", 40, 9, 0.9);
        jolt(1);
      } else if (event.kind === "gate") {
        for (const [dx, color] of [[-4, "#ff5a36"], [0, "#ffd23f"], [4, "#8fd3ff"]] as const) sparks.spark(event.x + dx, 6, event.y - 2, color, 30, 9, 0.9);
      }
    },

    render(world, me, dt, lead) {
      time += dt;
      const course = courseFor(world.stage);
      if (world.stage !== stage) {
        if (street) {
          scene.remove(street.group);
          street.group.traverse((thing) => {
            const mesh = thing as Mesh;
            mesh.geometry?.dispose();
            for (const material of [mesh.material].flat()) {
              (material as MeshBasicMaterial | undefined)?.map?.dispose();
              material?.dispose();
            }
          });
        }
        stage = world.stage;
        street = buildStreet(stage);
        scene.add(street.group);
        // The place changes with the stage: sky, haze, ground, light and everything far away.
        const { place } = street;
        (scene.background as Texture | null)?.dispose();
        scene.background = skyTexture(place);
        fog.color.set(place.haze);
        fog.far = place.far;
        earth.color.set(place.ground).multiplyScalar(0.8);
        ground.position.y = place.floor;
        daylight.color.set(place.light);
        daylight.groundColor.set(place.dusk);
        daylight.intensity = place.glow;
        sun.color.set(place.sunColor);
        sun.intensity = place.sunPower;
        beam.set(place.sun[0], place.sun[1], place.sun[2]).normalize();
        across.set(0, 1, 0).cross(beam).normalize();
        upward.crossVectors(beam, across);
        const distant = FAR[Math.min(stage, FAR.length - 1)];
        orbPaint.color.set(distant.orb);
        halo.material.color.set(distant.orb);
        for (const [paint, color] of [[peakPaint, distant.peak], [capPaint, distant.cap], [ridgePaint, distant.ridge]] as const) {
          paint.color.set(color);
          paint.emissive.set(color);
        }
        cloudPaint.color.set(place.cloud);
        starPaint.opacity = place.stars;
      }
      street!.arrows.offset.y -= dt * 1.4;
      street!.boxes.forEach((box, k) => {
        box.visible = !(world.boxes & (1 << k));
        box.rotation.y = time * 1.6 + k;
        box.position.y = 1 + Math.sin(time * 3 + k) * 0.15;
      });
      street!.rollers.forEach((model, k) => {
        const at = rollerAt(course, k, world.tick + lead * TICK_RATE);
        model.position.set(at.x, ROLLER_R, at.y);
        model.rotation.x = time * 6;
        model.visible = islandAt(course, -at.y / SEGMENT) === 0;
        if (model.visible && !calm && Math.random() < dt * 14) puffs.puff(at.x, 0.3, at.y - 1, "#b8a89a", 0.9, 0.9, (Math.random() - 0.5) * 2, 0.8, -2, 2.5, 0.35);
      });
      street!.deer.forEach((model, k) => {
        const [now, soon] = [deerAt(course, k, world.tick + lead * TICK_RATE), deerAt(course, k, world.tick + 3)];
        model.position.set(now.x, calm ? 0 : Math.abs(Math.sin(time * 9 + k)) * 0.16, now.y);
        if (soon.x !== now.x || soon.y !== now.y) model.rotation.y = Math.atan2(now.x - soon.x, now.y - soon.y);
      });

      const [us, them] = world.shrines;
      kick(ours, us, course, pose(ours, us, lead, dt), dt);
      kick(theirs, them, course, pose(theirs, them, lead, dt), dt);
      const base = ours.group.position;

      const down = us.stun > 0;
      const [turnX, turnZ] = [Math.cos(ours.motion.yaw), Math.sin(ours.motion.yaw)];
      ours.carriers.forEach(({ figure }, i) => {
        const push = Math.hypot(world.pushX[i], world.pushY[i]);
        figure.visible = !world.gone[i];
        if (world.calls[i] > 0) figure.position.y = 0.5 * Math.abs(Math.sin(time * 16));
        arrows[i].visible = !world.gone[i] && push > 0.15 && !down;
        if (!arrows[i].visible) return;
        // The push is in the world's directions; the arrow sits on the shrine, which may have turned.
        const [wx, wz] = [world.pushX[i] / push, world.pushY[i] / push];
        const [dx, dz] = [wx * turnX - wz * turnZ, wx * turnZ + wz * turnX];
        // Out to the side of the carrier, where the shrine does not hide it.
        const out = figure.position.x < 0 ? -1.1 : 1.1;
        arrows[i].position.set(figure.position.x + out + dx * 0.9, 0.3, figure.position.z + dz * 0.9);
        arrows[i].rotation.set(Math.PI / 2, Math.atan2(dx, dz), 0);
        arrows[i].scale.setScalar(1 + push * 0.9);
      });
      mark.visible = me >= 0 && !world.gone[me];
      if (mark.visible) mark.position.set(ours.carriers[me].figure.position.x, 0.05, ours.carriers[me].figure.position.z);

      // The oni bounds along the middle of the street, trailing smoke.
      oni.position.set(middleAt(course, world.oni), calm ? 0 : Math.abs(Math.sin(time * 7)) * 0.9, world.oni);
      if (!calm && Math.random() < dt * 16) puffs.puff(oni.position.x + (Math.random() - 0.5) * 4, 1 + Math.random() * 4, world.oni + 1.5, "#4a1418", 2.2, 1.4, 0, 1.2, 3, 2.5, 0.5);

      world.shots.forEach((flying, i) => {
        const { shot, firework, mochi: ball } = shots[i];
        shot.visible = flying.ttl > 0;
        if (!shot.visible) return;
        const part = Math.min((flying.age + lead * TICK_RATE) / flying.ttl, 1);
        const reach = Math.hypot(flying.tx - flying.fx, flying.ty - flying.fy);
        shot.position.set(flying.fx + (flying.tx - flying.fx) * part, arc(reach, part), flying.fy + (flying.ty - flying.fy) * part);
        shot.rotation.set(time * 9, time * 5, 0);
        firework.visible = ITEMS[flying.item] === "firework";
        ball.visible = !firework.visible;
        // Mochi wobbles as it flies; a firework trails smoke and sparks from its fuse.
        ball.scale.set(1 + Math.sin(time * 18) * 0.12, 1 - Math.sin(time * 18) * 0.12, 1);
        if (!firework.visible) return;
        puffs.puff(shot.position.x, shot.position.y, shot.position.z, "#d8d0d4", 0.5, 0.7, 0, 0.4, 0, 1.6, 0.4);
        sparks.spark(shot.position.x, shot.position.y, shot.position.z, "#ffd23f", 1, 1.5, 0.25);
      });
      world.mochi.forEach((patch, i) => {
        mochi[i].visible = patch.ttl > 0;
        // It lands with a splat: wide and flat in a moment, with a little bounce.
        const age = Math.min((MOCHI_TICKS - patch.ttl) / 9, 1);
        const spread = 1 + Math.sin(age * Math.PI) * 0.18;
        mochi[i].scale.set(age * spread, 0.09 + (1 - age) * 0.4, age * spread);
        mochi[i].position.set(patch.x, 0.03, patch.y);
      });

      // The aim: dots that march along the arc from our shrine to where the power would land.
      const held = ITEMS[us.item];
      const aiming = pull && me >= 0 && !down && (held === "firework" || held === "mochi");
      trail.visible = target.visible = !!aiming;
      if (aiming) {
        const land = throwFrom(world, 0, pull!.x, pull!.y);
        const [dx, dz] = [land.x - us.x, land.y - us.y];
        const reach = Math.hypot(dx, dz);
        for (let n = 0; n < DOTS; n++) {
          const part = (n + ((time * 1.5) % 1)) / DOTS;
          trail.setMatrixAt(n, set.makeScale(1 - part * 0.4, 1 - part * 0.4, 1 - part * 0.4).setPosition(base.x + dx * part, arc(reach, part), base.z + dz * part));
        }
        trail.instanceMatrix.needsUpdate = true;
        const wide = held === "firework" ? BLAST_R : PATCH_R;
        target.position.set(base.x + dx, 0.12, base.z + dz);
        target.scale.setScalar(wide * (1 + Math.sin(time * 6) * 0.05));
        aimPaint.color.set(held === "firework" ? "#ffd23f" : "#ffc4d6");
        (target.material as MeshBasicMaterial).color.copy(aimPaint.color);
      }

      // In the rival's wake: streaks of wind show the tow.
      if (!calm && us.y - them.y > 2.4 && us.y - them.y < 9 && Math.abs(them.x - us.x) < 2.4) sparks.spark(us.x, 1.5, us.y - 1, "#fff", 2, 3, 0.25);

      // What drifts in the air ahead: petals at the festival, fireflies in the forest, embers on the mountain.
      if (!calm && Math.random() < dt * 14) {
        const [x, y, z] = [camera.position.x + (Math.random() - 0.5) * 36, 1 + Math.random() * 9, camera.position.z - 6 - Math.random() * 40];
        if (stage === 0) puffs.puff(x, y, z, street!.place.air, 0.3, 4, 0.8 + Math.random(), -0.7, 0.5, 0, 0.95);
        else if (stage === 1) puffs.puff(x, y * 0.5, z, street!.place.air, 0.28, 3, Math.random() - 0.5, 0.2, Math.random() - 0.5, 0, 1);
        else puffs.puff(x, y * 0.4, z, street!.place.air, 0.26, 3.5, Math.random() - 0.5, 1.6 + Math.random(), 0, 0, 1);
      }

      for (const [one, reach] of [[heave, 9], [blast, BLAST_R * 2.2]] as const) {
        one.age = Math.min(one.age + dt * 1.8, 1);
        // Fast at first and slowing, the way a real ripple spreads.
        one.wave.scale.setScalar(1 + (1 - (1 - one.age) ** 3) * reach);
        (one.wave.material as MeshBasicMaterial).opacity = (1 - one.age) * 0.8;
      }
      flash.intensity *= Math.exp(-dt * 7);
      sparks.update(dt);
      puffs.update(dt);
      clouds.rotation.y = time * 0.004;

      // The sun keeps to our shrine, in whole steps of its own shadow map so the shadows do not crawl.
      const step = (SHADOW_REACH * 2) / SHADOW_MAP;
      spot.copy(across).multiplyScalar(Math.round(base.dot(across) / step) * step).addScaledVector(upward, Math.round(base.dot(upward) / step) * step).addScaledVector(beam, base.dot(beam));
      sun.target.position.copy(spot);
      sun.position.copy(spot).addScaledVector(beam, 60);

      // The camera rides behind: it trails a little, leans into a swerve, and its view widens with speed.
      // The ground shaking is felt in it too: a tremor in the warning, a heave in the quake.
      const quake = quakeAt(course, world.tick);
      if (!calm && quake) shake = Math.max(shake, quake === 2 ? 0.9 : 0.25);
      shake *= Math.exp(-dt * 9);
      punch *= Math.exp(-dt * 4);
      const jolt = shake * Math.sin(time * 70);
      const speed = Math.hypot(us.vx, us.vy);
      const first = camera.position.lengthSq() === 0 || Math.abs(camera.position.z - base.z) > 40;
      eye.set(base.x - (calm ? 0 : ours.motion.vx * 0.1) + jolt, (tall ? 7.2 : 5.6) + jolt * 0.5, base.z + (tall ? 10.5 : 10.5));
      gaze.set(base.x + (calm ? 0 : ours.motion.vx * 0.22), 2.2, base.z - 12);
      camera.position.lerp(eye, first ? 1 : 1 - Math.exp(-dt * 8));
      look.lerp(gaze, first ? 1 : 1 - Math.exp(-dt * 10));
      camera.lookAt(look);
      if (!calm) camera.rotateZ(-ours.motion.pushX * 0.0012 - jolt * 0.01);
      camera.fov += (baseFov + (calm ? 0 : Math.min(speed * 0.55, 7) + punch) - camera.fov) * Math.min(dt * 5, 1);
      camera.updateProjectionMatrix();
      puffs.fit(tallPx, camera.fov);
      horizon.position.set(camera.position.x, street!.place.floor < -1 ? -6 : 0, camera.position.z);
      renderer.render(scene, camera);
    },

    tag(seat, width, height) {
      const figure = ours.carriers[seat]?.figure;
      if (!figure?.visible) return null;
      figure.getWorldPosition(spot);
      spot.y = 1.9;
      spot.project(camera);
      return { x: ((spot.x + 1) / 2) * width, y: ((1 - spot.y) / 2) * height };
    },

    dispose: () => disposeScene(scene, renderer),
  };
}
