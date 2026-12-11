import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DodecahedronGeometry,
  DoubleSide,
  Fog,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Points,
  PointsMaterial,
  Quaternion,
  RepeatWrapping,
  RingGeometry,
  Scene,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  type Texture,
  TorusGeometry,
  Vector3,
} from "three";
import { BUMPER_OUT, BUMPER_R, DASH_TICKS, type Hit, WIND_MAX, type World, radiusAt, shrinkWarning, tiltAt } from "@frenzy/shared";
import { SEAT_COLORS, buildTorii, createDoll, createPuffs, createRenderer, createSparks, disposeScene, glowTexture, lanternPaper, paint } from "../art";
import type { GameScene } from "../kit";

const PETALS = 160;
/** How far below the ring the water lies. */
const WATER = -7;
/** The four tassels that hang at the corners of a sumo ring, one colour for each season. */
const TASSELS = ["#2f9e5a", "#d8362c", "#fff4dc", "#1c1420"];

/**
 * How each ring looks. `sky` runs from the top of the sky, through the horizon, down into its
 * reflection. `water` runs from under the ring outward. `side` is the wall of the ring.
 */
const RINGS = [
  // The still ring: clay and straw on a lake at night.
  { sky: ["#0a0826", "#2b1560", "#7a2f7c", "#e0668a", "#2a1a66", "#0c0a2a"], haze: "#3a1f6e", water: ["#6a4fd0", "#3b2a96", "#241a6e", "#1a1250"], moon: "#fff6dc", sky2: "#fff0e0", dusk: "#5a3a8a", glow: 2, sun: "#fff6e6", side: "#c8743f", rope: "#fff3cf", petal: "#ffb7d5" },
  // The spinning ring: the skin of a great drum, at sunset.
  { sky: ["#2a1a5e", "#7a2f7c", "#ff7a59", "#ffc56b", "#5a2458", "#1c1030"], haze: "#8a4460", water: ["#ff9a6a", "#a8456a", "#5a2458", "#3a1846"], moon: "#ffd08a", sky2: "#ffe0c0", dusk: "#6a3a5a", glow: 2.1, sun: "#ffc890", side: "#7a3b1e", rope: "#2a1a1a", petal: "#ffd98a" },
  // The tilting ring: a lacquer dish balanced on a rock, under a storm.
  { sky: ["#04121a", "#0d2c38", "#1f5a62", "#6fb8a8", "#123038", "#081a22"], haze: "#12343c", water: ["#3f9a9a", "#1f5a66", "#123a48", "#0a2530"], moon: "#e4fff4", sky2: "#d8fff0", dusk: "#1a3a44", glow: 1.9, sun: "#dffcf0", side: "#1c1420", rope: "#f5c542", petal: "#cfeaff" },
] as const;
type Ring = (typeof RINGS)[number];

const skyTexture = (ring: Ring) =>
  paint(8, 512, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 512);
    [0, 0.2, 0.34, 0.42, 0.46, 1].forEach((stop, i) => g.addColorStop(stop, ring.sky[i]));
    c.fillStyle = g;
    c.fillRect(0, 0, 8, 512);
  });

const waterTexture = (ring: Ring) =>
  paint(256, 256, (c) => {
    const g = c.createRadialGradient(128, 128, 0, 128, 128, 128);
    [0, 0.12, 0.5, 1].forEach((stop, i) => g.addColorStop(stop, ring.water[i]));
    c.fillStyle = g;
    c.fillRect(0, 0, 256, 256);
  });

