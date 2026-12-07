const WIDTH = 1600;
const HEIGHT = 900;
const BALL_RADIUS = 9;
const GRAVITY = 1050;
const HIGH_SCORE_KEY = 'airplane.golf.highscore.v1';
const TAU = Math.PI * 2;
const CUP_CAPTURE_SPEED = 560;
const MAX_PHYSICS_STEP_DISTANCE = 7;
const COURSE_THEMES = [
  { skyTop: '#72c9e1', skyMid: '#addfec', skyBottom: '#e5f2d4', farMountain: '#8fc7c2', nearMountain: '#76aaa2', grassDeep: '#496536', grassMid: '#62973c', grassBright: '#9bcf49', earth: '#70402c', earthLayer: '#78452c', earthLine: '#8d5634', cupLip: '#344b25' },
  { skyTop: '#f49b70', skyMid: '#f8c88d', skyBottom: '#f3e1bd', farMountain: '#c88f83', nearMountain: '#98847c', grassDeep: '#49643a', grassMid: '#6c9344', grassBright: '#a8c854', earth: '#66402f', earthLayer: '#754632', earthLine: '#946049', cupLip: '#394b25' },
  { skyTop: '#729bd1', skyMid: '#b6d3e8', skyBottom: '#ecf0d4', farMountain: '#99b8b4', nearMountain: '#719992', grassDeep: '#435f38', grassMid: '#608a3d', grassBright: '#91c34c', earth: '#633d2b', earthLayer: '#74472f', earthLine: '#8b5b3e', cupLip: '#314724' }
];

function makeRandom(seed) {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x100000000;
  };
}

function createCourse(holeNumber, random = Math.random) {
  const difficulty = Math.min(1, Math.max(0, (holeNumber - 1) / 24));
  const profiles = [
    [0, 0, 0, 155, 155, 155, 250, 315, 250, 140, 90, 0],
    [15, 15, 15, 145, 145, 75, 75, 215, 285, 210, 70, 0],
    [-15, -15, -15, 185, 250, 155, 155, 260, 320, 235, 105, 0],
    [20, 20, 20, 170, 170, 280, 220, 300, 330, 235, 65, 0],
    [0, 0, 0, 215, 215, 105, 170, 295, 300, 170, 80, 0],
    [10, 10, 10, 180, 180, 105, 205, 280, 165, 235, 125, 0],
    [-10, -10, -10, 160, 270, 200, 105, 210, 315, 225, 80, 0],
    [20, 20, 20, 225, 280, 145, 210, 315, 250, 125, 55, 0]
  ];
  const profileCount = Math.min(profiles.length, 4 + Math.floor(difficulty * 4));
  const profile = profiles[Math.floor(random() * profileCount)];
  const elevationScale = .86 + difficulty * .34;
  const theme = COURSE_THEMES[Math.floor(random() * COURSE_THEMES.length)];
  const flatY = 480 + random() * 60 + difficulty * 15;
  const nodes = Array.from({ length: 16 }, (_, index) => {
    const offset = index < profile.length ? profile[index] : 0;
    return {
      x: -80 + index * (WIDTH + 160) / 15,
      y: index >= 12 ? flatY : Math.max(420, Math.min(815, flatY + offset * elevationScale))
    };
  });
  const samples = nodes;

  const baseSurfaceAt = (x) => {
    const index = Math.max(0, Math.min(samples.length - 1, (x + 80) / (WIDTH + 160) * (samples.length - 1)));
    const low = Math.floor(index);
    const high = Math.min(samples.length - 1, low + 1);
    const mix = index - low;
    return samples[low].y + (samples[high].y - samples[low].y) * mix;
  };
  const cupX = 1340 + random() * 205 + difficulty * 20;
  const baseCupY = flatY;
  const cupDepth = 118;
  const cupHalfWidth = 27;
  const surfaceAt = baseSurfaceAt;
  const surfaceSamples = samples.map((point) => ({ x: point.x, y: surfaceAt(point.x) }));

  const clouds = [];
  for (let index = 0; index < 5; index += 1) {
    clouds.push({ x: random() * WIDTH, y: 95 + random() * 210, width: 46 + random() * 60, speed: 5 + random() * 8 });
  }
  const windDirection = random() < .5 ? -1 : 1;
  let windLevel = Math.floor(random() * 4);
  if (difficulty > .35 && random() < difficulty * .65) windLevel = Math.min(3, windLevel + 1);
  const earth = new Path2D();
  earth.moveTo(surfaceSamples[0].x, surfaceSamples[0].y);
  surfaceSamples.forEach((point) => earth.lineTo(point.x, point.y));
  earth.lineTo(WIDTH + 120, HEIGHT + 20);
  earth.lineTo(-120, HEIGHT + 20);
  earth.closePath();
  const cup = { x: cupX, y: baseCupY, rimY: baseCupY, floorY: baseCupY + cupDepth, halfWidth: cupHalfWidth };
  const teeX = 70 + random() * 35;
  const tee = { x: teeX, y: surfaceAt(teeX) - BALL_RADIUS };
  return {
    samples: surfaceSamples, earth, baseSurfaceAt, surfaceAt, cup, tee, clouds, theme,
    wind: { x: windDirection, y: 0, glyph: windDirection < 0 ? '←' : '→', strength: [0, 0, 8, 15][windLevel], level: windLevel }
  };
}

