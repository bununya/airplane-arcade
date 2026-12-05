const WIDTH = 1600;
const HEIGHT = 900;
const BALL_RADIUS = 14;
const GRAVITY = 900;
const HIGH_SCORE_KEY = 'airplane.golf.highscore.v1';
const TAU = Math.PI * 2;

function makeRandom(seed) {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x100000000;
  };
}

function catmull(a, b, c, d, t) {
  return .5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t
    + (-a + 3 * b - 3 * c + d) * t * t * t);
}

function createCourse(holeNumber, random = Math.random) {
  const difficulty = Math.min(1, Math.max(0, (holeNumber - 1) / 24));
  const shapes = [
    [510, 505, 515, 565, 635, 660, 725, 810, 735, 680, 610, 545, 505, 500, 505, 515],
    [545, 535, 550, 600, 680, 710, 775, 825, 750, 700, 640, 570, 520, 505, 510, 525],
    [485, 490, 510, 575, 665, 685, 745, 800, 720, 655, 585, 525, 490, 485, 495, 505]
  ];
  const template = shapes[Math.floor(random() * shapes.length)];
  const nodes = template.map((surface, index) => ({
    x: -80 + index * (WIDTH + 160) / (template.length - 1),
    y: Math.max(430, Math.min(835, surface + (random() - .5) * (32 + difficulty * 76)))
  }));
  const samples = [];
  for (let segment = 0; segment < nodes.length - 1; segment += 1) {
    const a = nodes[Math.max(0, segment - 1)];
    const b = nodes[segment];
    const c = nodes[segment + 1];
    const d = nodes[Math.min(nodes.length - 1, segment + 2)];
    for (let step = 0; step < 10; step += 1) {
      const t = step / 10;
      samples.push({
        x: b.x + (c.x - b.x) * t,
        y: Math.max(425, Math.min(840, catmull(a.y, b.y, c.y, d.y, t)))
      });
    }
  }
  samples.push(nodes[nodes.length - 1]);

  const baseSurfaceAt = (x) => {
    const index = Math.max(0, Math.min(samples.length - 1, (x + 80) / (WIDTH + 160) * (samples.length - 1)));
    const low = Math.floor(index);
    const high = Math.min(samples.length - 1, low + 1);
    const mix = index - low;
    return samples[low].y + (samples[high].y - samples[low].y) * mix;
  };
  const cupX = 1435;
  const baseCupY = baseSurfaceAt(cupX);
  const surfaceAt = (x) => {
    const dip = Math.max(0, 1 - Math.abs(x - cupX) / 32) * 31;
    return baseSurfaceAt(x) + dip;
  };
  const surfaceSamples = samples.map((point) => ({ x: point.x, y: surfaceAt(point.x) }));

  const water = [];
  const waterCount = random() < .72 ? 1 : 2;
  for (let index = 0; index < waterCount; index += 1) {
    const x = 330 + random() * 850;
    const width = 115 + random() * 80;
    const startY = baseSurfaceAt(x - width / 2);
    const endY = baseSurfaceAt(x + width / 2);
    water.push({ x, width, surfaceY: Math.max(startY, endY) + 28 });
  }

  const sand = [];
  const sandCount = 2 + Math.floor(random() * 2);
  for (let index = 0; index < sandCount; index += 1) {
    const x = 260 + random() * 1000;
    if (water.some((pond) => Math.abs(pond.x - x) < pond.width / 2 + 100)) continue;
    sand.push({ x, width: 105 + random() * 90, height: 12 + random() * 7 });
  }

  const landmarks = [];
  for (let index = 0; index < 18; index += 1) {
    landmarks.push({ x: random() * WIDTH, y: 70 + random() * 270, size: 2 + random() * 7, alpha: .2 + random() * .35 });
  }
  const windDirection = Math.floor(random() * 8);
  const windStrength = Math.floor(random() * 4);
  const directions = [
    { x: 1, y: 0, glyph: '→' }, { x: .7, y: -.7, glyph: '↗' },
    { x: 0, y: -1, glyph: '↑' }, { x: -.7, y: -.7, glyph: '↖' },
    { x: -1, y: 0, glyph: '←' }, { x: -.7, y: .7, glyph: '↙' },
    { x: 0, y: 1, glyph: '↓' }, { x: .7, y: .7, glyph: '↘' }
  ];
  const earth = new Path2D();
  earth.moveTo(surfaceSamples[0].x, surfaceSamples[0].y);
  surfaceSamples.forEach((point) => earth.lineTo(point.x, point.y));
  earth.lineTo(WIDTH + 120, HEIGHT + 20);
  earth.lineTo(-120, HEIGHT + 20);
  earth.closePath();
  const cup = { x: cupX, y: baseCupY, floorY: baseCupY + 31 };
  const tee = { x: 150, y: surfaceAt(150) - BALL_RADIUS };
  return {
    samples: surfaceSamples, earth, baseSurfaceAt, surfaceAt, cup, tee, water, sand, landmarks,
    wind: { ...directions[windDirection], strength: [0, 10, 19, 29][windStrength], level: windStrength }
  };
}

