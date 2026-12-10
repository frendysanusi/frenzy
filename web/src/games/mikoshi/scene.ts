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
  type Texture,
  RepeatWrapping,
  RingGeometry,
  Scene,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from "three";
import { type Carry, type CarryEvent, DEER_R, PATCH_R, ROCK_R, ROLLER_R, type Shrine, courseFor, deerAt, islandAt, middleAt, quakeAt, rollerAt } from "@frenzy/shared";
import { SEAT_COLORS, buildTorii, createRenderer, createSparks, disposeScene, glowTexture, lanternPaper, paint } from "../art";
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

/** How each stage looks: its sky from top to horizon, its haze, its ground and paving, and what lines the street. */
const PLACES = [
  // The festival street at sunset.
  { sky: ["#27356f", "#8a4f9e", "#f0755a", "#ffc56b", "#ffe9a8"], haze: "#ffb87a", far: 140, ground: "#3f7d5c", stone: "#e6cfa6", joint: "#c9ad7e", curb: "#3f7d5c", light: "#ffe2c0", lining: "banners" },
  // The deer forest after rain, in the last light.
  { sky: ["#0d2233", "#17454f", "#2f7a72", "#8fd0a8", "#c9efcf"], haze: "#7fbfa6", far: 95, ground: "#1f4d3a", stone: "#b89a6a", joint: "#94784c", curb: "#2f6b4a", light: "#cfeedd", lining: "trees" },
  // The mountain pass at night, under a restless volcano.
  { sky: ["#0c0714", "#2a0d1c", "#7a1a1e", "#e8521f", "#ffb14a"], haze: "#5a1a1c", far: 110, ground: "#2a2028", stone: "#8f8a97", joint: "#6c6775", curb: "#c2211c", light: "#ffc9a8", lining: "torches" },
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
    c.fillStyle = place.curb;
    c.fillRect(0, 0, 6, 128);
    c.fillRect(122, 0, 6, 128);
  });
  paving.wrapT = RepeatWrapping;
  return paving;
};

/** A fast strip: arrows pointing up the street. */
const arrowTexture = () =>
  paint(64, 64, (c) => {
    c.fillStyle = "#ffe14d";
    c.fillRect(0, 0, 64, 64);
    c.strokeStyle = "#ff7a1f";
    c.lineWidth = 8;
    for (const y of [20, 44]) {
      c.beginPath();
      c.moveTo(12, y + 10);
      c.lineTo(32, y - 8);
      c.lineTo(52, y + 10);
      c.stroke();
    }
  });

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

