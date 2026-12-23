// 화면 위 HUD: 속도계, 순위, 랩, 시간, 미니맵, 배너, 결과 화면
const $ = (id) => document.getElementById(id);
const el = {
  speed: $('speed'), speedBar: $('speed-bar'),
  pos: $('pos-num'), posTotal: $('pos-total'), lap: $('lap'),
  time: $('time'), lapTime: $('lap-time'), best: $('best-time'),
  banner: $('banner'), flash: $('flash'), wrong: $('wrongway'),
  results: $('results'), resultsBody: $('results-body'),
  minimap: $('minimap'),
};

export function formatTime(t) {
  if (t === null || t === undefined) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(3).padStart(6, '0')}`;
}

export function updateHud(h) {
  el.speed.textContent = Math.round(h.speed);
  el.speedBar.style.width = `${Math.round(h.speedRatio * 100)}%`;
  el.pos.textContent = h.place;
  el.posTotal.textContent = `/${h.total}`;
  el.lap.textContent = `LAP ${h.lap}/${h.laps}`;
  el.time.textContent = formatTime(h.time);
  el.lapTime.textContent = h.lapTime === null ? '' : `LAP ${formatTime(h.lapTime)}`;
  el.best.textContent = `BEST ${formatTime(h.best)}`;
  el.wrong.style.display = h.wrongWay ? 'block' : 'none';
}

export function showBanner(text, cls) {
  el.banner.textContent = text;
  el.banner.className = '';
  void el.banner.offsetWidth; // 애니메이션 재시작
  el.banner.className = `show ${cls}`;
}
export function hideBanner() {
  el.banner.className = '';
}

let flashTimer = null;
export function flashMessage(text) {
  el.flash.textContent = text;
  el.flash.className = 'show';
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => (el.flash.className = ''), 1800);
}

let lastResults = '';
export function showResults(rows) {
  const html = rows
    .map((r) => {
      const hex = `#${r.color.toString(16).padStart(6, '0')}`;
      return `<tr class="${r.isPlayer ? 'me' : ''}"><td>${r.place}</td>` +
        `<td><span class="dot" style="background:${hex}"></span>${r.name}</td>` +
        `<td>${r.time === null ? 'RACING…' : formatTime(r.time)}</td>` +
        `<td>${formatTime(r.best)}</td></tr>`;
    })
    .join('');
  if (html !== lastResults) {
    el.resultsBody.innerHTML = html;
    lastResults = html;
  }
  el.results.classList.add('show');
}
export function hideResults() {
  el.results.classList.remove('show');
  lastResults = '';
}

// --- 미니맵 ---
let map = null;
export function initMinimap(track) {
  const c = el.minimap;
  const size = c.width;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of track.points) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
  }
  const pad = 14;
  const scale = (size - pad * 2) / Math.max(maxX - minX, maxZ - minZ);
  const ox = pad + ((size - pad * 2) - (maxX - minX) * scale) / 2;
  const oz = pad + ((size - pad * 2) - (maxZ - minZ) * scale) / 2;
  const tx = (x) => ox + (x - minX) * scale;
  const tz = (z) => oz + (z - minZ) * scale;
  const path = new Path2D();
  track.points.forEach((p, i) => (i ? path.lineTo(tx(p.x), tz(p.z)) : path.moveTo(tx(p.x), tz(p.z))));
  path.closePath();
  const start = track.points[0];
  map = { ctx: c.getContext('2d'), size, path, tx, tz, start };
}

export function drawMinimap(racers) {
  if (!map) return;
  const { ctx, size, path, tx, tz, start } = map;
  ctx.clearRect(0, 0, size, size);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(0,229,255,0.25)';
  ctx.lineWidth = 8;
  ctx.stroke(path);
  ctx.strokeStyle = 'rgba(200,240,255,0.9)';
  ctx.lineWidth = 2;
  ctx.stroke(path);
  ctx.fillStyle = '#fff';
  ctx.fillRect(tx(start.x) - 5, tz(start.z) - 1.5, 10, 3);
  for (const r of [...racers].sort((a, b) => a.isPlayer - b.isPlayer)) {
    const p = r.bike.root.position;
    ctx.beginPath();
    ctx.arc(tx(p.x), tz(p.z), r.isPlayer ? 5.5 : 4, 0, Math.PI * 2);
    ctx.fillStyle = `#${r.color.toString(16).padStart(6, '0')}`;
    ctx.fill();
    if (r.isPlayer) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
}
