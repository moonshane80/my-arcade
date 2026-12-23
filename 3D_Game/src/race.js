import * as THREE from 'three';
import { Bike, TUNING } from './bike.js';
import { AIDriver } from './ai.js';
import { input, NO_INPUT } from './input.js';
import * as ui from './ui.js';

export const LAPS = 3;

const ROSTER = [
  { name: 'VIPER', color: 0xff2bd6, skill: 0.99 },
  { name: 'NOVA', color: 0x39ff88, skill: 0.955 },
  { name: 'YOU', color: 0x1e88ff, player: true, skill: 1 },
  { name: 'BLAZE', color: 0xff8a1e, skill: 0.92 },
];
// 출발 그리드 (결승선 뒤로 몇 m, 좌우 위치)
const GRID = [[8, -3.5], [8, 3.5], [17, -3.5], [17, 3.5]];

export class Race {
  constructor(scene, track, fireworks) {
    this.track = track;
    this.fireworks = fireworks;
    this.autopilot = new URLSearchParams(location.search).has('autopilot');
    this.racers = ROSTER.map((def) => {
      const r = {
        name: def.name,
        color: def.color,
        isPlayer: !!def.player,
        skill: def.skill,
        bike: new Bike(scene, { color: def.color, headlight: !!def.player }),
        tracker: { index: 0, s: 0, progress: 0, lateral: 0 },
      };
      r.driver = new AIDriver(track, r, { skill: def.skill });
      return r;
    });
    this.player = this.racers.find((r) => r.isPlayer);
    this.playerHit = 0;
  }

  start() {
    const L = this.track.length;
    this.racers.forEach((r, i) => {
      const [back, lat] = GRID[i];
      const s = L - back;
      r.bike.place(this.track.pointAt(s, lat), this.track.headingAt(s));
      r.bike.maxSpeed = TUNING.maxSpeed;
      const p = this.track.project(r.bike.root.position);
      Object.assign(r.tracker, { index: p.index, s: p.s, lateral: p.lateral, progress: p.s - L });
      r.driver.lane = r.driver.laneTarget = lat;
      r.lapsDone = -1;
      r.lapStart = 0;
      r.lastLap = null;
      r.bestLap = null;
      r.finished = false;
      r.finishTime = null;
      r.place = i + 1;
    });
    this.state = 'countdown';
    this.countdown = 3.999;
    this.time = 0;
    this.goTimer = 0;
    ui.hideResults();
  }

  update(dt) {
    const track = this.track;
    const L = track.length;
    this.playerHit = 0;

    // --- 카운트다운 ---
    if (this.state === 'countdown') {
      const prev = Math.ceil(this.countdown - 1);
      this.countdown -= dt;
      const n = Math.ceil(this.countdown - 1);
      if (n !== prev || this.countdown > 3.9) ui.showBanner(n > 0 ? String(n) : 'GO!', n > 0 ? 'count' : 'go');
      if (this.countdown <= 1) {
        this.state = 'racing';
        this.goTimer = 1;
        const p = track.pointAt(260, 0);
        for (let k = 0; k < 3; k++) this.fireworks.launch(p.x + (k - 1) * 60, p.z, 60 + k * 12, k * 0.2);
      }
      for (const r of this.racers) r.bike.update(dt, NO_INPUT);
      return;
    }

    this.time += dt;
    if (this.goTimer > 0) {
      this.goTimer -= dt;
      if (this.goTimer <= 0) ui.hideBanner();
    }

    // --- 리셋 (R) ---
    const pl = this.player;
    if (input.consume('KeyR') && !pl.finished) {
      pl.bike.place(track.pointAt(pl.tracker.s, 0), track.headingAt(pl.tracker.s));
    }

    // --- AI 러버밴딩: 플레이어와 너무 벌어지면 속도를 살짝 조절 ---
    for (const r of this.racers) {
      if (r.isPlayer) continue;
      const gap = r.tracker.progress - pl.tracker.progress;
      let mul = r.skill;
      if (!pl.finished) {
        if (gap > 80) mul -= Math.min((gap - 80) / 400, 0.08);
        if (gap < -80) mul += Math.min((-gap - 80) / 400, 0.1);
      }
      r.bike.maxSpeed = THREE.MathUtils.damp(r.bike.maxSpeed, TUNING.maxSpeed * mul, 1, dt);
    }

    // --- 주행 ---
    for (const r of this.racers) {
      const ai = !r.isPlayer || r.finished || this.autopilot;
      const inp = ai ? r.driver.update(dt, this.racers) : input;
      r.bike.update(dt, inp);

      const tr = r.tracker;
      const p = track.project(r.bike.root.position, tr.index);
      let ds = p.s - tr.s;
      if (ds < -L / 2) ds += L;
      if (ds > L / 2) ds -= L;
      tr.progress += ds;
      tr.index = p.index;
      tr.s = p.s;
      tr.lateral = p.lateral;

      const hit = track.constrain(r.bike, p.lateral, p.index, dt);
      if (r.isPlayer && hit > 0.05) this.playerHit = hit;

      // 랩 계산
      const laps = Math.floor(tr.progress / L);
      if (laps > r.lapsDone) {
        r.lapsDone = laps;
        if (laps >= 1) {
          r.lastLap = this.time - r.lapStart;
          r.lapStart = this.time;
          if (r.bestLap === null || r.lastLap < r.bestLap) r.bestLap = r.lastLap;
          if (r.isPlayer && laps < LAPS) ui.flashMessage(laps === LAPS - 1 ? 'FINAL LAP' : `LAP ${laps + 1}`);
        }
        if (laps >= LAPS && !r.finished) {
          r.finished = true;
          r.finishTime = this.time;
          if (r.isPlayer) this.onPlayerFinish();
        }
      }
    }

    this.resolveCollisions();
    this.updatePlaces();
    if (this.state === 'finished') ui.showResults(this.standings());
  }

