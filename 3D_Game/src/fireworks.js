import * as THREE from 'three';

const MAX = 9000;
const ROCKET_G = 20;
const PALETTE = [0xff3b6b, 0xffd23f, 0x3bf0ff, 0x9d4dff, 0x4dff88, 0xff8a1e, 0xffffff, 0xff5ef2];

// 파티클 불꽃놀이: 발사 → 상승 → 폭발 → 중력으로 떨어지며 사라짐
export class Fireworks {
  constructor(scene) {
    this.pos = new Float32Array(MAX * 3);
    this.col = new Float32Array(MAX * 3);
    this.vel = new Float32Array(MAX * 3);
    this.base = new Float32Array(MAX * 3);
    this.life = new Float32Array(MAX);
    this.maxLife = new Float32Array(MAX);
    this.drag = new Float32Array(MAX);
    this.grav = new Float32Array(MAX);
    this.twinkle = new Uint8Array(MAX);
    this.count = 0;

    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.posAttr);
    geo.setAttribute('color', this.colAttr);
    geo.setDrawRange(0, 0);
    const mat = new THREE.PointsMaterial({
      size: 4.5, map: dotTexture(), vertexColors: true, transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);

    this.rockets = [];
    this.queue = [];
    this.timer = 3;
    this.auto = true;

    // 폭발 순간 주변을 잠깐 비추는 조명
    this.flash = new THREE.PointLight(0xffffff, 0, 450, 0);
    scene.add(this.flash);
  }

  spawn(x, y, z, vx, vy, vz, c, life, drag, grav, twinkle = 0) {
    if (this.count >= MAX) return;
    const i = this.count++;
    const o = i * 3;
    this.pos[o] = x; this.pos[o + 1] = y; this.pos[o + 2] = z;
    this.vel[o] = vx; this.vel[o + 1] = vy; this.vel[o + 2] = vz;
    this.base[o] = c.r; this.base[o + 1] = c.g; this.base[o + 2] = c.b;
    this.life[i] = this.maxLife[i] = life;
    this.drag[i] = drag;
    this.grav[i] = grav;
    this.twinkle[i] = twinkle;
  }

  kill(i) {
    const last = --this.count;
    if (i === last) return;
    const o = i * 3, l = last * 3;
    for (const a of [this.pos, this.vel, this.base]) { a[o] = a[l]; a[o + 1] = a[l + 1]; a[o + 2] = a[l + 2]; }
    for (const a of [this.life, this.maxLife, this.drag, this.grav, this.twinkle]) a[i] = a[last];
  }

  // 지면 (x, z)에서 height 높이까지 쏘아 올린다
  launch(x, z, height, delay = 0) {
    this.queue.push({ x, z, height, t: delay });
  }

  fire({ x, z, height }) {
    const vy = Math.sqrt(2 * ROCKET_G * height);
    this.rockets.push({
      p: new THREE.Vector3(x, 0, z),
      v: new THREE.Vector3((Math.random() - 0.5) * 6, vy, (Math.random() - 0.5) * 6),
    });
  }

