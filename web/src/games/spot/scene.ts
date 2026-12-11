import {
  BoxGeometry,
  type BufferGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DodecahedronGeometry,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  SphereGeometry,
  type Texture,
  TorusGeometry,
  Vector3,
} from "three";
import { type Hunt, type HuntEvent, ISLAND_R, type Place, SHAPES, type Shape, placeFor } from "@frenzy/shared";
import { SEAT_COLORS, createRenderer, createSparks, disposeScene, glowTexture, paint } from "../art";
import type { GameScene } from "../kit";

/** How each place looks: its sky from top to bottom, the ground, the island's side, the sea around it, and how bright it is. */
const LOOKS = [
  { sky: ["#58c4ff", "#e8f8ff"], ground: "#f3dfa8", side: "#d9b878", sea: "#3fc1d8", light: 3, glow: 2.2 },
  { sky: ["#8fd8ff", "#f4ffe8"], ground: "#7cc86a", side: "#8a6a45", sea: "#5aa9e6", light: 3, glow: 2.2 },
  { sky: ["#9fb4e0", "#f0f0fa"], ground: "#a3abb8", side: "#6c7380", sea: "#6a86b8", light: 2.8, glow: 2.2 },
  { sky: ["#140f38", "#6a2a6a"], ground: "#4a4468", side: "#2a2540", sea: "#241c50", light: 1.6, glow: 1.7 },
  { sky: ["#bfdcff", "#ffffff"], ground: "#f4f8ff", side: "#b8c8dc", sea: "#9cc6e8", light: 2.8, glow: 2.4 },
] as const;

const skyTexture = (top: string, bottom: string) =>
  paint(8, 256, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, top);
    g.addColorStop(1, bottom);
    c.fillStyle = g;
    c.fillRect(0, 0, 8, 256);
  });

