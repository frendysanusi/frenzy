import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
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
  RingGeometry,
  SRGBColorSpace,
  Scene,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  TorusGeometry,
  BoxGeometry,
  Vector3,
  WebGLRenderer,
} from "three";
import { DASH_TICKS, type Hit, type World, radiusAt, shrinkWarning } from "@frenzy/shared";

export const SEAT_COLORS = ["#e5484d", "#3b82f6", "#f5b82e", "#22b573", "#b65cff"];

const SPARKS = 200;
const PETALS = 160;

function paint(width: number, height: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [width, height];
  draw(canvas.getContext("2d")!);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

const glowTexture = () =>
  paint(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "#fff");
    g.addColorStop(0.35, "#ffffff99");
    g.addColorStop(1, "#ffffff00");
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
  });

/** A daruma's paint, wrapped around a sphere with the face looking down +Z. */
const darumaTexture = (color: string) =>
  paint(512, 256, (c) => {
    c.fillStyle = color;
    c.fillRect(0, 0, 512, 256);
    c.fillStyle = "#00000022";
    c.fillRect(0, 190, 512, 66);

    c.translate(128, 92);
    c.scale(1.18, 1.18);
    c.fillStyle = "#fdebd2";
    c.beginPath();
    c.ellipse(0, 0, 74, 56, 0, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = "#f5c542";
    c.lineWidth = 6;
    c.stroke();

    c.strokeStyle = c.fillStyle = "#2a1a1a";
    c.lineCap = "round";
    for (const side of [-1, 1]) {
      c.lineWidth = 11;
      c.beginPath();
      c.moveTo(side * 54, -22);
      c.quadraticCurveTo(side * 32, -46, side * 10, -28);
      c.stroke();
      c.fillStyle = "#fff";
      c.beginPath();
      c.arc(side * 30, 2, 17, 0, Math.PI * 2);
      c.fill();
      c.lineWidth = 5;
      c.stroke();
      c.fillStyle = "#2a1a1a";
      c.beginPath();
      c.arc(side * 27, 4, 8, 0, Math.PI * 2);
      c.fill();
      c.lineWidth = 6;
      c.beginPath();
      c.moveTo(side * 34, 30);
      c.quadraticCurveTo(side * 54, 36, side * 60, 50);
      c.stroke();
    }
    c.lineWidth = 7;
    c.beginPath();
    c.moveTo(-20, 32);
    c.quadraticCurveTo(0, 46, 20, 32);
    c.stroke();

    c.strokeStyle = "#f5c542";
    c.lineWidth = 9;
    for (const [x1, y1, x2, y2] of [[0, 74, 0, 118], [-20, 88, 20, 88], [-14, 106, 14, 106]]) {
      c.beginPath();
      c.moveTo(x1, y1);
      c.lineTo(x2, y2);
      c.stroke();
    }
  });

const ringTexture = () =>
  paint(512, 512, (c) => {
    const g = c.createRadialGradient(256, 256, 20, 256, 256, 256);
    g.addColorStop(0, "#fff1cf");
    g.addColorStop(0.8, "#f0cf96");
    g.addColorStop(1, "#d9a868");
    c.fillStyle = g;
    c.fillRect(0, 0, 512, 512);
    c.strokeStyle = "#d8362c";
    c.lineWidth = 16;
    c.beginPath();
    c.arc(256, 256, 236, 0, Math.PI * 2);
    c.stroke();
    c.strokeStyle = "#ffffff88";
    c.lineWidth = 3;
    for (const r of [70, 140, 210]) {
      c.beginPath();
      c.arc(256, 256, r, 0, Math.PI * 2);
      c.stroke();
    }
    c.strokeStyle = "#d8362c";
    c.lineWidth = 12;
    for (const x of [226, 286]) {
      c.beginPath();
      c.moveTo(x, 222);
      c.lineTo(x, 290);
      c.stroke();
    }
  });

const skyTexture = () =>
  paint(8, 512, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, "#0a0826");
    g.addColorStop(0.2, "#2b1560");
    g.addColorStop(0.34, "#7a2f7c");
    g.addColorStop(0.42, "#e0668a");
    g.addColorStop(0.46, "#2a1a66");
    g.addColorStop(1, "#0c0a2a");
    c.fillStyle = g;
    c.fillRect(0, 0, 8, 512);
  });

