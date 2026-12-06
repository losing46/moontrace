/* MOONTRACE / 世界树 · 登录页 3D 场景
 *
 * 两个状态：
 *   - 枯萎（withered）：枯枝、冷月光、飘灰、树皮裂纹熄灭
 *   - 盛开（bloom）：叶子沿枝干生长、金绿花光、裂纹逐层点亮、暖光从树心升起
 *
 * 用法：
 *   const tree = createWorldTree(canvas);
 *   tree.bloom();      // 返回 Promise，动画结束时 resolve
 *   tree.dispose();    // 离开登录页时回收
 */

import * as THREE from './vendor/three.module.js';

// 自写着色器直接输出 sRGB，关掉色彩管理避免二次转换
THREE.ColorManagement.enabled = false;

const TAU = Math.PI * 2;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smoothstep = (e0, e1, x) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- 程序化贴图 ---------- */

function makeLeafTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, size, size);
  // 叶片轮廓：底在下方，尖端朝上
  g.beginPath();
  g.moveTo(64, 124);
  g.bezierCurveTo(10, 104, 4, 46, 64, 5);
  g.bezierCurveTo(124, 46, 118, 104, 64, 124);
  g.closePath();
  g.fillStyle = '#ffffff';
  g.fill();
  // 叶脉：轻微缺口，让边缘不至于太规整
  g.globalCompositeOperation = 'destination-out';
  g.lineWidth = 1.4;
  g.strokeStyle = 'rgba(0,0,0,0.55)';
  g.beginPath();
  g.moveTo(64, 118);
  g.lineTo(64, 12);
  g.stroke();
  for (let i = 1; i <= 4; i += 1) {
    const y = 100 - i * 20;
    g.beginPath();
    g.moveTo(64, y);
    g.lineTo(26 + i * 4, y - 14);
    g.moveTo(64, y);
    g.lineTo(102 - i * 4, y - 14);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function makeGlowTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.75)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.22)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/* ---------- 树：程序化骨架 ---------- */

function computeFrames(points) {
  const n = points.length;
  const tangents = [];
  for (let i = 0; i < n; i += 1) {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(n - 1, i + 1)];
    const t = new THREE.Vector3().subVectors(b, a);
    if (t.lengthSq() < 1e-9) t.set(0, 1, 0);
    tangents.push(t.normalize());
  }
  const frames = [];
  const up = new THREE.Vector3(0, 1, 0);
  if (Math.abs(tangents[0].dot(up)) > 0.95) up.set(1, 0, 0);
  let normal = new THREE.Vector3().crossVectors(tangents[0], up).normalize();
  for (let i = 0; i < n; i += 1) {
    const t = tangents[i];
    if (i > 0) {
      const axis = new THREE.Vector3().crossVectors(tangents[i - 1], t);
      const len = axis.length();
      if (len > 1e-5) {
        axis.divideScalar(len);
        const angle = Math.acos(THREE.MathUtils.clamp(tangents[i - 1].dot(t), -1, 1));
        normal.applyAxisAngle(axis, angle);
      }
    }
    const nn = normal.clone().addScaledVector(t, -normal.dot(t));
    if (nn.lengthSq() < 1e-9) nn.set(1, 0, 0);
    nn.normalize();
    const bb = new THREE.Vector3().crossVectors(t, nn).normalize();
    frames.push({ n: nn, b: bb });
    normal = nn;
  }
  return frames;
}

function sampleChain(chain, t) {
  const last = chain.points.length - 1;
  const f = clamp01(t) * last;
  const i = Math.min(last - 1, Math.floor(f));
  const u = f - i;
  const p = chain.points[i].clone().lerp(chain.points[i + 1], u);
  const dir = chain.points[i + 1].clone().sub(chain.points[i]).normalize();
  const r = chain.radii[i] * (1 - u) + chain.radii[i + 1] * u;
  return { p, dir, r };
}

