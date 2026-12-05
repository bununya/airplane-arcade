const WIDTH = 1600;
const HEIGHT = 900;
const BALL_RADIUS = 9;
const GRAVITY = 1050;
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
    [520, 510, 520, 560, 635, 660, 725, 810, 735, 680, 610, 545, 505, 500, 505, 515],
    [555, 570, 500, 470, 520, 610, 655, 590, 510, 465, 520, 640, 690, 570, 500, 520],
    [590, 530, 470, 490, 600, 720, 680, 560, 480, 500, 610, 735, 690, 580, 520, 545],
    [500, 500, 550, 620, 700, 760, 720, 600, 520, 540, 640, 760, 810, 660, 520, 500],
    [570, 520, 525, 510, 560, 575, 530, 490, 520, 565, 600, 540, 500, 520, 580, 550],
    [540, 530, 600, 655, 620, 560, 510, 500, 560, 660, 720, 650, 550, 510, 500, 510],
    [600, 560, 530, 490, 500, 560, 650, 700, 640, 550, 480, 470, 530, 600, 650, 550],
    [510, 550, 610, 670, 640, 560, 500, 470, 500, 590, 680, 740, 690, 590, 520, 500]
  ];
  const template = shapes[Math.floor(random() * shapes.length)];
  const roughness = 26 + difficulty * 66;
  const nodes = template.map((surface, index) => ({
    x: -80 + index * (WIDTH + 160) / (template.length - 1),
    y: Math.max(430, Math.min(835, surface + (random() - .5) * roughness))
  }));
  const samples = [];
  for (let segment = 0; segment < nodes.length - 1; segment += 1) {
    const a = nodes[Math.max(0, segment - 1)];
    const b = nodes[segment];
    const c = nodes[segment + 1];
    const d = nodes[Math.min(nodes.length - 1, segment + 2)];
    for (let step = 0; step < 14; step += 1) {
      const t = step / 14;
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
  const cupX = 1370 + random() * 130;
  const baseCupY = baseSurfaceAt(cupX);
  const cupDepth = 58 + difficulty * 8;
  const cupHalfWidth = 32;
  const surfaceAt = (x) => {
    const edge = Math.max(0, 1 - Math.abs(x - cupX) / (cupHalfWidth + 18));
    const dip = edge * edge * (3 - 2 * edge) * 7;
    return baseSurfaceAt(x) + dip;
  };
  const surfaceSamples = samples.map((point) => ({ x: point.x, y: surfaceAt(point.x) }));

  const water = [];
  const valleyCandidates = [];
  for (let index = 1; index < samples.length - 1; index += 1) {
    const point = samples[index];
    if (point.x < 340 || point.x > 1230) continue;
    if (point.y >= samples[index - 1].y && point.y > samples[index + 1].y) valleyCandidates.push(point);
  }
  valleyCandidates.sort((a, b) => b.y - a.y);
  if (!valleyCandidates.length) valleyCandidates.push(...samples.filter((point) => point.x > 360 && point.x < 1200).sort((a, b) => b.y - a.y).slice(0, 4));
  const waterCount = random() < .38 ? 2 : 1;
  for (const candidate of valleyCandidates) {
    if (water.length >= waterCount) break;
    if (water.some((pond) => Math.abs(pond.x - candidate.x) < 250)) continue;
    const width = 138 + random() * 72 + difficulty * 24;
    water.push({ x: candidate.x, width, surfaceY: baseSurfaceAt(candidate.x) - (18 + random() * 14), depth: 125 + random() * 35 });
  }

  const sand = [];
  const sandCount = 2 + Math.floor(random() * 2);
  const flatLandingAreas = [];
  for (let x = 250; x < 1320; x += 42) {
    const slope = Math.abs(baseSurfaceAt(x + 38) - baseSurfaceAt(x - 38));
    const clearOfWater = water.every((pond) => Math.abs(pond.x - x) > pond.width / 2 + 90);
    if (slope < 34 && clearOfWater) flatLandingAreas.push(x);
  }
  while (sand.length < sandCount && flatLandingAreas.length) {
    const index = Math.floor(random() * flatLandingAreas.length);
    const x = flatLandingAreas.splice(index, 1)[0];
    if (sand.some((patch) => Math.abs(patch.x - x) < 210)) continue;
    sand.push({ x, width: 108 + random() * 82, height: 10 + random() * 8 });
  }

  const clouds = [];
  for (let index = 0; index < 5; index += 1) {
    clouds.push({ x: random() * WIDTH, y: 95 + random() * 210, width: 46 + random() * 60 });
  }
  const windDirection = random() < .5 ? -1 : 1;
  const windStrength = Math.floor(random() * 4);
  const earth = new Path2D();
  earth.moveTo(surfaceSamples[0].x, surfaceSamples[0].y);
  surfaceSamples.forEach((point) => earth.lineTo(point.x, point.y));
  earth.lineTo(WIDTH + 120, HEIGHT + 20);
  earth.lineTo(-120, HEIGHT + 20);
  earth.closePath();
  const cup = { x: cupX, y: baseCupY, rimY: baseCupY, floorY: baseCupY + cupDepth, halfWidth: cupHalfWidth };
  const teeX = 135 + random() * 35;
  const tee = { x: teeX, y: surfaceAt(teeX) - BALL_RADIUS };
  return {
    samples: surfaceSamples, earth, baseSurfaceAt, surfaceAt, cup, tee, water, sand, clouds,
    wind: { x: windDirection, y: 0, glyph: windDirection < 0 ? '←' : '→', strength: [0, 0, 8, 15][windStrength], level: windStrength }
  };
}

function waterAt(course, x) {
  return course.water.find((pond) => x >= pond.x - pond.width / 2 && x <= pond.x + pond.width / 2);
}

function sandAt(course, x) {
  return course.sand.find((patch) => Math.abs(patch.x - x) <= patch.width / 2);
}

function drawSurface(ctx, course) {
  const drawBand = (offset, width, color) => {
    ctx.beginPath();
    let drawing = false;
    course.samples.forEach((point) => {
      const inCup = Math.abs(point.x - course.cup.x) < course.cup.halfWidth + 32;
      if (waterAt(course, point.x) || inCup) { drawing = false; return; }
      if (!drawing) { ctx.moveTo(point.x, point.y + offset); drawing = true; }
      else ctx.lineTo(point.x, point.y + offset);
    });
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
  };
  drawBand(32, 64, '#496536');
  drawBand(25, 50, '#62973c');
  drawBand(18, 36, '#9bcf49');
}

function drawCourse(ctx, course) {
  const sky = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  sky.addColorStop(0, '#72c9e1');
  sky.addColorStop(.68, '#addfec');
  sky.addColorStop(1, '#e5f2d4');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  const mountain = (points, color) => {
    ctx.beginPath(); ctx.moveTo(0, HEIGHT);
    points.forEach(([x, y]) => ctx.lineTo(x, y));
    ctx.lineTo(WIDTH, HEIGHT); ctx.closePath(); ctx.fillStyle = color; ctx.fill();
  };
  mountain([[0, 470], [120, 356], [242, 428], [410, 304], [548, 435], [720, 338], [895, 452], [1085, 315], [1260, 430], [1440, 345], [1600, 440]], '#8fc7c2');
  mountain([[0, 520], [180, 420], [355, 494], [525, 388], [720, 504], [920, 408], [1115, 482], [1300, 390], [1470, 480], [1600, 420]], '#76aaa2');
  course.clouds.forEach((cloud) => {
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    ctx.beginPath();
    ctx.ellipse(cloud.x, cloud.y, cloud.width * .48, 13, 0, 0, TAU);
    ctx.ellipse(cloud.x - cloud.width * .24, cloud.y + 1, cloud.width * .28, 11, 0, 0, TAU);
    ctx.ellipse(cloud.x + cloud.width * .2, cloud.y - 4, cloud.width * .31, 15, 0, 0, TAU);
    ctx.fill();
  });

  ctx.fillStyle = '#70402c';
  ctx.fill(course.earth);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(course.samples[0].x, course.samples[0].y + 44);
  course.samples.forEach((point) => ctx.lineTo(point.x, point.y + 48));
  ctx.lineTo(WIDTH + 100, HEIGHT + 20); ctx.lineTo(-100, HEIGHT + 20); ctx.closePath();
  ctx.clip();
  ctx.fillStyle = '#78452c';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.globalAlpha = .4;
  ctx.strokeStyle = '#8d5634';
  ctx.lineWidth = 5;
  for (let row = 0; row < 4; row += 1) {
    const y = 600 + row * 73;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(WIDTH, y + 16); ctx.stroke();
  }
  ctx.restore();

  course.water.forEach((pond) => {
    const left = pond.x - pond.width / 2;
    const right = pond.x + pond.width / 2;
    const opening = new Path2D();
    opening.moveTo(left, course.baseSurfaceAt(left) - 4);
    opening.quadraticCurveTo(left + 24, pond.surfaceY + 18, left + 52, pond.surfaceY);
    opening.lineTo(right - 52, pond.surfaceY);
    opening.quadraticCurveTo(right - 24, pond.surfaceY + 18, right, course.baseSurfaceAt(right) - 4);
    opening.lineTo(right, course.baseSurfaceAt(right) + pond.depth);
    opening.lineTo(left, course.baseSurfaceAt(left) + pond.depth);
    opening.closePath();
    ctx.fillStyle = '#3f8290'; ctx.fill(opening);
    ctx.fillStyle = '#59b7c0'; ctx.fillRect(left + 48, pond.surfaceY, pond.width - 96, 5);
    ctx.strokeStyle = '#b4e4df'; ctx.globalAlpha = .68; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(left + 62, pond.surfaceY + 13); ctx.quadraticCurveTo(pond.x, pond.surfaceY + 16, right - 65, pond.surfaceY + 12); ctx.stroke();
    ctx.globalAlpha = 1;
  });

  drawSurface(ctx, course);
  course.sand.forEach((patch) => {
    const y = course.surfaceAt(patch.x);
    ctx.strokeStyle = '#c8ad76'; ctx.lineWidth = 13; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(patch.x - patch.width / 2, y - 1); ctx.quadraticCurveTo(patch.x, y - patch.height, patch.x + patch.width / 2, y - 1); ctx.stroke();
    ctx.strokeStyle = '#dfc78f'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(patch.x - patch.width * .38, y - 3); ctx.quadraticCurveTo(patch.x, y - patch.height + 2, patch.x + patch.width * .38, y - 3); ctx.stroke();
  });

  const { x, rimY, floorY } = course.cup;
  ctx.fillStyle = '#312319';
  ctx.fillRect(x - 23, rimY - 2, 46, floorY - rimY + 3);
  ctx.fillStyle = '#211b16';
  ctx.beginPath(); ctx.ellipse(x, rimY + 1, 24, 7, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#8b5b32';
  ctx.beginPath(); ctx.ellipse(x, floorY, 19, 5, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#e7e2c4'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(x, rimY - 3); ctx.lineTo(x, rimY - 108); ctx.stroke();
  ctx.fillStyle = '#f24c3d';
  ctx.beginPath(); ctx.moveTo(x + 2, rimY - 106); ctx.lineTo(x + 55, rimY - 91); ctx.lineTo(x + 2, rimY - 76); ctx.closePath(); ctx.fill();

  ctx.fillStyle = '#5e7e43';
  ctx.beginPath(); ctx.ellipse(course.tee.x, course.tee.y + BALL_RADIUS + 7, 27, 5, 0, 0, TAU); ctx.fill();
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
  ctx.fillStyle = '#faf9ed'; ctx.strokeStyle = '#e5ead8'; ctx.lineWidth = 2;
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
  let dragStart = null;
  const particles = [];
  const resizeObserver = new ResizeObserver(resizeCanvas);
  resizeObserver.observe(canvas);

  function readBest() {
    try { return Math.max(0, Number(localStorage.getItem(HIGH_SCORE_KEY)) || 0); }
    catch { return 0; }
  }

  function newHole() {
    course = createCourse(holeNumber);
    ball = { x: course.tee.x, y: course.tee.y, vx: 0, vy: 0, moving: false, onGround: true, bounces: 0, rotation: 0 };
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

  function aimVector(pullX, pullY) {
    let x = pullX;
    let y = pullY;
    const length = Math.hypot(x, y) || 1;
    x /= length; y /= length;
    if (Math.abs(y) < .24) { x = Math.sign(x || 1) * .86; y = -.51; }
    const normalized = Math.hypot(x, y) || 1;
    return { x: x / normalized, y: y / normalized };
  }

  function onPointerDown(event) {
    if (ball.moving || holeTransition > 0 || dragging) return;
    const point = localPoint(event);
    event.preventDefault();
    dragging = true;
    dragStart = point;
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
    const dx = dragStart.x - pointer.x;
    const dy = dragStart.y - pointer.y;
    const length = Math.hypot(dx, dy);
    dragStart = null;
    if (length < 18) { pointer = null; return; }
    shotOrigin = { x: ball.x, y: ball.y };
    lie = { ...shotOrigin };
    strokeCount += 1;
    const pull = Math.min(188, length);
    const direction = aimVector(dx, dy);
    const onSand = Boolean(sandAt(course, ball.x));
    const speed = pull * 5.05 * (onSand ? .58 : 1);
    ball.vx = direction.x * speed;
    ball.vy = direction.y * speed;
    ball.moving = true;
    ball.onGround = false;
    ball.bounces = 0;
    ball.rotation = 0;
    trailClock = 0;
    pointer = null;
    spawnBurst(ball.x, ball.y, onSand ? '#cbb387' : '#91c8e8', 7, 105);
  }

  function onPointerCancel() {
    dragging = false;
    dragStart = null;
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

  function tryCatchCup(fromX, toX) {
    const { x, rimY, floorY, halfWidth } = course.cup;
    const left = x - halfWidth + 3;
    const right = x + halfWidth - 3;
    const crossedMouth = Math.max(Math.min(fromX, toX), left) <= Math.min(Math.max(fromX, toX), right);
    const insideMouth = ball.x >= left && ball.x <= right;
    const lowEnough = ball.y + BALL_RADIUS >= rimY - 4 && ball.y - BALL_RADIUS <= floorY;
    if ((!crossedMouth && !insideMouth) || !lowEnough) return false;
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed <= 980) {
      ball.x = x;
      ball.y = rimY + Math.min(12, Math.max(0, speed * .01));
      completeHole();
      return true;
    }
    const direction = Math.sign(toX - fromX) || Math.sign(ball.vx) || 1;
    ball.x = direction > 0 ? left - 1 : right + 1;
    ball.y = rimY - BALL_RADIUS - 1;
    ball.vx = -ball.vx * .32;
    ball.vy = -Math.abs(ball.vy) * .22;
    ball.onGround = true;
    ball.bounces += 1;
    spawnBurst(ball.x, rimY, '#c7d6b0', 5, 60, .32);
    return true;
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
    if (trailClock <= 0) {
      trailClock = ball.onGround ? .065 : .038;
      particles.push({ x: ball.x, y: ball.y, vx: -ball.vx * .015, vy: -ball.vy * .015, life: .42, max: .42, color: ball.onGround ? '#e5edda' : '#ffffff', size: ball.onGround ? 2.4 : 3 });
    }

    ball.vx += course.wind.x * course.wind.strength * dt;
    ball.vy += course.wind.y * course.wind.strength * dt;
    ball.rotation += ball.vx / BALL_RADIUS * dt;
    if (!ball.onGround) {
      ball.vy += GRAVITY * dt;
      ball.vx *= Math.exp(-.085 * dt);
      ball.vy *= Math.exp(-.028 * dt);
      const previousX = ball.x;
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;

      const pond = waterAt(course, ball.x);
      if (pond && ball.y + BALL_RADIUS >= pond.surfaceY) { resetWater(pond); return; }
      if (ball.x < -BALL_RADIUS || ball.x > WIDTH + BALL_RADIUS || ball.y > HEIGHT + BALL_RADIUS) { invalidateShot(); return; }

      if (tryCatchCup(previousX, ball.x)) return;

      const overCup = Math.abs(ball.x - course.cup.x) < course.cup.halfWidth + BALL_RADIUS;
      if (!pond && !overCup && ball.y + BALL_RADIUS >= course.surfaceAt(ball.x)) {
        ball.y = course.surfaceAt(ball.x) - BALL_RADIUS;
        const sand = sandAt(course, ball.x);
        spawnBurst(ball.x, ball.y + BALL_RADIUS, sand ? '#d1b987' : '#b6d588', sand ? 11 : 8, sand ? 110 : 85, .6);
        if (ball.vy > 150 && ball.bounces < 2) {
          ball.vy = -ball.vy * (sand ? .16 : .31);
          ball.vx *= sand ? .78 : .88;
          ball.bounces += 1;
        } else {
          ball.vy = 0;
          ball.onGround = true;
        }
      } else if (overCup && ball.y + BALL_RADIUS >= course.cup.rimY - 4 && ball.y < course.cup.floorY) {
        if (tryCatchCup(previousX, ball.x)) return;
      }
    }

    if (ball.onGround) {
      ball.vy = 0;
      const pond = waterAt(course, ball.x);
      if (pond) { resetWater(pond); return; }
      const previousX = ball.x;
      const slope = (course.surfaceAt(ball.x + 5) - course.surfaceAt(ball.x - 5)) / 10;
      const slopeForce = slope * GRAVITY * .62;
      ball.vx += slopeForce * dt;
      const sand = sandAt(course, ball.x);
      const rollingResistance = sand ? 470 : 205;
      if (Math.abs(ball.vx) > 0) {
        const resistance = rollingResistance * dt;
        ball.vx = Math.sign(ball.vx) * Math.max(0, Math.abs(ball.vx) - resistance);
      }
      ball.x += ball.vx * dt;
      ball.y = course.surfaceAt(ball.x) - BALL_RADIUS;
      if (ball.x < -BALL_RADIUS || ball.x > WIDTH + BALL_RADIUS) { invalidateShot(); return; }
      if (tryCatchCup(previousX, ball.x)) return;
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
    roundedRect(ctx, WIDTH / 2 - 92, 24, 184, 66, 16); ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#c0ced0'; ctx.font = '700 12px Segoe UI, sans-serif'; ctx.fillText('WIND', WIDTH / 2, 48);
    ctx.fillStyle = '#f4f8ef'; ctx.font = '700 21px Segoe UI, sans-serif';
    const text = course.wind.level === 0 ? 'NO WIND' : course.wind.glyph.repeat(course.wind.level);
    ctx.fillText(text, WIDTH / 2, 76);
  }

  function drawHud() {
    drawWind();
    ctx.save();
    ctx.textAlign = 'right';
    ctx.fillStyle = '#111c27e8'; roundedRect(ctx, WIDTH - 230, 24, 205, 66, 14); ctx.fill();
    ctx.fillStyle = '#a9bbc6'; ctx.font = '700 13px Segoe UI, sans-serif'; ctx.fillText(`HOLE ${holeNumber}`, WIDTH - 43, 49);
    ctx.fillStyle = '#fff'; ctx.font = '700 22px Segoe UI, sans-serif'; ctx.fillText(`${points}  ·  BEST ${best}`, WIDTH - 43, 77);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#111c27e8'; roundedRect(ctx, 24, 24, 150, 48, 13); ctx.fill();
    ctx.fillStyle = '#eff6fa'; ctx.font = '700 14px Segoe UI, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(strokeCount === 1 ? '1 SHOT' : `${strokeCount} SHOTS`, 45, 54);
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
    ctx.fillStyle = `rgba(16, 30, 17, ${Math.max(.08, .25 - height / 700)})`;
    ctx.beginPath(); ctx.ellipse(ball.x, shadowY, 9 + Math.min(15, height * .035), 3 + Math.min(4, height * .01), 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fffef1'; ctx.strokeStyle = '#dbe3d0'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(ball.x, ball.y, BALL_RADIUS, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.save(); ctx.translate(ball.x, ball.y); ctx.rotate(ball.rotation);
    ctx.fillStyle = '#c8d0c0';
    ctx.beginPath(); ctx.ellipse(-3, -2, 2.6, 1.5, -.35, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(3.2, 2.7, 1.8, 1.2, .5, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function drawAim() {
    if (!dragging || !pointer || !dragStart) return;
    const pullX = dragStart.x - pointer.x;
    const pullY = dragStart.y - pointer.y;
    const pull = Math.hypot(pullX, pullY);
    if (pull < 12) return;
    const direction = aimVector(pullX, pullY);
    const length = 68 + Math.min(68, pull * .24);
    const startX = ball.x + direction.x * 15;
    const startY = ball.y + direction.y * 15;
    const endX = ball.x + direction.x * length;
    const endY = ball.y + direction.y * length;
    ctx.save();
    ctx.strokeStyle = '#fffde5'; ctx.fillStyle = '#fffde5'; ctx.lineWidth = 4;
    ctx.lineCap = 'round'; ctx.shadowColor = '#172712'; ctx.shadowBlur = 8;
    ctx.beginPath(); ctx.moveTo(startX, startY); ctx.lineTo(endX, endY); ctx.stroke();
    const angle = Math.atan2(direction.y, direction.x);
    ctx.beginPath(); ctx.moveTo(endX, endY);
    ctx.lineTo(endX - Math.cos(angle - .48) * 17, endY - Math.sin(angle - .48) * 17);
    ctx.lineTo(endX - Math.cos(angle + .48) * 17, endY - Math.sin(angle + .48) * 17);
    ctx.closePath(); ctx.fill();
    ctx.restore();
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
      ctx.fillStyle = '#173022e8'; roundedRect(ctx, WIDTH / 2 - 205, HEIGHT - 72, 410, 48, 14); ctx.fill();
      ctx.fillStyle = '#f5f5e8'; ctx.font = '700 14px Segoe UI, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(dragging ? 'RELEASE TO SHOOT' : 'DRAG FROM ANYWHERE · RELEASE TO SHOOT', WIDTH / 2, HEIGHT - 42);
    }
    drawAim();
    if (dragging && pointer) {
      ctx.strokeStyle = '#f7ffe4b8'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(pointer.x, pointer.y, 10, 0, TAU); ctx.stroke();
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
    points = 0; holeNumber = 1; particles.length = 0; notice = ''; noticeTimer = 0; dragging = false; dragStart = null; pointer = null;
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
