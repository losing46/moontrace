import * as THREE from './vendor/three.module.js';

function hashHue(id) {
  let h = 0;
  const s = String(id || '');
  for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) % 360;
  return h;
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function cardTexture(item, index, cache) {
  const key = item.id + ':' + index;
  if (cache.has(key)) return cache.get(key);
  const W = 1024;
  const H = 720;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const hue = hashHue(item.id);

  const bezel = g.createLinearGradient(0, 0, W, H);
  bezel.addColorStop(0, '#e6edef');
  bezel.addColorStop(0.3, '#8e9a9f');
  bezel.addColorStop(0.55, '#cfd8dc');
  bezel.addColorStop(1, '#5b656a');
  g.fillStyle = bezel;
  roundRect(g, 0, 0, W, H, 34);
  g.fill();

  g.fillStyle = '#06090b';
  roundRect(g, 24, 24, W - 48, H - 48, 20);
  g.fill();

  g.save();
  roundRect(g, 24, 24, W - 48, H - 48, 20);
  g.clip();

  const glow = g.createRadialGradient(W * 0.34, H * 0.3, 20, W * 0.34, H * 0.3, W * 0.75);
  glow.addColorStop(0, 'hsla(' + hue + ', 72%, 60%, 0.6)');
  glow.addColorStop(0.45, 'hsla(' + ((hue + 30) % 360) + ', 55%, 30%, 0.35)');
  glow.addColorStop(1, 'rgba(3,6,8,0)');
  g.fillStyle = glow;
  g.fillRect(24, 24, W - 48, H - 48);

  g.strokeStyle = 'rgba(255,255,255,0.09)';
  g.lineWidth = 1.4;
  for (let r = 80; r < 560; r += 42) {
    g.beginPath();
    g.arc(W * 0.36, H * 0.58, r, 0, Math.PI * 2);
    g.stroke();
  }

  g.fillStyle = 'rgba(255,255,255,0.12)';
  g.font = '280px Consolas, monospace';
  g.fillText(String(index + 1).padStart(2, '0'), W - 280, H - 96);

  const bottom = g.createLinearGradient(0, H * 0.62, 0, H);
  bottom.addColorStop(0, 'rgba(0,0,0,0)');
  bottom.addColorStop(1, 'rgba(0,0,0,0.6)');
  g.fillStyle = bottom;
  g.fillRect(24, H * 0.62, W - 48, H * 0.38 - 24);
  g.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  cache.set(key, tex);
  return tex;
}

function buildColumn() {
  const group = new THREE.Group();
  const material = new THREE.MeshPhongMaterial({
    color: 0x39434a,
    specular: 0xdfe9ee,
    shininess: 110,
    emissive: 0x0a1114,
  });
  const material2 = new THREE.MeshPhongMaterial({
    color: 0x6f7d85,
    specular: 0xffffff,
    shininess: 140,
  });

  const height = 13;
  const strands = 7;
  for (let s = 0; s < strands; s += 1) {
    const pts = [];
    const phase = (s / strands) * Math.PI * 2;
    for (let i = 0; i <= 60; i += 1) {
      const t = i / 60;
      const a = phase + t * Math.PI * 3.2;
      const rad = 0.55 + Math.sin(t * Math.PI) * 0.55 + (s % 3) * 0.12;
      pts.push(new THREE.Vector3(Math.cos(a) * rad, (t - 0.5) * height, Math.sin(a) * rad));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 120, 0.075 + (s % 2) * 0.03, 8, false), s % 3 === 0 ? material2 : material);
    group.add(tube);
  }
  // 中央主柱
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, height + 1.2, 28, 1, true), material2);
  group.add(core);
  return group;
}

