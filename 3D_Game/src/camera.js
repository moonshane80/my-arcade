import * as THREE from 'three';

// 오토바이 뒤를 부드럽게 따라가는 3인칭 카메라 (+ 속도감 연출)
export class ChaseCamera {
  constructor(camera, target) {
    this.camera = camera;
    this.target = target; // Bike
    this.baseFov = 68;
    this.maxFov = 95;
    this.offset = new THREE.Vector3(); // 오토바이 기준 카메라 위치 (부드럽게 회전)
    this.lookAt = new THREE.Vector3();
    this.shake = 0;
    this.snap();
  }

  desiredOffset(out) {
    const bike = this.target;
    const r = bike.speedRatio;
    // 빠를수록 살짝 낮고 멀어진다
    const dist = THREE.MathUtils.lerp(4.5, 6.2, r);
    const height = THREE.MathUtils.lerp(2.0, 1.55, r);
    return out.set(Math.sin(bike.heading) * dist, height, Math.cos(bike.heading) * dist);
  }

  snap() {
    this.desiredOffset(this.offset);
    this.camera.position.copy(this.target.root.position).add(this.offset);
    this.lookAt.copy(this.target.root.position);
  }

  bump(amount) {
    this.shake = Math.min(1, this.shake + amount);
  }

  update(dt) {
    const bike = this.target;
    const r = bike.speedRatio;
    const pos = bike.root.position;

    // 회전만 부드럽게 따라가서 고속에서도 거리가 일정하다
    this.offset.lerp(this.desiredOffset(new THREE.Vector3()), 1 - Math.exp(-5 * dt));
    this.camera.position.copy(pos).add(this.offset);

    // 고속 진동 + 충돌 흔들림
    this.shake = Math.max(0, this.shake - dt * 2.5);
    const amp = 0.04 * r * r * r + 0.3 * this.shake;
    this.camera.position.x += (Math.random() - 0.5) * amp;
    this.camera.position.y += (Math.random() - 0.5) * amp;

    const lookTarget = pos.clone().addScaledVector(bike.forward, 4 + r * 8);
    lookTarget.y += 1.0;
    this.lookAt.lerp(lookTarget, 1 - Math.exp(-12 * dt));
    this.camera.lookAt(this.lookAt);

    // 오토바이 기울기를 카메라에 살짝 반영
    this.camera.rotateZ(bike.lean * 0.3);

    // 속도감: 빠를수록 시야각이 넓어진다
    const fov = THREE.MathUtils.lerp(this.baseFov, this.maxFov, r * r);
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }
}
