import * as THREE from 'three';
import { input } from './input.js';
import { Track } from './track.js';
import { buildCity } from './city.js';
import { Fireworks } from './fireworks.js';
import { Race } from './race.js';
import { ChaseCamera } from './camera.js';
import { Effects, Trail } from './effects.js';
import * as ui from './ui.js';
import { Menu } from './menu.js';

// --- 렌더러 ---
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.body.prepend(renderer.domElement);

// --- 장면: 밤 하늘 + 안개 ---
const scene = new THREE.Scene();
const HAZE = 0x14102e;
scene.background = skyTexture();
scene.fog = new THREE.FogExp2(HAZE, 0.0042);

const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.1, 4000);

// --- 조명: 은은한 달빛 + 도시 반사광 ---
scene.add(new THREE.HemisphereLight(0x5a5fb0, 0x140f20, 1.1));
const moon = new THREE.DirectionalLight(0x9fb4ff, 0.45);
moon.position.set(-200, 300, 100);
scene.add(moon);

// --- 땅 ---
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2),
  new THREE.MeshStandardMaterial({ color: 0x0c0d14, roughness: 0.95 })
);
scene.add(ground);

// --- 월드 ---
const track = new Track(scene);
const city = buildCity(scene, track);
const fireworks = new Fireworks(scene);
const race = new Race(scene, track, fireworks);
const chase = new ChaseCamera(camera, race.player.bike);
const effects = new Effects(renderer, scene, camera);
const trails = race.racers.map(() => new Trail(scene));
ui.initMinimap(track);

race.start();
chase.snap();

// 불꽃놀이 발사 지점: 로켓이 터질 즈음(약 3.5초 뒤) 플레이어가 달려갈 트랙 앞쪽, 도로 옆 하늘
function fireworkSpot() {
  const pl = race.player;
  const v = Math.max(pl.bike.speed, 0);
  const s = pl.tracker.s + v * 3 + 220 + Math.random() * 180;
  const side = (Math.random() < 0.5 ? -1 : 1) * (25 + Math.random() * 80);
  const p = track.pointAt(s, side);
  return { x: p.x, z: p.z, height: 70 + Math.random() * 50 };
}

// 테스트용: ?sim=초 → 그 시간만큼 레이스를 미리 진행 (예: ?autopilot&sim=40)
const simSeconds = Number(new URLSearchParams(location.search).get('sim') || 0);
for (let t = 0; t < simSeconds; t += 1 / 60) {
  race.update(1 / 60);
  chase.update(1 / 60);
  fireworks.update(1 / 60, fireworkSpot);
}
if (simSeconds) {
  console.log('SIM', race.state, race.time.toFixed(1), race.racers.map((r) =>
    `${r.name}:P${r.place} lap${r.lapsDone} prog${r.tracker.progress.toFixed(0)} v${r.bike.speedKmh.toFixed(0)} fin${r.finishTime?.toFixed(1)} best${r.bestLap?.toFixed(1)}`).join(' | '));
}

// --- 창 크기 변경 ---
window.addEventListener('resize', () => {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  effects.setSize(w, h);
});

// --- 화면 모드: title(타이틀) / playing(레이스 중) / paused(일시정지) ---
let mode = 'playing';
const titleMenu = new Menu(document.getElementById('title'), {
  start: () => { restartRace(); setMode('playing'); },
});
const pauseMenu = new Menu(document.getElementById('pause'), {
  resume: () => setMode('playing'),
  restart: () => { restartRace(); setMode('playing'); },
  title: () => { restartRace(); setMode('title'); },
});

function setMode(m) {
  mode = m;
  titleMenu.toggle(m === 'title');
  pauseMenu.toggle(m === 'paused');
  document.body.classList.toggle('in-title', m === 'title');
  document.body.classList.toggle('in-pause', m === 'paused');
}

function restartRace() {
  race.start();
  chase.snap();
  ui.hideBanner();
}

// 다른 창으로 가면 자동 일시정지
window.addEventListener('blur', () => { if (mode === 'playing') setMode('paused'); });

// 테스트용: ?menu=paused 로 일시정지 화면을 바로 띄울 수 있다
setMode(new URLSearchParams(location.search).get('menu') || (simSeconds ? 'playing' : 'title'));

// 타이틀 화면: 출발 그리드 주위를 천천히 도는 카메라
let orbit = 0;
function updateTitleCamera(dt) {
  orbit += dt * 0.12;
  const c = race.player.bike.root.position;
  camera.position.set(c.x + Math.sin(orbit) * 16, 4.5, c.z + Math.cos(orbit) * 16);
  camera.fov = 60;
  camera.updateProjectionMatrix();
  camera.lookAt(c.x, 1.5, c.z - 8);
}

// --- 게임 루프 ---
const clock = new THREE.Clock();
const tmp = new THREE.Vector3();
let elapsed = 0;
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 1 / 30); // 탭 전환 등으로 튀는 프레임 방지

  // ESC: 일시정지 ↔ 계속하기
  if (input.consume('Escape')) {
    if (mode === 'playing') setMode('paused');
    else if (mode === 'paused') setMode('playing');
  }
  if (mode === 'title') titleMenu.update();
  else if (mode === 'paused') pauseMenu.update();

  if (mode === 'playing') {
    if (race.state === 'finished' && input.consume('Enter')) restartRace();

    race.update(dt);
    if (race.playerHit) chase.bump(race.playerHit);
    chase.update(dt);

    race.racers.forEach((r, i) => {
      const b = r.bike;
      trails[i].update(b.tailLightWorld(tmp), b.right, THREE.MathUtils.smoothstep(b.speedRatio, 0.25, 0.8));
    });
  } else if (mode === 'title') {
    updateTitleCamera(dt);
  }

  // 일시정지 중에는 세상이 멈춘다 (화면만 그림)
  if (mode !== 'paused') {
    elapsed += dt;
    fireworks.update(dt, fireworkSpot);
    city.update(elapsed);
  }

  const hud = race.hud();
  ui.updateHud(hud);
  ui.drawMinimap(race.racers);
  if (mode !== 'paused') effects.update(dt, mode === 'playing' ? hud.speedRatio : 0);
  effects.render();
  input.endFrame();
});

// 화면 아래쪽이 보랏빛으로 물든 밤하늘
function skyTexture() {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 512;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, 512);
  grd.addColorStop(0, '#020309');
  grd.addColorStop(0.45, '#0a0b24');
  grd.addColorStop(0.62, '#1c1340');
  grd.addColorStop(0.7, '#14102e');
  grd.addColorStop(1, '#14102e');
  g.fillStyle = grd;
  g.fillRect(0, 0, 4, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
