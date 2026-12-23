import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// 블룸 + 스피드 라인
export class Effects {
  constructor(renderer, scene, camera) {
    const w = window.innerWidth, h = window.innerHeight;
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.7, 0.5, 0.82);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    // 화면 가장자리로 뻗어 나가는 스피드 라인 (2D 캔버스 오버레이)
    this.lines = document.getElementById('speedlines');
    this.ctx = this.lines.getContext('2d');
    this.streaks = Array.from({ length: 70 }, () => this.newStreak(true));
    this.setSize(w, h);
  }

  newStreak(randomR = false) {
    return {
      angle: Math.random() * Math.PI * 2,
      r: randomR ? 0.4 + Math.random() * 0.8 : 0.4 + Math.random() * 0.2,
      len: 0.08 + Math.random() * 0.18,
      speed: 1.2 + Math.random() * 1.6,
      width: 1 + Math.random() * 2,
    };
  }

  setSize(w, h) {
    this.composer.setSize(w, h);
    this.lines.width = w;
    this.lines.height = h;
  }

  update(dt, speedRatio) {
    const ctx = this.ctx;
    const { width: w, height: h } = this.lines;
    ctx.clearRect(0, 0, w, h);
    const k = THREE.MathUtils.smoothstep(speedRatio, 0.55, 1);
    if (k <= 0) return;
    const cx = w / 2, cy = h * 0.46;
    const R = Math.hypot(w, h) / 2;
    ctx.lineCap = 'round';
    for (const s of this.streaks) {
      s.r += s.speed * dt * (0.6 + speedRatio);
      if (s.r > 1.3) Object.assign(s, this.newStreak());
      const dx = Math.cos(s.angle), dy = Math.sin(s.angle);
      const a = s.r * R, b = (s.r + s.len) * R;
      ctx.strokeStyle = `rgba(220,240,255,${0.28 * k * Math.min(1, (s.r - 0.4) * 4)})`;
      ctx.lineWidth = s.width;
      ctx.beginPath();
      ctx.moveTo(cx + dx * a, cy + dy * a);
      ctx.lineTo(cx + dx * b, cy + dy * b);
      ctx.stroke();
    }
  }

  render() {
    this.composer.render();
  }
}

// 후미등 잔상 꼬리: 지나온 경로를 따라 일정 길이(LEN m)만큼 그린다
const TRAIL_LEN = 2.5;
const TRAIL_SEG = 20;
const HIST = 64;

export class Trail {
  constructor(scene, color = new THREE.Color(2.2, 0.05, 0.18)) {
    this.color = color;
    this.hist = [];
    const pos = new Float32Array(TRAIL_SEG * 2 * 3);
    const col = new Float32Array(TRAIL_SEG * 2 * 3);
    const idx = [];
    for (let i = 0; i < TRAIL_SEG - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setIndex(idx);
    this.mesh = new THREE.Mesh(this.geo, new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    }));
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.tmp = new THREE.Vector3();
  }

  update(p, right, intensity) {
    const H = this.hist;
    // 순간이동(리셋 등)하면 꼬리를 지운다
    if (H.length && H[0].distanceTo(p) > 6) H.length = 0;
    if (!H.length || H[0].distanceTo(p) > 0.02) {
      H.unshift(p.clone());
      if (H.length > HIST) H.pop();
    } else {
      H[0].copy(p);
    }

    const pos = this.geo.attributes.position.array;
    const col = this.geo.attributes.color.array;
    // 경로를 따라 거리 기준으로 다시 샘플링
    let seg = 0, segStart = 0;
    for (let k = 0; k < TRAIL_SEG; k++) {
      const target = (k / (TRAIL_SEG - 1)) * TRAIL_LEN;
      while (seg < H.length - 2 && segStart + H[seg].distanceTo(H[seg + 1]) < target) {
        segStart += H[seg].distanceTo(H[seg + 1]);
        seg++;
      }
      const a = H[seg], b = H[Math.min(seg + 1, H.length - 1)];
      const segLen = a.distanceTo(b);
      const t = segLen > 1e-5 ? Math.min((target - segStart) / segLen, 1) : 0;
      const q = this.tmp.copy(a).lerp(b, t);
      const reached = segStart + segLen >= target; // 경로가 짧으면 꼬리도 짧게
      const f = 1 - k / (TRAIL_SEG - 1);
      const w = 0.07 * (0.3 + 0.7 * f);
      const c = reached ? f * f * intensity : 0;
      for (let s = 0; s < 2; s++) {
        const sign = s ? 1 : -1;
        const o = (k * 2 + s) * 3;
        pos[o] = q.x + right.x * w * sign;
        pos[o + 1] = q.y;
        pos[o + 2] = q.z + right.z * w * sign;
        col[o] = this.color.r * c;
        col[o + 1] = this.color.g * c;
        col[o + 2] = this.color.b * c;
      }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
  }
}