/** The top of each ring, painted so that its spin and its lean can be read at a glance. */
const deckTexture = (stage: number) =>
  paint(512, 512, (c) => {
    const circle = (r: number, color: string, width: number) => {
      c.strokeStyle = color;
      c.lineWidth = width;
      c.beginPath();
      c.arc(256, 256, r, 0, Math.PI * 2);
      c.stroke();
    };
    if (stage === 0) {
      // Packed sand inside a ring of straw bales, with the two white lines the wrestlers start behind.
      const g = c.createRadialGradient(256, 256, 20, 256, 256, 256);
      g.addColorStop(0, "#f6e3b8");
      g.addColorStop(0.8, "#e9c98f");
      g.addColorStop(1, "#c99a5a");
      c.fillStyle = g;
      c.fillRect(0, 0, 512, 512);
      circle(238, "#b8894a", 20);
      circle(238, "#f3dfae", 12);
      c.fillStyle = "#fffaf0";
      for (const x of [214, 286]) c.fillRect(x, 226, 12, 60);
    } else if (stage === 1) {
      // A drum skin with three commas chasing each other round, and studs along the rim.
      c.fillStyle = "#f6e9cf";
      c.fillRect(0, 0, 512, 512);
      for (let k = 0; k < 3; k++) {
        c.save();
        c.translate(256, 256);
        c.rotate((k * Math.PI * 2) / 3);
        c.fillStyle = ["#d8362c", "#1c1420", "#2a4d8f"][k];
        c.beginPath();
        c.arc(0, -78, 78, 0, Math.PI * 2);
        c.fill();
        c.beginPath();
        c.arc(0, 0, 156, -Math.PI / 2, Math.PI / 6);
        c.arc(0, 0, 118, Math.PI / 6, -Math.PI / 2, true);
        c.fill();
        c.restore();
      }
      circle(246, "#7a3b1e", 20);
      c.fillStyle = "#f5c542";
      for (let k = 0; k < 28; k++) {
        c.beginPath();
        c.arc(256 + Math.cos((k / 28) * Math.PI * 2) * 244, 256 + Math.sin((k / 28) * Math.PI * 2) * 244, 6, 0, Math.PI * 2);
        c.fill();
      }
    } else {
      // Red lacquer with gold rings, and a gold arrow so the way it leans can be followed.
      const g = c.createRadialGradient(256, 256, 20, 256, 256, 256);
      g.addColorStop(0, "#e5484d");
      g.addColorStop(1, "#8a1418");
      c.fillStyle = g;
      c.fillRect(0, 0, 512, 512);
      for (const r of [70, 140, 210]) circle(r, "#f5c54299", 4);
      circle(244, "#1c1420", 24);
      circle(230, "#f5c542", 5);
    }
  });

/** A stripe that goes round a top's rim, so its spin shows. */
const stripeTexture = (color: string) => {
  const stripes = paint(64, 8, (c) => {
    c.fillStyle = color;
    c.fillRect(0, 0, 64, 8);
    c.fillStyle = "#fff4dc";
    for (const x of [0, 32]) c.fillRect(x, 0, 10, 8);
  });
  stripes.wrapS = RepeatWrapping;
  return stripes;
};

interface Top {
  holder: Group;
  tilt: Group;
  turn: Group;
  /** The top the doll rides, which never stops spinning. */
  spinner: Group;
  /** A glow on the ground that grows as the launch is wound up. */
  charge: Mesh;
  shield: Mesh;
  /** Height above the ring; negative while falling. */
  y: number;
  fallSpeed: number;
  driftX: number;
  driftZ: number;
  wobble: number;
  wasAlive: boolean;
  dust: number;
}

