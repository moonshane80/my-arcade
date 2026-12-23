import * as THREE from 'three';

export const ROAD_HALF = 9;      // 도로 반폭 (m) → 도로 폭 18m
export const SIDEWALK = 6;       // 인도 폭

// 도시 서킷 모양 (x, z). 닫힌 곡선으로 이어진다.
const CONTROL = [
  [0, 200], [0, 0], [0, -200], [40, -300], [140, -330], [260, -300],
  [300, -220], [260, -140], [200, -100], [220, -20], [300, 40], [320, 140],
  [260, 220], [160, 240], [100, 300], [50, 320], [10, 290],
];

export function wrapAngle(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

export class Track {
  constructor(scene) {
    const pts = CONTROL.map(([x, z]) => new THREE.Vector3(x, 0, z));
    this.curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
    this.length = this.curve.getLength();
    this.N = Math.round(this.length); // 약 1m 간격 샘플
    this.ds = this.length / this.N;

    this.points = [];
    this.tangents = [];
    this.rights = [];
    for (let i = 0; i < this.N; i++) {
      const u = i / this.N;
      const p = this.curve.getPointAt(u);
      const t = this.curve.getTangentAt(u);
      t.y = 0;
      t.normalize();
      this.points.push(p);
      this.tangents.push(t);
      this.rights.push(new THREE.Vector3(-t.z, 0, t.x));
    }

    // 각 지점의 곡률 반경 (AI 속도 계획에 사용)
    this.radius = new Float32Array(this.N);
    const k = 5;
    for (let i = 0; i < this.N; i++) {
      const a = this.tangents[this.wrapIndex(i - k)];
      const b = this.tangents[this.wrapIndex(i + k)];
      const ang = Math.acos(THREE.MathUtils.clamp(a.dot(b), -1, 1));
      this.radius[i] = ang < 1e-4 ? 1e4 : (2 * k * this.ds) / ang;
    }

    this.group = new THREE.Group();
    scene.add(this.group);
    this.buildRoad();
    this.buildBarriers();
    this.buildStartLine();
  }

  wrapIndex(i) {
    const N = this.N;
    return ((i % N) + N) % N;
  }

  indexAt(s) {
    return this.wrapIndex(Math.round(s / this.ds));
  }

  pointAt(s, lateral = 0, out = new THREE.Vector3()) {
    const i = this.indexAt(s);
    return out.copy(this.points[i]).addScaledVector(this.rights[i], lateral);
  }

  headingAt(s) {
    const t = this.tangents[this.indexAt(s)];
    return Math.atan2(-t.x, -t.z);
  }

  // 위치를 트랙 위 좌표(진행 거리 s, 좌우 오프셋 lateral)로 변환
  project(pos, hint = -1) {
    let best = -1;
    let bestD = Infinity;
    const scan = (i) => {
      const p = this.points[i];
      const dx = pos.x - p.x;
      const dz = pos.z - p.z;
      const d = dx * dx + dz * dz;
      if (d < bestD) { bestD = d; best = i; }
    };
    if (hint >= 0) for (let k = -60; k <= 60; k++) scan(this.wrapIndex(hint + k));
    if (hint < 0 || bestD > 40 * 40) for (let i = 0; i < this.N; i++) scan(i);

    const p = this.points[best];
    const r = this.rights[best];
    const t = this.tangents[best];
    const dx = pos.x - p.x;
    const dz = pos.z - p.z;
    const L = this.length;
    let s = best * this.ds + dx * t.x + dz * t.z;
    s = ((s % L) + L) % L;
    return { index: best, s, lateral: dx * r.x + dz * r.z };
  }

  // 가드레일 충돌: 도로 밖으로 못 나가게 밀어내고 감속. 충돌 세기를 반환.
  constrain(bike, lateral, index, dt) {
    const limit = ROAD_HALF - 0.7;
    if (Math.abs(lateral) <= limit) {
      bike.wallContact = false;
      return 0;
    }
    const r = this.rights[index];
    const t = this.tangents[index];
    bike.root.position.addScaledVector(r, -(lateral - Math.sign(lateral) * limit));

    const f = bike.forward;
    const dir = f.x * t.x + f.z * t.z >= 0 ? 1 : -1;
    const target = Math.atan2(-t.x * dir, -t.z * dir);
    const diff = wrapAngle(target - bike.heading);
    let impact = 0;
    if (!bike.wallContact) {
      impact = Math.abs(Math.sin(diff));
      bike.speed *= 1 - 0.5 * impact; // 정면으로 박을수록 크게 감속
    }
    bike.heading += diff * Math.min(1, 6 * dt); // 벽을 따라 미끄러지듯 정렬
    bike.root.rotation.y = bike.heading;
    bike.speed *= Math.pow(0.7, dt);
    bike.wallContact = true;
    return impact + 0.001;
  }

  // 트랙을 따라 띠 모양 메시를 만든다 (도로, 인도, 벽 공용)
  ribbon(offA, offB, yA, yB, vScale = 1) {
    const N = this.N;
    const pos = new Float32Array((N + 1) * 2 * 3);
    const uv = new Float32Array((N + 1) * 2 * 2);
    const idx = [];
    for (let i = 0; i <= N; i++) {
      const j = i % N;
      const p = this.points[j];
      const r = this.rights[j];
      pos.set([p.x + r.x * offA, yA, p.z + r.z * offA, p.x + r.x * offB, yB, p.z + r.z * offB], i * 6);
      const v = (i * this.ds) / vScale;
      uv.set([0, v, 1, v], i * 4);
      if (i < N) {
        const a0 = i * 2, b0 = a0 + 1, a1 = a0 + 2, b1 = a0 + 3;
        idx.push(a0, b0, a1, b0, b1, a1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  buildRoad() {
    const road = new THREE.Mesh(
      this.ribbon(-ROAD_HALF, ROAD_HALF, 0.02, 0.02, 24),
      new THREE.MeshStandardMaterial({ map: roadTexture(), roughness: 0.5, metalness: 0.2 })
    );
    this.group.add(road);

    const walkMat = new THREE.MeshStandardMaterial({ color: 0x1d1e26, roughness: 0.9 });
    const o1 = ROAD_HALF + 0.3, o2 = ROAD_HALF + SIDEWALK;
    this.group.add(new THREE.Mesh(this.ribbon(o1, o2, 0.12, 0.12), walkMat));
    this.group.add(new THREE.Mesh(this.ribbon(-o2, -o1, 0.12, 0.12), walkMat));
  }

  buildBarriers() {
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x2a2d38, metalness: 0.7, roughness: 0.4, side: THREE.DoubleSide });
    const o = ROAD_HALF + 0.2;
    for (const [side, color] of [[-1, 0x00e5ff], [1, 0xff2bd6]]) {
      this.group.add(new THREE.Mesh(this.ribbon(side * o, side * o, 0, 0.9), wallMat));
      const neon = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.3), side: THREE.DoubleSide });
      this.group.add(new THREE.Mesh(this.ribbon(side * o, side * o, 0.88, 1.04), neon));
    }
  }

  buildStartLine() {
    const p = this.points[0];
    const heading = this.headingAt(0);

    const checker = new THREE.Mesh(
      new THREE.PlaneGeometry(ROAD_HALF * 2, 3).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ map: checkerTexture(), roughness: 0.6 })
    );
    checker.position.set(p.x, 0.04, p.z);
    checker.rotation.y = heading;
    this.group.add(checker);

    const gantry = new THREE.Group();
    gantry.position.set(p.x, 0, p.z);
    gantry.rotation.y = heading;
    const metal = new THREE.MeshStandardMaterial({ color: 0x22252f, metalness: 0.8, roughness: 0.35 });
    const span = ROAD_HALF + 1.2;
    for (const x of [-span, span]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.8, 9, 0.8), metal);
      pillar.position.set(x, 4.5, 0);
      gantry.add(pillar);
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(0.12, 8.5, 0.12),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(0x00e5ff).multiplyScalar(2.5) })
      );
      strip.position.set(x, 4.5, 0.42);
      gantry.add(strip);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(span * 2 + 0.8, 1.8, 0.6), metal);
    beam.position.y = 8.7;
    gantry.add(beam);

    const signMat = new THREE.MeshBasicMaterial({ map: signTexture('START ◆ FINISH'), color: new THREE.Color(1.6, 1.6, 1.6) });
    for (const [z, ry] of [[0.31, 0], [-0.31, Math.PI]]) {
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(span * 2 - 1, 1.5), signMat);
      sign.position.set(0, 8.7, z);
      sign.rotation.y = ry;
      gantry.add(sign);
    }
    this.group.add(gantry);
  }
}

function roadTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#34353d';
  g.fillRect(0, 0, 256, 512);
  // 아스팔트 질감
  for (let i = 0; i < 6000; i++) {
    const v = 40 + Math.random() * 30;
    g.fillStyle = `rgb(${v},${v},${v + 6})`;
    g.fillRect(Math.random() * 256, Math.random() * 512, 1.5, 1.5);
  }
  // 타이어 자국
  g.fillStyle = 'rgba(10,10,14,0.35)';
  for (const x of [60, 100, 156, 196]) g.fillRect(x, 0, 14, 512);
  // 가장자리 실선
  g.fillStyle = '#e8e8e8';
  g.fillRect(8, 0, 5, 512);
  g.fillRect(243, 0, 5, 512);
  // 차선 점선
  g.fillStyle = '#d8d8d8';
  for (const x of [85, 168]) g.fillRect(x, 0, 4, 220);
  const t = new THREE.CanvasTexture(c);
  t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function checkerTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 64;
  const g = c.getContext('2d');
  const n = 24, h = 3;
  const cw = 512 / n, ch = 64 / h;
  for (let x = 0; x < n; x++) for (let y = 0; y < h; y++) {
    g.fillStyle = (x + y) % 2 ? '#111' : '#eee';
    g.fillRect(x * cw, y * ch, cw, ch);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function signTexture(text, color = '#ffffff', bg = '#0a0c18') {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, 1024, 96);
  g.font = 'bold 64px "Segoe UI", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.shadowColor = '#00e5ff';
  g.shadowBlur = 18;
  g.fillStyle = color;
  g.fillText(text, 512, 50);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
