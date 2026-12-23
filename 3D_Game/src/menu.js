import { input } from './input.js';

// 버튼 목록 메뉴: 방향키/W·S로 고르고 Enter/Space로 실행, 마우스 클릭도 가능
export class Menu {
  constructor(el, actions) {
    this.el = el;
    this.actions = actions;
    this.buttons = [...el.querySelectorAll('button[data-action]')];
    this.index = 0;
    this.buttons.forEach((b, i) => {
      b.addEventListener('mousedown', (e) => e.preventDefault()); // 포커스를 받지 않게 (Enter 중복 실행 방지)
      b.addEventListener('click', () => this.run(i));
      b.addEventListener('mouseenter', () => this.select(i));
    });
    this.select(0);
  }

  get isOpen() { return this.el.classList.contains('show'); }

  toggle(open) {
    this.el.classList.toggle('show', open);
    if (open) this.select(0);
  }

  select(i) {
    this.index = (i + this.buttons.length) % this.buttons.length;
    this.buttons.forEach((b, k) => b.classList.toggle('selected', k === this.index));
  }

  run(i) {
    this.actions[this.buttons[i].dataset.action]?.();
  }

  // 매 프레임 키 입력 처리
  update() {
    if (input.consume('ArrowUp') || input.consume('KeyW')) this.select(this.index - 1);
    if (input.consume('ArrowDown') || input.consume('KeyS')) this.select(this.index + 1);
    if (input.consume('Enter') || input.consume('Space')) this.run(this.index);
  }
}