function buildSkeleton(rand) {
  const chains = [];

  const randPerp = (dir) => {
    const a = new THREE.Vector3(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1);
    if (a.lengthSq() < 1e-4) a.set(1, 0, 0);
    return a.cross(dir).normalize();
  };

  const MAX_DEPTH = 6;

  function grow(start, dir, length, radius, depth, segs, isRoot = false) {
    const points = [start.clone()];
    const radii = [radius];
    const d = dir.clone().normalize();

    const outward = new THREE.Vector3(start.x, 0, start.z);
    if (outward.lengthSq() > 1e-6) outward.normalize();

    // 目标方向：越高的枝越往上翘，末梢微微下垂
    const target = d.clone();
    if (isRoot) {
      target.y -= 0.5;
    } else if (depth < 3) {
      target.y += 0.34;
      target.addScaledVector(outward, 0.35);
    } else if (depth < 5) {
      target.y += 0.1;
      target.addScaledVector(outward, 0.32);
    } else {
      target.y -= 0.16;
      target.addScaledVector(outward, 0.22);
    }
    target.normalize();

    const stepLen = length / segs;
    let p = start.clone();
    for (let i = 0; i < segs; i += 1) {
      d.lerp(target, isRoot ? 0.3 : 0.24);
      const wobble = depth === 0 ? 0.045 : 0.075;
      d.addScaledVector(randPerp(d), (rand() * 2 - 1) * wobble);
      d.normalize();
      p = p.clone().addScaledVector(d, stepLen);
      points.push(p.clone());
      const k = (i + 1) / segs;
      radii.push(Math.max(0.004, radius * (1 - Math.pow(k, 0.75) * 0.78)));
    }

    const chain = { points, radii, depth, isRoot };
    chains.push(chain);
    if (isRoot || depth >= MAX_DEPTH) return;

    const childCount = depth === 0 ? 6 : depth === 1 ? 3 : depth === 2 ? 3 : 2;
    for (let k = 0; k < childCount; k += 1) {
      const t = depth === 0 ? 0.5 + 0.45 * ((k + rand() * 0.5) / childCount)
        : 0.42 + 0.55 * ((k + rand() * 0.6) / childCount);
      const s = sampleChain(chain, t);
      const angle = (depth === 0 ? 0.62 : 0.55) + rand() * 0.55;
      const nd = s.dir.clone().applyAxisAngle(randPerp(s.dir), angle);
      const out = new THREE.Vector3(s.p.x, 0, s.p.z);
      if (out.lengthSq() > 1e-6) {
        out.normalize();
        nd.addScaledVector(out, depth < 3 ? 0.5 : 0.28);
      }
      if (depth < 3) nd.y += 0.45;
      nd.normalize();
      const childLen = length * (0.60 + rand() * 0.14);
      const childRadius = Math.max(0.010, s.r * (0.58 + rand() * 0.08));
      grow(s.p, nd, childLen, childRadius, depth + 1, Math.max(3, segs - 1));
    }
  }

  // 主干
  grow(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.04, 1, -0.02), 7.8, 0.92, 0, 12);

  // 板根
  const rootCount = 7;
  for (let i = 0; i < rootCount; i += 1) {
    const a = (i / rootCount) * TAU + rand() * 0.6;
    const dir = new THREE.Vector3(Math.cos(a), -0.34 - rand() * 0.18, Math.sin(a)).normalize();
    grow(new THREE.Vector3(Math.cos(a) * 0.22, 0.30, Math.sin(a) * 0.22), dir, 4.2 + rand() * 2.6, 0.40, 3, 4, true);
  }

  return chains;
}

function computeBounds(chains) {
  const out = { maxY: 0, radius: 0 };
  for (const c of chains) {
    for (const p of c.points) {
      if (p.y > out.maxY) out.maxY = p.y;
      const r = Math.hypot(p.x, p.z);
      if (r > out.radius) out.radius = r;
    }
  }
  return out;
}

function buildBarkGeometry(chains) {
  const radial = 10;
  const positions = [];
  const normals = [];
  const indices = [];
  const depthAttr = [];
  const noiseAttr = [];
  const angleAttr = [];

  const fract = (x) => x - Math.floor(x);

  chains.forEach((chain, ci) => {
    const frames = computeFrames(chain.points);
    const base = positions.length / 3;
    const { points, radii } = chain;
    for (let i = 0; i < points.length; i += 1) {
      const { n, b } = frames[i];
      const r = radii[i];
      for (let j = 0; j < radial; j += 1) {
        const a = (j / radial) * TAU;
        const bump = 1
          + 0.075 * Math.sin(a * 5 + ci * 1.7 + i * 0.9)
          + 0.04 * Math.sin(a * 11 - i * 2.3 + ci * 0.7);
        const nx = Math.cos(a);
        const ny = Math.sin(a);
        const dx = n.x * nx + b.x * ny;
        const dy = n.y * nx + b.y * ny;
        const dz = n.z * nx + b.z * ny;
        positions.push(points[i].x + dx * r * bump, points[i].y + dy * r * bump, points[i].z + dz * r * bump);
        normals.push(dx, dy, dz);
        depthAttr.push(chain.isRoot ? 0.15 : Math.min(1, chain.depth / 6));
        noiseAttr.push(fract(Math.sin(ci * 12.9898 + j * 78.233 + i * 37.719) * 43758.5453));
        angleAttr.push(a);
      }
    }
    for (let i = 0; i < points.length - 1; i += 1) {
      for (let j = 0; j < radial; j += 1) {
        const a0 = base + i * radial + j;
        const a1 = base + i * radial + ((j + 1) % radial);
        const b0 = base + (i + 1) * radial + j;
        const b1 = base + (i + 1) * radial + ((j + 1) % radial);
        indices.push(a0, b0, a1, a1, b0, b1);
      }
    }
  });

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('aDepth', new THREE.Float32BufferAttribute(depthAttr, 1));
  geo.setAttribute('aNoise', new THREE.Float32BufferAttribute(noiseAttr, 1));
  geo.setAttribute('aAngle', new THREE.Float32BufferAttribute(angleAttr, 1));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

/* ---------- 叶片 / 花 / 粒子数据 ---------- */

function buildFoliage(chains, rand, heightRef) {
  const leaves = [];
  const blossoms = [];
  const LEAF_CAP = 22000;

  const candidates = chains.filter((c) => !c.isRoot && c.depth >= 3);
  for (const chain of candidates) {
    if (leaves.length > LEAF_CAP) break;
    const weight = chain.depth >= 5 ? 1 : chain.depth === 4 ? 0.75 : 0.45;
    const count = Math.round((26 + rand() * 20) * weight);
    for (let k = 0; k < count; k += 1) {
      if (leaves.length > LEAF_CAP) break;
      const t = 0.2 + rand() * 0.85;
      const s = sampleChain(chain, t);
      const dirOut = new THREE.Vector3(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1).normalize();
      const anchor = s.p.clone().addScaledVector(dirOut, s.r * 1.4);

      // 叶片朝向：法线朝外，叶尖朝上偏外。
      const leafNormal = dirOut.clone().addScaledVector(s.dir, 0.35).normalize();
      let up = new THREE.Vector3(0, 1, 0).addScaledVector(new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5), 1.2);
      let right = new THREE.Vector3().crossVectors(up, leafNormal);
      if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
      right.normalize();
      up = new THREE.Vector3().crossVectors(leafNormal, right).normalize();
      // 叶尖往外往上
      up.addScaledVector(dirOut, 0.55).normalize();

      const len = 0.21 + rand() * 0.13;
      const wid = len * (0.50 + rand() * 0.22);
      const anchorY = anchor.y;
      const delay = clamp01(0.42 * (anchorY / heightRef) + 0.3 * (Math.hypot(anchor.x, anchor.z) / 8) + rand() * 0.22);

      leaves.push({
        anchor,
        normal: leafNormal,
        right: right.clone().multiplyScalar(wid),
        up: up.clone().multiplyScalar(len),
        delay,
        tint: rand(),
        phase: rand() * TAU,
      });

      if (rand() < 0.18) {
        blossoms.push({
          pos: anchor.clone().addScaledVector(up, len * (0.3 + rand() * 0.6)).addScaledVector(right, (rand() - 0.5) * wid),
          size: 0.06 + rand() * 0.09,
          delay: delay + 0.12 + rand() * 0.2,
          tint: rand(),
        });
      }
    }
  }
  return { leaves, blossoms };
}

