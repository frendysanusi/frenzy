import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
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
  RepeatWrapping,
  RingGeometry,
  Scene,
  SphereGeometry,
  Vector3,
} from "three";
import { type Carry, type CarryEvent, DRUM_R, courseFor } from "@frenzy/shared";
import { SEAT_COLORS, buildTorii, createDoll, createRenderer, createSparks, disposeScene, glowTexture, lanternPaper, paint, skyTexture } from "../art";
import type { GameScene } from "../kit";

/** Where each carrier stands around the shrine: across, then along (behind is positive). */
const POSTS = [
  [-1.35, 1.2],
  [1.35, 1.2],
  [-1.35, -1.2],
  [1.35, -1.2],
  [0, 2.1],
];

const stoneTexture = () => {
  const stone = paint(128, 128, (c) => {
    c.fillStyle = "#8d7fb8";
    c.fillRect(0, 0, 128, 128);
    c.strokeStyle = "#6f629b";
    c.lineWidth = 3;
    for (const y of [0, 64]) {
      c.strokeRect(-2, y, 132, 64);
      for (let x = y ? 32 : 0; x < 128; x += 64) c.strokeRect(x, y, 64, 64);
    }
    c.fillStyle = "#d8362c";
    c.fillRect(0, 0, 7, 128);
    c.fillRect(121, 0, 7, 128);
  });
  stone.wrapT = RepeatWrapping;
  return stone;
};

/** Everything that belongs to one stage's street. Rebuilt when the stage changes. */
function buildStreet(stage: number) {
  const course = courseFor(stage);
  const group = new Group();
  const { points, half } = course;

  // The paving: a ribbon along the middle line.
  const spots: number[] = [];
  const marks: number[] = [];
  const faces: number[] = [];
  const edges: [number, number][] = [];
  let travelled = 0;
  points.forEach((point, i) => {
    const [before, after] = [points[Math.max(i - 1, 0)], points[Math.min(i + 1, points.length - 1)]];
    const length = Math.hypot(after.x - before.x, after.y - before.y);
    const [nx, ny] = [-(after.y - before.y) / length, (after.x - before.x) / length];
    if (i) travelled += Math.hypot(point.x - points[i - 1].x, point.y - points[i - 1].y);
    for (const side of [-1, 1]) {
      spots.push(point.x + nx * side * half, 0, point.y + ny * side * half);
      marks.push(side < 0 ? 0 : 1, travelled / 5);
      edges.push([point.x + nx * side * (half + 0.8), point.y + ny * side * (half + 0.8)]);
    }
    if (i) faces.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
  });
  const paving = new BufferGeometry();
  paving.setAttribute("position", new BufferAttribute(new Float32Array(spots), 3));
  paving.setAttribute("uv", new BufferAttribute(new Float32Array(marks), 2));
  paving.setIndex(faces);
  paving.computeVertexNormals();
  group.add(new Mesh(paving, new MeshStandardMaterial({ map: stoneTexture(), roughness: 0.9 })));

  const place = new Matrix4();
  const lanterns = new InstancedMesh(new SphereGeometry(0.5, 12, 10), lanternPaper(), edges.length);
  edges.forEach(([x, z], i) => lanterns.setMatrixAt(i, place.makeScale(1, 1.25, 1).setPosition(x, 1.5 + (i % 2) * 0.5, z)));
  group.add(lanterns);

  const drumSide = new MeshStandardMaterial({ color: "#c8322a", roughness: 0.6 });
  const drumSkin = new MeshStandardMaterial({ color: "#fff1cf", roughness: 0.8 });
  const drums = new InstancedMesh(new CylinderGeometry(DRUM_R, DRUM_R, 1.4, 20), [drumSide, drumSkin, drumSide], Math.max(course.drums.length, 1));
  drums.count = course.drums.length;
  course.drums.forEach((drum, i) => drums.setMatrixAt(i, place.makeTranslation(drum.x, 0.7, drum.y)));
  group.add(drums);

  const coinShape = new CylinderGeometry(0.5, 0.5, 0.12, 18);
  const gold = new MeshBasicMaterial({ color: "#ffd23f" });
  const offerings = course.offerings.map((offering) => {
    const coin = new Mesh(coinShape, gold);
    coin.rotation.x = Math.PI / 2;
    coin.position.set(offering.x, 1, offering.y);
    group.add(coin);
    return coin;
  });

  const end = points[points.length - 1];
  const gate = buildTorii();
  gate.scale.setScalar(0.62);
  gate.position.set(end.x, 0, end.y);
  group.add(gate);

  return { group, offerings };
}

