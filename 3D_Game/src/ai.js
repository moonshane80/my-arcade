import * as THREE from 'three';
import { TUNING } from './bike.js';
import { ROAD_HALF, wrapAngle } from './track.js';

// 트랙 각 지점에서 안전하게 돌 수 있는 속도 (곡률 반경 기반)
const speedCache = new WeakMap();
function cornerSpeeds(track) {
  if (speedCache.has(track)) return speedCache.get(track);
  const arr = new Float32Array(track.N);
  for (let i = 0; i < track.N; i++) {
    const R = track.radius[i];
    let v = TUNING.maxSpeed * 1.1;
    while (v > 10) {
      const ratio = Math.min(v / TUNING.maxSpeed, 1);
      const rate = THREE.MathUtils.lerp(TUNING.turnRateLow, TUNING.turnRateHigh, ratio) * 0.8;
      if (v / R <= rate) break;
      v -= 1;
    }
    arr[i] = v;
  }
  speedCache.set(track, arr);
  return arr;
}

const LANE_MAX = ROAD_HALF - 2.2;
const BRAKE_PLAN = 30; // 감속 계획에 쓰는 여유 있는 제동력

// 트랙 곡선 위의 목표 지점을 따라가는 AI 운전자
export class AIDriver {
  constructor(track, racer, { skill = 0.95, lane = 0 } = {}) {
    this.track = track;
    this.racer = racer;
    this.skill = skill;
    this.lane = lane;
    this.laneTarget = lane;
    this.laneTimer = 3 + Math.random() * 4;
    this.stuck = 0;
    this.speeds = cornerSpeeds(track);
    this.input = { throttle: 0, brake: 0, steer: 0 };
    this.tmp = new THREE.Vector3();
  }

  update(dt, racers) {
    const { track, racer } = this;
    const bike = racer.bike;
    const tr = racer.tracker;

    // --- 차선 선택: 가끔 바꾸고, 앞 라이더는 피해 간다 ---
    this.laneTimer -= dt;
    if (this.laneTimer <= 0) {
      this.laneTarget = (Math.random() * 2 - 1) * LANE_MAX * 0.7;
      this.laneTimer = 3 + Math.random() * 5;
    }
    for (const o of racers) {
      if (o === racer) continue;
      const gap = o.tracker.progress - tr.progress;
      const latDiff = o.tracker.lateral - this.lane;
      if (gap > 0 && gap < 20 && Math.abs(latDiff) < 2.6) {
        const side = latDiff > 0 ? -1 : 1;
        this.laneTarget = THREE.MathUtils.clamp(o.tracker.lateral + side * 3.4, -LANE_MAX, LANE_MAX);
      }
    }
    this.lane = THREE.MathUtils.damp(this.lane, this.laneTarget, 1.5, dt);

    // --- 조향: 앞쪽 목표 지점을 바라보게 ---
    const speed = Math.max(bike.speed, 0);
    const target = track.pointAt(tr.s + 8 + speed * 0.4, this.lane, this.tmp);
    const p = bike.root.position;
    const desired = Math.atan2(-(target.x - p.x), -(target.z - p.z));
    const diff = wrapAngle(desired - bike.heading);
    this.input.steer = THREE.MathUtils.clamp(diff * 3, -1, 1);

    // --- 속도: 앞 커브에 맞춰 미리 감속 ---
    let vTarget = bike.maxSpeed;
    const cornerSkill = 0.9 + 0.1 * this.skill;
    for (let d = 0; d < 170; d += 4) {
      const v = this.speeds[track.indexAt(tr.s + d)] * cornerSkill;
      vTarget = Math.min(vTarget, Math.sqrt(v * v + 2 * BRAKE_PLAN * d));
    }
    this.input.throttle = bike.speed < vTarget - 0.5 ? 1 : 0;
    this.input.brake = bike.speed > vTarget + 3 ? 1 : 0;

    // --- 막혔으면 트랙 가운데로 복귀 ---
    this.stuck = bike.speed < 3 ? this.stuck + dt : 0;
    if (this.stuck > 2.5) {
      this.stuck = 0;
      bike.place(track.pointAt(tr.s, 0), track.headingAt(tr.s));
    }
    return this.input;
  }
}