function drawSurface(ctx, course) {
  const theme = course.theme;
  const drawBand = (offset, width, color) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = 'miter';
    ctx.lineCap = 'butt';
    const leftEdge = course.cup.x - course.cup.halfWidth;
    const rightEdge = course.cup.x + course.cup.halfWidth;
    const drawRun = (startX, endX, points) => {
      ctx.beginPath();
      ctx.moveTo(startX, course.surfaceAt(startX) + offset);
      points.forEach((point) => ctx.lineTo(point.x, point.y + offset));
      ctx.lineTo(endX, course.surfaceAt(endX) + offset);
      ctx.stroke();
    };
    const firstX = course.samples[0].x;
    const lastX = course.samples[course.samples.length - 1].x;
    drawRun(firstX, leftEdge, course.samples.filter((point) => point.x > firstX && point.x < leftEdge));
    drawRun(rightEdge, lastX, course.samples.filter((point) => point.x > rightEdge && point.x < lastX));
  };
  drawBand(32, 64, theme.grassDeep);
  drawBand(25, 50, theme.grassMid);
  drawBand(18, 36, theme.grassBright);
}

function drawCourse(ctx, course, flagSinkProgress = 0) {
  const theme = course.theme;
  const sky = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  sky.addColorStop(0, theme.skyTop);
  sky.addColorStop(.68, theme.skyMid);
  sky.addColorStop(1, theme.skyBottom);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  const mountain = (points, color) => {
    ctx.beginPath(); ctx.moveTo(0, HEIGHT);
    points.forEach(([x, y]) => ctx.lineTo(x, y));
    ctx.lineTo(WIDTH, HEIGHT); ctx.closePath(); ctx.fillStyle = color; ctx.fill();
  };
  mountain([[0, 470], [120, 356], [242, 428], [410, 304], [548, 435], [720, 338], [895, 452], [1085, 315], [1260, 430], [1440, 345], [1600, 440]], theme.farMountain);
  mountain([[0, 520], [180, 420], [355, 494], [525, 388], [720, 504], [920, 408], [1115, 482], [1300, 390], [1470, 480], [1600, 420]], theme.nearMountain);
  course.clouds.forEach((cloud) => {
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    ctx.beginPath();
    ctx.ellipse(cloud.x, cloud.y, cloud.width * .48, 13, 0, 0, TAU);
    ctx.ellipse(cloud.x - cloud.width * .24, cloud.y + 1, cloud.width * .28, 11, 0, 0, TAU);
    ctx.ellipse(cloud.x + cloud.width * .2, cloud.y - 4, cloud.width * .31, 15, 0, 0, TAU);
    ctx.fill();
  });

  ctx.fillStyle = theme.earth;
  ctx.fill(course.earth);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(course.samples[0].x, course.samples[0].y + 44);
  course.samples.forEach((point) => ctx.lineTo(point.x, point.y + 48));
  ctx.lineTo(WIDTH + 100, HEIGHT + 20); ctx.lineTo(-100, HEIGHT + 20); ctx.closePath();
  ctx.clip();
  ctx.fillStyle = theme.earthLayer;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.globalAlpha = .4;
  ctx.strokeStyle = theme.earthLine;
  ctx.lineWidth = 5;
  for (let row = 0; row < 4; row += 1) {
    const y = 600 + row * 73;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(WIDTH, y + 16); ctx.stroke();
  }
  ctx.restore();

  drawSurface(ctx, course);

  const { x, rimY, floorY } = course.cup;
  ctx.fillStyle = '#261a16';
  ctx.fillRect(x - course.cup.halfWidth, rimY - 2, course.cup.halfWidth * 2, floorY - rimY + 5);
  ctx.fillStyle = '#101214';
  ctx.fillRect(x - course.cup.halfWidth + 7, rimY + 8, course.cup.halfWidth * 2 - 14, floorY - rimY - 10);
  ctx.fillStyle = '#43291d';
  ctx.fillRect(x - course.cup.halfWidth + 7, floorY - 10, course.cup.halfWidth * 2 - 14, 10);
  ctx.strokeStyle = theme.cupLip;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x - course.cup.halfWidth, rimY);
  ctx.lineTo(x - course.cup.halfWidth, floorY);
  ctx.lineTo(x + course.cup.halfWidth, floorY);
  ctx.lineTo(x + course.cup.halfWidth, rimY);
  ctx.stroke();
  const flagDrop = Math.max(0, Math.min(1, flagSinkProgress)) * 126;
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, WIDTH, rimY); ctx.clip();
  const flagBase = rimY - 3 + flagDrop;
  const flagTop = rimY - 108 + flagDrop;
  ctx.strokeStyle = '#e7e2c4'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(x, flagBase); ctx.lineTo(x, flagTop); ctx.stroke();
  ctx.fillStyle = '#f24c3d';
  ctx.beginPath(); ctx.moveTo(x + 2, flagTop + 2); ctx.lineTo(x + 55, flagTop + 17); ctx.lineTo(x + 2, flagTop + 32); ctx.closePath(); ctx.fill();
  ctx.restore();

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
  let gameOver = false;
  let dragging = false;
  let pointer = null;
  let lastFrame = 0;
  let raf = 0;
  let closed = false;
  let notice = '';
  let noticeTimer = 0;
  let holeTransition = 0;
  let flagSinkProgress = 0;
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
    gameOver = false;
    trailClock = 0;
    holeTransition = 0;
    flagSinkProgress = 0;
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
    if (Math.abs(y) < .24) { x = Math.sign(x || 1) * .98; y = -.2; }
    const normalized = Math.hypot(x, y) || 1;
    return { x: x / normalized, y: y / normalized };
  }

  function onPointerDown(event) {
    if (ball.moving || holeTransition > 0 || dragging || gameOver) return;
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
    const pull = Math.min(225, length);
    const direction = aimVector(dx, dy);
    const speed = pull * 5.8;
    ball.vx = direction.x * speed;
    ball.vy = direction.y * speed;
    ball.moving = true;
    ball.onGround = false;
    ball.bounces = 0;
    ball.rotation = 0;
    trailClock = 0;
    pointer = null;
    spawnBurst(ball.x, ball.y, '#b6d588', 7, 105);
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
    flagSinkProgress = 0;
  }

  function tryCatchCup(fromX, toX, fromY, toY) {
    const { x, rimY, floorY, halfWidth } = course.cup;
    const captureHalfWidth = halfWidth - 7 - BALL_RADIUS;
    const left = x - captureHalfWidth;
    const right = x + captureHalfWidth;
    const crossedMouth = Math.max(Math.min(fromX, toX), left) <= Math.min(Math.max(fromX, toX), right);
    if (!crossedMouth) return false;
    const dx = toX - fromX;
    const t = Math.abs(dx) > .001 ? Math.max(0, Math.min(1, (x - fromX) / dx)) : .5;
    const crossingY = fromY + (toY - fromY) * t;
    const descendingIntoCup = ball.onGround || toY > fromY + .15;
    const insideCaptureZone = descendingIntoCup && crossingY >= rimY - BALL_RADIUS && crossingY <= floorY + BALL_RADIUS;
    if (!insideCaptureZone) return false;
    const approachSpeed = Math.hypot(ball.vx, ball.vy);
    if (approachSpeed > CUP_CAPTURE_SPEED) {
      const direction = Math.sign(dx || ball.vx || 1);
      ball.x = x + direction * (captureHalfWidth + BALL_RADIUS + 1);
      ball.y = rimY - BALL_RADIUS - 1;
      ball.vy = -Math.min(300, 100 + approachSpeed * .16);
      ball.onGround = false;
      ball.bounces += 1;
      spawnBurst(ball.x, rimY, '#e5c882', 5, 70, .38);
      return true;
    }
    ball.x = x;
    ball.y = rimY + 36;
    completeHole();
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

  function updateBallStep(dt) {
    ball.vx += course.wind.x * course.wind.strength * dt;
    ball.vy += course.wind.y * course.wind.strength * dt;
    ball.rotation += ball.vx / BALL_RADIUS * dt;
    if (!ball.onGround) {
      ball.vy += GRAVITY * dt;
      ball.vx *= Math.exp(-.16 * dt);
      ball.vy *= Math.exp(-.028 * dt);
      const previousX = ball.x;
      const previousY = ball.y;
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;

      if (ball.x < -BALL_RADIUS || ball.x > WIDTH + BALL_RADIUS || ball.y > HEIGHT + BALL_RADIUS) {
        invalidateShot();
        return;
      }
      if (tryCatchCup(previousX, ball.x, previousY, ball.y)) return;

      const overCup = Math.abs(ball.x - course.cup.x) < course.cup.halfWidth + BALL_RADIUS;
      if (!overCup && ball.y + BALL_RADIUS >= course.surfaceAt(ball.x)) {
        ball.y = course.surfaceAt(ball.x) - BALL_RADIUS;
        spawnBurst(ball.x, ball.y + BALL_RADIUS, '#b6d588', 8, 85, .6);
        const slope = (course.surfaceAt(ball.x + 7) - course.surfaceAt(ball.x - 7)) / 14;
        const normalLength = Math.hypot(slope, 1);
        const normalX = slope / normalLength;
        const normalY = -1 / normalLength;
        const normalSpeed = ball.vx * normalX + ball.vy * normalY;
        if (normalSpeed < -125 && ball.bounces < 3) {
          const restitution = .64;
          ball.vx -= (1 + restitution) * normalSpeed * normalX;
          ball.vy -= (1 + restitution) * normalSpeed * normalY;
          ball.vx *= .96;
          ball.bounces += 1;
        } else {
          ball.vy = 0;
          ball.onGround = true;
        }
      } else if (overCup && ball.y + BALL_RADIUS >= course.cup.rimY - 4 && ball.y < course.cup.floorY) {
        if (tryCatchCup(previousX, ball.x, previousY, ball.y)) return;
      }
    }

    if (ball.onGround) {
      ball.vy = 0;
      const previousX = ball.x;
      const previousY = ball.y;
      const slope = (course.surfaceAt(ball.x + 8) - course.surfaceAt(ball.x - 8)) / 16;
      const slopeAcceleration = GRAVITY * slope / (1 + slope * slope);
      ball.vx += slopeAcceleration * dt;
      const rollingDrag = 45 + Math.abs(ball.vx) * .12;
      const friction = rollingDrag * dt;
      if (Math.abs(ball.vx) > 0) {
        ball.vx = Math.sign(ball.vx) * Math.max(0, Math.abs(ball.vx) - friction);
      }
      ball.x += ball.vx * dt;
      ball.y = course.surfaceAt(ball.x) - BALL_RADIUS;
      if (ball.x < -BALL_RADIUS || ball.x > WIDTH + BALL_RADIUS) {
        invalidateShot();
        return;
      }
      if (tryCatchCup(previousX, ball.x, previousY, ball.y)) return;
      if (Math.abs(ball.vx) < 8 && Math.abs(slopeAcceleration) <= 45) {
        ball.vx = 0;
        ball.moving = false;
        lie = { x: ball.x, y: ball.y };
        if (strokeCount >= 3) {
          gameOver = true;
          showNotice('OUT OF SHOTS');
        } else showNotice('BALL STOPPED');
      }
    }
  }

  function update(dt) {
    noticeTimer = Math.max(0, noticeTimer - dt);
    updateParticles(dt);
    course.clouds.forEach((cloud) => {
      cloud.x += cloud.speed * dt;
      if (cloud.x > WIDTH + cloud.width) cloud.x = -cloud.width;
    });
    if (holeTransition > 0) {
      flagSinkProgress = Math.min(1, flagSinkProgress + dt / .82);
      holeTransition -= dt;
      if (holeTransition <= 0) { holeNumber += 1; newHole(); }
    }
    if (!ball.moving || holeTransition > 0 || gameOver) return;

    trailClock -= dt;
    if (trailClock <= 0) {
      trailClock = ball.onGround ? .065 : .038;
      particles.push({ x: ball.x, y: ball.y, vx: -ball.vx * .015, vy: -ball.vy * .015, life: .42, max: .42, color: ball.onGround ? '#e5edda' : '#ffffff', size: ball.onGround ? 2.4 : 3 });
    }

    const distance = Math.max(Math.abs(ball.vx), Math.abs(ball.vy)) * dt;
    const stepCount = Math.max(1, Math.ceil(distance / MAX_PHYSICS_STEP_DISTANCE));
    const step = dt / stepCount;
    for (let index = 0; index < stepCount && ball.moving && holeTransition <= 0 && !gameOver; index += 1) {
      updateBallStep(step);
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
    ctx.fillText(`${strokeCount} / 3 SHOTS`, 45, 54);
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

  function drawPowerMeter() {
    if (!dragging || !pointer || !dragStart) return;
    const pull = Math.hypot(dragStart.x - pointer.x, dragStart.y - pointer.y);
    const amount = Math.min(1, pull / 225);
    const x = WIDTH / 2 - 165;
    const y = HEIGHT - 128;
    ctx.save();
    ctx.fillStyle = '#111c27ed';
    roundedRect(ctx, x, y, 330, 34, 11);
    ctx.fill();
    ctx.fillStyle = '#eaf2e5';
    ctx.font = '700 11px Segoe UI, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('POWER', x + 14, y + 17);
    ctx.fillStyle = 'rgba(255,255,255,.14)';
    roundedRect(ctx, x + 75, y + 13, 190, 8, 4);
    ctx.fill();
    const gradient = ctx.createLinearGradient(x + 75, y, x + 265, y);
    gradient.addColorStop(0, '#8ecb52');
    gradient.addColorStop(.68, '#e6c454');
    gradient.addColorStop(1, '#f17852');
    ctx.fillStyle = gradient;
    if (amount > 0) {
      roundedRect(ctx, x + 75, y + 13, 190 * amount, 8, 4);
      ctx.fill();
    }
    ctx.textAlign = 'right';
    ctx.fillStyle = '#f7f8ee';
    ctx.fillText(Math.round(amount * 100) + '%', x + 315, y + 17);
    ctx.restore();
  }

  function render() {
    ctx.setTransform(canvas.width / WIDTH, 0, 0, canvas.height / HEIGHT, 0, 0);
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    drawCourse(ctx, course, flagSinkProgress);
    if (holeTransition > 0) {
      const transitionProgress = 1 - holeTransition / 1.2;
      ctx.fillStyle = `rgba(12, 20, 29, ${Math.sin(transitionProgress * Math.PI) * .24})`;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
    }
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
    drawPowerMeter();
    if (dragging && pointer) {
      ctx.strokeStyle = '#f7ffe4b8'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(pointer.x, pointer.y, 10, 0, TAU); ctx.stroke();
    }
    if (gameOver) {
      ctx.fillStyle = 'rgba(10, 18, 14, .68)';
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
      ctx.fillStyle = '#17251c'; roundedRect(ctx, WIDTH / 2 - 220, HEIGHT / 2 - 106, 440, 212, 18); ctx.fill();
      ctx.strokeStyle = '#a0ca66'; ctx.lineWidth = 2;
      roundedRect(ctx, WIDTH / 2 - 220, HEIGHT / 2 - 106, 440, 212, 18); ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f7f5e9'; ctx.font = '800 40px Segoe UI, sans-serif'; ctx.fillText('OUT OF SHOTS', WIDTH / 2, HEIGHT / 2 - 28);
      ctx.fillStyle = '#d1e0c0'; ctx.font = '700 22px Segoe UI, sans-serif'; ctx.fillText(`SCORE  ${points}`, WIDTH / 2, HEIGHT / 2 + 18);
      ctx.fillStyle = '#a9b9a0'; ctx.font = '600 15px Segoe UI, sans-serif'; ctx.fillText('PRESS RESTART TO TRY AGAIN', WIDTH / 2, HEIGHT / 2 + 61);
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