/** Builds one thing out of simple solids, facing +Z, standing on the ground. `paint` is the colour it wears. */
function buildThing(shape: Shape, paint: string) {
  const thing = new Group();
  const add = (geometry: BufferGeometry, color: string, x = 0, y = 0, z = 0, glowing = false) => {
    const mesh = new Mesh(geometry, new MeshStandardMaterial({ color, roughness: 0.75, flatShading: true, emissive: glowing ? color : "#000", emissiveIntensity: glowing ? 0.8 : 0 }));
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    thing.add(mesh);
    return mesh;
  };
  const [wood, dark, white, leaf] = ["#7a5230", "#2a2430", "#fff6e6", "#2f9e5a"];

  if (shape === "palm") {
    add(new CylinderGeometry(0.12, 0.2, 2.8, 7), wood, 0, 1.4);
    add(new CylinderGeometry(0.24, 0.24, 0.5, 8), paint, 0, 1.1);
    for (let k = 0; k < 6; k++) {
      const frond = add(new ConeGeometry(0.34, 1.7, 4), leaf, Math.cos(k * 1.05) * 0.7, 2.75, Math.sin(k * 1.05) * 0.7);
      frond.rotation.set(Math.sin(k * 1.05) * 1.25, 0, -Math.cos(k * 1.05) * 1.25);
    }
  } else if (shape === "tree") {
    add(new CylinderGeometry(0.16, 0.22, 1.2, 7), wood, 0, 0.6);
    add(new DodecahedronGeometry(0.95), paint, 0, 1.85);
  } else if (shape === "pine") {
    add(new CylinderGeometry(0.16, 0.2, 0.8, 7), wood, 0, 0.4);
    for (const [wide, y] of [[0.95, 1.2], [0.72, 2], [0.48, 2.7]]) add(new ConeGeometry(wide, 1.2, 7), "#1f6f4a", 0, y);
    add(new SphereGeometry(0.2, 8, 6), paint, 0, 3.3);
    add(new TorusGeometry(0.62, 0.08, 5, 14).rotateX(Math.PI / 2), paint, 0, 1.5);
  } else if (shape === "house") {
    add(new BoxGeometry(2, 1.4, 1.8), white, 0, 0.7);
    add(new ConeGeometry(1.75, 1.2, 4).rotateY(Math.PI / 4), paint, 0, 2);
    add(new BoxGeometry(0.5, 0.85, 0.1), wood, 0.3, 0.43, 0.92);
    add(new BoxGeometry(0.45, 0.4, 0.1), "#8fd3ff", -0.5, 0.85, 0.92);
    add(new BoxGeometry(0.3, 0.8, 0.3), dark, -0.55, 2.2, -0.3);
  } else if (shape === "tower") {
    add(new BoxGeometry(1.6, 4, 1.6), paint, 0, 2);
    for (let row = 0; row < 4; row++) add(new BoxGeometry(1.2, 0.35, 0.1), "#bfe6ff", 0, 0.9 + row * 0.85, 0.82);
    add(new BoxGeometry(1.8, 0.2, 1.8), dark, 0, 4.1);
    add(new CylinderGeometry(0.04, 0.04, 0.9, 5), dark, 0.5, 4.6, -0.5);
  } else if (shape === "stall") {
    for (const [x, z] of [[-0.85, -0.6], [0.85, -0.6], [-0.85, 0.6], [0.85, 0.6]]) add(new CylinderGeometry(0.06, 0.06, 1.7, 5), wood, x, 0.85, z);
    add(new BoxGeometry(2.1, 0.22, 1.6), paint, 0, 1.8);
    add(new BoxGeometry(2.1, 0.3, 0.1), white, 0, 1.6, 0.8);
    add(new BoxGeometry(1.8, 0.7, 0.5), wood, 0, 0.35, 0.45);
  } else if (shape === "boat") {
    const hull = add(new CylinderGeometry(0.55, 0.3, 2.2, 6), paint, 0, 0.35);
    hull.rotation.x = Math.PI / 2;
    hull.scale.set(1, 1, 0.6);
    add(new CylinderGeometry(0.05, 0.05, 1.5, 5), wood, 0, 1.2, 0.2);
    add(new ConeGeometry(0.6, 1.1, 3), white, 0, 1.3, -0.25);
  } else if (shape === "car") {
    add(new BoxGeometry(1, 0.42, 1.9), paint, 0, 0.45);
    add(new BoxGeometry(0.85, 0.4, 0.95), "#cfeaff", 0, 0.85, -0.15);
    for (const [x, z] of [[-0.5, -0.6], [0.5, -0.6], [-0.5, 0.6], [0.5, 0.6]]) add(new CylinderGeometry(0.22, 0.22, 0.16, 10).rotateZ(Math.PI / 2), dark, x, 0.22, z);
    for (const x of [-0.3, 0.3]) add(new BoxGeometry(0.2, 0.14, 0.06), "#fff2a8", x, 0.5, 0.96, true);
  } else if (shape === "umbrella") {
    add(new CylinderGeometry(0.05, 0.05, 1.8, 5), white, 0, 0.9);
    add(new ConeGeometry(1.05, 0.55, 10), paint, 0, 1.75);
  } else if (shape === "snowman") {
    add(new SphereGeometry(0.55, 12, 10), white, 0, 0.5);
    add(new SphereGeometry(0.38, 12, 10), white, 0, 1.22);
    add(new ConeGeometry(0.07, 0.35, 6).rotateX(Math.PI / 2), "#ff8a1f", 0, 1.22, 0.5);
    add(new TorusGeometry(0.3, 0.09, 5, 12).rotateX(Math.PI / 2), paint, 0, 0.95);
    add(new CylinderGeometry(0.24, 0.24, 0.3, 10), dark, 0, 1.68);
  } else if (shape === "bench") {
    add(new BoxGeometry(1.3, 0.1, 0.45), paint, 0, 0.42);
    add(new BoxGeometry(1.3, 0.4, 0.08), paint, 0, 0.7, -0.2);
    for (const x of [-0.55, 0.55]) add(new BoxGeometry(0.08, 0.42, 0.4), dark, x, 0.21);
  } else if (shape === "lamp") {
    add(new CylinderGeometry(0.05, 0.08, 2.1, 6), dark, 0, 1.05);
    add(new SphereGeometry(0.26, 10, 8), paint, 0, 2.25, 0, true);
  } else if (shape === "flag") {
    add(new CylinderGeometry(0.04, 0.05, 2.2, 5), white, 0, 1.1);
    add(new BoxGeometry(0.75, 0.5, 0.05), paint, 0.4, 1.9);
  } else if (shape === "crate") {
    add(new BoxGeometry(0.7, 0.55, 0.7), paint, 0, 0.28);
    add(new BoxGeometry(0.76, 0.08, 0.76), wood, 0, 0.58);
  } else if (shape === "rock") {
    add(new DodecahedronGeometry(0.5), `#${new Color(paint).lerp(new Color("#8a8791"), 0.45).getHexString()}`, 0, 0.3);
  } else if (shape === "ball") {
    add(new SphereGeometry(0.34, 12, 10), paint, 0, 0.34);
    add(new TorusGeometry(0.34, 0.04, 5, 16), white, 0, 0.34);
  } else {
    add(new CylinderGeometry(0.03, 0.03, 0.4, 5), leaf, 0, 0.2);
    for (let k = 0; k < 5; k++) add(new SphereGeometry(0.12, 6, 5), paint, Math.cos(k * 1.26) * 0.14, 0.45, Math.sin(k * 1.26) * 0.14);
    add(new SphereGeometry(0.1, 6, 5), "#ffd23f", 0, 0.48);
  }
  return thing;
}

