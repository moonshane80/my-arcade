import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ROAD_HALF, SIDEWALK } from './track.js';

const CELL_W = 2.6;  // 창문 한 칸 너비 (m)
const CELL_H = 3.2;  // 한 층 높이 (m)
const CELLS = 8;     // 텍스처 한 장에 8x8 칸
const NEON = [0xff2bd6, 0x00e5ff, 0x9d4dff, 0xffd23f, 0x39ff88, 0xff4d4d];

// 밤의 도시: 불 켜진 빌딩, 네온, 가로등, 먼 스카이라인, 별
export function buildCity(scene, track, seed = 11) {
  const rand = mulberry32(seed);
  const group = new THREE.Group();
  scene.add(group);

  const windowTex = [
    windowTexture(rand, ['#ffcf7a', '#ffe2a8', '#ffb85c']),           // 따뜻한 조명
    windowTexture(rand, ['#a8dcff', '#7fb8ff', '#d8f0ff']),           // 차가운 조명
    windowTexture(rand, ['#ffcf7a', '#a8dcff', '#ff7ad9', '#ffffff']), // 섞인 조명
  ];
  const buildingMats = windowTex.map((t) => new THREE.MeshStandardMaterial({
    map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.75, roughness: 0.75, metalness: 0.25,
  }));

  // 트랙과의 거리 계산용 샘플
  const samples = track.points.filter((_, i) => i % 3 === 0);
  const distToTrack = (x, z) => {
    let best = Infinity;
    for (const p of samples) {
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  };

  // --- 빌딩 ---
  const geos = [[], [], []];
  const neonGeos = NEON.map(() => []);
  const beacons = [];
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of track.points) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
  }
  const STEP = 24;
  for (let gx = minX - 230; gx <= maxX + 230; gx += STEP) {
    for (let gz = minZ - 230; gz <= maxZ + 230; gz += STEP) {
      const x = gx + (rand() - 0.5) * 6;
      const z = gz + (rand() - 0.5) * 6;
      const w = 10 + rand() * 11;
      const d = 10 + rand() * 11;
      const dist = distToTrack(x, z);
      const clearance = ROAD_HALF + SIDEWALK + 2 + Math.hypot(w, d) / 2;
      if (dist < clearance || dist > 230) continue;
      const near = dist < clearance + 40;
      let h = near ? 12 + rand() * 30 : 30 + rand() * 80;
      if (!near && rand() < 0.08) h += 60 + rand() * 60; // 가끔 초고층
      const variant = (rand() * 3) | 0;
      geos[variant].push(buildingGeometry(w, h, d, x, z, rand));

      // 도로 근처 빌딩엔 네온 장식
      if (near && rand() < 0.5) {
        const ci = (rand() * NEON.length) | 0;
        if (rand() < 0.5) {
          // 옥상 테두리 네온
          const band = new THREE.BoxGeometry(w + 0.3, 0.5, d + 0.3);
          band.translate(x, h - 0.8, z);
          neonGeos[ci].push(band);
        } else {
          // 세로 간판
          const sh = Math.min(h * 0.45, 20);
          const sign = new THREE.BoxGeometry(0.6, sh, 3.2);
          const sx = rand() < 0.5 ? -1 : 1;
          sign.translate(x + sx * (w / 2 + 0.4), h * 0.55, z + (rand() - 0.5) * (d - 4));
          neonGeos[ci].push(sign);
        }
      }
      if (h > 80) beacons.push(new THREE.Vector3(x, h + 0.6, z));
    }
  }
  geos.forEach((list, i) => {
    if (list.length) group.add(new THREE.Mesh(mergeGeometries(list), buildingMats[i]));
  });
  neonGeos.forEach((list, i) => {
    if (!list.length) return;
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(NEON[i]).multiplyScalar(2.4) });
    group.add(new THREE.Mesh(mergeGeometries(list), mat));
  });

  // --- 고층 빌딩 꼭대기의 빨간 항공 경고등 (깜빡임) ---
  const beaconMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.1, 0.1) });
  const beaconMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.6, 8, 6), beaconMat, Math.max(beacons.length, 1));
  beacons.forEach((b, i) => beaconMesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(b.x, b.y, b.z)));
  beaconMesh.count = beacons.length;
  group.add(beaconMesh);

  // --- 가로등 + 바닥 빛 웅덩이 ---
  buildStreetLights(group, track);

  // --- 먼 스카이라인 (안개 영향 없이 실루엣으로) ---
  const sky = [];
  const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
  for (let k = 0; k < 320; k++) {
    const a = rand() * Math.PI * 2;
    const r = 700 + rand() * 450;
    const w = 30 + rand() * 50, d = 30 + rand() * 50;
    const h = 60 + rand() * 200;
    sky.push(buildingGeometry(w, h, d, cx + Math.cos(a) * r, cz + Math.sin(a) * r, rand, 0.5));
  }
  const skyMat = new THREE.MeshBasicMaterial({ map: windowTex[2], color: 0x8890b0, fog: false });
  group.add(new THREE.Mesh(mergeGeometries(sky), skyMat));

  // --- 별 ---
  const starPos = [];
  for (let k = 0; k < 1500; k++) {
    const v = new THREE.Vector3().randomDirection();
    v.y = Math.abs(v.y) * 0.9 + 0.1;
    v.normalize().multiplyScalar(1800);
    starPos.push(v.x + cx, v.y, v.z + cz);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  group.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xcfd8ff, size: 1.6, sizeAttenuation: false, fog: false })));

  return {
    update(time) {
      const on = Math.sin(time * 3) > 0.2;
      beaconMat.color.setRGB(on ? 3 : 0.25, 0.05, 0.05);
    },
  };
}