/** The festival street at night, seen from behind and above the shrine. */
export function createScene(canvas: HTMLCanvasElement, seats: number, calm: boolean): GameScene<Carry, CarryEvent> {
  const renderer = createRenderer(canvas);
  const scene = new Scene();
  scene.background = skyTexture();
  scene.fog = new Fog("#2a1650", 28, 95);
  const camera = new PerspectiveCamera(50, 1, 0.5, 300);
  const glow = glowTexture();

  scene.add(new HemisphereLight("#fff0e0", "#5a3a8a", 2.1));
  const moonlight = new DirectionalLight("#fff6e6", 1.8);
  moonlight.position.set(-6, 20, 12);
  scene.add(moonlight);
  const warmth = new PointLight("#ffb054", 260, 40);
  scene.add(warmth);

  const ground = new Mesh(new CircleGeometry(400, 32), new MeshBasicMaterial({ color: "#1d1552" }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.4;
  scene.add(ground);

  // The shrine: two poles, a lacquered deck, a red body and a gold roof.
  const shrine = new Group();
  const lifted = new Group();
  const wood = new MeshStandardMaterial({ color: "#3a2418", roughness: 0.7 });
  const lacquer = new MeshStandardMaterial({ color: "#1c1420", roughness: 0.4 });
  const red = new MeshStandardMaterial({ color: "#d8362c", roughness: 0.5 });
  const gilt = new MeshStandardMaterial({ color: "#f5c542", roughness: 0.35, metalness: 0.4 });
  for (const side of [-1, 1]) {
    const pole = new Mesh(new CylinderGeometry(0.12, 0.12, 5, 8), wood);
    pole.rotation.x = Math.PI / 2;
    pole.position.set(side * 0.8, 1.55, 0.3);
    lifted.add(pole);
  }
  const parts: [Mesh, number][] = [
    [new Mesh(new BoxGeometry(2.1, 0.25, 2.1), lacquer), 1.8],
    [new Mesh(new BoxGeometry(1.35, 1.1, 1.35), red), 2.45],
    [new Mesh(new ConeGeometry(1.5, 0.95, 4), gilt), 3.45],
    [new Mesh(new SphereGeometry(0.2, 12, 10), gilt), 4.05],
  ];
  for (const [part, y] of parts) {
    part.position.y = y;
    lifted.add(part);
  }
  parts[2][0].rotation.y = Math.PI / 4;
  shrine.add(lifted);

  // The carriers, each with an arrow on the ground showing which way they push.
  const carriers = Array.from({ length: seats }, (_, i) => {
    const color = SEAT_COLORS[i % SEAT_COLORS.length];
    const doll = new Group();
    doll.add(createDoll(color));
    doll.scale.setScalar(0.62);
    doll.position.set(POSTS[i % POSTS.length][0], 0, POSTS[i % POSTS.length][1]);
    const arrow = new Mesh(new ConeGeometry(0.24, 0.8, 3), new MeshBasicMaterial({ color }));
    arrow.rotation.order = "YXZ";
    shrine.add(doll, arrow);
    return { doll, arrow, hop: 0 };
  });
  const mark = new Mesh(new RingGeometry(0.75, 0.95, 32), new MeshBasicMaterial({ color: "#fff", transparent: true, depthWrite: false }));
  mark.rotation.x = -Math.PI / 2;
  mark.position.y = 0.05;
  shrine.add(mark);
  const shadow = new Mesh(new CircleGeometry(2.3, 28), new MeshBasicMaterial({ color: "#000", transparent: true, opacity: 0.3, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  shrine.add(shadow);
  scene.add(shrine);

  const sparks = createSparks(glow);
  scene.add(sparks.points);
  // A flash that spreads from the shrine on a heave.
  const wave = new Mesh(new RingGeometry(0.9, 1, 48), new MeshBasicMaterial({ color: "#ffd23f", transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending }));
  wave.rotation.x = -Math.PI / 2;
  wave.position.y = 0.1;
  scene.add(wave);

  let street: ReturnType<typeof buildStreet> | null = null;
  let stage = -1;
  let [time, shake, waveAge, tall] = [0, 0, 1, false];
  const eye = new Vector3();
  const spot = new Vector3();

  return {
    resize(width, height) {
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      tall = camera.aspect < 0.8;
      camera.fov = tall ? 62 : 46;
      camera.updateProjectionMatrix();
    },

    event(event) {
      if (event.kind === "knock") {
        sparks.spark(event.x, 1.2, event.y, "#ffe08a", 14, 7, 0.4);
        if (!calm) shake = Math.max(shake, Math.min(event.power / 10, 0.6));
      } else if (event.kind === "take") {
        const coin = courseFor(stage).offerings[event.power];
        if (coin) sparks.spark(coin.x, 1.2, coin.y, "#ffd23f", 10, 4, 0.5);
      } else if (event.kind === "heave") {
        waveAge = 0;
        wave.position.set(event.x, 0.1, event.y);
        sparks.spark(event.x, 1, event.y, "#ffb054", 30, 9, 0.5);
      } else if (event.kind === "drop") {
        sparks.spark(event.x, 0.5, event.y, "#b8a8e8", 26, 5, 0.6);
        if (!calm) shake = 0.7;
      } else {
        for (const [dx, color] of [[-4, "#ff5a36"], [0, "#ffd23f"], [4, "#8fd3ff"]] as const) sparks.spark(event.x + dx, 6, event.y - 2, color, 30, 9, 0.9);
      }
    },

    render(world, me, dt, lead) {
      time += dt;
      if (world.stage !== stage) {
        if (street) {
          scene.remove(street.group);
          street.group.traverse((thing) => (thing as Mesh).geometry?.dispose());
        }
        stage = world.stage;
        street = buildStreet(stage);
        scene.add(street.group);
      }
      street!.offerings.forEach((coin, k) => {
        coin.visible = !(world.taken & (1 << k));
        coin.rotation.z = time * 2.4 + k;
      });

      const down = world.stun > 0;
      const [x, z] = down ? [world.x, world.y] : [world.x + world.vx * lead, world.y + world.vy * lead];
      const ease = Math.min(dt * 20, 1);
      // A new stage starts back at the top of the street: jump there instead of sliding.
      if (Math.abs(z - shrine.position.z) > 20) shrine.position.set(x, 0, z);
      else shrine.position.set(shrine.position.x + (x - shrine.position.x) * ease, 0, shrine.position.z + (z - shrine.position.z) * ease);
      warmth.position.set(shrine.position.x, 6, shrine.position.z - 2);

      // The shrine sways more the further it tilts, and sits on the ground after a drop.
      const speed = Math.sqrt(world.vx * world.vx + world.vy * world.vy);
      lifted.rotation.z = down ? 0.5 : world.tilt * 0.45 * Math.sin(time * 8);
      lifted.rotation.x = down ? 0.15 : world.tilt * 0.2 * Math.cos(time * 6.5);
      lifted.position.y = down ? -1.1 : calm ? 0 : Math.abs(Math.sin(time * (3 + speed * 0.5))) * 0.12;

      carriers.forEach((carrier, i) => {
        const [push, calling] = [Math.hypot(world.pushX[i], world.pushY[i]), world.calls[i] > 0];
        carrier.doll.visible = carrier.arrow.visible = !world.gone[i];
        carrier.hop = calling ? 0.6 : Math.max(carrier.hop - dt * 3, 0);
        carrier.doll.position.y = carrier.hop * Math.abs(Math.sin(time * 16));
        carrier.arrow.visible &&= push > 0.15 && !down;
        if (carrier.arrow.visible) {
          const [dx, dz] = [world.pushX[i] / push, world.pushY[i] / push];
          // Out to the side of the doll, where the shrine and the dolls do not hide it.
          const out = carrier.doll.position.x < 0 ? -1.2 : 1.2;
          carrier.arrow.position.set(carrier.doll.position.x + out + dx * 0.9, 0.3, carrier.doll.position.z + dz * 0.9);
          carrier.arrow.rotation.set(Math.PI / 2, Math.atan2(dx, dz), 0);
          carrier.arrow.scale.setScalar(1 + push * 0.9);
        }
      });
      mark.visible = me >= 0 && !world.gone[me];
      if (mark.visible) {
        mark.position.set(carriers[me].doll.position.x, 0.05, carriers[me].doll.position.z);
        (mark.material as MeshBasicMaterial).opacity = world.calls[me] > 0 ? 1 : 0.55;
      }

      waveAge = Math.min(waveAge + dt * 1.8, 1);
      wave.scale.setScalar(1 + waveAge * 9);
      (wave.material as MeshBasicMaterial).opacity = (1 - waveAge) * 0.8;
      sparks.update(dt);

      shake *= Math.exp(-dt * 9);
      const jolt = shake * Math.sin(time * 70);
      eye.set(shrine.position.x * 0.9 + jolt, (tall ? 19 : 13) + jolt * 0.5, shrine.position.z + (tall ? 11 : 13));
      camera.position.lerp(eye, camera.position.lengthSq() ? Math.min(dt * 8, 1) : 1);
      camera.lookAt(shrine.position.x, 0, shrine.position.z - (tall ? 7 : 6));
      renderer.render(scene, camera);
    },

    tag(seat, width, height) {
      const carrier = carriers[seat];
      if (!carrier?.doll.visible) return null;
      spot.set(carrier.doll.position.x, 1.9, carrier.doll.position.z).add(shrine.position).project(camera);
      return { x: ((spot.x + 1) / 2) * width, y: ((1 - spot.y) / 2) * height };
    },

    dispose: () => disposeScene(scene, renderer),
  };
}
