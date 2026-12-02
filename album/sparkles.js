function createAlbumSparkles(canvas) {
  const ctx = canvas.getContext('2d');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let width = 0, height = 0, photoWidth = 0, photoHeight = 0;
  let lastTime = -1, lastCues = null, painted = false;

  function resize(w, h, pw, ph) {
    width = w; height = h; photoWidth = pw; photoHeight = ph;
    const scale = Math.min(window.devicePixelRatio || 1, 1.5);
    const pixelsWide = Math.round(w * scale), pixelsHigh = Math.round(h * scale);
    if (!ctx || !w || !h || (canvas.width === pixelsWide && canvas.height === pixelsHigh)) return;
    canvas.width = pixelsWide;
    canvas.height = pixelsHigh;
    ctx.setTransform(pixelsWide / w, 0, 0, pixelsHigh / h, 0, 0);
    lastTime = -1;
  }

  function clear() {
    if (ctx && painted) ctx.clearRect(0, 0, width, height);
    painted = false;
    lastTime = -1;
  }

  function star(x, y, radius, opacity) {
    ctx.globalAlpha = opacity;
    ctx.fillStyle = '#ffda79';
    ctx.beginPath();
    ctx.moveTo(x, y - radius);
    ctx.quadraticCurveTo(x + radius * .1, y - radius * .15, x + radius * .86, y);
    ctx.quadraticCurveTo(x + radius * .1, y + radius * .15, x, y + radius);
    ctx.quadraticCurveTo(x - radius * .1, y + radius * .15, x - radius * .86, y);
    ctx.quadraticCurveTo(x - radius * .1, y - radius * .15, x, y - radius);
    ctx.fill();
    ctx.fillStyle = '#fff4cd';
    ctx.fillRect(x - .8, y - .8, 1.6, 1.6);
  }

  function burst(number, side, level, age, video) {
    const quiet = reduced.matches;
    const phase = number * .79 + (side > 0 ? .45 : 0);
    const edge = Math.min(width * .5 - 14, photoWidth * .5 + 5 + 8 * Math.cos(phase));
    const x0 = width * .5 + side * edge;
    const y0 = height * .5 + Math.sin(phase) * Math.min(photoHeight * .39, height * .38);
    const fade = Math.min(1, age / (quiet ? .26 : .055)) * Math.pow(1 - age, 1.55);
    const gain = video ? .73 : 1;
    if (quiet) {
      star(x0, y0, 3.4 + level, fade * .62 * gain);
      return;
    }
    const count = (video ? 5 : 9) + level * 3;
    const travel = 1 - Math.pow(1 - age, 1.8);
    for (let i = 0; i < count; i++) {
      const seed = number * 17 + i * 7 + (side > 0 ? 5 : 0);
      const angle = seed * 2.39996;
      const speed = (27 + (seed % 39) + 10 * level) * (video ? .72 : 1);
      const x = x0 + Math.cos(angle) * speed * travel + side * 5 * Math.sin(age * 4 + i);
      const y = y0 + Math.sin(angle) * speed * travel - 28 * age + 14 * age * age;
      const alpha = fade * gain * (.73 + .25 * Math.cos(age * 13 + i));
      if (!video && level >= 2 && i % 3 === 0) {
        const tail = Math.min(age * speed, 8) * (1 - age);
        ctx.strokeStyle = "#efb64f";
        ctx.globalAlpha = alpha * .65;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x - Math.cos(angle) * tail, y - Math.sin(angle) * tail + 2);
        ctx.lineTo(x, y);
        ctx.stroke();
      }
      if (i % 5 === 0) {
        star(x, y, (4.5 + level + i % 3) * (1 - age * .46), alpha);
      } else {
        ctx.globalAlpha = alpha;
        ctx.fillStyle = i % 3 ? '#ffd879' : '#fff0b5';
        ctx.beginPath();
        ctx.arc(x, y, (.95 + (seed % 4) * .31) * (1 - age * .3), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function draw(time, cues, video) {
    if (!ctx || !cues?.length || !width) return;
    if (cues === lastCues && time >= lastTime && time - lastTime < 1 / 30) return;
    lastCues = cues; lastTime = time;
    ctx.clearRect(0, 0, width, height);
    // Each cue stores its 20 ms time bin and its two-bit accent strength.
    // Starting from the media clock also handles seeks, loops and resumed songs.
    const lifetime = 1.04;
    const earliest = (time - lifetime) * 200;
    let low = 0, high = cues.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (cues[mid] < earliest) low = mid + 1; else high = mid;
    }
    for (let i = low; i < cues.length; i++) {
      const cue = cues[i], onset = (cue >>> 2) / 50;
      if (onset > time) break;
      const age = (time - onset) / lifetime;
      if (age >= 1) continue;
      const level = cue & 3;
      const side = i % 2 ? 1 : -1;
      burst(i, side, level, age, video);
      if (level === 3 && !video && !reduced.matches) burst(i, -side, level - 1, age, false);
    }
    ctx.globalAlpha = 1;
    painted = true;
  }

  return { resize, draw, clear };
}