interface Doll {
  holder: Group;
  tilt: Group;
  turn: Group;
  shadow: Mesh;
  /** Height above the ring; negative while falling. */
  y: number;
  fallSpeed: number;
  driftX: number;
  driftZ: number;
  wobble: number;
  wasAlive: boolean;
}

/** The night ring. Everything is built in code, so the game needs no model or image files. */
export function createScene(canvas: HTMLCanvasElement, seats: number, calm: boolean) {
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new Scene();
  scene.background = skyTexture();
  scene.fog = new Fog("#3a1f6e", 60, 210);
  const camera = new PerspectiveCamera(40, 1, 0.5, 500);
  const glow = glowTexture();

  scene.add(new HemisphereLight("#fff0e0", "#5a3a8a", 2.2));
  const moonlight = new DirectionalLight("#fff6e6", 2.2);
  moonlight.position.set(-8, 20, 14);
  scene.add(moonlight);
  const lanternLight = new PointLight("#ffb054", 500, 80);
  lanternLight.position.set(0, 9, 0);
  scene.add(lanternLight);

  const moon = new Mesh(new CircleGeometry(20, 48), new MeshBasicMaterial({ color: "#fff6dc", fog: false }));
  moon.position.set(-20, 30, -170);
  scene.add(moon);
  const halo = new Sprite(new SpriteMaterial({ map: glow, color: "#ffd9a8", blending: AdditiveBlending, opacity: 0.6, fog: false, depthWrite: false }));
  halo.position.copy(moon.position);
  halo.scale.setScalar(130);
  scene.add(halo);
  // The moon's path across the water.
  const shimmer = new Mesh(new PlaneGeometry(16, 150), new MeshBasicMaterial({ map: glow, color: "#ffc9a0", blending: AdditiveBlending, transparent: true, opacity: 0.5, depthWrite: false, fog: false }));
  shimmer.rotation.x = -Math.PI / 2;
  shimmer.position.set(-16, -6.9, -80);
  scene.add(shimmer);
  // From above the horizon is out of frame, so the moon is seen as its reflection.
  const reflection = new Mesh(new PlaneGeometry(26, 26), new MeshBasicMaterial({ map: glow, color: "#fff0c4", blending: AdditiveBlending, transparent: true, depthWrite: false, fog: false }));
  reflection.rotation.x = -Math.PI / 2;
  reflection.position.set(-15, -6.88, -46);
  const reflectionGlow = new Mesh(new PlaneGeometry(46, 46), new MeshBasicMaterial({ map: glow, color: "#ffd9a8", blending: AdditiveBlending, transparent: true, opacity: 0.55, depthWrite: false, fog: false }));
  reflectionGlow.rotation.x = -Math.PI / 2;
  reflectionGlow.position.set(-15, -6.89, -46);
  scene.add(reflection, reflectionGlow);

  const starSpots = new Float32Array(240 * 3);
  for (let i = 0; i < 240; i++) starSpots.set([(Math.random() - 0.5) * 520, 14 + Math.random() * 150, -180 - Math.random() * 40], i * 3);
  const starShape = new BufferGeometry();
  starShape.setAttribute("position", new BufferAttribute(starSpots, 3));
  scene.add(new Points(starShape, new PointsMaterial({ color: "#fff", size: 1.6, map: glow, transparent: true, depthWrite: false, fog: false })));

  const water = new Mesh(
    new CircleGeometry(260, 48),
    new MeshBasicMaterial({
      map: paint(256, 256, (c) => {
        const g = c.createRadialGradient(128, 128, 0, 128, 128, 128);
        g.addColorStop(0, "#6a4fd0");
        g.addColorStop(0.12, "#3b2a96");
        g.addColorStop(0.5, "#241a6e");
        g.addColorStop(1, "#1a1250");
        c.fillStyle = g;
        c.fillRect(0, 0, 256, 256);
      }),
    })
  );
  water.rotation.x = -Math.PI / 2;
  water.position.y = -7;
  scene.add(water);
  // Ripples spreading from under the ring.
  const ripples = [0, 1, 2].map((i) => {
    const ripple = new Mesh(new RingGeometry(0.97, 1, 72), new MeshBasicMaterial({ color: "#c9b8ff", transparent: true, depthWrite: false }));
    ripple.rotation.x = -Math.PI / 2;
    ripple.position.y = -6.95 + i * 0.01;
    scene.add(ripple);
    return ripple;
  });

  // The ring: a clay drum, scaled as it shrinks, with a straw rope around its edge.
  const ring = new Group();
  const clay = new MeshStandardMaterial({ color: "#c8743f", roughness: 0.9 });
  const drum = new Mesh(new CylinderGeometry(1, 0.86, 2.4, 64), [clay, new MeshStandardMaterial({ map: ringTexture(), roughness: 0.9 }), clay]);
  drum.position.y = -1.2;
  const rope = new Mesh(new TorusGeometry(0.99, 0.028, 10, 72), new MeshStandardMaterial({ color: "#fff3cf", roughness: 1 }));
  rope.rotation.x = Math.PI / 2;
  rope.position.y = 0.02;
  ring.add(drum, rope);
  scene.add(ring);

  const warning = new Mesh(new RingGeometry(1, 2, 64), new MeshBasicMaterial({ color: "#ff5a36", transparent: true, depthWrite: false }));
  warning.rotation.x = -Math.PI / 2;
  warning.position.y = 0.03;
  warning.visible = false;
  scene.add(warning);

  // A torii gate behind the ring.
  const gate = new Group();
  const red = new MeshStandardMaterial({ color: "#d8362c", roughness: 0.6 });
  const black = new MeshStandardMaterial({ color: "#1c1420", roughness: 0.7 });
  for (const side of [-1, 1]) {
    const pillar = new Mesh(new CylinderGeometry(0.55, 0.65, 13, 16), red);
    pillar.position.set(side * 6.2, 6.5, 0);
    gate.add(pillar);
  }
  const beams: [number, number, number, number, MeshStandardMaterial][] = [
    [17.5, 0.9, 13.4, 1.3, red],
    [18.6, 0.55, 14.1, 1.5, black],
    [14, 0.75, 10.4, 0.9, red],
  ];
  for (const [width, height, y, depth, material] of beams) {
    const beam = new Mesh(new BoxGeometry(width, height, depth), material);
    beam.position.y = y;
    gate.add(beam);
  }
  gate.scale.setScalar(1.25);
  gate.position.set(0, -7, -(7 + seats * 0.8) - 14);
  scene.add(gate);

  // Paper lanterns drifting around the ring.
  const lanterns: { group: Group; phase: number; height: number }[] = [];
  const paper = new MeshBasicMaterial({
    map: paint(64, 128, (c) => {
      const g = c.createLinearGradient(0, 0, 0, 128);
      g.addColorStop(0, "#ff8a2a");
      g.addColorStop(0.5, "#ffe2a0");
      g.addColorStop(1, "#ff7a1f");
      c.fillStyle = g;
      c.fillRect(0, 0, 64, 128);
      c.fillStyle = "#c4501466";
      for (let y = 10; y < 128; y += 14) c.fillRect(0, y, 64, 2);
    }),
  });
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
    const reach = 11 + seats + (i % 3) * 5;
    const height = -2 + (i % 4) * 2.4;
    group.position.set(Math.cos(angle) * reach, height, Math.sin(angle) * reach * 0.75 - 5);
    lanterns.push({ group, phase: i * 1.7, height });
    scene.add(group);
  }

  const dollShape = new SphereGeometry(1, 32, 24);
  const shadowShape = new CircleGeometry(1.05, 24);
  const shadowPaint = new MeshBasicMaterial({ color: "#000", transparent: true, opacity: 0.28, depthWrite: false });
  const dolls: Doll[] = [];
  for (let i = 0; i < seats; i++) {
    const holder = new Group();
    const tilt = new Group();
    const turn = new Group();
    const body = new Mesh(dollShape, new MeshStandardMaterial({ map: darumaTexture(SEAT_COLORS[i % SEAT_COLORS.length]), roughness: 0.45 }));
    body.scale.set(1, 1.06, 1);
    body.position.y = 1.02;
    // Tipped back a little, so the face reads from the camera above.
    body.rotation.x = -0.5;
    turn.add(body);
    tilt.add(turn);
    holder.add(tilt);
    const shadow = new Mesh(shadowShape, shadowPaint);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.04;
    scene.add(holder, shadow);
    dolls.push({ holder, tilt, turn, shadow, y: 0, fallSpeed: 0, driftX: 0, driftZ: 0, wobble: 0, wasAlive: true });
  }

  // A ring and an arrow mark this phone's own doll.
  const mark = new Mesh(new RingGeometry(1.2, 1.45, 40), new MeshBasicMaterial({ color: "#fff", transparent: true, depthWrite: false }));
  mark.rotation.x = -Math.PI / 2;
  mark.position.y = 0.05;
  const arrow = new Mesh(new ConeGeometry(0.42, 0.8, 4), new MeshBasicMaterial({ color: "#fff" }));
  arrow.rotation.x = Math.PI;
  scene.add(mark, arrow);

  // Sparks for bumps, dashes and splashes share one pool.
  const sparkSpots = new Float32Array(SPARKS * 3).fill(-999);
  const sparkTints = new Float32Array(SPARKS * 3);
  const sparkMoves = new Float32Array(SPARKS * 3);
  const sparkLives = new Float32Array(SPARKS);
  const sparkShape = new BufferGeometry();
  sparkShape.setAttribute("position", new BufferAttribute(sparkSpots, 3));
  sparkShape.setAttribute("color", new BufferAttribute(sparkTints, 3));
  const sparks = new Points(sparkShape, new PointsMaterial({ size: 0.7, map: glow, vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false }));
  sparks.frustumCulled = false;
  scene.add(sparks);
  let nextSpark = 0;
  const tint = new Color();
  function spark(x: number, y: number, z: number, color: string, count: number, speed: number, life: number) {
    tint.set(color);
    for (let n = 0; n < count; n++) {
      const i = nextSpark++ % SPARKS;
      const angle = Math.random() * Math.PI * 2;
      const pace = speed * (0.4 + Math.random() * 0.6);
      sparkSpots.set([x, y, z], i * 3);
      sparkMoves.set([Math.cos(angle) * pace, Math.random() * speed * 0.6, Math.sin(angle) * pace], i * 3);
      sparkTints.set([tint.r, tint.g, tint.b], i * 3);
      sparkLives[i] = life;
    }
  }

  const petalSpots = new Float32Array(PETALS * 3);
  for (let i = 0; i < PETALS; i++) petalSpots.set([(Math.random() - 0.5) * 60, Math.random() * 30 - 6, (Math.random() - 0.5) * 50 - 5], i * 3);
  const petalShape = new BufferGeometry();
  petalShape.setAttribute("position", new BufferAttribute(petalSpots, 3));
  const petals = new Points(petalShape, new PointsMaterial({ color: "#ffb7d5", size: 0.32, map: glow, transparent: true, opacity: 0.9, depthWrite: false }));
  petals.frustumCulled = false;
  petals.visible = !calm;
  scene.add(petals);

  let time = 0;
  let shake = 0;
  let shownRadius = 0;
  let cameraReach = 40;
  const ringSize = 7 + seats * 0.8 + 1.3;
  /** The camera looks down at the ring from this angle above the water. */
  const TILT = 0.72;
  const spot = new Vector3();
  const axis = new Vector3();

  function resize(width: number, height: number) {
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // A tall screen gets a taller view, which brings the gate and the moon into frame above the ring.
    const tall = (2 * Math.atan(Math.tan(0.3) / camera.aspect) * 180) / Math.PI;
    camera.fov = Math.max(38, Math.min(tall, 64));
    const half = (camera.fov / 2) * (Math.PI / 180);
    const across = Math.tan(half) * camera.aspect;
    // Pull back until the near edge of the starting ring is inside the screen, across and down.
    for (cameraReach = ringSize; cameraReach < 300; cameraReach += 0.5) {
      const nearEdge = Math.atan2(cameraReach * Math.sin(TILT), cameraReach * Math.cos(TILT) - ringSize) - TILT;
      const nearWidth = ringSize / Math.hypot(cameraReach * Math.sin(TILT), cameraReach * Math.cos(TILT) - ringSize * 0.5);
      if (nearEdge < half * 0.7 && nearWidth < across * 0.92) break;
    }
    camera.updateProjectionMatrix();
  }

  return {
    resize,

    /** A bump: sparks where it landed, a wobble for both dolls, and a nudge of the camera. */
    hit(hit: Hit) {
      const force = Math.min(hit.power / 12, 1);
      spark(hit.x, 1.1, hit.y, "#ffe08a", 6 + Math.round(force * 14), 4 + force * 9, 0.45);
      for (const i of [hit.a, hit.b]) if (dolls[i]) dolls[i].wobble = 0.25 + force * 0.5;
      if (!calm) shake = Math.max(shake, force * 0.55);
    },

    /**
     * Draws one frame. `lead` is the time since the last rules tick, used to keep bodies moving
     * between ticks; positions ease toward the predicted world, so corrections never snap.
     */
    render(world: World, me: number, dt: number, lead: number) {
      time += dt;
      const radius = radiusAt(world.r0, world.tick);
      shownRadius += (radius - shownRadius) * (shownRadius ? Math.min(dt * 12, 1) : 1);
      ring.scale.set(shownRadius, 1, shownRadius);

      const next = shrinkWarning(world.r0, world.tick);
      warning.visible = next !== null && next < shownRadius - 0.02;
      if (warning.visible) {
        warning.geometry.dispose();
        warning.geometry = new RingGeometry(next!, shownRadius, 64);
        (warning.material as MeshBasicMaterial).opacity = 0.4 + 0.3 * Math.sin(time * 9);
      }

      const ease = Math.min(dt * 22, 1);
      world.bodies.forEach((body, i) => {
        const doll = dolls[i];
        if (!doll) return;
        const { holder } = doll;
        const [x, z] = [body.x + body.vx * lead, body.y + body.vy * lead];

        if (body.alive) {
          if (!doll.wasAlive || Math.abs(x - holder.position.x) + Math.abs(z - holder.position.z) > 6) holder.position.set(x, 0, z);
          else holder.position.set(holder.position.x + (x - holder.position.x) * ease, 0, holder.position.z + (z - holder.position.z) * ease);
          [doll.y, doll.fallSpeed] = [0, 0];
          [doll.driftX, doll.driftZ] = [body.vx, body.vy];
          holder.visible = true;
          if (body.dash > DASH_TICKS - 7) spark(holder.position.x, 0.6, holder.position.z, SEAT_COLORS[i % SEAT_COLORS.length], 2, 1.5, 0.35);
        } else if (holder.visible) {
          // Off the edge: keep drifting outward and drop into the water.
          doll.fallSpeed += 30 * dt;
          doll.y -= doll.fallSpeed * dt;
          holder.position.x += doll.driftX * dt;
          holder.position.z += doll.driftZ * dt;
          if (doll.y < -7) {
            holder.visible = false;
            spark(holder.position.x, -6.6, holder.position.z, "#bcd4ff", 26, 7, 0.7);
          }
        }
        doll.wasAlive = body.alive;
        holder.position.y = doll.y;

        // Lean into the movement like a roly-poly, and wobble after a bump.
        const speed = Math.sqrt(body.vx * body.vx + body.vy * body.vy);
        doll.wobble *= Math.exp(-dt * 4);
        const lean = Math.min(speed * 0.035, 0.5) + doll.wobble * Math.sin(time * 19) + (body.alive ? 0 : -doll.y * 0.25);
        if (speed > 0.05) axis.set(body.vy / speed, 0, -body.vx / speed);
        else axis.set(1, 0, 0);
        doll.tilt.quaternion.setFromAxisAngle(axis, lean);
        const facing = Math.atan2(body.fx, body.fy);
        let turn = facing - doll.turn.rotation.y;
        turn = Math.atan2(Math.sin(turn), Math.cos(turn));
        doll.turn.rotation.y += turn * Math.min(dt * 14, 1);
        doll.turn.position.y = body.alive && !calm ? Math.abs(Math.sin(time * 5 + i)) * 0.06 : 0;

        doll.shadow.visible = body.alive;
        doll.shadow.position.set(holder.position.x, 0.04, holder.position.z);
      });

      const own = world.bodies[me];
      mark.visible = arrow.visible = !!own?.alive;
      if (own?.alive) {
        const { x, z } = dolls[me].holder.position;
        mark.position.set(x, 0.05, z);
        (mark.material as MeshBasicMaterial).opacity = own.dash === 0 ? 0.95 : 0.35;
        arrow.position.set(x, 3.3 + Math.sin(time * 4) * 0.18, z);
        arrow.rotation.y = time * 2;
      }

      for (let i = 0; i < SPARKS; i++) {
        if (sparkLives[i] <= 0) continue;
        sparkLives[i] -= dt;
        if (sparkLives[i] <= 0) {
          sparkSpots[i * 3 + 1] = -999;
          continue;
        }
        sparkMoves[i * 3 + 1] -= 9 * dt;
        for (let k = 0; k < 3; k++) sparkSpots[i * 3 + k] += sparkMoves[i * 3 + k] * dt;
      }
      sparkShape.attributes.position.needsUpdate = true;
      sparkShape.attributes.color.needsUpdate = true;

      if (!calm) {
        for (let i = 0; i < PETALS; i++) {
          petalSpots[i * 3] += Math.sin(time * 0.7 + i) * 0.6 * dt + 0.5 * dt;
          petalSpots[i * 3 + 1] -= (0.9 + (i % 5) * 0.2) * dt;
          if (petalSpots[i * 3 + 1] < -7) [petalSpots[i * 3], petalSpots[i * 3 + 1]] = [(Math.random() - 0.5) * 60, 24];
        }
        petalShape.attributes.position.needsUpdate = true;
      }
      for (const lantern of lanterns) lantern.group.position.y = lantern.height + Math.sin(time * 0.8 + lantern.phase) * 0.5;

      shake *= Math.exp(-dt * 9);
      const jolt = shake * Math.sin(time * 70);
      for (const [i, ripple] of ripples.entries()) {
        const age = (time * 0.22 + i / 3) % 1;
        ripple.scale.setScalar(shownRadius * (1.05 + age * 1.4));
        (ripple.material as MeshBasicMaterial).opacity = (1 - age) * 0.35;
      }
      camera.position.set(jolt, cameraReach * Math.sin(TILT) + jolt * 0.5, cameraReach * Math.cos(TILT) - 3);
      camera.lookAt(0, 0, -3);
      renderer.render(scene, camera);
    },

    /** Where a seat's name tag goes on screen, in CSS pixels, or null when it is not shown. */
    tag(i: number, width: number, height: number) {
      const doll = dolls[i];
      if (!doll?.holder.visible || doll.y < -1) return null;
      spot.set(doll.holder.position.x, 2.9, doll.holder.position.z).project(camera);
      return { x: ((spot.x + 1) / 2) * width, y: ((1 - spot.y) / 2) * height };
    },

    dispose() {
      scene.traverse((thing) => {
        const mesh = thing as Mesh;
        mesh.geometry?.dispose();
        for (const material of [mesh.material].flat()) {
          (material as MeshBasicMaterial | undefined)?.map?.dispose();
          material?.dispose();
        }
      });
      (scene.background as CanvasTexture).dispose();
      glow.dispose();
      renderer.dispose();
    },
  };
}

export type GameScene = ReturnType<typeof createScene>;