function buildLeafGeometry(leaves) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const anchors = [];
  const delays = [];
  const tints = [];
  const phases = [];
  const indices = [];

  const corners = [
    [-0.5, 0, 0, 1],
    [0.5, 0, 1, 1],
    [0.5, 1, 1, 0],
    [-0.5, 1, 0, 0],
  ];

  leaves.forEach((leaf, i) => {
    const base = positions.length / 3;
    for (const [cx, cy, u, v] of corners) {
      const px = leaf.anchor.x + leaf.right.x * cx + leaf.up.x * cy;
      const py = leaf.anchor.y + leaf.right.y * cx + leaf.up.y * cy;
      const pz = leaf.anchor.z + leaf.right.z * cx + leaf.up.z * cy;
      positions.push(px, py, pz);
      normals.push(leaf.normal.x, leaf.normal.y, leaf.normal.z);
      uvs.push(u, v);
      anchors.push(leaf.anchor.x, leaf.anchor.y, leaf.anchor.z);
      delays.push(leaf.delay);
      tints.push(leaf.tint);
      phases.push(leaf.phase);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  });

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('aAnchor', new THREE.Float32BufferAttribute(anchors, 3));
  geo.setAttribute('aDelay', new THREE.Float32BufferAttribute(delays, 1));
  geo.setAttribute('aTint', new THREE.Float32BufferAttribute(tints, 1));
  geo.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

/* ---------- 着色器 ---------- */

const BARK_VERT = /* glsl */ `
  attribute float aDepth;
  attribute float aNoise;
  attribute float aAngle;
  varying vec3 vN;
  varying vec3 vW;
  varying float vDepth;
  varying float vNoise;
  varying float vAngle;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vW = wp.xyz;
    vN = normalize(mat3(modelMatrix) * normal);
    vDepth = aDepth;
    vNoise = aNoise;
    vAngle = aAngle;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const BARK_FRAG = /* glsl */ `
  uniform float uBloom;
  uniform float uTime;
  uniform float uFogDensity;
  uniform float uHeight;
  uniform vec3 uFogColor;
  uniform vec3 uBarkWither;
  uniform vec3 uBarkBloom;
  uniform vec3 uCool;
  uniform vec3 uWarm;
  varying vec3 vN;
  varying vec3 vW;
  varying float vDepth;
  varying float vNoise;
  varying float vAngle;

  void main() {
    vec3 N = normalize(vN);
    vec3 V = normalize(cameraPosition - vW);
    vec3 L1 = normalize(vec3(-0.55, 0.78, 0.42));
    vec3 L2 = normalize(vec3(0.7, -0.5, 0.35));

    float d1 = max(dot(N, L1), 0.0);
    float d2 = max(dot(N, L2), 0.0);
    float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.1);
    float up = clamp(vW.y / uHeight, 0.0, 1.0);

    vec3 base = mix(uBarkWither, uBarkBloom, smoothstep(0.0, 0.8, uBloom));
    base *= mix(0.55, 1.05, up);
    // 根部苔色
    base = mix(base, vec3(0.045, 0.085, 0.045), smoothstep(0.30, 0.0, up) * 0.6);

    // 树皮沟壑：用世界法线的方位角取样，不依赖网格顶点密度
    float ang = atan(N.z, N.x);
    float s1 = 0.5 + 0.5 * sin(ang * 13.0 + vW.y * 0.08 + vDepth * 2.4);
    float s2 = 0.5 + 0.5 * sin(vW.y * 3.2 + vNoise * 9.0 + sin(ang * 3.0) * 1.1);
    float fine = 0.5 + 0.5 * sin(ang * 31.0 + vW.y * 1.7);
    float bark = 0.50 * pow(s1, 2.0) + 0.34 * pow(s2, 3.0) + 0.16 * fine;
    // 用沟壑扰动法线，让脊线吃光、沟里落暗
    vec3 Np = normalize(N + vec3(cos(ang), 0.0, sin(ang)) * (bark - 0.5) * 1.3);
    float d1p = max(dot(Np, L1), 0.0);

    vec3 col = base * (0.42 + 1.35 * d1p * (0.55 + 0.45 * vDepth)) * (0.55 + 0.85 * bark);
    col += base * d2 * 0.35 * uBloom;
    col += rim * mix(uCool, uWarm, uBloom) * (0.55 + 0.85 * bark) * (0.9 + 0.45 * uBloom);

    float fog = uFogDensity * length(cameraPosition - vW);
    col = mix(col, uFogColor, 1.0 - exp(-fog * fog));
    gl_FragColor = vec4(col, 1.0);
  }