function waterAt(course, x) {
  return course.water.find((pond) => x >= pond.x - pond.width / 2 && x <= pond.x + pond.width / 2);
}

function sandAt(course, x) {
  return course.sand.find((patch) => Math.abs(patch.x - x) <= patch.width / 2);
}

function drawSurface(ctx, course) {
  ctx.beginPath();
  let drawing = false;
  course.samples.forEach((point) => {
    if (waterAt(course, point.x)) { drawing = false; return; }
    if (!drawing) { ctx.moveTo(point.x, point.y); drawing = true; }
    else ctx.lineTo(point.x, point.y);
  });
  ctx.strokeStyle = '#33414b';
  ctx.lineWidth = 34;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.strokeStyle = '#438bc2';
  ctx.lineWidth = 17;
  ctx.stroke();
  ctx.strokeStyle = '#91c8e8';
  ctx.lineWidth = 3;
  ctx.stroke();
}

function drawCourse(ctx, course) {
  const sky = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  sky.addColorStop(0, '#18222d');
  sky.addColorStop(.75, '#263847');
  sky.addColorStop(1, '#33404b');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  course.landmarks.forEach((star) => {
    ctx.fillStyle = `rgba(174, 203, 219, ${star.alpha})`;
    ctx.fillRect(star.x, star.y, star.size, star.size);
  });

  ctx.fillStyle = '#4b403d';
  ctx.fill(course.earth);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(course.samples[0].x, course.samples[0].y + 44);
  course.samples.forEach((point) => ctx.lineTo(point.x, point.y + 48));
  ctx.lineTo(WIDTH + 100, HEIGHT + 20); ctx.lineTo(-100, HEIGHT + 20); ctx.closePath();
  ctx.clip();
  ctx.fillStyle = '#382f2e';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.globalAlpha = .4;
  ctx.strokeStyle = '#594744';
  ctx.lineWidth = 4;
  for (let row = 0; row < 4; row += 1) {
    const y = 600 + row * 73;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(WIDTH, y + 16); ctx.stroke();
  }
  ctx.restore();

  course.water.forEach((pond) => {
    const left = pond.x - pond.width / 2;
    const right = pond.x + pond.width / 2;
    const opening = new Path2D();
    opening.moveTo(left, course.baseSurfaceAt(left) + 4);
    opening.lineTo(left + 18, pond.surfaceY);
    opening.lineTo(right - 18, pond.surfaceY);
    opening.lineTo(right, course.baseSurfaceAt(right) + 4);
    opening.lineTo(right, course.baseSurfaceAt(right) + 130);
    opening.lineTo(left, course.baseSurfaceAt(left) + 130);
    opening.closePath();
    ctx.fillStyle = '#204967'; ctx.fill(opening);
    ctx.fillStyle = '#347ca5'; ctx.fillRect(left + 18, pond.surfaceY, pond.width - 36, 5);
    ctx.strokeStyle = '#79b7d1'; ctx.globalAlpha = .65; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(left + 27, pond.surfaceY + 12); ctx.lineTo(right - 32, pond.surfaceY + 12); ctx.stroke();
    ctx.globalAlpha = 1;
  });

  drawSurface(ctx, course);
  course.sand.forEach((patch) => {
    const y = course.surfaceAt(patch.x);
    ctx.fillStyle = '#b69f72';
    ctx.beginPath(); ctx.ellipse(patch.x, y - 3, patch.width / 2, patch.height, 0, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = '#d2bd91'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(patch.x - patch.width * .36, y - 4); ctx.quadraticCurveTo(patch.x, y - patch.height * 1.3, patch.x + patch.width * .36, y - 4); ctx.stroke();
  });

  const { x, y } = course.cup;
  ctx.fillStyle = '#111820';
  ctx.beginPath(); ctx.ellipse(x, y + 5, 20, 7, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#090e13';
  ctx.fillRect(x - 16, y + 3, 32, 36);
  ctx.strokeStyle = '#87b8d5'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(x, y + 1); ctx.lineTo(x, y - 108); ctx.stroke();
  ctx.fillStyle = '#56a8df';
  ctx.beginPath(); ctx.moveTo(x + 2, y - 106); ctx.lineTo(x + 55, y - 91); ctx.lineTo(x + 2, y - 76); ctx.closePath(); ctx.fill();

  ctx.fillStyle = '#718b9b';
  ctx.beginPath(); ctx.ellipse(course.tee.x, course.tee.y + BALL_RADIUS + 10, 36, 7, 0, 0, TAU); ctx.fill();
}

export function drawGolfPreview(canvas) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const width = canvas.width;
  const height = canvas.height;
  ctx.clearRect(0, 0, width, height);
  const scale = Math.min(width / WIDTH, height / HEIGHT);
  const offsetX = (width - WIDTH * scale) / 2;
  const offsetY = (height - HEIGHT * scale) / 2;
  ctx.save();
  ctx.translate(offsetX, offsetY);
  ctx.scale(scale, scale);
  const course = createCourse(1, makeRandom(0x41495250));
  drawCourse(ctx, course);
  ctx.fillStyle = '#f7f7f2'; ctx.strokeStyle = '#438bc2'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(course.tee.x, course.tee.y, BALL_RADIUS, 0, TAU); ctx.fill(); ctx.stroke();
  ctx.restore();
}

export function startGolfGame(mount) {
  const wrapper = document.createElement('div');
  wrapper.className = 'golf-game';
  const canvas = document.createElement('canvas');
  canvas.className = 'golf-canvas';
  canvas.setAttribute('aria-label', 'Golf course. Drag backwards from the ball and release to shoot.');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  wrapper.append(canvas);
  mount.append(wrapper);
  const ctx = canvas.getContext('2d');
  if (!ctx) return { restart() {}, destroy() { wrapper.remove(); } };

  let course;
  let ball;
  let lie;
  let shotOrigin;
  let strokeCount = 0;
  let points = 0;
  let best = readBest();
  let holeNumber = 1;
  let dragging = false;
  let pointer = null;
  let lastFrame = 0;
  let raf = 0;
  let closed = false;
  let notice = '';
  let noticeTimer = 0;
  let holeTransition = 0;
  let trailClock = 0;
  const particles = [];
  const resizeObserver = new ResizeObserver(resizeCanvas);
  resizeObserver.observe(canvas);

  function readBest() {
    try { return Math.max(0, Number(localStorage.getItem(HIGH_SCORE_KEY)) || 0); }
    catch { return 0; }
  }

  function newHole() {
    course = createCourse(holeNumber);
    ball = { x: course.tee.x, y: course.tee.y, vx: 0, vy: 0, moving: false, onGround: true, bounces: 0 };
    lie = { x: ball.x, y: ball.y };
    shotOrigin = { ...lie };
    strokeCount = 0;
    trailClock = 0;
    holeTransition = 0;
  }

  function resizeCanvas() {
    if (closed) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.round(rect.width * ratio);
    const height = Math.round(rect.height * ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
  }

  function localPoint(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * WIDTH / rect.width, y: (event.clientY - rect.top) * HEIGHT / rect.height };
  }

  function onPointerDown(event) {
    if (ball.moving || holeTransition > 0 || dragging) return;
    const point = localPoint(event);
    if (Math.hypot(point.x - ball.x, point.y - ball.y) > 54) return;
    event.preventDefault();
    dragging = true;
    pointer = point;
    canvas.setPointerCapture?.(event.pointerId);
  }

  function onPointerMove(event) {
    if (dragging) pointer = localPoint(event);
  }

  function onPointerUp(event) {
    if (!dragging) return;
    pointer = localPoint(event);
    dragging = false;
    const dx = ball.x - pointer.x;
    const dy = ball.y - pointer.y;
    const length = Math.hypot(dx, dy);
    if (length < 18) { pointer = null; return; }
    shotOrigin = { x: ball.x, y: ball.y };
    lie = { ...shotOrigin };
    strokeCount += 1;
    const pull = Math.min(188, length);
    let directionX = dx / length;
    let directionY = dy / length;
    if (Math.abs(directionY) < .24) {
      directionX = Math.sign(directionX || 1) * .86;
      directionY = -.51;
    }
    const directionLength = Math.hypot(directionX, directionY) || 1;
    directionX /= directionLength;
    directionY /= directionLength;
    const onSand = Boolean(sandAt(course, ball.x));
    const speed = pull * 5.25 * (onSand ? .62 : 1);
    ball.vx = directionX * speed;
    ball.vy = directionY * speed;
    ball.moving = true;
    ball.onGround = false;
    ball.bounces = 0;
    trailClock = 0;
    pointer = null;
    spawnBurst(ball.x, ball.y, onSand ? '#cbb387' : '#91c8e8', 7, 105);
  }

  function onPointerCancel() {
    dragging = false;
    pointer = null;
  }

  function showNotice(text) {
    notice = text;
    noticeTimer = 1.15;
  }

  function spawnBurst(x, y, color, count, speed = 120, life = .72) {
    for (let index = 0; index < count; index += 1) {
      const angle = Math.random() * TAU;
      const force = speed * (.35 + Math.random() * .65);
      particles.push({
        x, y, vx: Math.cos(angle) * force, vy: Math.sin(angle) * force,
        life: life * (.55 + Math.random() * .65), max: life, color, size: 3 + Math.random() * 5
      });
    }
    if (particles.length > 280) particles.splice(0, particles.length - 280);
  }

  function resetWater(pond) {
    spawnBurst(ball.x, pond.surfaceY, '#55bce5', 24, 190, .95);
    ball.x = course.tee.x;
    ball.y = course.tee.y;
    ball.vx = 0; ball.vy = 0; ball.moving = false; ball.onGround = true; ball.bounces = 0;
    lie = { x: ball.x, y: ball.y };
    strokeCount += 1;
    showNotice('WATER · +1 PENALTY');
  }

  function invalidateShot() {
    ball.x = shotOrigin.x;
    ball.y = course.surfaceAt(shotOrigin.x) - BALL_RADIUS;
    ball.vx = 0; ball.vy = 0; ball.moving = false; ball.onGround = true; ball.bounces = 0;
    strokeCount = Math.max(0, strokeCount - 1);
    lie = { x: ball.x, y: ball.y };
    showNotice('SHOT INVALID · BACK TO LIE');
    spawnBurst(ball.x, ball.y + BALL_RADIUS, '#8da5b3', 9, 85);
  }

  function completeHole() {
    const earned = strokeCount === 1 ? 3 : strokeCount === 2 ? 2 : strokeCount === 3 ? 1 : 0;
    points += earned;
    if (points > best) {
      best = points;
      try { localStorage.setItem(HIGH_SCORE_KEY, String(best)); } catch { /* local storage can be unavailable */ }
    }
    showNotice(earned ? `HOLE ${holeNumber} · +${earned}` : `HOLE ${holeNumber} · +0`);
    spawnBurst(course.cup.x, course.cup.y, '#8fc8e8', 24, 210, .9);
    ball.moving = false;
    holeTransition = 1.2;
  }

  function updateParticles(dt) {
    particles.forEach((particle) => {
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vx *= Math.exp(-2.4 * dt);
      particle.vy *= Math.exp(-2.4 * dt);
      particle.life -= dt;
    });
    for (let index = particles.length - 1; index >= 0; index -= 1) {
      if (particles[index].life <= 0) particles.splice(index, 1);
    }
  }

  function update(dt) {
    noticeTimer = Math.max(0, noticeTimer - dt);
    updateParticles(dt);
    if (holeTransition > 0) {
      holeTransition -= dt;
      if (holeTransition <= 0) { holeNumber += 1; newHole(); }
    }
    if (!ball.moving || holeTransition > 0) return;

    trailClock -= dt;
    if (trailClock <= 0 && !ball.onGround) {
      trailClock = .038;
      particles.push({ x: ball.x, y: ball.y, vx: 0, vy: 0, life: .52, max: .52, color: '#d5eaf5', size: 3.2 });
    }

    ball.vx += course.wind.x * course.wind.strength * dt;
    ball.vy += course.wind.y * course.wind.strength * dt;
    if (!ball.onGround) {
      ball.vy += GRAVITY * dt;
      ball.vx *= Math.exp(-.055 * dt);
      ball.vy *= Math.exp(-.018 * dt);
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;

      const pond = waterAt(course, ball.x);
      if (pond && ball.y + BALL_RADIUS >= pond.surfaceY) { resetWater(pond); return; }
      if (ball.x < -BALL_RADIUS || ball.x > WIDTH + BALL_RADIUS || ball.y > HEIGHT + BALL_RADIUS) { invalidateShot(); return; }

      if (Math.abs(ball.x - course.cup.x) < 27
        && ball.y + BALL_RADIUS >= course.cup.y - 3
        && ball.y - BALL_RADIUS <= course.cup.floorY + 3) { completeHole(); return; }

      if (!pond && ball.y + BALL_RADIUS >= course.surfaceAt(ball.x)) {
        ball.y = course.surfaceAt(ball.x) - BALL_RADIUS;
        const sand = sandAt(course, ball.x);
        spawnBurst(ball.x, ball.y + BALL_RADIUS, sand ? '#d1b987' : '#9ac7dc', sand ? 11 : 8, sand ? 110 : 85, .6);
        if (ball.vy > 185 && ball.bounces < 1) {
          ball.vy = -ball.vy * .29;
          ball.vx *= .78;
          ball.bounces += 1;
        } else {
          ball.vy = 0;
          ball.onGround = true;
        }
      }
    }

    if (ball.onGround) {
      ball.vy = 0;
      const pond = waterAt(course, ball.x);
      if (pond) { resetWater(pond); return; }
      const slope = (course.surfaceAt(ball.x + 5) - course.surfaceAt(ball.x - 5)) / 10;
      const slopeForce = slope * GRAVITY * .62;
      ball.vx += slopeForce * dt;
      const sand = sandAt(course, ball.x);
      const rollingResistance = sand ? 380 : 250;
      if (Math.abs(ball.vx) > 0) {
        const resistance = rollingResistance * dt;
        ball.vx = Math.sign(ball.vx) * Math.max(0, Math.abs(ball.vx) - resistance);
      }
      ball.x += ball.vx * dt;
      ball.y = course.surfaceAt(ball.x) - BALL_RADIUS;
      if (ball.x < -BALL_RADIUS || ball.x > WIDTH + BALL_RADIUS) { invalidateShot(); return; }
      const landedWater = waterAt(course, ball.x);
      if (landedWater) { resetWater(landedWater); return; }
      if (sand && Math.random() < .08) spawnBurst(ball.x, ball.y + BALL_RADIUS, '#cfb987', 2, 45, .38);
      if (Math.abs(ball.vx) < 12 && Math.abs(slopeForce) < rollingResistance) {
        ball.vx = 0; ball.moving = false;
        lie = { x: ball.x, y: ball.y };
        showNotice('BALL STOPPED');
      }
    }
  }

  function roundedRect(target, x, y, width, height, radius) {
    target.beginPath();
    target.roundRect(x, y, width, height, radius);
  }

  function drawWind() {
    ctx.fillStyle = '#111c27e8';
    roundedRect(ctx, 25, 24, 190, 66, 14); ctx.fill();
    ctx.fillStyle = '#a9bbc6'; ctx.font = '700 14px Segoe UI, sans-serif'; ctx.fillText('WIND', 44, 51);
    ctx.fillStyle = '#eef6fa'; ctx.font = '700 21px Segoe UI, sans-serif';
    const text = course.wind.level === 0 ? 'NO WIND' : course.wind.glyph.repeat(course.wind.level);
    ctx.fillText(text, 44, 78);
  }

  function drawHud() {
    drawWind();
    ctx.save();
    ctx.textAlign = 'right';
    ctx.fillStyle = '#111c27e8'; roundedRect(ctx, WIDTH - 230, 24, 205, 66, 14); ctx.fill();
    ctx.fillStyle = '#a9bbc6'; ctx.font = '700 13px Segoe UI, sans-serif'; ctx.fillText(`HOLE ${holeNumber}`, WIDTH - 43, 49);
    ctx.fillStyle = '#fff'; ctx.font = '700 22px Segoe UI, sans-serif'; ctx.fillText(`${points}  ·  BEST ${best}`, WIDTH - 43, 77);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#111c27e8'; roundedRect(ctx, WIDTH / 2 - 70, 24, 140, 48, 13); ctx.fill();
    ctx.fillStyle = '#eff6fa'; ctx.font = '700 14px Segoe UI, sans-serif';
    ctx.fillText(strokeCount === 1 ? '1 SHOT' : `${strokeCount} SHOTS`, WIDTH / 2, 54);
    if (noticeTimer > 0) {
      ctx.globalAlpha = Math.min(1, noticeTimer * 2);
      ctx.fillStyle = '#111c27ed'; roundedRect(ctx, WIDTH / 2 - 165, 105, 330, 49, 14); ctx.fill();
      ctx.fillStyle = '#f2f7fa'; ctx.font = '700 16px Segoe UI, sans-serif'; ctx.fillText(notice, WIDTH / 2, 136);
    }
    ctx.restore();
  }

  function drawBall() {
    const groundedY = course.surfaceAt(Math.max(0, Math.min(WIDTH, ball.x))) - BALL_RADIUS;
    const shadowY = ball.onGround ? groundedY + BALL_RADIUS + 5 : course.surfaceAt(Math.max(0, Math.min(WIDTH, ball.x))) + 3;
    const height = Math.max(0, shadowY - (ball.y + BALL_RADIUS));
    ctx.fillStyle = `rgba(5, 10, 14, ${Math.max(.08, .27 - height / 700)})`;
    ctx.beginPath(); ctx.ellipse(ball.x, shadowY, 14 + Math.min(12, height * .035), 5 + Math.min(3, height * .01), 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#f7f8f3'; ctx.strokeStyle = '#438bc2'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(ball.x, ball.y, BALL_RADIUS, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#dce4e6'; ctx.beginPath(); ctx.arc(ball.x - 4, ball.y - 4, 3, 0, TAU); ctx.fill();
  }

  function render() {
    ctx.setTransform(canvas.width / WIDTH, 0, 0, canvas.height / HEIGHT, 0, 0);
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    drawCourse(ctx, course);
    particles.forEach((particle) => {
      ctx.globalAlpha = Math.max(0, particle.life / particle.max);
      ctx.fillStyle = particle.color;
      ctx.beginPath(); ctx.arc(particle.x, particle.y, particle.size * (.72 + (1 - particle.life / particle.max) * .45), 0, TAU); ctx.fill();
    });
    ctx.globalAlpha = 1;
    drawBall();
    drawHud();
    if (!ball.moving && !holeTransition) {
      ctx.fillStyle = '#111c27d9'; roundedRect(ctx, WIDTH / 2 - 175, HEIGHT - 72, 350, 48, 14); ctx.fill();
      ctx.fillStyle = '#eff6fa'; ctx.font = '700 14px Segoe UI, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(dragging ? 'RELEASE TO SHOOT' : 'DRAG BACK · RELEASE TO SHOOT', WIDTH / 2, HEIGHT - 42);
    }
    if (dragging && pointer) {
      ctx.strokeStyle = '#e9f5fa8c'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(pointer.x, pointer.y, 14, 0, TAU); ctx.stroke();
    }
    if (holeTransition > 0) {
      ctx.fillStyle = `rgba(12, 20, 29, ${Math.min(.48, (1.2 - holeTransition) * .65)})`;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
    }
  }

  function frame(now) {
    if (closed) return;
    const dt = lastFrame ? Math.min(.04, (now - lastFrame) / 1000) : 0;
    lastFrame = now;
    if (dt > 0) update(dt);
    render();
    raf = requestAnimationFrame(frame);
  }

  function restart() {
    points = 0; holeNumber = 1; particles.length = 0; notice = ''; noticeTimer = 0; dragging = false; pointer = null;
    best = readBest();
    newHole();
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerCancel);
  newHole();
  resizeCanvas();
  raf = requestAnimationFrame(frame);

  return {
    restart,
    destroy() {
      closed = true;
      cancelAnimationFrame(raf);
      resizeObserver.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerCancel);
      wrapper.remove();
    }
  };
}