  explode(p) {
    const color = new THREE.Color(PALETTE[(Math.random() * PALETTE.length) | 0]).multiplyScalar(2.2);
    const color2 = new THREE.Color(PALETTE[(Math.random() * PALETTE.length) | 0]).multiplyScalar(2.2);
    const type = Math.random();
    const dir = new THREE.Vector3();

    if (type < 0.4) {
      // 구형
      for (let k = 0; k < 220; k++) {
        dir.randomDirection().multiplyScalar(34 + Math.random() * 10);
        this.spawn(p.x, p.y, p.z, dir.x, dir.y, dir.z, color, 1.6 + Math.random() * 0.8, 1.1, -6, 1);
      }
    } else if (type < 0.6) {
      // 이중 구형 (두 가지 색)
      for (let k = 0; k < 160; k++) {
        dir.randomDirection().multiplyScalar(40);
        this.spawn(p.x, p.y, p.z, dir.x, dir.y, dir.z, color, 1.8, 1.0, -6);
        dir.randomDirection().multiplyScalar(20);
        this.spawn(p.x, p.y, p.z, dir.x, dir.y, dir.z, color2, 1.5, 1.0, -6, 1);
      }
    } else if (type < 0.8) {
      // 고리
      const axis = new THREE.Vector3().randomDirection();
      const u = new THREE.Vector3().crossVectors(axis, new THREE.Vector3(0, 1, 0.3)).normalize();
      const v = new THREE.Vector3().crossVectors(axis, u);
      for (let k = 0; k < 140; k++) {
        const a = (k / 140) * Math.PI * 2;
        dir.copy(u).multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a)).multiplyScalar(40);
        this.spawn(p.x, p.y, p.z, dir.x, dir.y, dir.z, color, 1.8, 1.0, -5);
      }
      for (let k = 0; k < 50; k++) {
        dir.randomDirection().multiplyScalar(8);
        this.spawn(p.x, p.y, p.z, dir.x, dir.y, dir.z, color2, 1.4, 1.0, -5, 1);
      }
    } else {
      // 버드나무 (금빛, 길게 늘어짐)
      const gold = new THREE.Color(2.4, 1.6, 0.6);
      for (let k = 0; k < 200; k++) {
        dir.randomDirection().multiplyScalar(26 + Math.random() * 8);
        this.spawn(p.x, p.y, p.z, dir.x, dir.y, dir.z, gold, 2.8 + Math.random() * 1.2, 1.6, -4, 1);
      }
    }

    this.flash.position.copy(p);
    this.flash.color.copy(color).multiplyScalar(1 / 2.2);
    this.flash.intensity = 0.6;
  }

  // 결승 축하용 연속 발사
  burstAround(center, n = 10) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2, d = 60 + Math.random() * 120;
      this.launch(center.x + Math.cos(a) * d, center.z + Math.sin(a) * d, 70 + Math.random() * 60, k * 0.25);
    }
  }

  // pickSpot(): 발사 지점 { x, z, height }을 돌려주는 함수 (main.js에서 트랙 앞쪽을 골라 준다)
  update(dt, pickSpot) {
    // 간간이 자동 발사
    if (this.auto && pickSpot) {
      this.timer -= dt;
      if (this.timer <= 0) {
        const n = 1 + (Math.random() < 0.45 ? 1 : 0) + (Math.random() < 0.2 ? 1 : 0);
        for (let k = 0; k < n; k++) {
          const s = pickSpot();
          this.launch(s.x, s.z, s.height, k * (0.3 + Math.random() * 0.4));
        }
        this.timer = 2.5 + Math.random() * 5;
      }
    }

    for (let i = this.queue.length - 1; i >= 0; i--) {
      const q = this.queue[i];
      q.t -= dt;
      if (q.t <= 0) { this.fire(q); this.queue.splice(i, 1); }
    }

    // 로켓 상승 + 꼬리 불티
    const spark = new THREE.Color(2.0, 1.3, 0.5);
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.v.y -= ROCKET_G * dt;
      r.p.addScaledVector(r.v, dt);
      for (let k = 0; k < 2; k++) {
        this.spawn(r.p.x, r.p.y, r.p.z, (Math.random() - 0.5) * 2, -2 - Math.random() * 3, (Math.random() - 0.5) * 2, spark, 0.4 + Math.random() * 0.3, 2, -3);
      }
      if (r.v.y <= 4) {
        this.explode(r.p);
        this.rockets.splice(i, 1);
      }
    }

    // 파티클
    for (let i = 0; i < this.count; i++) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.kill(i); i--; continue; }
      const o = i * 3;
      const dragK = Math.exp(-this.drag[i] * dt);
      this.vel[o] *= dragK; this.vel[o + 1] *= dragK; this.vel[o + 2] *= dragK;
      this.vel[o + 1] += this.grav[i] * dt;
      this.pos[o] += this.vel[o] * dt;
      this.pos[o + 1] += this.vel[o + 1] * dt;
      this.pos[o + 2] += this.vel[o + 2] * dt;
      const k = this.life[i] / this.maxLife[i];
      let fade = k * k;
      if (this.twinkle[i] && k < 0.4 && Math.random() < 0.5) fade *= 0.2;
      this.col[o] = this.base[o] * fade;
      this.col[o + 1] = this.base[o + 1] * fade;
      this.col[o + 2] = this.base[o + 2] * fade;
    }
    this.points.geometry.setDrawRange(0, this.count);
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;

    this.flash.intensity *= Math.exp(-5 * dt);
  }
}

function dotTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,0.8)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