/** The ring, seen from low enough that it has depth. Everything is built in code, so the game needs no model or image files. */
export function createScene(canvas: HTMLCanvasElement, seats: number, calm: boolean): GameScene<World, Hit> {
  const renderer = createRenderer(canvas, true);
  const scene = new Scene();
  const fog = new Fog("#3a1f6e", 60, 230);
  scene.fog = fog;
  const camera = new PerspectiveCamera(40, 1, 0.5, 500);
  const glow = glowTexture();

  const skylight = new HemisphereLight("#fff0e0", "#5a3a8a", 2);
  const moonlight = new DirectionalLight("#fff6e6", 2.6);
  moonlight.position.set(-12, 26, 14);
  moonlight.castShadow = true;
  moonlight.shadow.mapSize.set(2048, 2048);
  Object.assign(moonlight.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 80 });
  moonlight.shadow.bias = -0.0006;
  moonlight.shadow.normalBias = 0.04;
  const lanternLight = new PointLight("#ffb054", 500, 80);
  lanternLight.position.set(0, 9, 0);
  scene.add(skylight, moonlight, lanternLight);

  const moonPaint = new MeshBasicMaterial({ color: "#fff6dc", fog: false });
  const moon = new Mesh(new CircleGeometry(20, 48), moonPaint);
  moon.position.set(-20, 30, -170);
  const halo = new Sprite(new SpriteMaterial({ map: glow, color: "#ffd9a8", blending: AdditiveBlending, opacity: 0.6, fog: false, depthWrite: false }));
  halo.position.set(-20, 30, -172);
  halo.scale.setScalar(130);
  // The moon's path across the water.
  const shimmer = new Mesh(new PlaneGeometry(16, 150), new MeshBasicMaterial({ map: glow, color: "#ffc9a0", blending: AdditiveBlending, transparent: true, opacity: 0.5, depthWrite: false, fog: false }));
  shimmer.rotation.x = -Math.PI / 2;
  shimmer.position.set(-16, WATER + 0.1, -80);
  scene.add(moon, halo, shimmer);

  const starSpots = new Float32Array(240 * 3);
  for (let i = 0; i < 240; i++) starSpots.set([(Math.random() - 0.5) * 520, 14 + Math.random() * 150, -180 - Math.random() * 40], i * 3);
  const starShape = new BufferGeometry();
  starShape.setAttribute("position", new BufferAttribute(starSpots, 3));
  scene.add(new Points(starShape, new PointsMaterial({ color: "#fff", size: 1.6, map: glow, transparent: true, depthWrite: false, fog: false })));

  const waterPaint = new MeshBasicMaterial();
  const water = new Mesh(new CircleGeometry(260, 48), waterPaint);
  water.rotation.x = -Math.PI / 2;
  water.position.y = WATER;
  scene.add(water);
  // Ripples spreading from under the ring.
  const ripples = [0, 1, 2].map((i) => {
    const ripple = new Mesh(new RingGeometry(0.97, 1, 72), new MeshBasicMaterial({ color: "#c9b8ff", transparent: true, depthWrite: false }));
    ripple.rotation.x = -Math.PI / 2;
    ripple.position.y = WATER + 0.05 + i * 0.01;
    scene.add(ripple);
    return ripple;
  });

  // Everything that stands on the ring leans with it; the ring itself also turns.
  const lean = new Group();
  const spin = new Group();
  lean.add(spin);
  scene.add(lean);

  // The ring: a drum that is scaled as it shrinks, with a rope around its edge.
  const ring = new Group();
  const sidePaint = new MeshStandardMaterial({ color: "#c8743f", roughness: 0.85 });
  const decks = [0, 1, 2].map((stage) => new MeshStandardMaterial({ map: deckTexture(stage), roughness: stage === 2 ? 0.25 : 0.9 }));
  const drum = new Mesh(new CylinderGeometry(1, 0.9, 2.4, 72), [sidePaint, decks[0], sidePaint]);
  drum.position.y = -1.2;
  drum.receiveShadow = true;
  const ropePaint = new MeshStandardMaterial({ color: "#fff3cf", roughness: 1 });
  const rope = new Mesh(new TorusGeometry(0.985, 0.03, 10, 72), ropePaint);
  rope.rotation.x = Math.PI / 2;
  rope.position.y = 0.04;
  rope.castShadow = true;
  ring.add(drum, rope);
  spin.add(ring);
  // The rock the tilting ring is balanced on.
  const rock = new Mesh(new DodecahedronGeometry(3.4), new MeshStandardMaterial({ color: "#3a4a52", roughness: 1, flatShading: true }));
  rock.scale.set(1, 1.5, 1);
  rock.position.y = -5.4;
  scene.add(rock);

  const warning = new Mesh(new RingGeometry(1, 2, 64), new MeshBasicMaterial({ color: "#ff5a36", transparent: true, depthWrite: false }));
  warning.rotation.x = -Math.PI / 2;
  warning.position.y = 0.03;
  warning.visible = false;
  spin.add(warning);

  // The spinning ring's bumpers: stone lanterns that flare when something runs into them.
  const r0 = 9.5 + seats;
  const stone = new MeshStandardMaterial({ color: "#8f8a97", roughness: 0.9 });
  const bumpers = [0, 1, 2].map((k) => {
    const bumper = new Group();
    const post = new Mesh(new CylinderGeometry(BUMPER_R * 0.8, BUMPER_R, 1.5, 12).translate(0, 0.75, 0), stone);
    const light = new Mesh(new SphereGeometry(BUMPER_R * 0.75, 12, 10).translate(0, 1.9, 0), new MeshBasicMaterial({ color: "#ffd98a" }));
    const cap = new Mesh(new ConeGeometry(BUMPER_R * 1.25, 0.8, 6).translate(0, 2.9, 0), stone);
    post.castShadow = cap.castShadow = true;
    bumper.add(post, light, cap);
    const turn = (k * Math.PI * 2) / 3;
    bumper.position.set(Math.cos(turn) * r0 * BUMPER_OUT, 0, Math.sin(turn) * r0 * BUMPER_OUT);
    spin.add(bumper);
    return { bumper, light, flare: 0 };
  });

  // A torii gate behind the ring, and a tassel at each corner as over a sumo ring.
  const gate = buildTorii();
  gate.scale.setScalar(1.25);
  gate.position.set(0, WATER, -r0 - 16);
  scene.add(gate);
  TASSELS.forEach((color, i) => {
    const corner = new Group();
    const pole = new Mesh(new CylinderGeometry(0.16, 0.2, 13, 8).translate(0, 6.5, 0), new MeshStandardMaterial({ color: "#3a2418", roughness: 0.8 }));
    const tassel = new Mesh(new ConeGeometry(0.7, 2.2, 10).translate(0, 12, 0), new MeshStandardMaterial({ color, roughness: 0.7 }));
    corner.add(pole, tassel);
    const [x, z] = [i % 2 ? 1 : -1, i < 2 ? -1 : 1];
    corner.position.set(x * (r0 + 3.5), WATER, z * (r0 + 2.5));
    scene.add(corner);
  });

  // Paper lanterns drifting around the ring.
  const lanterns: { group: Group; phase: number; height: number }[] = [];
  const paper = lanternPaper();
  const lanternShape = new SphereGeometry(0.75, 16, 12);
  const capShape = new CylinderGeometry(0.24, 0.24, 0.2, 12);
  const capPaint = new MeshBasicMaterial({ color: "#6a2416" });
  for (let i = 0; i < 9; i++) {
    const group = new Group();
    const body = new Mesh(lanternShape, paper);
    body.scale.y = 1.25;
    for (const y of [-0.92, 0.92]) {
      const cap = new Mesh(capShape, capPaint);
      cap.position.y = y;
      group.add(cap);
    }
    const shine = new Sprite(new SpriteMaterial({ map: glow, color: "#ff9f3a", blending: AdditiveBlending, opacity: 0.6, depthWrite: false }));
    shine.scale.setScalar(5.5);
    group.add(body, shine);
    const angle = (i / 9) * Math.PI * 2 + 0.4;
    const reach = r0 + 5 + (i % 3) * 5;
    const height = -2 + (i % 4) * 2.4;
    group.position.set(Math.cos(angle) * reach, height, Math.sin(angle) * reach * 0.75 - 5);
    lanterns.push({ group, phase: i * 1.7, height });
    scene.add(group);
  }

  // Each player is a daruma riding a spinning top.
  const tip = new MeshStandardMaterial({ color: "#f5c542", roughness: 0.3, metalness: 0.6 });
  const tops: Top[] = [];
  for (let i = 0; i < seats; i++) {
    const color = SEAT_COLORS[i % SEAT_COLORS.length];
    const holder = new Group();
    const tilt = new Group();
    const turn = new Group();
    const spinner = new Group();
    const point = new Mesh(new ConeGeometry(0.8, 0.75, 20).rotateX(Math.PI).translate(0, 0.375, 0), tip);
    const rim = new Mesh(new CylinderGeometry(1.02, 0.8, 0.3, 28).translate(0, 0.85, 0), new MeshStandardMaterial({ map: stripeTexture(color), roughness: 0.5 }));
    spinner.add(point, rim);
    const body = createDoll(color);
    body.scale.multiplyScalar(0.88);
    body.position.y = 0.9;
    turn.position.y = 0.85;
    turn.add(body);
    tilt.add(spinner, turn);
    tilt.traverse((thing) => (thing.castShadow = true));
    const shield = new Mesh(new SphereGeometry(1.5, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), new MeshBasicMaterial({ color: "#8fd3ff", transparent: true, opacity: 0.35, depthWrite: false, side: DoubleSide }));
    shield.scale.y = 1.6;
    const charge = new Mesh(new RingGeometry(1.05, 1.3, 40), new MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false, blending: AdditiveBlending }));
    charge.rotation.x = -Math.PI / 2;
    charge.position.y = 0.06;
    holder.add(tilt, shield, charge);
    lean.add(holder);
    tops.push({ holder, tilt, turn, spinner, charge, shield, y: 0, fallSpeed: 0, driftX: 0, driftZ: 0, wobble: 0, wasAlive: true, dust: 0 });
  }

  // A ring and an arrow mark this phone's own top.
  const mark = new Mesh(new RingGeometry(1.3, 1.5, 40), new MeshBasicMaterial({ color: "#fff", transparent: true, depthWrite: false }));
  mark.rotation.x = -Math.PI / 2;
  mark.position.y = 0.05;
  const arrow = new Mesh(new ConeGeometry(0.42, 0.8, 4), new MeshBasicMaterial({ color: "#fff" }));
  arrow.rotation.x = Math.PI;
  lean.add(mark, arrow);

  // Sparks, dust and spray lean with the ring, so they land where the rules say things happened.
  const sparks = createSparks(glow);
  const puffs = createPuffs(glow);
  lean.add(sparks.points, puffs.points);
  const { spark } = sparks;
  // A ring that spreads over the ground from a hard bump.
  const shock = new Mesh(new RingGeometry(0.86, 1, 48), new MeshBasicMaterial({ color: "#fff", transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending }));
  shock.rotation.x = -Math.PI / 2;
  lean.add(shock);
  let shockAge = 1;

  const petalSpots = new Float32Array(PETALS * 3);
  for (let i = 0; i < PETALS; i++) petalSpots.set([(Math.random() - 0.5) * 70, Math.random() * 30 - 6, (Math.random() - 0.5) * 60 - 5], i * 3);
  const petalShape = new BufferGeometry();
  petalShape.setAttribute("position", new BufferAttribute(petalSpots, 3));
  const petalPaint = new PointsMaterial({ color: "#ffb7d5", size: 0.32, map: glow, transparent: true, opacity: 0.9, depthWrite: false });
  const petals = new Points(petalShape, petalPaint);
  petals.frustumCulled = false;
  petals.visible = !calm;
  scene.add(petals);

  let [time, shake, shownRadius, stage, tallPx] = [0, 0, 0, -1, 600];
  let [reach, fitted] = [40, 0];
  /** The camera looks down at the ring from this angle above the water: low enough to see its depth. */
  const VIEW = 0.6;
  const spot = new Vector3();
  const axis = new Vector3();
  const focus = new Vector3();
  const slope = new Quaternion();
  const probe = new Vector3();

  /** How far back the camera has to be for a ring of this size to fit the screen, across and down. */
  function fit(size: number) {
    const half = (camera.fov / 2) * (Math.PI / 180);
    const across = Math.tan(half) * camera.aspect;
    for (let back = size; back < 300; back += 0.5) {
      const nearEdge = Math.atan2(back * Math.sin(VIEW), back * Math.cos(VIEW) - size) - VIEW;
      const nearWidth = size / Math.hypot(back * Math.sin(VIEW), back * Math.cos(VIEW) - size * 0.5);
      if (nearEdge < half * 0.72 && nearWidth < across * 0.94) return back;
    }
    return 300;
  }

  /** The look of a ring: its sky, water, light and paint. */
  function dress(next: number) {
    stage = next;
    const look = RINGS[Math.min(stage, RINGS.length - 1)];
    (scene.background as Texture | null)?.dispose();
    scene.background = skyTexture(look);
    waterPaint.map?.dispose();
    waterPaint.map = waterTexture(look);
    waterPaint.needsUpdate = true;
    fog.color.set(look.haze);
    skylight.color.set(look.sky2);
    skylight.groundColor.set(look.dusk);
    skylight.intensity = look.glow;
    moonlight.color.set(look.sun);
    moonPaint.color.set(look.moon);
    halo.material.color.set(look.moon);
    sidePaint.color.set(look.side);
    ropePaint.color.set(look.rope);
    petalPaint.color.set(look.petal);
    drum.material = [sidePaint, decks[Math.min(stage, decks.length - 1)], sidePaint];
    for (const { bumper } of bumpers) bumper.visible = stage === 1;
    rock.visible = stage === 2;
  }

  return {
    resize(width, height) {
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      // A tall screen gets a taller view, which brings the gate and the moon into frame above the ring.
      const tall = (2 * Math.atan(Math.tan(0.3) / camera.aspect) * 180) / Math.PI;
      camera.fov = Math.max(38, Math.min(tall, 64));
      camera.updateProjectionMatrix();
      tallPx = renderer.domElement.height;
      puffs.fit(tallPx, camera.fov);
      fitted = 0;
    },

    /** Sparks where it landed, a wobble for whoever was in it, and a nudge of the camera. */
    event(hit) {
      const force = Math.min(hit.power / 12, 1);
      if (hit.kind === "launch") {
        // A kick of dust behind the top as it goes.
        const top = tops[hit.a];
        for (let n = 0; n < 6; n++) puffs.puff(hit.x, 0.3, hit.y, "#f3e2c0", 0.8, 0.7, -top.driftX * 0.2 + (Math.random() - 0.5) * 3, 0.8, -top.driftZ * 0.2 + (Math.random() - 0.5) * 3, 2.5, 0.45);
        return;
      }
      const color = hit.kind === "parry" ? "#8fd3ff" : hit.kind === "bumper" ? "#ffd23f" : "#ffe08a";
      spark(hit.x, 1.1, hit.y, color, 6 + Math.round(force * 16), 4 + force * 10, 0.45);
      for (const i of [hit.a, hit.b]) if (tops[i]) tops[i].wobble = 0.25 + force * 0.5;
      if (hit.kind === "bumper") {
        // The lantern nearest to where it happened flares.
        const far = (one: (typeof bumpers)[number]) => Math.hypot(one.bumper.getWorldPosition(probe).x - hit.x, probe.z - hit.y);
        const nearest = bumpers.reduce((best, one) => (far(one) < far(best) ? one : best));
        nearest.flare = 1;
      }
      // A hard one: a ring over the ground, a burst of dust, and white sparks on top.
      if (hit.kind === "parry" || hit.power >= 6.5) {
        shockAge = 0;
        shock.position.set(hit.x, 0.08, hit.y);
        (shock.material as MeshBasicMaterial).color.set(color);
        spark(hit.x, 1.3, hit.y, "#fff", 14, 12, 0.5);
        for (let n = 0; n < 8; n++) puffs.puff(hit.x, 0.4, hit.y, "#f3e2c0", 0.9, 0.8, (Math.random() - 0.5) * 7, 0.8 + Math.random(), (Math.random() - 0.5) * 7, 3, 0.45);
      }
      if (!calm) shake = Math.max(shake, force * 0.6);
    },

    /**
     * Draws one frame. `lead` is the time since the last rules tick, used to keep bodies moving
     * between ticks; positions ease toward the predicted world, so corrections never snap.
     */
    render(world, me, dt, lead) {
      time += dt;
      if (world.stage !== stage) dress(world.stage);
      const radius = radiusAt(world);
      shownRadius += (radius - shownRadius) * (shownRadius ? Math.min(dt * 12, 1) : 1);
      ring.scale.set(shownRadius, 1, shownRadius);

      // The ring turns with the rules' own direction, and leans down toward it.
      const turned = Math.atan2(world.ay, world.ax);
      spin.rotation.y = stage === 1 ? -turned : 0;
      axis.set(world.ay, 0, -world.ax);
      slope.setFromAxisAngle(axis, tiltAt(world));
      lean.quaternion.slerp(slope, Math.min(dt * 10, 1));

      const next = shrinkWarning(world);
      warning.visible = next !== null && next < shownRadius - 0.02;
      if (warning.visible) {
        warning.geometry.dispose();
        warning.geometry = new RingGeometry(next!, shownRadius, 64);
        (warning.material as MeshBasicMaterial).opacity = 0.4 + 0.3 * Math.sin(time * 9);
      }
      for (const one of bumpers) {
        one.flare *= Math.exp(-dt * 6);
        one.bumper.scale.setScalar(1 + one.flare * 0.35);
        (one.light.material as MeshBasicMaterial).color.set(one.flare > 0.3 ? "#fff" : "#ffd98a");
      }

      const ease = Math.min(dt * 22, 1);
      world.bodies.forEach((body, i) => {
        const top = tops[i];
        if (!top) return;
        const { holder } = top;
        const color = SEAT_COLORS[i % SEAT_COLORS.length];
        const [x, z] = [body.x + body.vx * lead, body.y + body.vy * lead];
        const speed = Math.sqrt(body.vx * body.vx + body.vy * body.vy);

        if (body.alive) {
          if (!top.wasAlive || Math.abs(x - holder.position.x) + Math.abs(z - holder.position.z) > 6) holder.position.set(x, 0, z);
          else holder.position.set(holder.position.x + (x - holder.position.x) * ease, 0, holder.position.z + (z - holder.position.z) * ease);
          [top.y, top.fallSpeed] = [0, 0];
          [top.driftX, top.driftZ] = [body.vx, body.vy];
          holder.visible = true;
          // Just launched: a streak of its colour. Going fast or reeling: dust off the ground.
          if (body.dash > DASH_TICKS - 8) spark(holder.position.x, 0.6, holder.position.z, color, 2, 1.5, 0.35);
          top.dust += dt * speed * (body.reel > 0 ? 2.5 : 1);
          if (!calm && speed > 5 && top.dust > 1) {
            top.dust = 0;
            puffs.puff(holder.position.x, 0.25, holder.position.z, "#f3e2c0", 0.7, 0.7, -body.vx * 0.1, 0.6, -body.vy * 0.1, 2.2, 0.35);
          }
        } else if (holder.visible) {
          // Off the edge: keep drifting outward and drop into the water.
          top.fallSpeed += 30 * dt;
          top.y -= top.fallSpeed * dt;
          holder.position.x += top.driftX * dt;
          holder.position.z += top.driftZ * dt;
          if (top.y < WATER) {
            holder.visible = false;
            spark(holder.position.x, WATER + 0.4, holder.position.z, "#bcd4ff", 26, 7, 0.7);
            for (let n = 0; n < 12; n++) puffs.puff(holder.position.x, WATER + 0.3, holder.position.z, "#e4f0ff", 0.5, 0.9, (Math.random() - 0.5) * 6, 5 + Math.random() * 5, (Math.random() - 0.5) * 6, 0, 0.9, 16);
          }
        }
        top.wasAlive = body.alive;
        holder.position.y = top.y;

        // The top under the doll spins faster as the launch is wound up, and the ring on the ground grows.
        const wound = body.wind / WIND_MAX;
        top.spinner.rotation.y -= dt * (9 + wound * 30 + speed * 0.6);
        top.charge.visible = body.alive && body.wind > 0;
        top.charge.scale.setScalar(1 + wound * 0.9 + Math.sin(time * 30) * 0.04 * wound);
        if (top.charge.visible && !calm && Math.random() < wound) spark(holder.position.x, 0.4, holder.position.z, color, 1, 3 + wound * 4, 0.3);
        // Dug in, it squats under a dome.
        top.shield.visible = body.alive && body.guarding;
        top.turn.scale.y += ((body.guarding ? 0.8 : 1) - top.turn.scale.y) * Math.min(dt * 18, 1);

        // Lean into the movement like a roly-poly, wobble after a bump, and rock wildly while reeling.
        top.wobble *= Math.exp(-dt * 4);
        const reeling = body.alive && body.reel > 0;
        const tipped = Math.min(speed * 0.03, 0.45) + top.wobble * Math.sin(time * 19) + (reeling ? 0.45 * Math.sin(time * 26) : 0) + (body.alive ? 0 : -top.y * 0.25);
        if (speed > 0.05) axis.set(body.vy / speed, 0, -body.vx / speed);
        else axis.set(1, 0, 0);
        top.tilt.quaternion.setFromAxisAngle(axis, tipped);
        if (reeling) top.turn.rotation.y += dt * 16;
        else {
          const facing = Math.atan2(body.fx, body.fy);
          const turn = facing - top.turn.rotation.y;
          top.turn.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(dt * 14, 1);
        }
      });

      const own = world.bodies[me];
      mark.visible = arrow.visible = !!own?.alive;
      if (own?.alive) {
        const { x, z } = tops[me].holder.position;
        mark.position.set(x, 0.05, z);
        (mark.material as MeshBasicMaterial).opacity = own.dash === 0 ? 0.95 : 0.35;
        arrow.position.set(x, 3.9 + Math.sin(time * 4) * 0.18, z);
        arrow.rotation.y = time * 2;
      }

      shockAge = Math.min(shockAge + dt * 2.2, 1);
      shock.scale.setScalar(1 + (1 - (1 - shockAge) ** 3) * 5);
      (shock.material as MeshBasicMaterial).opacity = (1 - shockAge) * 0.8;
      sparks.update(dt);
      puffs.update(dt);

      if (!calm) {
        for (let i = 0; i < PETALS; i++) {
          petalSpots[i * 3] += Math.sin(time * 0.7 + i) * 0.6 * dt + 0.5 * dt;
          petalSpots[i * 3 + 1] -= (0.9 + (i % 5) * 0.2) * dt;
          if (petalSpots[i * 3 + 1] < WATER) [petalSpots[i * 3], petalSpots[i * 3 + 1]] = [(Math.random() - 0.5) * 70, 24];
        }
        petalShape.attributes.position.needsUpdate = true;
      }
      for (const lantern of lanterns) lantern.group.position.y = lantern.height + Math.sin(time * 0.8 + lantern.phase) * 0.5;
      for (const [i, ripple] of ripples.entries()) {
        const age = (time * 0.22 + i / 3) % 1;
        ripple.scale.setScalar(shownRadius * (1.05 + age * 1.4));
        (ripple.material as MeshBasicMaterial).opacity = (1 - age) * 0.35;
      }

      // The camera closes in as the ring shrinks, and leans a little toward this phone's own top.
      if (Math.abs(shownRadius - fitted) > 0.05) {
        fitted = shownRadius;
        reach = fit(shownRadius * 0.94 + 1);
      }
      shake *= Math.exp(-dt * 9);
      const jolt = shake * Math.sin(time * 70);
      const mine = own?.alive ? tops[me].holder.position : null;
      spot.set((mine?.x ?? 0) * 0.22, 0, (mine?.z ?? 0) * 0.3 - shownRadius * 0.08);
      focus.lerp(spot, camera.position.lengthSq() ? 1 - Math.exp(-dt * 4) : 1);
      spot.set(focus.x + jolt, reach * Math.sin(VIEW) + jolt * 0.5, focus.z + reach * Math.cos(VIEW));
      camera.position.lerp(spot, camera.position.lengthSq() ? 1 - Math.exp(-dt * 5) : 1);
      camera.lookAt(focus);
      renderer.render(scene, camera);
    },

    /** Where a seat's name tag goes on screen, in CSS pixels, or null when it is not shown. */
    tag(i, width, height) {
      const top = tops[i];
      if (!top?.holder.visible || top.y < -1) return null;
      top.holder.getWorldPosition(spot);
      spot.y += 3.5;
      spot.project(camera);
      return { x: ((spot.x + 1) / 2) * width, y: ((1 - spot.y) / 2) * height };
    },

    dispose: () => {
      for (const deck of decks) deck.map?.dispose();
      disposeScene(scene, renderer);
    },
  };
}