export interface SpotScene extends GameScene<Hunt, HuntEvent> {
  /** Turns the view round the island and tips it up or down. */
  orbit(round: number, up: number): void;
  /** Moves the view nearer (below 1) or further (above 1). */
  zoom(by: number): void;
  /** The thing nearest a point on the play area, in CSS pixels from its top left, or -1 when nothing is near. */
  pick(x: number, y: number): number;
}

/** Two copies of one place, drawn with the same camera so they are always seen from the same side. */
export function createScene(canvas: HTMLCanvasElement, _seats: number, calm: boolean): SpotScene {
  const renderer = createRenderer(canvas, true);
  renderer.setScissorTest(true);
  const scene = new Scene();
  const camera = new PerspectiveCamera(40, 1, 0.5, 300);

  const skylight = new HemisphereLight("#ffffff", "#8a93a8", 2.2);
  const sun = new DirectionalLight("#fff4dc", 3);
  sun.position.set(-14, 26, 12);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 70 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.04;
  scene.add(skylight, sun);

  const groundPaint = new MeshStandardMaterial({ roughness: 0.95 });
  const sidePaint = new MeshStandardMaterial({ roughness: 1, flatShading: true });
  const island = new Mesh(new CylinderGeometry(ISLAND_R + 0.5, ISLAND_R - 1.5, 2.2, 40).translate(0, -1.1, 0), [sidePaint, groundPaint, sidePaint]);
  island.receiveShadow = true;
  const seaPaint = new MeshBasicMaterial();
  const sea = new Mesh(new CircleGeometry(160, 40), seaPaint);
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -2.2;
  scene.add(island, sea);

  // The two copies take turns being visible, one for each half of the screen.
  const copies = [new Group(), new Group()];
  const marks = new Group();
  scene.add(...copies, marks);
  const sparks = createSparks(glowTexture());
  scene.add(sparks.points);

  let place: Place | null = null;
  let [stage, seed] = [-1, -1];
  /** One for each difference: a ring on the ground and a pin above, in the colour of whoever found it. */
  let pins: { pin: Group; paint: MeshBasicMaterial; age: number }[] = [];
  let [width, height, time, shake] = [1, 1, 0, 0];
  let [round, tip, back] = [0.6, 0.72, 30];
  const spot = new Vector3();
  const top = new Vector3();

  const empty = (group: Group) => {
    group.traverse((thing) => {
      const mesh = thing as Mesh;
      mesh.geometry?.dispose();
      for (const material of [mesh.material].flat()) material?.dispose();
    });
    group.clear();
  };

  /** Builds both copies of a place: the same things, but for each difference one copy has it changed. */
  function build(world: Hunt) {
    [stage, seed] = [world.stage, world.seed];
    canvas.dataset.seed = String(seed);
    place = placeFor(stage, seed);
    for (const group of [...copies, marks]) empty(group);
    const look = LOOKS[Math.min(stage, LOOKS.length - 1)];
    (scene.background as Texture | null)?.dispose();
    scene.background = skyTexture(look.sky[0], look.sky[1]);
    groundPaint.color.set(look.ground);
    sidePaint.color.set(look.side);
    seaPaint.color.set(look.sea);
    sun.intensity = look.light;
    skylight.intensity = look.glow;

    place.things.forEach((thing, i) => {
      const change = place!.differences.find((d) => d.thing === i);
      copies.forEach((copy, side) => {
        const changed = change?.side === side ? change.kind : null;
        if (changed === "gone") return;
        const color = place!.colors[(thing.color + (changed === "color" ? 2 : 0)) % place!.colors.length];
        const model = buildThing(thing.shape, color);
        model.position.set(thing.x, 0, thing.y);
        model.rotation.y = ((thing.turn + (changed === "turn" ? 1 : 0)) * Math.PI) / 2;
        model.scale.setScalar(changed === "size" ? 1.45 : 1);
        copy.add(model);
      });
    });

    pins = place.differences.map((d) => {
      const thing = place!.things[d.thing];
      const shape = SHAPES[thing.shape];
      const paint = new MeshBasicMaterial({ color: "#fff" });
      const pin = new Group();
      const ring = new Mesh(new TorusGeometry(shape.r + 0.45, 0.1, 6, 36).rotateX(Math.PI / 2), paint);
      ring.position.y = 0.12;
      const arrow = new Mesh(new ConeGeometry(0.32, 0.7, 4).rotateX(Math.PI), paint);
      arrow.position.y = shape.tall * 1.45 + 1;
      pin.add(ring, arrow);
      pin.position.set(thing.x, 0, thing.y);
      pin.visible = false;
      marks.add(pin);
      return { pin, paint, age: 0 };
    });
  }

  /** The two halves of the screen, in CSS pixels from the bottom left: the first copy, then the second. */
  const halves = () =>
    height > width
      ? [[0, height / 2, width, height / 2], [0, 0, width, height / 2]]
      : [[0, 0, width / 2, height], [width / 2, 0, width / 2, height]];

  // For the browser tests, which cannot see into a canvas: the stage's seed, and where a thing is on screen in the second copy.
  Object.assign(canvas, {
    locate(thing: number) {
      const at = place!.things[thing];
      spot.set(at.x, SHAPES[at.shape].tall / 2, at.y).project(camera);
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
      // Far enough back to see the whole island in the narrower direction.
      back = Math.max(26, 13 / (Math.tan((camera.fov * Math.PI) / 360) * Math.min(camera.aspect, 1.2)));
    },

    orbit(by, up) {
      round -= by;
      tip = Math.max(0.25, Math.min(1.35, tip + up));
    },

    zoom(by) {
      back = Math.max(9, Math.min(48, back * by));
    },

    pick(x, y) {
      if (!place) return -1;
      const tall = height > width;
      const [vw, vh] = tall ? [width, height / 2] : [width / 2, height];
      const [lx, ly] = tall ? [x, y % vh] : [x % vw, y];
      let [best, nearest] = [-1, 1];
      place.things.forEach((thing, i) => {
        const shape = SHAPES[thing.shape];
        spot.set(thing.x, shape.tall / 2, thing.y).project(camera);
        top.set(thing.x, shape.tall, thing.y).project(camera);
        if (spot.z > 1) return;
        const [sx, sy] = [((spot.x + 1) / 2) * vw, ((1 - spot.y) / 2) * vh];
        // A thing can be tapped anywhere on it, and a small one a little way off it.
        const reach = Math.max(26, Math.hypot(((top.x - spot.x) / 2) * vw, ((top.y - spot.y) / 2) * vh) * 1.15);
        const off = Math.hypot(sx - lx, sy - ly) / reach;
        if (off < nearest) [best, nearest] = [i, off];
      });
      return best;
    },

    event(event) {
      if (!place) return;
      const thing = place.things[event.thing];
      if (!thing) return;
      const high = SHAPES[thing.shape].tall;
      if (event.kind === "found") {
        const color = SEAT_COLORS[event.seat % SEAT_COLORS.length];
        sparks.spark(thing.x, high + 0.4, thing.y, color, 26, 6, 0.8);
        sparks.spark(thing.x, high + 0.4, thing.y, "#fff", 10, 9, 0.5);
      } else {
        sparks.spark(thing.x, high / 2, thing.y, "#ff4d4d", 14, 4, 0.5);
        if (!calm) shake = 0.5;
      }
    },

    render(world, _me, dt) {
      time += dt;
      if (world.stage !== stage || world.seed !== seed) build(world);
      pins.forEach((one, i) => {
        const finder = world.found[i];
        one.pin.visible = finder >= 0;
        if (finder < 0) return void (one.age = 0);
        one.age = Math.min(one.age + dt * 3, 1);
        one.paint.color.set(SEAT_COLORS[finder % SEAT_COLORS.length]);
        // It lands with a bounce, and the arrow keeps bobbing.
        one.pin.scale.setScalar(1 + Math.sin(one.age * Math.PI) * 0.35);
        one.pin.children[1].position.y += calm ? 0 : Math.sin(time * 4 + i) * 0.004;
      });
      sparks.update(dt);

      shake *= Math.exp(-dt * 9);
      const jolt = shake * Math.sin(time * 70) * 0.4;
      camera.position.set(Math.sin(round) * Math.cos(tip) * back + jolt, Math.sin(tip) * back + 1, Math.cos(round) * Math.cos(tip) * back);
      camera.lookAt(0, 1, 0);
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
