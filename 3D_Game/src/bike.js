import * as THREE from 'three';

// 아케이드식 오토바이 튜닝 값 (단위: m, m/s)
export const TUNING = {
  maxSpeed: 69,        // ≈ 250 km/h
  maxReverse: 8,
  accel: 30,           // 저속에서의 가속력
  brake: 55,
  drag: 0.35,          // 손 뗐을 때 자연 감속 비율
  rollFriction: 4,
  turnRateLow: 2.4,    // 저속에서 회전 속도 (rad/s)
  turnRateHigh: 1.25,  // 최고속에서 회전 속도 (고속에서도 잘 돌게 아케이드식)
  maxLean: 0.75,       // 최대 기울기 (rad)
  leanSpeed: 6,
};

export class Bike {
  constructor(scene, { color = 0x1e88ff, headlight = false } = {}) {
    this.root = new THREE.Group();      // 위치 + 진행 방향(yaw)
    this.leanPivot = new THREE.Group(); // 기울기(roll) 전용
    this.root.add(this.leanPivot);
    this.leanPivot.add(buildPlaceholderModel(color, headlight));
    scene.add(this.root);

    this.maxSpeed = TUNING.maxSpeed;
    this.speed = 0;
    this.heading = 0; // yaw (rad). 0이면 -Z 방향으로 전진
    this.lean = 0;
    this.steerSmooth = 0;
    this.wallContact = false;
  }

  place(pos, heading) {
    this.root.position.copy(pos);
    this.heading = heading;
    this.root.rotation.y = heading;
    this.speed = 0;
    this.lean = 0;
    this.steerSmooth = 0;
    this.leanPivot.rotation.z = 0;
  }

  get forward() { return new THREE.Vector3(-Math.sin(this.heading), 0, -Math.cos(this.heading)); }
  get right() { return new THREE.Vector3(Math.cos(this.heading), 0, -Math.sin(this.heading)); }
  get speedKmh() { return Math.abs(this.speed) * 3.6; }
  get speedRatio() { return Math.min(Math.abs(this.speed) / TUNING.maxSpeed, 1); }

  tailLightWorld(out) {
    this.root.updateMatrixWorld();
    return this.leanPivot.localToWorld(out.set(0, 0.7, 0.85));
  }

  update(dt, input) {
    const T = TUNING;
    const maxSpeed = this.maxSpeed;

    // --- 가속 / 브레이크 ---
    if (input.throttle) {
      // 최고 속도에 가까울수록 가속이 줄어든다
      const headroom = Math.max(0, 1 - Math.max(this.speed, 0) / maxSpeed);
      this.speed += T.accel * (0.2 + 0.8 * headroom) * dt;
    }
    if (input.brake) {
      if (this.speed > 0.5) this.speed -= T.brake * dt;
      else this.speed -= T.accel * 0.4 * dt; // 거의 멈췄으면 후진
    }
    if (!input.throttle && !input.brake) {
      const decel = (T.rollFriction + Math.abs(this.speed) * T.drag) * dt;
      this.speed = Math.abs(this.speed) <= decel ? 0 : this.speed - Math.sign(this.speed) * decel;
    }
    if (this.speed > maxSpeed) this.speed = THREE.MathUtils.damp(this.speed, maxSpeed, 2, dt);
    this.speed = Math.max(this.speed, -T.maxReverse);

    // --- 조향 ---
    this.steerSmooth = THREE.MathUtils.damp(this.steerSmooth, input.steer, 10, dt);
    const r = this.speedRatio;
    const turnRate = THREE.MathUtils.lerp(T.turnRateLow, T.turnRateHigh, r);
    // 정지 상태에선 회전하지 않도록 저속에서 서서히 회전력이 생긴다
    const grip = Math.min(Math.abs(this.speed) / 6, 1);
    this.heading += this.steerSmooth * turnRate * grip * Math.sign(this.speed || 1) * dt;

    // --- 이동 ---
    const f = this.forward;
    this.root.position.addScaledVector(f, this.speed * dt);
    this.root.rotation.y = this.heading;

    // --- 기울기 (커브 안쪽으로) ---
    const targetLean = this.steerSmooth * T.maxLean * Math.min(r * 1.6, 1);
    this.lean = THREE.MathUtils.damp(this.lean, targetLean, T.leanSpeed, dt);
    this.leanPivot.rotation.z = this.lean;
  }
}

// 에셋을 넣기 전까지 쓰는 박스 오토바이
function buildPlaceholderModel(color, headlight) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color, metalness: 0.6, roughness: 0.3, emissive: color, emissiveIntensity: 0.15 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x111318, roughness: 0.8 });
  const riderMat = new THREE.MeshStandardMaterial({ color: 0x2a2a35, roughness: 0.6 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.35, 1.5), bodyMat);
  body.position.y = 0.6;
  g.add(body);

  const fairing = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.3, 0.5), bodyMat);
  fairing.position.set(0, 0.85, -0.5);
  fairing.rotation.x = 0.4;
  g.add(fairing);

  const wheelGeo = new THREE.CylinderGeometry(0.33, 0.33, 0.18, 20);
  wheelGeo.rotateZ(Math.PI / 2);
  for (const z of [-0.7, 0.7]) {
    const w = new THREE.Mesh(wheelGeo, darkMat);
    w.position.set(0, 0.33, z);
    g.add(w);
  }

  const rider = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.6, 0.45), riderMat);
  rider.position.set(0, 1.05, 0.15);
  rider.rotation.x = -0.5;
  g.add(rider);

  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), bodyMat);
  helmet.position.set(0, 1.38, -0.1);
  g.add(helmet);

  // 헤드라이트 / 후미등 (발광 → 블룸으로 빛남)
  const head = new THREE.Mesh(
    new THREE.BoxGeometry(0.2, 0.12, 0.05),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.8, 2.2) })
  );
  head.position.set(0, 0.85, -0.8);
  g.add(head);

  const tail = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.08, 0.05),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.1, 0.2) })
  );
  tail.position.set(0, 0.7, 0.78);
  g.add(tail);

  if (headlight) {
    const spot = new THREE.SpotLight(0xfff3c4, 60, 60, 0.45, 0.5, 1.3);
    spot.position.set(0, 0.9, -0.8);
    spot.target.position.set(0, 0, -14);
    g.add(spot, spot.target);
  }
  return g;
}