export function mount({ container, items, index = 0, onIndexChange, onOpen }) {
  const width = container.clientWidth || 900;
  const height = container.clientHeight || 620;

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.setClearColor(0x000000, 0);
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x04070a, 0.028);

  const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
  camera.position.set(-1.1, 0.4, 10.5);
  camera.lookAt(1.2, 0, -0.6);

  scene.add(new THREE.AmbientLight(0x93a7b0, 0.55));
  const key = new THREE.DirectionalLight(0xffffff, 1.5);
  key.position.set(-4, 6, 6);
  scene.add(key);
  const rim = new THREE.PointLight(0x8cc8e0, 1.6, 40);
  rim.position.set(5, 2, 2);
  scene.add(rim);
  const warm = new THREE.PointLight(0xc6a862, 0.9, 30);
  warm.position.set(-4, -3, 4);
  scene.add(warm);

  const column = buildColumn();
  column.position.set(2.1, 0, -1.2);
  scene.add(column);

  const texCache = new Map();
  const total = items.length;
  const cardW = 3.3;
  const cardH = cardW * (720 / 1024);
  const orbitRadius = 3.4;
  const orbit = new THREE.Group();
  orbit.position.copy(column.position);
  scene.add(orbit);

  const cards = items.map((item, i) => {
    const tex = cardTexture(item, i, texCache);
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(cardW, cardH),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide }),
    );
    mesh.userData = { index: i, item, angle: (i / total) * Math.PI * 2 };
    orbit.add(mesh);
    return mesh;
  });

  let rotation = 0;
  let targetRotation = 0;
  let active = index;
  let raf = 0;
  let idleAt = performance.now();

  function layout() {
    cards.forEach((mesh, i) => {
      const arc = 2.35;
      const a = ((i - (total - 1) / 2) * (arc / Math.max(total - 1, 1))) + rotation;
      mesh.position.set(
        Math.sin(a) * orbitRadius,
        Math.cos(a) * 0.15,
        Math.cos(a) * orbitRadius,
      );
      // 卡片正面朝向摄像机
      mesh.rotation.y = Math.atan2(camera.position.x - mesh.position.x, camera.position.z - mesh.position.z);
      const depth = (Math.cos(a) + 1) / 2;
      mesh.material.opacity = 0.25 + depth * 0.75;
      mesh.scale.setScalar(0.9 + depth * 0.22);
      mesh.renderOrder = Math.round(depth * 10);
    });
  }

  function nearest() {
    let best = 0;
    let bestD = Infinity;
    cards.forEach((mesh, i) => {
      const arc = 2.35;
      const a = ((i - (total - 1) / 2) * (arc / Math.max(total - 1, 1))) + rotation;
      const d = Math.abs(a);
      if (d < bestD) { bestD = d; best = i; }
    });
    return best;
  }

  function loop() {
    raf = requestAnimationFrame(loop);
    const now = performance.now();
    rotation += (targetRotation - rotation) * 0.06;
    if (now - idleAt > 6000) {
      idleAt = now;
      targetRotation += 0.55;
      active = nearest();
      if (typeof onIndexChange === 'function') onIndexChange(active);
    }
    column.position.y = Math.sin(now * 0.0006) * 0.35;
    column.rotation.y += 0.0015;
    layout();
    renderer.render(scene, camera);
  }
  layout();
  loop();

  const canvas = renderer.domElement;
  let down = false;
  let lastX = 0;
  let moved = 0;

  canvas.addEventListener('pointerdown', (e) => {
    down = true;
    lastX = e.clientX;
    moved = 0;
    idleAt = performance.now();
  });
  window.addEventListener('pointermove', (e) => {
    if (!down) return;
    const dx = e.clientX - lastX;
    lastX = e.clientX;
    moved += Math.abs(dx);
    targetRotation += dx * 0.006;
    idleAt = performance.now();
  });
  window.addEventListener('pointerup', () => {
    if (!down) return;
    down = false;
    idleAt = performance.now();
    if (moved < 8) {
      const i = nearest();
      if (typeof onOpen === 'function' && i === active) onOpen(items[i]);
      else {
        active = i;
        targetRotation = Math.round(targetRotation / 0.5) * 0.5;
        if (typeof onIndexChange === 'function') onIndexChange(active);
      }
    }
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    targetRotation += (e.deltaY > 0 ? 1 : -1) * 0.55;
    active = nearest();
    idleAt = performance.now();
    if (typeof onIndexChange === 'function') onIndexChange(active);
  }, { passive: false });

  const onResize = () => {
    const w = container.clientWidth || 900;
    const h = container.clientHeight || 620;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };
  window.addEventListener('resize', onResize);

  return {
    setIndex(i) {
      active = ((i % total) + total) % total;
      targetRotation = -(active - (total - 1) / 2) * (2.0 / Math.max(total - 1, 1));
      idleAt = performance.now();
    },
    debug() {
      return cards.map((m) => {
        const v = m.position.clone().project(camera);
        return { i: m.userData.index, ndcX: +v.x.toFixed(2), ndcY: +v.y.toFixed(2), ndcZ: +v.z.toFixed(2), op: +m.material.opacity.toFixed(2), sc: +m.scale.x.toFixed(2) };
      });
    },
    next() { targetRotation += 0.55; idleAt = performance.now(); },
    prev() { targetRotation -= (Math.PI * 2) / total; idleAt = performance.now(); },
    destroy() {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      renderer.dispose();
      texCache.forEach((t) => t.dispose());
      container.innerHTML = '';
    },
  };
}