// UV를 빌딩 크기에 맞춰 창문 크기가 일정하게 보이도록 한 박스
function buildingGeometry(w, h, d, x, z, rand, floorScale = 1) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const ou = ((rand() * CELLS) | 0) / CELLS;
  const ov = ((rand() * CELLS) | 0) / CELLS;
  for (let f = 0; f < 6; f++) {
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      if (f === 2 || f === 3) { uv.setXY(i, 0.004, 0.004); continue; } // 지붕/바닥: 창문 없음
      const faceW = f < 2 ? d : w;
      uv.setXY(i, uv.getX(i) * (faceW / (CELL_W * CELLS)) * floorScale + ou,
        uv.getY(i) * (h / (CELL_H * CELLS)) * floorScale + ov);
    }
  }
  g.translate(x, h / 2, z);
  return g;
}

function windowTexture(rand, litColors) {
  const size = 512, cell = size / CELLS;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = '#05060a';
  g.fillRect(0, 0, size, size);
  for (let y = 0; y < CELLS; y++) {
    const floorLit = rand() < 0.75; // 층 전체가 꺼진 경우도 있게
    for (let x = 0; x < CELLS; x++) {
      const lit = floorLit && rand() < 0.42;
      if (lit) {
        g.fillStyle = litColors[(rand() * litColors.length) | 0];
        g.globalAlpha = 0.55 + rand() * 0.45;
      } else {
        g.fillStyle = '#0e1220';
        g.globalAlpha = 1;
      }
      g.fillRect(x * cell + 12, y * cell + 14, cell - 24, cell - 26);
    }
  }
  g.globalAlpha = 1;
  // 0,0 근처는 지붕용 어두운 칸으로 비워 둔다
  g.fillStyle = '#05060a';
  g.fillRect(0, 0, 8, 8);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function buildStreetLights(group, track) {
  const SPACING = 30;
  const list = [];
  const n = Math.floor(track.length / SPACING);
  for (let k = 0; k < n; k++) {
    const i = track.indexAt(k * SPACING);
    const side = k % 2 ? 1 : -1;
    const r = track.rights[i];
    const p = track.points[i];
    const off = side * (ROAD_HALF + 1.6);
    list.push({
      pos: new THREE.Vector3(p.x + r.x * off, 0.12, p.z + r.z * off),
      toRoad: new THREE.Vector3(-r.x * side, 0, -r.z * side),
    });
  }

  // 기둥 + 팔 (로컬 +X 방향이 도로 쪽)
  const pole = new THREE.CylinderGeometry(0.1, 0.14, 7.5, 8).translate(0, 3.75, 0);
  const arm = new THREE.BoxGeometry(2.8, 0.12, 0.12).translate(1.4, 7.4, 0);
  const housing = new THREE.BoxGeometry(0.9, 0.18, 0.4).translate(2.5, 7.3, 0);
  const frameGeo = mergeGeometries([pole, arm, housing]);
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x30333d, metalness: 0.8, roughness: 0.4 });
  const lampGeo = new THREE.BoxGeometry(0.8, 0.06, 0.32).translate(2.5, 7.19, 0);
  const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.4, 1.4) });

  const frames = new THREE.InstancedMesh(frameGeo, frameMat, list.length);
  const lamps = new THREE.InstancedMesh(lampGeo, lampMat, list.length);
  const pools = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(16, 16).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: poolTexture(), color: 0xffb070, transparent: true, opacity: 0.8,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }),
    list.length
  );

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  const up = new THREE.Vector3(0, 1, 0);
  list.forEach((l, i) => {
    q.setFromAxisAngle(up, Math.atan2(-l.toRoad.z, l.toRoad.x));
    m.compose(l.pos, q, one);
    frames.setMatrixAt(i, m);
    lamps.setMatrixAt(i, m);
    const poolPos = l.pos.clone().addScaledVector(l.toRoad, 3.5).setY(0.06);
    m.compose(poolPos, q, one);
    pools.setMatrixAt(i, m);
  });
  group.add(frames, lamps, pools);
}

function poolTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,0.9)');
  grd.addColorStop(0.4, 'rgba(255,255,255,0.35)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

export function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
