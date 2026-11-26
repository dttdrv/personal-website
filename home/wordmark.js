// Dense geometric dot-matrix display wordmark (Latin + Cyrillic)
// Rasterizes heavy grotesque letterforms onto a crisp HiDPI circular dot grid,
// settles in on startup, and periodically morphs between DEYAN / TODOROV and DTTDRV.

const NAME_LINES = {
  en: ['DEYAN', 'TODOROV'],
  bg: ['ДЕЯН', 'ТОДОРОВ'],
};
const HANDLE_LINES = ['dttdrv'];

export function mountWordmark(canvas, getLang) {
  if (!canvas) return { setLang() {} };
  const ctx = canvas.getContext('2d');
  if (!ctx) return { setLang() {} };

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

  let lang = getLang();
  let mode = 0; // 0 = full name, 1 = DTTDRV
  let cols = 100;
  let rows = 40;
  let step = 8;
  let radius = 3;
  let width = 0;
  let height = 0;

  let maskName = new Uint8Array(0);
  let maskHandle = new Uint8Array(0);
  let fromMask = new Uint8Array(0);
  let toMask = new Uint8Array(0);

  let initialized = false;
  let lastWidth = 0;
  let startTime = null;
  let activeProfile = { colSpan: 520, rowSpan: 180, dur: 360 };
  let rafId = 0;
  let timerId = 0;

  function rasterizeMask(lines, fontStack) {
    const ss = 4;
    const off = document.createElement('canvas');
    off.width = cols * ss;
    off.height = rows * ss;
    const octx = off.getContext('2d');
    octx.clearRect(0, 0, off.width, off.height);
    octx.fillStyle = '#000';
    octx.textBaseline = 'alphabetic';
    octx.textAlign = 'left';

    const lineRows = Math.round(cols * 0.215);
    const gapRows = Math.max(3, Math.round(lineRows * 0.24));

    if (lines.length === 2) {
      const longest = lines[0].length >= lines[1].length ? lines[0] : lines[1];
      let fontSize = lineRows * ss * 1.2;
      octx.font = `700 ${fontSize}px ${fontStack}`;
      const measured = octx.measureText(longest).width;
      if (measured > 0) fontSize *= (cols * ss * 0.985) / measured;
      fontSize = Math.min(fontSize, lineRows * ss * 1.22);
      octx.font = `700 ${fontSize}px ${fontStack}`;

      lines.forEach((word, i) => {
        const m = octx.measureText(word);
        const ascent = m.actualBoundingBoxAscent || fontSize * 0.72;
        const descent = m.actualBoundingBoxDescent || 0;
        const glyphH = ascent + descent;
        const bandTop = i * (lineRows + gapRows) * ss;
        const bandH = lineRows * ss;
        const y = bandTop + (bandH - glyphH) / 2 + ascent;
        octx.fillText(word, 0, y);
      });
    } else {
      // Single-line handle (DTTDRV) scaled to span full grid width, centered vertically
      const word = lines[0];
      let fontSize = lineRows * ss * 1.35;
      octx.font = `700 ${fontSize}px ${fontStack}`;
      const measured = octx.measureText(word).width;
      if (measured > 0) fontSize *= (cols * ss * 0.985) / measured;
      fontSize = Math.min(fontSize, rows * ss * 0.62);
      octx.font = `700 ${fontSize}px ${fontStack}`;

      const m = octx.measureText(word);
      const ascent = m.actualBoundingBoxAscent || fontSize * 0.72;
      const descent = m.actualBoundingBoxDescent || 0;
      const glyphH = ascent + descent;
      const y = (rows * ss - glyphH) / 2 + ascent;
      octx.fillText(word, 0, y);
    }

    const data = octx.getImageData(0, 0, off.width, off.height).data;
    const out = new Uint8Array(rows * cols);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        let sum = 0;
        for (let sy = 0; sy < ss; sy++) {
          const py = r * ss + sy;
          for (let sx = 0; sx < ss; sx++) {
            const px = c * ss + sx;
            sum += data[(py * off.width + px) * 4 + 3];
          }
        }
        out[r * cols + c] = sum / (ss * ss) > 108 ? 1 : 0;
      }
    }
    return out;
  }

  function buildMasks() {
    const parent = canvas.parentElement;
    if (!parent) return;
    width = Math.max(260, parent.getBoundingClientRect().width);
    lastWidth = width;
    cols = Math.round(Math.max(68, Math.min(128, width / 9)));
    step = width / cols;
    const lineRows = Math.round(cols * 0.215);
    const gapRows = Math.max(3, Math.round(lineRows * 0.24));
    rows = lineRows * 2 + gapRows;
    height = rows * step;
    radius = step * 0.375;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const fontStack = '"Helvetica Neue", Helvetica, "Inter", Arial, sans-serif';
    maskName = rasterizeMask(NAME_LINES[lang] || NAME_LINES.en, fontStack);
    maskHandle = rasterizeMask(HANDLE_LINES, fontStack);
  }

  function drawFrame(now) {
    if (startTime === null) startTime = now;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = darkQuery.matches ? '#ffffff' : '#000000';

    const elapsed = reduced ? 9999 : now - startTime;
    const { colSpan, rowSpan, dur } = activeProfile;
    let pending = false;

    for (let r = 0; r < rows; r++) {
      const cy = (r + 0.5) * step;
      const rowDelay = (r / rows) * rowSpan;
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        const a = fromMask[idx];
        const b = toMask[idx];
        if (a === 0 && b === 0) continue;

        let scale = b;
        if (a !== b && !reduced) {
          const delay = (c / cols) * colSpan + rowDelay;
          const t = Math.min(1, Math.max(0, (elapsed - delay) / dur));
          if (t < 1) pending = true;
          const eased = 1 - Math.pow(1 - t, 3);
          scale = a + (b - a) * eased;
        }
        if (scale <= 0.02) continue;

        ctx.beginPath();
        ctx.arc((c + 0.5) * step, cy, radius * scale, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (pending) {
      rafId = requestAnimationFrame(drawFrame);
    }
  }

  function runTransition(from, to, isIntro = false) {
    cancelAnimationFrame(rafId);
    fromMask = from;
    toMask = to;
    activeProfile = isIntro
      ? { colSpan: 520, rowSpan: 180, dur: 360 }
      : { colSpan: 340, rowSpan: 120, dur: 260 };
    startTime = reduced ? -9999 : null;
    rafId = requestAnimationFrame(drawFrame);
  }

  function scheduleCycle() {
    clearTimeout(timerId);
    if (reduced) return;
    timerId = setTimeout(() => {
      if (!document.hidden) {
        const prev = mode === 0 ? maskName : maskHandle;
        mode = mode === 0 ? 1 : 0;
        const next = mode === 0 ? maskName : maskHandle;
        runTransition(prev, next, false);
      }
      scheduleCycle();
    }, mode === 0 ? 5200 : 3600);
  }

  function init(animate) {
    buildMasks();
    initialized = true;
    const target = mode === 0 ? maskName : maskHandle;
    const empty = new Uint8Array(rows * cols);
    runTransition(animate && !reduced ? empty : target, target, animate);
    scheduleCycle();
  }

  const ro = new ResizeObserver(() => {
    if (!initialized) return;
    const nextWidth = Math.max(260, canvas.parentElement.getBoundingClientRect().width);
    if (Math.abs(nextWidth - lastWidth) < 1) return;
    buildMasks();
    const target = mode === 0 ? maskName : maskHandle;
    runTransition(target, target, false);
  });
  ro.observe(canvas.parentElement);
  darkQuery.addEventListener('change', () => drawFrame(performance.now()));

  if (document.fonts?.ready) {
    document.fonts.ready.then(() => init(true));
  } else {
    init(true);
  }

  return {
    setLang(nextLang) {
      if (nextLang === lang) return;
      lang = nextLang;
      mode = 0;
      init(true);
    },
  };
}