`;

const CRACK_VERT = /* glsl */ `
  attribute float aDepth;
  attribute float aNoise;
  attribute float aAngle;
  varying vec3 vW;
  varying float vNoise;
  varying float vAngle;
  void main() {
    vec3 p = position + normalize(normal) * 0.012;
    vec4 wp = modelMatrix * vec4(p, 1.0);
    vW = wp.xyz;
    vNoise = aNoise;
    vAngle = aAngle;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const CRACK_FRAG = /* glsl */ `
  uniform float uBloom;
  uniform float uTime;
  uniform float uFogDensity;
  uniform vec3 uFogColor;
  uniform vec3 uGlow;
  varying vec3 vW;
  varying float vNoise;
  varying float vAngle;

  void main() {
    float y = vW.y;
    float n1 = 0.5 + 0.5 * sin(vAngle * 3.0 + y * 2.1 + vNoise * 9.0);
    float n2 = 0.5 + 0.5 * sin(vAngle * 7.0 - y * 4.3 + 1.7 + vNoise * 3.0);
    float crack = smoothstep(0.55, 0.95, n1 * 0.62 + n2 * 0.46);
    float wave = smoothstep(-0.1, 0.9, uBloom * 1.7 - y * 0.085);
    float pulse = 0.72 + 0.28 * sin(uTime * 1.5 - y * 0.65);
    float fog = uFogDensity * length(cameraPosition - vW);
    float a = crack * wave * pulse * (1.0 - exp(-fog * fog));
    gl_FragColor = vec4(uGlow * (0.45 + 0.75 * uBloom), a);
  }
`;

const LEAF_VERT = /* glsl */ `
  uniform float uBloom;
  uniform float uTime;
  uniform float uWind;
  attribute vec3 aAnchor;
  attribute float aDelay;
  attribute float aTint;
  attribute float aPhase;
  varying vec2 vUv;
  varying vec3 vN;
  varying vec3 vW;
  varying float vGrow;
  varying float vTint;

  float easeOutBack(float t) {
    float c1 = 1.25;
    float c3 = c1 + 1.0;
    return 1.0 + c3 * pow(t - 1.0, 3.0) + c1 * pow(t - 1.0, 2.0);
  }

  void main() {
    float raw = clamp((uBloom - aDelay) / 0.40, 0.0, 1.0);
    float grow = raw <= 0.0 ? 0.0 : easeOutBack(raw);

    vec3 off = position - aAnchor;
    float sway = sin(uTime * 1.15 + aPhase) * 0.13 * uWind * raw;
    float c = cos(sway);
    float s = sin(sway);
    off = vec3(off.x * c - off.z * s, off.y, off.x * s + off.z * c);

    vec3 wp = aAnchor + off * max(grow, 0.0);
    wp.y += sin(uTime * 1.9 + aPhase * 2.3) * 0.022 * uWind * raw;

    vUv = uv;
    vN = normal;
    vW = wp;
    vGrow = raw;
    vTint = aTint;
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(wp, 1.0);
  }
`;

const LEAF_FRAG = /* glsl */ `
  uniform sampler2D uLeafTex;
  uniform float uBloom;
  uniform float uTime;
  uniform float uFogDensity;
  uniform vec3 uFogColor;
  uniform vec3 uLeafGreen;
  uniform vec3 uLeafGold;
  uniform vec3 uLeafDark;
  varying vec2 vUv;
  varying vec3 vN;
  varying vec3 vW;
  varying float vGrow;
  varying float vTint;

  void main() {
    vec4 tex = texture2D(uLeafTex, vUv);
    float mask = tex.a * smoothstep(0.0, 0.55, vGrow);
    if (mask < 0.42) discard;

    vec3 N = normalize(vN);
    vec3 V = normalize(cameraPosition - vW);
    vec3 L1 = normalize(vec3(-0.55, 0.78, 0.42));
    vec3 L2 = normalize(vec3(0.65, -0.45, 0.4));

    float d1 = max(dot(N, L1), 0.0) * 0.75 + max(dot(-N, L1), 0.0) * 0.45;
    float d2 = max(dot(N, L2), 0.0);
    float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.0);

    vec3 col = mix(uLeafGreen, uLeafGold, vTint * 0.85);
    col *= mix(0.55, 1.15, smoothstep(0.0, 0.5, vGrow));
    col *= 0.42 + 0.95 * d1;
    col *= 0.78 + 0.46 * vTint;
    col += uLeafGold * d2 * 0.35 * uBloom;
    col += mix(uLeafGreen, uLeafGold, 0.5) * rim * 0.55 * uBloom;
    col += uLeafDark * (1.0 - smoothstep(0.0, 0.35, vUv.y)) * 0.5;
    col *= 0.88 + 0.24 * sin(vUv.x * 3.14159) * 0.4;

    float fog = uFogDensity * length(cameraPosition - vW);
    col = mix(col, uFogColor, 1.0 - exp(-fog * fog));
    gl_FragColor = vec4(col, 1.0);
  }
`;

const BLOSSOM_VERT = /* glsl */ `
  uniform float uBloom;
  uniform float uTime;
  uniform float uPointScale;
  attribute float aDelay;
  attribute float aSize;
  attribute float aTint;
  varying float vAlpha;
  varying float vTint;

  void main() {
    float g = clamp((uBloom - aDelay) / 0.34, 0.0, 1.0);
    vec3 p = position;
    p.y += sin(uTime * 0.7 + p.x * 0.9 + p.z * 0.6) * 0.06;
    p.x += sin(uTime * 0.5 + p.z * 1.1) * 0.04;
    vec4 mv = viewMatrix * modelMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float twinkle = 0.72 + 0.28 * sin(uTime * 1.9 + aDelay * 24.0);
    gl_PointSize = aSize * g * uPointScale * twinkle / max(-mv.z, 0.1);
    vAlpha = g * twinkle;
    vTint = aTint;
  }
`;

const BLOSSOM_FRAG = /* glsl */ `
  uniform vec3 uBlossomA;
  uniform vec3 uBlossomB;
  varying float vAlpha;
  varying float vTint;

  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float a = smoothstep(0.5, 0.0, d);
    a = pow(a, 1.7);
    vec3 col = mix(uBlossomA, uBlossomB, vTint);
    gl_FragColor = vec4(col, a * vAlpha * 0.9);
  }
`;

const GROUND_FRAG = /* glsl */ `
  uniform float uBloom;
  uniform float uFogDensity;
  uniform vec3 uFogColor;
  uniform vec3 uGroundA;
  uniform vec3 uGroundB;
  varying vec3 vW;

  void main() {
    float r = length(vW.xz);
    float fall = 1.0 - smoothstep(2.5, 32.0, r);
    vec3 col = mix(uGroundA, uGroundB, smoothstep(0.0, 0.55, uBloom));
    col *= 0.15 + 0.85 * fall;
    float fog = uFogDensity * length(cameraPosition - vW);
    col = mix(col, uFogColor, 1.0 - exp(-fog * fog));
    gl_FragColor = vec4(col, fall * 0.85);
  }
`;

const GROUND_VERT = /* glsl */ `
  varying vec3 vW;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vW = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

/* ---------- 主入口 ---------- */

export function createWorldTree(canvas, options = {}) {
  const opts = {
    seed: 20261106,
    initialBloom: 0,
    pixelRatioCap: 2,
    ...options,
  };

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
  } catch (err) {
    return null;
  }
  if (!renderer || !renderer.getContext()) return null;

  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, opts.pixelRatioCap));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 260);
  const FOV_RAD = (42 * Math.PI) / 360;

  const FOG_COLOR = new THREE.Color('#070c0a');
  const FOG_DENSITY = 0.014;

  const rand = mulberry32(opts.seed);
  const tMark = { skeleton: 0, bark: 0, foliage: 0, leafGeo: 0 };
  let tPrev = performance.now();
  const mark = (key) => {
    const now = performance.now();
    tMark[key] = Math.round(now - tPrev);
    tPrev = now;
  };
  const chains = buildSkeleton(rand);
  const bounds = computeBounds(chains);
  const TREE_HEIGHT = Math.max(6, bounds.maxY);
  const TREE_RADIUS = Math.max(2.2, bounds.radius);
  mark('skeleton');
  const barkGeo = buildBarkGeometry(chains);
  mark('bark');
  const { leaves, blossoms } = buildFoliage(chains, rand, TREE_HEIGHT);
  mark('foliage');
  const leafGeo = buildLeafGeometry(leaves);
  mark('leafGeo');

  const leafTex = makeLeafTexture();
  const glowTex = makeGlowTexture();

  // 树皮
  const barkMat = new THREE.ShaderMaterial({
    vertexShader: BARK_VERT,
    fragmentShader: BARK_FRAG,
    uniforms: {
      uBloom: { value: 0 },
      uTime: { value: 0 },
      uFogDensity: { value: FOG_DENSITY },
      uFogColor: { value: FOG_COLOR },
      uHeight: { value: TREE_HEIGHT },
      uBarkWither: { value: new THREE.Color('#4a3b2b') },
      uBarkBloom: { value: new THREE.Color('#3a2a17') },
      uCool: { value: new THREE.Color('#6f96b4') },
      uWarm: { value: new THREE.Color('#c99a63') },
    },
    side: THREE.DoubleSide,
  });
  const barkMesh = new THREE.Mesh(barkGeo, barkMat);
  barkMesh.frustumCulled = false;
  scene.add(barkMesh);

  // 树皮裂纹发光
  const crackMat = new THREE.ShaderMaterial({
    vertexShader: CRACK_VERT,
    fragmentShader: CRACK_FRAG,
    uniforms: {
      uBloom: { value: 0 },
      uTime: { value: 0 },
      uFogDensity: { value: FOG_DENSITY },
      uFogColor: { value: FOG_COLOR },
      uGlow: { value: new THREE.Color('#ffc978') },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const crackMesh = new THREE.Mesh(barkGeo, crackMat);
  crackMesh.frustumCulled = false;
  scene.add(crackMesh);

  // 叶子
  const leafMat = new THREE.ShaderMaterial({
    vertexShader: LEAF_VERT,
    fragmentShader: LEAF_FRAG,
    uniforms: {
      uBloom: { value: 0 },
      uTime: { value: 0 },
      uWind: { value: 0.7 },
      uFogDensity: { value: FOG_DENSITY },
      uFogColor: { value: FOG_COLOR },
      uLeafTex: { value: leafTex },
      uLeafGreen: { value: new THREE.Color('#2f5d34') },
      uLeafGold: { value: new THREE.Color('#b39f58') },
      uLeafDark: { value: new THREE.Color('#111a0d') },
    },
    side: THREE.DoubleSide,
  });
  const leafMesh = new THREE.Mesh(leafGeo, leafMat);
  leafMesh.frustumCulled = false;
  scene.add(leafMesh);

  // 花与光点
  const blossomCount = blossoms.length;
  const bPos = new Float32Array(blossomCount * 3);
  const bDelay = new Float32Array(blossomCount);
  const bSize = new Float32Array(blossomCount);
  const bTint = new Float32Array(blossomCount);
  blossoms.forEach((b, i) => {
    bPos[i * 3] = b.pos.x;
    bPos[i * 3 + 1] = b.pos.y;
    bPos[i * 3 + 2] = b.pos.z;
    bDelay[i] = b.delay;
    bSize[i] = b.size;
    bTint[i] = b.tint;
  });
  const blossomGeo = new THREE.BufferGeometry();
  blossomGeo.setAttribute('position', new THREE.BufferAttribute(bPos, 3));
  blossomGeo.setAttribute('aDelay', new THREE.BufferAttribute(bDelay, 1));
  blossomGeo.setAttribute('aSize', new THREE.BufferAttribute(bSize, 1));
  blossomGeo.setAttribute('aTint', new THREE.BufferAttribute(bTint, 1));
  blossomGeo.computeBoundingSphere();

  const blossomMat = new THREE.ShaderMaterial({
    vertexShader: BLOSSOM_VERT,
    fragmentShader: BLOSSOM_FRAG,
    uniforms: {
      uBloom: { value: 0 },
      uTime: { value: 0 },
      uPointScale: { value: 260 },
      uBlossomA: { value: new THREE.Color('#ffe3b0') },
      uBlossomB: { value: new THREE.Color('#cdeaa0') },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const blossomPoints = new THREE.Points(blossomGeo, blossomMat);
  blossomPoints.frustumCulled = false;
  scene.add(blossomPoints);

  // 地面
  const groundMat = new THREE.ShaderMaterial({
    vertexShader: GROUND_VERT,
    fragmentShader: GROUND_FRAG,
    uniforms: {
      uBloom: { value: 0 },
      uFogDensity: { value: FOG_DENSITY },
      uFogColor: { value: FOG_COLOR },
      uGroundA: { value: new THREE.Color('#040a09') },
      uGroundB: { value: new THREE.Color('#141308') },
    },
    transparent: true,
    depthWrite: false,
  });
  const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 48), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  scene.add(ground);

  // 雾层
  const mistGroup = new THREE.Group();
  const mistDefs = [
    { x: -12, y: 3.2, z: -7, s: 34, o: 0.16 },
    { x: 9, y: 5.4, z: -11, s: 42, o: 0.12 },
    { x: -3, y: 1.4, z: 2, s: 30, o: 0.14 },
    { x: 15, y: 8, z: -16, s: 46, o: 0.09 },
    { x: -16, y: 7, z: -4, s: 38, o: 0.1 },
  ];
  mistDefs.forEach((m, i) => {
    const mat = new THREE.SpriteMaterial({
      map: glowTex,
      color: new THREE.Color(i % 2 ? '#13251f' : '#16241c'),
      transparent: true,
      opacity: m.o,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    const sp = new THREE.Sprite(mat);
    sp.position.set(m.x, m.y, m.z);
    sp.scale.set(m.s, m.s * 0.55, 1);
    sp.userData.baseX = m.x;
    sp.userData.speed = 0.06 + i * 0.012;
    sp.userData.phase = i * 1.7;
    mistGroup.add(sp);
  });
  scene.add(mistGroup);

  // 树后的月华：让枯萎的枝干有逆光轮廓；盛开时转为暖金色
  const haloMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: new THREE.Color('#7ea9bd'),
    transparent: true,
    opacity: 0.1,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.position.set(-1.6, TREE_HEIGHT * 0.6, -TREE_HEIGHT * 2.2);
  halo.scale.set(TREE_HEIGHT * 2.6, TREE_HEIGHT * 2.6, 1);
  scene.add(halo);

  const warmHaloMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: new THREE.Color('#e9bd80'),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const warmHalo = new THREE.Sprite(warmHaloMat);
  warmHalo.position.set(0, TREE_HEIGHT * 0.5, -TREE_HEIGHT * 2.6);
  warmHalo.scale.set(TREE_HEIGHT * 2.4, TREE_HEIGHT * 2.4, 1);
  scene.add(warmHalo);

  // 飘灰 / 金色光尘
  function makeParticles(count, color, size, spread, heightRange) {
    const pos = new Float32Array(count * 3);
    const vel = new Float32Array(count * 3);
    const seedArr = new Float32Array(count);
    for (let i = 0; i < count; i += 1) {
      pos[i * 3] = (rand() * 2 - 1) * spread;
      pos[i * 3 + 1] = rand() * heightRange;
      pos[i * 3 + 2] = (rand() * 2 - 1) * spread * 0.8;
      vel[i * 3] = (rand() * 2 - 1) * 0.14;
      vel[i * 3 + 1] = -(0.12 + rand() * 0.3);
      vel[i * 3 + 2] = (rand() * 2 - 1) * 0.1;
      seedArr[i] = rand() * TAU;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: new THREE.Color(color),
      size,
      map: glowTex,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    return { points, geo, mat, pos, vel, seedArr, heightRange, count };
  }

  const ash = makeParticles(260, '#8fa39a', 0.10, 11, 15);
  scene.add(ash.points);

  const motes = makeParticles(200, '#ffd9a0', 0.13, 8, 13);
  motes.vel.forEach((_, i) => {
    if (i % 3 === 1) motes.vel[i] = 0.16 + rand() * 0.22;
  });
  motes.mat.opacity = 0;
  scene.add(motes.points);

  /* ---------- 状态 ---------- */

  let width = 1;
  let height = 1;
  let aspect = 1.78;
  let frame = 0;
  let rafId = 0;
  let disposed = false;
  let lastTime = performance.now();
  let bloomValue = clamp01(opts.initialBloom);
  let bloomFrom = bloomValue;
  let bloomTo = bloomValue;
  let bloomStart = 0;
  let bloomDuration = 2600;
  let bloomResolve = null;
  let bloomAnimating = false;

  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };

  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function onPointerMove(event) {
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    pointer.tx = (event.clientX / w) * 2 - 1;
    pointer.ty = (event.clientY / h) * 2 - 1;
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    width = Math.max(1, Math.floor(rect.width || window.innerWidth));
    height = Math.max(1, Math.floor(rect.height || window.innerHeight));
    aspect = width / height;
    renderer.setSize(width, height, false);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    blossomMat.uniforms.uPointScale.value = height * 2.2;
  }

  function frameCamera(t) {
    const wide = aspect > 1.12;
    const tanH = Math.tan(FOV_RAD);
    // 树高 / 树宽在视口里的占比，以及树心在屏宽的位置
    const heightShare = wide ? 0.93 : 0.34;
    const widthShare = wide ? 0.64 : 0.96;
    const shareX = wide ? 0.335 : 0.5;

    const dV = TREE_HEIGHT / heightShare / (2 * tanH);
    const dW = (TREE_RADIUS * 1.7) / widthShare / (2 * tanH * aspect);
    let dist = Math.max(dV, dW);
    // 盛开时轻微推近
    dist -= bloomValue * TREE_HEIGHT * 0.045;

    const visibleW = 2 * dist * tanH * aspect;
    const lookX = (0.5 - shareX) * visibleW;
    // 竖屏时把树整体抬到卡片上方
    const lookY = TREE_HEIGHT * (wide ? 0.5 : -0.30);

    const drift = reduceMotion ? 0 : 1;
    const t2 = t * 0.00012;
    const camX = lookX + pointer.x * visibleW * 0.016 * drift + Math.sin(t2) * 0.22 * drift;
    const camY = lookY + TREE_HEIGHT * 0.05 - pointer.y * TREE_HEIGHT * 0.022 * drift
      + Math.sin(t2 * 1.7) * TREE_HEIGHT * 0.012 * drift;
    const camZ = dist;

    camera.position.set(camX, camY, camZ);
    camera.lookAt(lookX, lookY + bloomValue * TREE_HEIGHT * 0.012, 0);
  }

  function step(now) {
    if (disposed) return;
    rafId = requestAnimationFrame(step);
    const dt = Math.min(0.05, (now - lastTime) / 1000 || 0.016);
    lastTime = now;
    frame += 1;

    // 盛开进度
    if (bloomAnimating) {
      const k = clamp01((now - bloomStart) / bloomDuration);
      const eased = k * k * (3 - 2 * k);
      bloomValue = bloomFrom + (bloomTo - bloomFrom) * eased;
      if (k >= 1) {
        bloomAnimating = false;
        bloomValue = bloomTo;
        if (bloomResolve) {
          const done = bloomResolve;
          bloomResolve = null;
          done();
        }
      }
    }

    const time = now / 1000;
    const b = bloomValue;

    barkMat.uniforms.uTime.value = time;
    barkMat.uniforms.uBloom.value = b;
    crackMat.uniforms.uTime.value = time;
    crackMat.uniforms.uBloom.value = Math.max(0, (b - 0.08) / 0.92);
    leafMat.uniforms.uTime.value = time;
    leafMat.uniforms.uBloom.value = b;
    leafMat.uniforms.uWind.value = 0.7 + b * 0.9;
    blossomMat.uniforms.uTime.value = time;
    blossomMat.uniforms.uBloom.value = b;
    groundMat.uniforms.uBloom.value = b;

    haloMat.opacity = 0.10 * (1 - b * 0.5);
    warmHaloMat.opacity = smoothstep(0.1, 0.92, b) * 0.16;

    // 指针平滑
    pointer.x += (pointer.tx - pointer.x) * Math.min(1, dt * 3.5);
    pointer.y += (pointer.ty - pointer.y) * Math.min(1, dt * 3.5);
    frameCamera(now);

    // 雾层漂移
    mistGroup.children.forEach((sp) => {
      sp.position.x = sp.userData.baseX + Math.sin(time * sp.userData.speed + sp.userData.phase) * 2.4;
      sp.material.opacity = sp.userData.op * (0.85 + 0.25 * b);
    });

    // 飘灰
    const pos = ash.geo.attributes.position.array;
    for (let i = 0; i < ash.count; i += 1) {
      const i3 = i * 3;
      pos[i3] += (ash.vel[i3] + Math.sin(time * 0.6 + ash.seedArr[i]) * 0.12) * dt;
      pos[i3 + 1] += ash.vel[i3 + 1] * dt;
      pos[i3 + 2] += ash.vel[i3 + 2] * dt;
      if (pos[i3 + 1] < -0.5) {
        pos[i3 + 1] = ash.heightRange;
        pos[i3] = (rand() * 2 - 1) * 11;
        pos[i3 + 2] = (rand() * 2 - 1) * 9;
      }
    }
    ash.geo.attributes.position.needsUpdate = true;
    ash.mat.opacity = 0.5 * (1 - b * 0.65);

    // 金色光尘（盛开后升起）
    const mpos = motes.geo.attributes.position.array;
    for (let i = 0; i < motes.count; i += 1) {
      const i3 = i * 3;
      mpos[i3] += (Math.sin(time * 0.5 + motes.seedArr[i]) * 0.16) * dt;
      mpos[i3 + 1] += motes.vel[i3 + 1] * dt * (0.6 + b);
      mpos[i3 + 2] += (Math.cos(time * 0.42 + motes.seedArr[i]) * 0.14) * dt;
      if (mpos[i3 + 1] > 14) {
        mpos[i3 + 1] = -0.5;
        mpos[i3] = (rand() * 2 - 1) * 8;
        mpos[i3 + 2] = (rand() * 2 - 1) * 7;
      }
      if (mpos[i3 + 1] < -1) mpos[i3 + 1] = 13;
    }
    motes.geo.attributes.position.needsUpdate = true;
    motes.mat.opacity = smoothstep(0.15, 0.85, b) * 0.75;

    renderer.render(scene, camera);
  }

  function start() {
    if (disposed) return;
    lastTime = performance.now();
    if (!rafId) rafId = requestAnimationFrame(step);
  }

  function stop() {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
  }

  function bloom(duration = 2600) {
    if (disposed) return Promise.resolve();
    bloomFrom = bloomValue;
    bloomTo = 1;
    bloomDuration = Math.max(400, duration);
    bloomStart = performance.now();
    bloomAnimating = true;
    return new Promise((resolve) => {
      bloomResolve = resolve;
    });
  }

  function setBloom(value) {
    const v = clamp01(value);
    bloomAnimating = false;
    bloomFrom = v;
    bloomTo = v;
    bloomValue = v;
  }

  function onVisibility() {
    if (document.hidden) stop();
    else start();
  }

  resize();
  frameCamera(performance.now());
  window.addEventListener('resize', resize);
  canvas.addEventListener('pointermove', onPointerMove);
  document.addEventListener('visibilitychange', onVisibility);
  renderer.render(scene, camera);
  start();

  return {
    ok: true,
    canvas,
    resize,
    bloom,
    setBloom,
    isBlooming: () => bloomAnimating,
    getBloom: () => bloomValue,
    stats: {
      chains: chains.length,
      leaves: leaves.length,
      blossoms: blossoms.length,
      height: Number(TREE_HEIGHT.toFixed(2)),
      radius: Number(TREE_RADIUS.toFixed(2)),
      timings: tMark,
    },
    start,
    stop,
    dispose() {
      if (disposed) return;
      disposed = true;
      stop();
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('visibilitychange', onVisibility);
      scene.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => {
            if (m.map) m.map.dispose();
            m.dispose();
          });
        }
      });
      leafTex.dispose();
      glowTex.dispose();
      barkGeo.dispose();
      leafGeo.dispose();
      blossomGeo.dispose();
      renderer.dispose();
      if (renderer.forceContextLoss) renderer.forceContextLoss();
    },
  };
}
