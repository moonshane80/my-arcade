// 키 입력 상태를 관리한다.
const keys = new Set();
const pressed = new Set(); // 이번 프레임에 새로 눌린 키

window.addEventListener('keydown', (e) => {
  if (!e.repeat) pressed.add(e.code);
  keys.add(e.code);
  // 방향키·스페이스로 페이지가 스크롤되지 않게
  if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

const down = (...codes) => codes.some((c) => keys.has(c));

export const input = {
  get throttle() { return down('KeyW', 'ArrowUp') ? 1 : 0; },
  get brake() { return down('KeyS', 'ArrowDown') ? 1 : 0; },
  // 왼쪽 = +1, 오른쪽 = -1
  get steer() {
    return (down('KeyA', 'ArrowLeft') ? 1 : 0) - (down('KeyD', 'ArrowRight') ? 1 : 0);
  },
  // 한 번 눌림을 확인하고 소비한다
  consume(code) {
    const had = pressed.has(code);
    pressed.delete(code);
    return had;
  },
  endFrame() { pressed.clear(); },
};

export const NO_INPUT = { throttle: 0, brake: 0, steer: 0 };
