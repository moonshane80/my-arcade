// 미리보기 맞춤: data-fit이 붙은 미리보기는 게임을 넓은 가상 화면(1100px 폭)으로 띄운 뒤
// 카드 크기에 맞게 축소해, 게임 화면이 잘리지 않고 통째로 보이게 합니다.
const VIRTUAL_WIDTH = 1100;
document.querySelectorAll('.frame[data-fit]').forEach(frame => {
  const iframe = frame.querySelector('iframe');
  const fit = () => {
    const scale = frame.clientWidth / VIRTUAL_WIDTH;
    iframe.style.width = VIRTUAL_WIDTH + 'px';
    iframe.style.height = (frame.clientHeight / scale) + 'px';
    iframe.style.transform = `scale(${scale})`;
    iframe.style.transformOrigin = '0 0';
  };
  new ResizeObserver(fit).observe(frame);
});