  // 라이더끼리 겹치지 않게 밀어낸다
  resolveCollisions() {
    const rs = this.racers;
    const MIN = 1.5;
    for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
      const a = rs[i].bike, b = rs[j].bike;
      const dx = a.root.position.x - b.root.position.x;
      const dz = a.root.position.z - b.root.position.z;
      const d = Math.hypot(dx, dz);
      if (d >= MIN || d < 1e-4) continue;
      const push = (MIN - d) / 2;
      a.root.position.x += (dx / d) * push;
      a.root.position.z += (dz / d) * push;
      b.root.position.x -= (dx / d) * push;
      b.root.position.z -= (dz / d) * push;
      const behind = rs[i].tracker.progress < rs[j].tracker.progress ? rs[i] : rs[j];
      behind.bike.speed *= 0.97;
      if (rs[i].isPlayer || rs[j].isPlayer) this.playerHit = Math.max(this.playerHit, 0.15);
    }
  }

  updatePlaces() {
    const sorted = [...this.racers].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.tracker.progress - a.tracker.progress;
    });
    sorted.forEach((r, i) => (r.place = i + 1));
  }

  standings() {
    return [...this.racers]
      .sort((a, b) => a.place - b.place)
      .map((r) => ({ place: r.place, name: r.name, color: r.color, isPlayer: r.isPlayer, time: r.finishTime, best: r.bestLap }));
  }

  onPlayerFinish() {
    this.state = 'finished';
    const pl = this.player;
    ui.showBanner(pl.place === 1 ? 'WINNER!' : `FINISH  ${pl.place}${ordinal(pl.place)}`, 'go');
    const p = pl.bike.root.position;
    const f = pl.bike.forward;
    const rt = pl.bike.right;
    for (let k = 0; k < 12; k++) {
      const dist = 70 + Math.random() * 90;
      const side = (Math.random() - 0.5) * 160;
      this.fireworks.launch(p.x + f.x * dist + rt.x * side, p.z + f.z * dist + rt.z * side, 70 + Math.random() * 60, k * 0.25);
    }
  }

  hud() {
    const pl = this.player;
    const t = pl.tracker;
    const tan = this.track.tangents[t.index];
    const f = pl.bike.forward;
    return {
      speed: pl.bike.speedKmh,
      speedRatio: pl.bike.speedRatio,
      place: pl.place,
      total: this.racers.length,
      lap: THREE.MathUtils.clamp(pl.lapsDone + 1, 1, LAPS),
      laps: LAPS,
      time: this.state === 'countdown' ? 0 : pl.finished ? pl.finishTime : this.time,
      lapTime: this.state === 'racing' ? this.time - pl.lapStart : null,
      best: pl.bestLap,
      wrongWay: this.state === 'racing' && pl.bike.speed > 3 && f.x * tan.x + f.z * tan.z < -0.3,
    };
  }
}

function ordinal(n) {
  return n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th';
}
