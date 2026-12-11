// Scene pieces every game draws with. All of it is built in code, so games need no model or image files.

import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Points,
  PointsMaterial,
  SRGBColorSpace,
  ShaderMaterial,
  type Scene,
  SphereGeometry,
  type Texture,
  WebGLRenderer,
} from "three";

export const SEAT_COLORS = ["#e5484d", "#3b82f6", "#f5b82e", "#22b573", "#b65cff"];

const SPARKS = 200;

export function paint(width: number, height: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [width, height];
  draw(canvas.getContext("2d")!);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

export const glowTexture = () =>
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

export const skyTexture = () =>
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

/** Ribbed, glowing paper for a lantern. */
export const lanternPaper = () =>
  new MeshBasicMaterial({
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

/** `shadows` lets lights cast real shadows, for scenes that set them up. */
export function createRenderer(canvas: HTMLCanvasElement, shadows = false) {
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.shadowMap.enabled = shadows;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  return renderer;
}

const dollShape = new SphereGeometry(1, 32, 24);

/** A daruma doll in a seat's colour, standing on the ground and facing +Z. */
export function createDoll(color: string) {
  const body = new Mesh(dollShape, new MeshStandardMaterial({ map: darumaTexture(color), roughness: 0.45 }));
  body.scale.set(1, 1.06, 1);
  body.position.y = 1.02;
  // Tipped back a little, so the face reads from a camera above.
  body.rotation.x = -0.5;
  return body;
}

/** A torii gate, about 14 units tall, standing at the origin and facing +Z. */
export function buildTorii() {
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
  return gate;
}

/** A pool of glowing sparks for bumps, bursts and splashes. Add `points` to the scene. */
export function createSparks(glow: Texture) {
  const spots = new Float32Array(SPARKS * 3).fill(-999);
  const tints = new Float32Array(SPARKS * 3);
  const moves = new Float32Array(SPARKS * 3);
  const lives = new Float32Array(SPARKS);
  const shape = new BufferGeometry();
  shape.setAttribute("position", new BufferAttribute(spots, 3));
  shape.setAttribute("color", new BufferAttribute(tints, 3));
  const points = new Points(shape, new PointsMaterial({ size: 0.7, map: glow, vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false }));
  points.frustumCulled = false;
  let next = 0;
  const tint = new Color();

  return {
    points,
    spark(x: number, y: number, z: number, color: string, count: number, speed: number, life: number) {
      tint.set(color);
      for (let n = 0; n < count; n++) {
        const i = next++ % SPARKS;
        const angle = Math.random() * Math.PI * 2;
        const pace = speed * (0.4 + Math.random() * 0.6);
        spots.set([x, y, z], i * 3);
        moves.set([Math.cos(angle) * pace, Math.random() * speed * 0.6, Math.sin(angle) * pace], i * 3);
        tints.set([tint.r, tint.g, tint.b], i * 3);
        lives[i] = life;
      }
    },
    update(dt: number) {
      for (let i = 0; i < SPARKS; i++) {
        if (lives[i] <= 0) continue;
        lives[i] -= dt;
        if (lives[i] <= 0) {
          spots[i * 3 + 1] = -999;
          continue;
        }
        moves[i * 3 + 1] -= 9 * dt;
        for (let k = 0; k < 3; k++) spots[i * 3 + k] += moves[i * 3 + k] * dt;
      }
      shape.attributes.position.needsUpdate = true;
      shape.attributes.color.needsUpdate = true;
    },
  };
}

const PUFFS = 260;

/**
 * A pool of soft puffs that swell and fade: dust, smoke, splashes, petals. Unlike sparks they do
 * not glow, and each has its own size. Add `points` to the scene, and call `fit` when the view changes.
 */
export function createPuffs(glow: Texture) {
  const spots = new Float32Array(PUFFS * 3).fill(-999);
  const tints = new Float32Array(PUFFS * 3);
  /** Size in world units, then opacity. */
  const looks = new Float32Array(PUFFS * 2);
  const moves = new Float32Array(PUFFS * 3);
  /** Per puff: age, life, first size, growth per second, first opacity, pull of gravity. */
  const facts = new Float32Array(PUFFS * 6);
  const shape = new BufferGeometry();
  shape.setAttribute("position", new BufferAttribute(spots, 3));
  shape.setAttribute("tint", new BufferAttribute(tints, 3));
  shape.setAttribute("look", new BufferAttribute(looks, 2));
  const material = new ShaderMaterial({
    uniforms: { map: { value: glow }, scale: { value: 600 } },
    vertexShader: `
      attribute vec3 tint;
      attribute vec2 look;
      uniform float scale;
      varying vec3 vTint;
      varying float vAlpha;
      void main() {
        vTint = tint;
        vAlpha = look.y;
        vec4 seen = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * seen;
        gl_PointSize = look.x * scale / -seen.z;
      }`,
    fragmentShader: `
      uniform sampler2D map;
      varying vec3 vTint;
      varying float vAlpha;
      void main() {
        gl_FragColor = vec4(vTint, texture2D(map, gl_PointCoord).a * vAlpha);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
  });
  const points = new Points(shape, material);
  points.frustumCulled = false;
  let next = 0;
  const tint = new Color();

  return {
    points,
    /** `height` is the canvas height in device pixels and `fov` the camera's, so sizes are in world units. */
    fit(height: number, fov: number) {
      material.uniforms.scale.value = height / (2 * Math.tan((fov * Math.PI) / 360));
    },
    /** One puff at a spot, moving at (`vx`, `vy`, `vz`). `grow` is how much wider it gets a second; `weight` how hard it falls. */
    puff(x: number, y: number, z: number, color: string, size: number, life: number, vx = 0, vy = 0, vz = 0, grow = 0, opacity = 0.6, weight = 0) {
      const i = next++ % PUFFS;
      tint.set(color);
      spots.set([x, y, z], i * 3);
      moves.set([vx, vy, vz], i * 3);
      tints.set([tint.r, tint.g, tint.b], i * 3);
      facts.set([0, life, size, grow, opacity, weight], i * 6);
    },
    update(dt: number) {
      for (let i = 0; i < PUFFS; i++) {
        const [age, life, size, grow, opacity, weight] = facts.subarray(i * 6, i * 6 + 6);
        if (age >= life) continue;
        const now = (facts[i * 6] = age + dt);
        if (now >= life) {
          spots[i * 3 + 1] = -999;
          looks[i * 2 + 1] = 0;
          continue;
        }
        moves[i * 3 + 1] -= weight * dt;
        for (let k = 0; k < 3; k++) spots[i * 3 + k] += moves[i * 3 + k] * dt;
        // It fades in over its first tenth, so nothing pops into view, then out.
        const part = now / life;
        looks[i * 2] = size + grow * now;
        looks[i * 2 + 1] = opacity * Math.min(part * 10, 1) * (1 - part);
      }
      for (const name of ["position", "tint", "look"]) shape.attributes[name].needsUpdate = true;
    },
  };
}

/** Frees everything a scene holds on the graphics card. */
export function disposeScene(scene: Scene, renderer: WebGLRenderer) {
  scene.traverse((thing) => {
    const mesh = thing as Mesh;
    mesh.geometry?.dispose();
    for (const material of [mesh.material].flat()) {
      (material as MeshBasicMaterial | undefined)?.map?.dispose();
      material?.dispose();
    }
  });
  (scene.background as CanvasTexture | null)?.dispose();
  renderer.dispose();
}