/** A shrine on its poles with carriers under it. `lifted` is the part that sways and drops. */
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
  carriers.forEach(({ figure }, i) => {
    figure.position.set(POSTS[i % POSTS.length][0], 0, POSTS[i % POSTS.length][1]);
    group.add(figure);
  });
  const shield = new Mesh(new SphereGeometry(2.6, 20, 14), new MeshBasicMaterial({ color: "#8fd3ff", transparent: true, opacity: 0.25, depthWrite: false }));
  shield.position.y = 1.8;
  const shadow = new Mesh(new CircleGeometry(2.3, 28), new MeshBasicMaterial({ color: "#000", transparent: true, opacity: 0.28, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  group.add(lifted, shield, shadow);
  return { group, lifted, carriers, shield };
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
  return deer;
}

/** Everything that belongs to one stage's street. Rebuilt when the stage changes. */
function buildStreet(stage: number) {
  const course = courseFor(stage);
  const place = PLACES[Math.min(stage, PLACES.length - 1)];
  const group = new Group();
  const { points } = course;
  const set = new Matrix4();
  const tint = new Color();

  // The paving: a ribbon along the middle line, wider through each fork.
  const spots: number[] = [];
  const marks: number[] = [];
  const faces: number[] = [];
  const edges: [number, number][] = [];
  let travelled = 0;
  points.forEach((point, i) => {
    const [before, after] = [points[Math.max(i - 1, 0)], points[Math.min(i + 1, points.length - 1)]];
    const length = Math.hypot(after.x - before.x, after.y - before.y);
    const [nx, ny] = [-(after.y - before.y) / length, (after.x - before.x) / length];
    const half = course.halves[i];
    if (i) travelled += Math.hypot(point.x - points[i - 1].x, point.y - points[i - 1].y);
    for (const side of [-1, 1]) {
      spots.push(point.x + nx * side * half, 0, point.y + ny * side * half);
      marks.push(side < 0 ? 0 : 1, travelled / 5);
      edges.push([point.x + nx * side * (half + 0.9), point.y + ny * side * (half + 0.9)]);
    }
    if (i) faces.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
  });
  const paving = new BufferGeometry();
  paving.setAttribute("position", new BufferAttribute(new Float32Array(spots), 3));
  paving.setAttribute("uv", new BufferAttribute(new Float32Array(marks), 2));
  paving.setIndex(faces);
  paving.computeVertexNormals();
  group.add(new Mesh(paving, new MeshStandardMaterial({ map: pavingTexture(place), roughness: 0.9 })));

  // What lines the street: festival banners, forest trees, or torches on the mountain.
  if (place.lining === "banners") {
    const banners = new InstancedMesh(new BoxGeometry(0.12, 2.6, 0.9), new MeshBasicMaterial(), edges.length);
    const poles = new InstancedMesh(new CylinderGeometry(0.06, 0.06, 4.2, 6), new MeshStandardMaterial({ color: "#3a2418" }), edges.length);
    const lanterns = new InstancedMesh(new SphereGeometry(0.42, 10, 8), lanternPaper(), Math.ceil(edges.length / 2));
    edges.forEach(([x, z], i) => {
      banners.setMatrixAt(i, set.makeTranslation(x, 2.9, z));
      banners.setColorAt(i, tint.set(BANNERS[(i >> 1) % BANNERS.length]));
      poles.setMatrixAt(i, set.makeTranslation(x, 2.1, z + 0.5));
      if (i % 2 === 0) lanterns.setMatrixAt(i / 2, set.makeScale(1, 1.25, 1).setPosition(x, 4.5, z + 0.5));
    });
    group.add(banners, poles, lanterns);
  } else if (place.lining === "trees") {
    const crowns = new InstancedMesh(new ConeGeometry(1.8, 5.5, 7), new MeshStandardMaterial({ color: "#1f5c40", roughness: 1, flatShading: true }), edges.length * 2);
    const trunks = new InstancedMesh(new CylinderGeometry(0.28, 0.36, 2, 6), new MeshStandardMaterial({ color: "#4a3122" }), edges.length * 2);
    edges.forEach(([x, z], i) => {
      for (const row of [0, 1]) {
        const out = (i % 2 ? 1 : -1) * (1 + row * 3.4 + ((i * 7) % 3) * 0.4);
        const [tx, tz, tall] = [x + out, z + row * 4 - 2, 0.8 + ((i * 5 + row) % 4) * 0.18];
        crowns.setMatrixAt(i * 2 + row, set.makeScale(tall, tall, tall).setPosition(tx, 1.6 + 2.75 * tall, tz));
        trunks.setMatrixAt(i * 2 + row, set.makeTranslation(tx, 1, tz));
      }
    });
    group.add(crowns, trunks);
  } else {
    const posts = new InstancedMesh(new CylinderGeometry(0.1, 0.14, 2.4, 6), new MeshStandardMaterial({ color: "#2a2028" }), edges.length);
    const flames = new InstancedMesh(new SphereGeometry(0.34, 8, 6), new MeshBasicMaterial({ color: "#ffb14a" }), edges.length);
    const crags = new InstancedMesh(new ConeGeometry(2.2, 5, 5), new MeshStandardMaterial({ color: "#3a3040", roughness: 1, flatShading: true }), edges.length);
    edges.forEach(([x, z], i) => {
      const out = i % 2 ? 1 : -1;
      posts.setMatrixAt(i, set.makeTranslation(x, 1.2, z));
      flames.setMatrixAt(i, set.makeScale(1, 1.5, 1).setPosition(x, 2.7, z));
      crags.setMatrixAt(i, set.makeScale(1, 0.7 + ((i * 3) % 5) * 0.2, 1).setPosition(x + out * (3 + ((i * 7) % 4)), 1.6, z + 3));
    });
    group.add(posts, flames, crags);
  }

  // The island in each fork: stalls, a thicket or a ridge, by the place.
  const lumps: Matrix4[] = [];
  for (const fork of course.forks) {
    for (let along = fork.from + 0.12; along < fork.to; along += 0.16) {
      const y = -along * 11;
      const wide = islandAt(course, along);
      lumps.push(new Matrix4().makeScale(wide, 1, 0.85).setPosition(middleAt(course, y), 0, y));
    }
  }
  const lump =
    place.lining === "banners" ? new BoxGeometry(2, 2.2, 2).translate(0, 1.1, 0)
    : place.lining === "trees" ? new SphereGeometry(1.15, 9, 7).translate(0, 1, 0)
    : new ConeGeometry(1.2, 3.4, 5).translate(0, 1.7, 0);
  const lumpColor = place.lining === "banners" ? "#d8362c" : place.lining === "trees" ? "#2a7a52" : "#5a5560";
  const island = new InstancedMesh(lump, new MeshStandardMaterial({ color: lumpColor, roughness: 0.9, flatShading: true }), Math.max(lumps.length, 1));
  island.count = lumps.length;
  lumps.forEach((at, i) => island.setMatrixAt(i, at));
  group.add(island);
  if (place.lining === "banners") {
    // Each stall gets a striped awning.
    const awnings = new InstancedMesh(new BoxGeometry(2.3, 0.25, 2.3).translate(0, 2.4, 0), new MeshBasicMaterial(), Math.max(lumps.length, 1));
    awnings.count = lumps.length;
    lumps.forEach((at, i) => {
      awnings.setMatrixAt(i, at);
      awnings.setColorAt(i, tint.set(i % 2 ? "#fff4dc" : "#f5c542"));
    });
    group.add(awnings);
  }

  const flat = (list: { x: number; y: number }[], material: MeshBasicMaterial, height: number) => {
    const discs = new InstancedMesh(new CircleGeometry(PATCH_R, 28), material, Math.max(list.length, 1));
    discs.count = list.length;
    list.forEach((p, i) => discs.setMatrixAt(i, set.makeRotationX(-Math.PI / 2).setPosition(p.x, height, p.y)));
    group.add(discs);
  };
  flat(course.mud, new MeshBasicMaterial({ color: "#6b4423" }), 0.04);
  flat(course.water, new MeshBasicMaterial({ color: "#4aa8e8" }), 0.05);
  flat(course.boosts, new MeshBasicMaterial({ map: arrowTexture() }), 0.06);

  const rocks = new InstancedMesh(new DodecahedronGeometry(ROCK_R * 1.15), new MeshStandardMaterial({ color: "#8a8791", roughness: 1, flatShading: true }), Math.max(course.rocks.length, 1));
  rocks.count = course.rocks.length;
  course.rocks.forEach((rock, i) => rocks.setMatrixAt(i, set.makeRotationY(i * 1.7).setPosition(rock.x, ROCK_R * 0.7, rock.y)));
  group.add(rocks);

  const boulder = new MeshStandardMaterial({ color: "#6a4a3a", roughness: 1, flatShading: true });
  const rollers = course.rollers.map(() => {
    const roller = new Mesh(new DodecahedronGeometry(ROLLER_R * 1.2), boulder);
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
  const ribbon = new MeshBasicMaterial({ color: "#ffd23f" });
  const boxes = course.boxes.map((at) => {
    const box = new Group();
    box.add(new Mesh(new BoxGeometry(0.9, 0.9, 0.9), wrap), new Mesh(new BoxGeometry(0.95, 0.95, 0.2), ribbon), new Mesh(new BoxGeometry(0.2, 0.95, 0.95), ribbon));
    box.position.set(at.x, 1, at.y);
    group.add(box);
    return box;
  });

  const end = points[points.length - 1];
  const gate = buildTorii();
  gate.scale.setScalar(0.75);
  gate.position.set(end.x, 0, end.y);
  group.add(gate);

  return { group, deer, boxes, rollers, place };
}

/** The race, seen low from behind our shrine. Each stage is a different place. */
export function createScene(canvas: HTMLCanvasElement, seats: number, calm: boolean): GameScene<Carry, CarryEvent> {
  const renderer = createRenderer(canvas);
  const scene = new Scene();
  const fog = new Fog("#ffb87a", 40, 140);
  scene.fog = fog;
  const camera = new PerspectiveCamera(60, 1, 0.5, 600);
  const glow = glowTexture();

  const daylight = new HemisphereLight("#ffe2c0", "#4a6a5a", 2.2);
  scene.add(daylight);
  const sun = new DirectionalLight("#ffd9a0", 2);
  sun.position.set(-8, 14, -20);
  scene.add(sun);

  const earth = new MeshBasicMaterial({ color: "#3f7d5c" });
  const ground = new Mesh(new CircleGeometry(700, 32), earth);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.3;
  scene.add(ground);

  // Far ahead: a sun or moon and a mountain, which keep their distance from the camera. The mountain
  // has snow at sunset, stands dark over the forest, and burns at its top above the pass.
  const horizon = new Group();
  const orbPaint = new MeshBasicMaterial({ color: "#fff1c4", fog: false });
  const orb = new Mesh(new CircleGeometry(34, 40), orbPaint);
  orb.position.set(-60, 34, -400);
  const peakPaint = new MeshBasicMaterial({ color: "#5a4a8a", fog: false });
  const peak = new Mesh(new ConeGeometry(130, 120, 5), peakPaint);
  peak.position.set(70, 58, -430);
  const capPaint = new MeshBasicMaterial({ color: "#fff4ea", fog: false });
  const cap = new Mesh(new ConeGeometry(44, 40, 5), capPaint);
  cap.position.set(70, 99, -430);
  horizon.add(orb, peak, cap);
  scene.add(horizon);
  const FAR = [
    { orb: "#fff1c4", peak: "#5a4a8a", cap: "#fff4ea" },
    { orb: "#e9fff2", peak: "#123a3a", cap: "#1f5a52" },
    { orb: "#ff7a2a", peak: "#1a0f1c", cap: "#ff5a1f" },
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
  mark.position.y = 0.05;
  ours.group.add(mark);
  const oni = buildOni();
  const dread = new PointLight("#ff3a2a", 600, 60);
  dread.position.y = 6;
  oni.add(dread);
  scene.add(ours.group, theirs.group, oni);

  const rockets = Array.from({ length: 4 }, () => {
    const rocket = new Mesh(new ConeGeometry(0.3, 1.3, 8), new MeshBasicMaterial({ color: "#ff5a36" }));
    rocket.rotation.x = -Math.PI / 2;
    scene.add(rocket);
    return rocket;
  });
  const mochi = Array.from({ length: 4 }, () => {
    const patch = new Mesh(new CircleGeometry(PATCH_R, 26), new MeshBasicMaterial({ color: "#ffe3ee" }));
    patch.rotation.x = -Math.PI / 2;
    patch.position.y = 0.07;
    scene.add(patch);
    return patch;
  });

  const sparks = createSparks(glow);
  scene.add(sparks.points);
  // A flash that spreads from our shrine on a heave.
  const wave = new Mesh(new RingGeometry(0.9, 1, 48), new MeshBasicMaterial({ color: "#fff", transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending }));
  wave.rotation.x = -Math.PI / 2;
  scene.add(wave);

  let street: ReturnType<typeof buildStreet> | null = null;
  let stage = -1;
  let [time, shake, waveAge, tall] = [0, 0, 1, false];
  const eye = new Vector3();
  const spot = new Vector3();

  /** Moves one shrine's model to where the rules say it is, swaying by its tilt. */
  function pose(model: ReturnType<typeof buildShrine>, shrine: Shrine, lead: number, dt: number) {
    const down = shrine.stun > 0;
    const [x, z] = down ? [shrine.x, shrine.y] : [shrine.x + shrine.vx * lead, shrine.y + shrine.vy * lead];
    const { position } = model.group;
    const ease = Math.min(dt * 20, 1);
    // A new stage starts back at the top of the street: jump there instead of sliding.
    if (Math.abs(z - position.z) > 20) position.set(x, 0, z);
    else position.set(position.x + (x - position.x) * ease, 0, position.z + (z - position.z) * ease);
    const speed = Math.sqrt(shrine.vx * shrine.vx + shrine.vy * shrine.vy);
    model.lifted.rotation.z = down ? 0.5 : shrine.tilt * 0.45 * Math.sin(time * 8);
    model.lifted.rotation.x = down ? 0.15 : shrine.tilt * 0.2 * Math.cos(time * 6.5);
    model.lifted.position.y = down ? -1.1 : calm ? 0 : Math.abs(Math.sin(time * (3 + speed * 0.5))) * 0.12;
    model.carriers.forEach(({ figure, tail, ears }, i) => {
      figure.position.y = down || calm ? 0 : Math.abs(Math.sin(time * (6 + speed) + i * 1.6)) * 0.14;
      tail.rotation.y = calm ? 0 : Math.sin(time * (4 + speed) + i * 1.3) * 0.45;
      for (const ear of ears) ear.rotation.x = Math.min(shrine.tilt, 1) * 0.9;
    });
    model.shield.visible = shrine.shield > 0;
    model.group.visible = !shrine.out;
  }

  return {
    resize(width, height) {
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      tall = camera.aspect < 0.8;
      camera.fov = tall ? 72 : 56;
      camera.updateProjectionMatrix();
    },

    event(event) {
      const mine = event.who === 0;
      const jolt = (amount: number) => !calm && mine && (shake = Math.max(shake, amount));
      if (event.kind === "knock" || event.kind === "ram") {
        sparks.spark(event.x, 1.4, event.y, "#fff1c4", 14, 7, 0.4);
        jolt(Math.min(event.power / 9, 0.7));
      } else if (event.kind === "heave") {
        if (mine) [waveAge, wave.position.x, wave.position.y, wave.position.z] = [0, event.x, 0.1, event.y];
        sparks.spark(event.x, 1, event.y, "#ffd23f", 24, 9, 0.5);
      } else if (event.kind === "drop") {
        sparks.spark(event.x, 0.5, event.y, "#d9c9a8", 26, 5, 0.6);
        jolt(0.8);
      } else if (event.kind === "box") sparks.spark(event.x, 1.6, event.y, "#ffd23f", 16, 5, 0.6);
      else if (event.kind === "rocket") sparks.spark(event.x, 2, event.y, "#ff9f3a", 14, 6, 0.4);
      else if (event.kind === "boom") {
        for (const color of ["#ff5a36", "#ffd23f", "#fff"]) sparks.spark(event.x, 2.2, event.y, color, 22, 11, 0.7);
        jolt(1);
      } else if (event.kind === "block" || event.kind === "charm") sparks.spark(event.x, 2.2, event.y, "#8fd3ff", 22, 6, 0.6);
      else if (event.kind === "mochi") sparks.spark(event.x, 0.6, event.y + 2, "#ffe3ee", 14, 4, 0.5);
      else if (event.kind === "salt") sparks.spark(oni.position.x, 3, oni.position.z, "#fff", 40, 10, 0.8);
      else if (event.kind === "caught") {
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
          street.group.traverse((thing) => (thing as Mesh).geometry?.dispose());
        }
        stage = world.stage;
        street = buildStreet(stage);
        scene.add(street.group);
        // The place changes with the stage: sky, haze, ground, light and the far mountain.
        const { place } = street;
        (scene.background as Texture | null)?.dispose();
        scene.background = skyTexture(place);
        fog.color.set(place.haze);
        fog.far = place.far;
        earth.color.set(place.ground);
        daylight.color.set(place.light);
        const far = FAR[Math.min(stage, FAR.length - 1)];
        orbPaint.color.set(far.orb);
        peakPaint.color.set(far.peak);
        capPaint.color.set(far.cap);
      }
      street!.boxes.forEach((box, k) => {
        box.visible = !(world.boxes & (1 << k));
        box.rotation.y = time * 1.6 + k;
        box.position.y = 1 + Math.sin(time * 3 + k) * 0.15;
      });
      street!.rollers.forEach((model, k) => {
        const at = rollerAt(course, k, world.tick);
        model.position.set(at.x, ROLLER_R, at.y);
        model.rotation.x = time * 6;
        model.visible = islandAt(course, -at.y / 11) === 0;
      });
      street!.deer.forEach((model, k) => {
        const [now, soon] = [deerAt(course, k, world.tick), deerAt(course, k, world.tick + 3)];
        model.position.set(now.x, 0, now.y);
        if (soon.x !== now.x || soon.y !== now.y) model.rotation.y = Math.atan2(now.x - soon.x, now.y - soon.y);
      });

      pose(ours, world.shrines[0], lead, dt);
      pose(theirs, world.shrines[1], lead, dt);

      const down = world.shrines[0].stun > 0;
      ours.carriers.forEach(({ figure }, i) => {
        const push = Math.hypot(world.pushX[i], world.pushY[i]);
        figure.visible = !world.gone[i];
        if (world.calls[i] > 0) figure.position.y = 0.5 * Math.abs(Math.sin(time * 16));
        arrows[i].visible = !world.gone[i] && push > 0.15 && !down;
        if (!arrows[i].visible) return;
        const [dx, dz] = [world.pushX[i] / push, world.pushY[i] / push];
        // Out to the side of the carrier, where the shrine does not hide it.
        const out = figure.position.x < 0 ? -1.1 : 1.1;
        arrows[i].position.set(figure.position.x + out + dx * 0.9, 0.3, figure.position.z + dz * 0.9);
        arrows[i].rotation.set(Math.PI / 2, Math.atan2(dx, dz), 0);
        arrows[i].scale.setScalar(1 + push * 0.9);
      });
      mark.visible = me >= 0 && !world.gone[me];
      if (mark.visible) mark.position.set(ours.carriers[me].figure.position.x, 0.05, ours.carriers[me].figure.position.z);

      // The oni bounds along the middle of the street.
      oni.position.set(middleAt(course, world.oni), calm ? 0 : Math.abs(Math.sin(time * 7)) * 0.9, world.oni);

      world.rockets.forEach((rocket, i) => {
        rockets[i].visible = rocket.ttl > 0;
        if (!rockets[i].visible) return;
        rockets[i].position.set(middleAt(course, rocket.y) + rocket.off, 1.6, rocket.y);
        rockets[i].rotation.x = rocket.dir < 0 ? -Math.PI / 2 : Math.PI / 2;
        sparks.spark(rockets[i].position.x, 1.6, rocket.y, "#ffd23f", 2, 1.5, 0.3);
      });
      world.mochi.forEach((patch, i) => {
        mochi[i].visible = patch.ttl > 0;
        mochi[i].position.set(patch.x, 0.07, patch.y);
      });

      // In the rival's wake: streaks of wind show the tow.
      const [us, them] = world.shrines;
      if (!calm && us.y - them.y > 2.4 && us.y - them.y < 9 && Math.abs(them.x - us.x) < 2.4) sparks.spark(us.x, 1.5, us.y - 1, "#fff", 2, 3, 0.25);

      waveAge = Math.min(waveAge + dt * 1.8, 1);
      wave.scale.setScalar(1 + waveAge * 9);
      (wave.material as MeshBasicMaterial).opacity = (1 - waveAge) * 0.8;
      sparks.update(dt);

      // The ground shaking is felt in the camera: a tremor in the warning, a heave in the quake.
      const quake = quakeAt(course, world.tick);
      if (!calm && quake) shake = Math.max(shake, quake === 2 ? 0.9 : 0.25);
      shake *= Math.exp(-dt * 9);
      const jolt = shake * Math.sin(time * 70);
      const base = ours.group.position;
      eye.set(base.x + jolt, (tall ? 7.5 : 6) + jolt * 0.5, base.z + (tall ? 10.5 : 11));
      camera.position.lerp(eye, camera.position.lengthSq() ? Math.min(dt * 9, 1) : 1);
      camera.lookAt(base.x, 2, base.z - 12);
      horizon.position.set(camera.position.x, 0, camera.position.z);
      renderer.render(scene, camera);
    },

    tag(seat, width, height) {
      const figure = ours.carriers[seat]?.figure;
      if (!figure?.visible) return null;
      spot.set(figure.position.x, 1.9, figure.position.z).add(ours.group.position).project(camera);
      return { x: ((spot.x + 1) / 2) * width, y: ((1 - spot.y) / 2) * height };
    },

    dispose: () => disposeScene(scene, renderer),
  };
}
