(() => {
  'use strict';

  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const $ = (id) => document.getElementById(id);
  const mapCards = [...document.querySelectorAll('.map-card')];
  const timerInput = $('timerSetting');
  const roundsInput = $('roundSetting');
  const players = [
    { id: 1, x: 18, y: 51, vx: 0, vy: 0, color: '#fb6859', trail: [], onIce: false },
    { id: 2, x: 82, y: 49, vx: 0, vy: 0, color: '#70b9ff', trail: [], onIce: false }
  ];

  // Each map is a square, top-down arena described in 0–100 world units.
  // Maps are data-driven so future side-view collections can add their own renderer.
  const maps = {
    flats: {
      id: 'flats', name: 'FLATS', movement: 'QUICK FEET', surface: 'sand',
      iceBounds: null,
      walls: [
        { x: 9, y: 10, w: 23, h: 3.2 }, { x: 9, y: 10, w: 3.2, h: 23 },
        { x: 68, y: 10, w: 23, h: 3.2 }, { x: 87.8, y: 10, w: 3.2, h: 23 },
        { x: 9, y: 86.8, w: 23, h: 3.2 }, { x: 9, y: 67, w: 3.2, h: 23 },
        { x: 68, y: 86.8, w: 23, h: 3.2 }, { x: 87.8, y: 67, w: 3.2, h: 23 }
      ],
      platforms: []
    },
    ice: {
      id: 'ice', name: 'ICE', movement: 'SLIDE & STEER', surface: 'sand',
      iceBounds: { x: 22, y: 22, w: 56, h: 56 },
      // Five independent islands. Ice separates every platform from its neighbors,
      // the tile edges, and all corner walls.
      platforms: [
        { x: 46, y: 46, w: 8, h: 8, label: 'CORE' },
        { x: 46.5, y: 31, w: 7, h: 6, label: 'NORTH' },
        { x: 46.5, y: 63, w: 7, h: 6, label: 'SOUTH' },
        { x: 31, y: 46.5, w: 6, h: 7, label: 'WEST' },
        { x: 63, y: 46.5, w: 6, h: 7, label: 'EAST' }
      ],
      walls: [
        { x: 9, y: 10, w: 23, h: 3.2 }, { x: 9, y: 10, w: 3.2, h: 23 },
        { x: 68, y: 10, w: 23, h: 3.2 }, { x: 87.8, y: 10, w: 3.2, h: 23 },
        { x: 9, y: 86.8, w: 23, h: 3.2 }, { x: 9, y: 67, w: 3.2, h: 23 },
        { x: 68, y: 86.8, w: 23, h: 3.2 }, { x: 87.8, y: 67, w: 3.2, h: 23 }
      ]
    },
    lava: {
      id: 'lava', name: 'LAVA', movement: 'WATCH YOUR STEP', surface: 'lava',
      iceBounds: null,
      platforms: [],
      walls: []
    }
  };

  const game = {
    map: 'flats', timerLength: 10, remaining: 10, target: 5,
    scores: [0, 0], round: 0, holder: Math.random() < 0.5 ? 0 : 1,
    active: false, inMatch: false, paused: false, matchOver: false,
    handoffReadyAt: 0, touchArmed: true, simTime: 0, lavaTime: 0,
    lavaTiles: Array(64).fill(null), lastLavaPickSecond: -1, lavaFall: null, bombBlast: null,
    lastFrame: 0, lastBeepSecond: null, nextRoundAt: null,
    particles: [], sound: true, audio: null, warmupRemaining: 0, goUntil: 0,
    lastWarmupSecond: null, modalPrimaryAction: null, modalSecondaryAction: null
  };
  const heldKeys = new Set();
  const TAU = Math.PI * 2;
  const arenaSize = 100;

  function setMap(name) {
    if (!maps[name]) return;
    if (name === 'lava' && game.map !== 'lava') {
      game.lavaTime = 0;
      game.lavaTiles.fill(null);
      game.lastLavaPickSecond = -1;
    }
    game.map = name;
    mapCards.forEach((card) => {
      const selected = card.dataset.map === name;
      card.classList.toggle('selected', selected);
      card.setAttribute('aria-pressed', String(selected));
    });
  }

  function configChanged() {
    game.timerLength = Number(timerInput.value);
    game.target = Number(roundsInput.value);
    $('timerSettingValue').textContent = String(game.timerLength);
    $('roundSettingValue').textContent = String(game.target);
    if (!game.active && !game.matchOver) {
      game.remaining = game.timerLength;
      updateHud();
    }
  }

  function resetPlayers() {
    Object.assign(players[0], { x: 18, y: 51, vx: 0, vy: 0, trail: [], onIce: false });
    Object.assign(players[1], { x: 82, y: 49, vx: 0, vy: 0, trail: [], onIce: false });
  }

  function enterGame() {
    $('setupScreen').classList.add('is-hidden');
    $('gameScreen').classList.remove('is-hidden');
    $('gameArena').prepend(canvas);
    window.airplane?.setFullscreen(true);
  }

  function returnToSetup() {
    game.active = false;
    game.inMatch = false;
    game.paused = false;
    game.matchOver = false;
    game.scores = [0, 0];
    game.round = 0;
    game.remaining = game.timerLength;
    game.nextRoundAt = null;
    game.warmupRemaining = 0;
    game.particles = [];
    game.lavaFall = null;
    game.bombBlast = null;
    resetPlayers();
    $('gameModal').classList.add('is-hidden');
    $('roundCountdown').className = 'round-countdown';
    $('roundResult').classList.remove('visible');
    $('setupCanvasSlot').append(canvas);
    $('gameScreen').classList.add('is-hidden');
    $('setupScreen').classList.remove('is-hidden');
    window.airplane?.setFullscreen(false);
    updateHud();
  }

  function startMatch() {
    enterGame();
    game.inMatch = true;
    game.scores = [0, 0];
    game.round = 0;
    game.matchOver = false;
    game.nextRoundAt = null;
    startRound();
  }

  function startRound() {
    game.round += 1;
    game.holder = Math.random() < 0.5 ? 0 : 1;
    game.remaining = game.timerLength;
    game.active = false;
    game.paused = false;
    game.handoffReadyAt = game.simTime + 2.5;
    game.touchArmed = true;
    game.lastBeepSecond = null;
    game.lastWarmupSecond = 2;
    game.warmupRemaining = 2;
    game.lavaTime = 0;
    game.lavaTiles.fill(null);
    game.lastLavaPickSecond = -1;
    game.lavaFall = null;
    game.bombBlast = null;
    game.goUntil = 0;
    game.nextRoundAt = null;
    game.particles = [];
    resetPlayers();
    $('gameModal').classList.add('is-hidden');
    $('roundResult').classList.remove('visible');
    $('roundCountdown').textContent = '2';
    $('roundCountdown').className = 'round-countdown visible';
    updateHud();
    tone(430, 0.09, 'sine', 0.035);
  }

  function togglePause() {
    if (!game.inMatch || game.matchOver || game.round === 0) return;
    if (game.paused) {
      game.paused = false;
      $('gameModal').classList.add('is-hidden');
      return;
    }
    game.paused = true;
    showGameModal('PAUSED', 'Round paused.', 'RESUME', togglePause, 'SETTINGS', returnToSetup);
  }

  function finishRound(loserIndex = game.holder, cause = 'bomb') {
    if (!game.active) return;
    game.active = false;
    game.lavaFall = null;
    if (loserIndex === null) {
      game.remaining = 0;
      game.particles = [];
      showRoundResult('BOTH PLAYERS FELL — NO POINT');
      game.nextRoundAt = game.simTime + 1.35;
      updateHud();
      return;
    }
    const winner = 1 - loserIndex;
    game.scores[winner] += 1;
    game.remaining = 0;
    if (cause !== 'bomb') game.particles = [];
    const victim = players[loserIndex];
    const burstCount = cause === 'bomb' ? 34 : 76;
    for (let i = 0; i < burstCount; i += 1) {
      const angle = Math.random() * TAU;
      const speed = 9 + Math.random() * 40;
      game.particles.push({ x: victim.x, y: victim.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: .45 + Math.random() * .75, maxLife: .45 + Math.random() * .75, size: .25 + Math.random() * .8, hue: cause === 'lava' ? (Math.random() < .55 ? 22 : 7) : (Math.random() < .62 ? 35 : 11) });
    }
    if (cause !== 'bomb') {
      $('gameArena').classList.remove('shake');
      void $('gameArena').offsetWidth;
      $('gameArena').classList.add('shake');
      tone(95, 0.45, 'sawtooth', 0.07);
      setTimeout(() => tone(54, 0.35, 'sine', 0.06), 75);
    }
    updateHud();

    if (game.scores[winner] >= game.target) {
      game.matchOver = true;
      showGameModal(`PLAYER ${winner + 1} WINS`, `${game.scores[0]} — ${game.scores[1]}`, 'PLAY AGAIN', startMatch, 'SETTINGS', returnToSetup);
      return;
    }
    showRoundResult(cause === 'lava' ? `PLAYER ${loserIndex + 1} FELL — PLAYER ${winner + 1} SCORES` : `PLAYER ${winner + 1} SCORES`);
    game.nextRoundAt = game.simTime + 1.35;
  }

  function createBombBurst(playerIndex) {
    const victim = players[playerIndex];
    game.particles = [];
    for (let i = 0; i < 70; i += 1) {
      const angle = Math.random() * TAU;
      const smoke = i < 22;
      const debris = i >= 22 && i < 48;
      const speed = smoke ? 5 + Math.random() * 18 : debris ? 18 + Math.random() * 42 : 35 + Math.random() * 70;
      const life = smoke ? .8 + Math.random() * .52 : debris ? .62 + Math.random() * .35 : .35 + Math.random() * .42;
      game.particles.push({
        x: victim.x,
        y: victim.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (smoke ? 8 + Math.random() * 12 : 0),
        life,
        maxLife: life,
        size: smoke ? .5 + Math.random() * .75 : debris ? .35 + Math.random() * .58 : .2 + Math.random() * .36,
        kind: smoke ? 'smoke' : debris ? 'debris' : 'spark',
        rotation: Math.random() * TAU,
        spin: (Math.random() - .5) * 12,
        hue: Math.random() < .25 ? 44 : 10 + Math.random() * 28
      });
    }
  }

  function showGameModal(title, text, primaryLabel, primaryAction, secondaryLabel, secondaryAction) {
    $('modalTitle').textContent = title;
    $('modalText').textContent = text;
    $('modalPrimary').innerHTML = `${primaryLabel} <span>↗</span>`;
    $('modalSecondary').textContent = secondaryLabel;
    $('modalSecondary').classList.toggle('is-hidden', !secondaryLabel);
    game.modalPrimaryAction = primaryAction;
    game.modalSecondaryAction = secondaryAction;
    $('gameModal').classList.remove('is-hidden');
  }

  function showRoundResult(text) {
    $('roundResult').textContent = text;
    $('roundResult').classList.add('visible');
  }

  function updateHud() {
    $('score1').textContent = String(game.scores[0]).padStart(2, '0');
    $('score2').textContent = String(game.scores[1]).padStart(2, '0');
    $('roundReadout').textContent = `ROUND ${String(Math.max(1, game.round)).padStart(2, '0')}`;
    const remaining = Math.max(0, game.remaining);
    const seconds = Math.floor(remaining);
    const tenths = Math.floor((remaining - seconds) * 10);
    $('timerReadout').innerHTML = `${seconds}<span>.${tenths}</span>`;
    $('timerReadout').parentElement.classList.toggle('danger', game.active && remaining <= 5);
    $('holder1').classList.toggle('show', game.holder === 0 && !game.matchOver && !game.bombBlast);
    $('holder2').classList.toggle('show', game.holder === 1 && !game.matchOver && !game.bombBlast);
  }

  function ensureAudio() {
    if (!game.sound) return null;
    if (!game.audio) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext) game.audio = new AudioContext();
    }
    if (game.audio?.state === 'suspended') game.audio.resume();
    return game.audio;
  }

  function tone(frequency, duration, wave = 'sine', volume = .04) {
    const audio = ensureAudio();
    if (!audio) return;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = wave;
    oscillator.frequency.setValueAtTime(frequency, audio.currentTime);
    gain.gain.setValueAtTime(volume, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(.0001, audio.currentTime + duration);
    oscillator.connect(gain);
    gain.connect(audio.destination);
    oscillator.start();
    oscillator.stop(audio.currentTime + duration);
  }

  function pointInRect(x, y, rect) { return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h; }
  function currentMap() { return maps[game.map]; }
  function isOnPlatform(x, y) { return currentMap().platforms.some((p) => pointInRect(x, y, p)); }
  function isOnIce(x, y) {
    const bounds = currentMap().iceBounds;
    return Boolean(bounds && pointInRect(x, y, bounds) && !isOnPlatform(x, y));
  }

  function lavaTileOpen(col, row) {
    const started = game.lavaTiles[row * 8 + col];
    if (started === null) return 0;
    const age = game.lavaTime - started;
    if (age < 1.5) return Math.max(0, age / 1.5);
    if (age < 2.5) return 1;
    if (age < 4) return 1 - (age - 2.5) / 1.5;
    return 0;
  }

  function lavaTileIsFullyOpen(col, row) {
    const started = game.lavaTiles[row * 8 + col];
    if (started === null) return false;
    const age = game.lavaTime - started;
    return age >= 1.5 && age <= 2.5;
  }

  function updateLavaTiles() {
    for (let i = 0; i < game.lavaTiles.length; i += 1) {
      if (game.lavaTiles[i] !== null && game.lavaTime - game.lavaTiles[i] >= 4) game.lavaTiles[i] = null;
    }
    const second = Math.floor(game.lavaTime);
    if (second <= game.lastLavaPickSecond) return;
    game.lastLavaPickSecond = second;
    const available = game.lavaTiles.flatMap((started, index) => started === null ? [index] : []);
    for (let n = 0; n < Math.min(3, available.length); n += 1) {
      const pick = n + Math.floor(Math.random() * (available.length - n));
      [available[n], available[pick]] = [available[pick], available[n]];
      game.lavaTiles[available[n]] = game.lavaTime;
    }
  }

  function isOnOpenLava(x, y) {
    const cellSize = 12.5;
    const radius = 2.1;
    const col = Math.max(0, Math.min(7, Math.floor(x / cellSize)));
    const row = Math.max(0, Math.min(7, Math.floor(y / cellSize)));
    const left = col * cellSize, top = row * cellSize;
    const fullyInside = x - radius >= left && x + radius <= left + cellSize
      && y - radius >= top && y + radius <= top + cellSize;
    return fullyInside && lavaTileIsFullyOpen(col, row);
  }

  function stepPlayer(player, index, dt) {
    const up = index === 0 ? heldKeys.has('w') : heldKeys.has('arrowup');
    const down = index === 0 ? heldKeys.has('s') : heldKeys.has('arrowdown');
    const left = index === 0 ? heldKeys.has('a') : heldKeys.has('arrowleft');
    const right = index === 0 ? heldKeys.has('d') : heldKeys.has('arrowright');
    let ix = Number(right) - Number(left);
    let iy = Number(down) - Number(up);
    if (ix !== 0 && iy !== 0) { ix *= Math.SQRT1_2; iy *= Math.SQRT1_2; }

    player.onIce = isOnIce(player.x, player.y);
    const holderBoost = game.holder === index ? 1.2 : 1;
    const acceleration = (player.onIce ? 95 : 380) * holderBoost;
    const drag = player.onIce ? .993 : .9;
    const topSpeed = (player.onIce ? 38 : 56) * holderBoost;
    player.vx += ix * acceleration * dt;
    player.vy += iy * acceleration * dt;
    const damping = Math.pow(drag, dt * 60);
    player.vx *= damping;
    player.vy *= damping;
    const speed = Math.hypot(player.vx, player.vy);
    if (speed > topSpeed) { player.vx = player.vx / speed * topSpeed; player.vy = player.vy / speed * topSpeed; }

    player.x = collideX(player.x + player.vx * dt, player.y, player);
    player.y = collideY(player.x, player.y + player.vy * dt, player);
    player.x = Math.max(3, Math.min(97, player.x));
    player.y = Math.max(3, Math.min(97, player.y));
    player.onIce = isOnIce(player.x, player.y);

    if ((game.holder === index || Math.random() < .025) && Math.hypot(player.vx, player.vy) > 4) {
      player.trail.push({ x: player.x, y: player.y, age: 0, life: game.holder === index ? .42 : .22 });
    }
    player.trail.forEach((dot) => { dot.age += dt; });
    player.trail = player.trail.filter((dot) => dot.age < dot.life);
  }

  function collideX(nextX, y, player) {
    for (const wall of currentMap().walls) {
      if (nextX + 2.1 > wall.x && nextX - 2.1 < wall.x + wall.w && y + 2.1 > wall.y && y - 2.1 < wall.y + wall.h) {
        player.vx = 0;
        return nextX < wall.x + wall.w / 2 ? wall.x - 2.1 : wall.x + wall.w + 2.1;
      }
    }
    return nextX;
  }

  function collideY(x, nextY, player) {
    for (const wall of currentMap().walls) {
      if (x + 2.1 > wall.x && x - 2.1 < wall.x + wall.w && nextY + 2.1 > wall.y && nextY - 2.1 < wall.y + wall.h) {
        player.vy = 0;
        return nextY < wall.y + wall.h / 2 ? wall.y - 2.1 : wall.y + wall.h + 2.1;
      }
    }
    return nextY;
  }

  function checkTag() {
    const distance = Math.hypot(players[0].x - players[1].x, players[0].y - players[1].y);
    if (distance > 5.4) game.touchArmed = true;
    if (!game.touchArmed || game.simTime < game.handoffReadyAt || distance > 5.25) return;
    game.holder = 1 - game.holder;
    game.handoffReadyAt = game.simTime + .5;
    game.touchArmed = false;
    const receiver = players[game.holder];
    for (let i = 0; i < 16; i += 1) {
      const angle = Math.random() * TAU;
      const speed = 3 + Math.random() * 11;
      game.particles.push({ x: receiver.x, y: receiver.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: .25 + Math.random() * .3, maxLife: .5, size: .18 + Math.random() * .25, hue: Math.random() < .5 ? 45 : 76 });
    }
    tone(680, .08, 'triangle', .035);
    setTimeout(() => tone(920, .07, 'sine', .025), 55);
    updateHud();
  }

  function update(dt) {
    if (game.paused) return;
    game.simTime += dt;
    if (game.map === 'lava') {
      if (!game.inMatch || game.active) game.lavaTime += dt;
      updateLavaTiles();
    }
    if (game.warmupRemaining > 0) {
      game.warmupRemaining = Math.max(0, game.warmupRemaining - dt);
      const second = Math.ceil(game.warmupRemaining);
      if (second > 0) {
        $('roundCountdown').textContent = String(second);
        if (second !== game.lastWarmupSecond) {
          game.lastWarmupSecond = second;
          tone(second === 1 ? 590 : 460, .08, 'sine', .04);
        }
      } else {
        $('roundCountdown').textContent = 'GO';
        $('roundCountdown').classList.add('go');
        game.goUntil = game.simTime + .48;
        game.active = true;
        game.handoffReadyAt = game.simTime + .5;
        tone(820, .13, 'triangle', .045);
      }
      updateHud();
    } else if (game.goUntil > 0 && game.simTime >= game.goUntil) {
      game.goUntil = 0;
      $('roundCountdown').className = 'round-countdown';
    }
    if (game.active) {
      if (game.bombBlast) {
        if (!game.bombBlast.finished) {
          game.bombBlast.elapsed += dt;
          if (game.bombBlast.elapsed >= .72) {
            const loser = game.bombBlast.playerIndex;
            game.bombBlast.finished = true;
            finishRound(loser, 'bomb');
          }
        }
      } else if (game.lavaFall) {
        game.lavaFall.elapsed += dt;
        if (game.lavaFall.elapsed >= .78) {
          const fallers = game.lavaFall.players;
          finishRound(fallers.length > 1 ? null : fallers[0], 'lava');
        }
      } else {
        stepPlayer(players[0], 0, dt);
        stepPlayer(players[1], 1, dt);
        checkTag();
        const fallen = game.map === 'lava'
          ? players.flatMap((player, index) => isOnOpenLava(player.x, player.y) ? [index] : [])
          : [];
        if (fallen.length) {
          game.lavaFall = { players: fallen, elapsed: 0 };
        } else {
          game.remaining -= dt;
          const whole = Math.ceil(game.remaining);
          if (whole <= 5 && whole > 0 && whole !== game.lastBeepSecond) {
            game.lastBeepSecond = whole;
            tone(whole <= 3 ? 770 : 620, .065, 'sine', .028);
          }
          if (game.remaining <= 0) {
            game.remaining = 0;
            game.bombBlast = { playerIndex: game.holder, elapsed: 0, finished: false };
            createBombBurst(game.holder);
            $('gameArena').classList.remove('shake');
            void $('gameArena').offsetWidth;
            $('gameArena').classList.add('shake');
            tone(110, .5, 'sawtooth', .075);
            setTimeout(() => tone(52, .34, 'sine', .055), 80);
          }
        }
      }
      updateHud();
    } else if (game.nextRoundAt && game.simTime >= game.nextRoundAt && !game.matchOver) {
      startRound();
    }
    game.particles.forEach((particle) => {
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vx *= Math.pow(.94, dt * 60);
      particle.vy *= Math.pow(.94, dt * 60);
      if (particle.spin) particle.rotation = (particle.rotation || 0) + particle.spin * dt;
      particle.life -= dt;
    });
    game.particles = game.particles.filter((particle) => particle.life > 0);
  }

  function roundedRect(context, x, y, width, height, radius) {
    context.beginPath();
    context.roundRect(x, y, width, height, radius);
  }

  function drawFloor() {
    const map = currentMap();
    const floor = ctx.createLinearGradient(0, 0, 1000, 1000);
    floor.addColorStop(0, '#202c36');
    floor.addColorStop(.52, '#18222b');
    floor.addColorStop(1, '#111920');
    ctx.fillStyle = floor;
    ctx.fillRect(0, 0, 1000, 1000);

    // Reuse Tanks' square tile rhythm in the existing cool, dark Timebomb palette.
    ctx.save();
    const tileSize = 125;
    for (let row = 0; row < 8; row += 1) {
      for (let col = 0; col < 8; col += 1) {
        ctx.fillStyle = (row + col) % 2 ? 'rgba(91,145,174,.11)' : 'rgba(3,9,13,.09)';
        ctx.fillRect(col * tileSize, row * tileSize, tileSize, tileSize);
      }
    }
    ctx.restore();

    // Fine square markings keep the maps visibly square without clutter.
    ctx.save();
    ctx.strokeStyle = 'rgba(125,176,208,.075)';
    ctx.lineWidth = 1;
    for (let i = 50; i < 1000; i += 50) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 1000); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(1000, i); ctx.stroke();
    }
    ctx.restore();

    if (map.id === 'lava') drawLavaBoard();
    else if (map.iceBounds) drawIceTile(map.iceBounds);
    ctx.strokeStyle = 'rgba(119,174,208,.26)';
    ctx.lineWidth = 3;
    ctx.strokeRect(12, 12, 976, 976);
  }

  function drawLavaBoard() {
    const size = 125;
    for (let row = 0; row < 8; row += 1) {
      for (let col = 0; col < 8; col += 1) {
        const x = col * size, y = row * size;
        const molten = ctx.createLinearGradient(x, y, x + size, y + size);
        molten.addColorStop(0, '#f2742e');
        molten.addColorStop(.45, '#c8431d');
        molten.addColorStop(1, '#691b12');
        ctx.fillStyle = molten;
        ctx.fillRect(x, y, size, size);

        ctx.strokeStyle = 'rgba(255,190,100,.5)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x + 17, y + 19 + ((col * 13 + row * 7) % 18));
        ctx.lineTo(x + 42, y + 41);
        ctx.lineTo(x + 34, y + 62);
        ctx.lineTo(x + 72, y + 84 - ((row * 11 + col * 3) % 19));
        ctx.stroke();

        const opening = lavaTileOpen(col, row);
        ctx.fillStyle = (row + col) % 2 ? '#111315' : '#1b1c1e';
        ctx.globalAlpha = 1 - opening;
        ctx.fillRect(x + 1, y + 1, size - 2, size - 2);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = 'rgba(0,0,0,.72)';
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 1, y + 1, size - 2, size - 2);
      }
    }
  }

  function drawIceTile(bounds) {
    const x = bounds.x * 10, y = bounds.y * 10, w = bounds.w * 10, h = bounds.h * 10;
    ctx.save();
    ctx.shadowColor = 'rgba(61, 159, 211, .34)';
    ctx.shadowBlur = 28;
    const ice = ctx.createLinearGradient(x, y, x + w, y + h);
    ice.addColorStop(0, '#246f8d');
    ice.addColorStop(.47, '#1c5b77');
    ice.addColorStop(1, '#17465f');
    ctx.fillStyle = ice;
    roundedRect(ctx, x, y, w, h, 18);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(112,194,234,.72)';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Hairline frost marks stay beneath the platform islands.
    ctx.beginPath();
    ctx.rect(x + 5, y + 5, w - 10, h - 10);
    ctx.clip();
    ctx.strokeStyle = 'rgba(156,216,243,.18)';
    ctx.lineWidth = 2;
    for (let row = 0; row < 7; row += 1) {
      for (let col = 0; col < 7; col += 1) {
        const cx = x + 42 + col * 76 + (row % 2) * 9;
        const cy = y + 40 + row * 76;
        ctx.beginPath();
        ctx.arc(cx, cy, 11 + ((row + col) % 3) * 3, .2, 2.75);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(cx - 12, cy + 12); ctx.lineTo(cx + 11, cy - 11);
        ctx.stroke();
      }
    }
    ctx.restore();
    drawPlatforms(currentMap().platforms);
  }

  function drawPlatforms(platforms) {
    for (const p of platforms) {
      const x = p.x * 10, y = p.y * 10, w = p.w * 10, h = p.h * 10;
      ctx.save();
      ctx.shadowColor = 'rgba(12, 62, 76, .35)';
      ctx.shadowBlur = 13;
      ctx.shadowOffsetY = 7;
      const surface = ctx.createLinearGradient(x, y, x + w, y + h);
      surface.addColorStop(0, '#9fc4d8');
      surface.addColorStop(.5, '#6089a1');
      surface.addColorStop(1, '#3e5f76');
      ctx.fillStyle = surface;
      roundedRect(ctx, x, y, w, h, 14);
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.shadowOffsetY = 0;
      ctx.strokeStyle = 'rgba(174,226,251,.82)';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(19,48,66,.58)';
      ctx.lineWidth = 2;
      roundedRect(ctx, x + 8, y + 8, w - 16, h - 16, 9);
      ctx.stroke();
      ctx.fillStyle = 'rgba(222,245,255,.22)';
      ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2, Math.min(w, h) * .19, 0, TAU); ctx.fill();
      ctx.restore();
    }
  }

  function drawWalls() {
    for (const wall of currentMap().walls) {
      const x = wall.x * 10, y = wall.y * 10, w = wall.w * 10, h = wall.h * 10;
      ctx.save();
      ctx.shadowColor = 'rgba(68, 39, 22, .3)';
      ctx.shadowBlur = 11;
      ctx.shadowOffsetY = 7;
      const wallPaint = ctx.createLinearGradient(x, y, x, y + h);
      wallPaint.addColorStop(0, '#617f92');
      wallPaint.addColorStop(.32, '#344c5d');
      wallPaint.addColorStop(1, '#202f3b');
      ctx.fillStyle = wallPaint;
      roundedRect(ctx, x, y, w, h, 5);
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.shadowOffsetY = 0;
      ctx.strokeStyle = 'rgba(143,193,220,.46)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawTrails() {
    players.forEach((player, index) => {
      if (game.bombBlast?.playerIndex === index) return;
      player.trail.forEach((dot) => {
        const alpha = 1 - dot.age / dot.life;
        const bombTrail = game.holder === index;
        ctx.fillStyle = bombTrail ? `rgba(255,213,114,${alpha * .38})` : `${player.color}${Math.round(alpha * 64).toString(16).padStart(2, '0')}`;
        ctx.beginPath(); ctx.arc(dot.x * 10, dot.y * 10, (bombTrail ? 2.8 : 1.6) * alpha, 0, TAU); ctx.fill();
      });
    });
  }

  function drawPlayer(player, index) {
    const exploding = game.bombBlast?.playerIndex === index;
    if (exploding && game.bombBlast.finished) return;
    const x = player.x * 10, y = player.y * 10;
    const color = player.color;
    const held = game.holder === index && !game.matchOver && !game.bombBlast;
    const falling = game.lavaFall?.players.includes(index) ?? false;
    const fallProgress = falling ? Math.min(1, game.lavaFall.elapsed / .78) : 0;
    const blastProgress = exploding ? Math.min(1, game.bombBlast.elapsed / .72) : 0;
    const speed = Math.hypot(player.vx, player.vy);
    if (falling) {
      ctx.save();
      ctx.translate(x, y + 6);
      const crater = 18 + fallProgress * 22;
      ctx.fillStyle = `rgba(35,7,4,${.58 + fallProgress * .32})`;
      ctx.beginPath(); ctx.ellipse(0, 0, crater, crater * .62, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = `rgba(255,135,42,${.72 - fallProgress * .3})`;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(0, 0, crater + 4, crater * .62 + 3, 0, 0, TAU); ctx.stroke();
      ctx.restore();
    }
    ctx.save();
    ctx.translate(x, y);
    if (falling) {
      ctx.translate(0, fallProgress * 8);
      ctx.rotate(fallProgress * 2.4);
      const scale = Math.max(.06, 1 - fallProgress * .94);
      ctx.scale(scale, scale);
      ctx.globalAlpha = 1 - fallProgress;
    } else if (exploding) {
      ctx.translate(0, -blastProgress * 5);
      ctx.rotate(blastProgress * 3.5);
      ctx.scale(Math.max(.06, 1 - blastProgress * 1.2), Math.max(.06, 1 - blastProgress * 1.2));
      ctx.globalAlpha = 1 - blastProgress;
    }
    if (held) {
      const glow = ctx.createRadialGradient(0, 0, 12, 0, 0, 47);
      glow.addColorStop(0, 'rgba(255,193,75,.34)');
      glow.addColorStop(1, 'rgba(255,193,75,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(0, 0, 47, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = 'rgba(32,25,20,.35)';
    ctx.beginPath(); ctx.ellipse(0, 9, 23, 12, 0, 0, TAU); ctx.fill();

    // A compact, readable little racer with a bright faceplate and direction visor.
    ctx.fillStyle = 'rgba(19,27,29,.33)';
    ctx.beginPath(); ctx.arc(0, 1.7, 23, 0, TAU); ctx.fill();
    ctx.fillStyle = color;
    ctx.strokeStyle = '#fff2d6';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(0, -1, 19, 0, TAU); ctx.fill(); ctx.stroke();
    const rim = ctx.createLinearGradient(-12, -19, 12, 17);
    rim.addColorStop(0, 'rgba(255,255,255,.35)');
    rim.addColorStop(1, 'rgba(19,26,28,.25)');
    ctx.fillStyle = rim;
    ctx.beginPath(); ctx.arc(0, -1, 13, 0, TAU); ctx.fill();
    const angle = speed > 1.6 ? Math.atan2(player.vy, player.vx) : (index === 0 ? 0 : Math.PI);
    ctx.rotate(angle);
    ctx.fillStyle = '#172123';
    roundedRect(ctx, 3, -7.5, 13, 15, 5);
    ctx.fill();
    ctx.fillStyle = 'rgba(220,249,230,.92)';
    roundedRect(ctx, 7, -4.5, 6, 3, 1.5);
    ctx.fill();
    ctx.restore();

    if (exploding) drawBombExplosion(x, y, blastProgress);
    else if (held && fallProgress < .88) drawBombIcon(x + 13, y - 25 + fallProgress * 8, game.remaining);
  }

  function drawBombExplosion(x, y, progress) {
    const fade = Math.max(0, 1 - progress);
    const ringProgress = Math.min(1, Math.max(0, (progress - .04) / .82));
    const radius = 9 + ringProgress * 96;
    ctx.save();
    const glow = ctx.createRadialGradient(x, y, 0, x, y, 30 + progress * 56);
    glow.addColorStop(0, `rgba(255,255,220,${Math.max(0, 1 - progress * 2.1)})`);
    glow.addColorStop(.28, `rgba(255,221,112,${fade * .94})`);
    glow.addColorStop(.62, `rgba(255,103,35,${fade * .54})`);
    glow.addColorStop(1, 'rgba(255,62,25,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(x, y, 30 + progress * 56, 0, TAU); ctx.fill();
    ctx.strokeStyle = `rgba(255,211,113,${fade * .88})`;
    ctx.lineWidth = 5 - progress * 2;
    ctx.beginPath(); ctx.arc(x, y, radius, 0, TAU); ctx.stroke();
    ctx.strokeStyle = `rgba(255,107,48,${fade * .8})`;
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 12; i += 1) {
      const angle = i * TAU / 12 - Math.PI / 2;
      const inner = 12 + ringProgress * 52;
      const outer = inner + 8 + (i % 3) * 3;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(angle) * inner, y + Math.sin(angle) * inner);
      ctx.lineTo(x + Math.cos(angle) * outer, y + Math.sin(angle) * outer);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawBombIcon(x, y, remaining) {
    ctx.save();
    const flicker = remaining <= 3 && Math.floor(performance.now() / 90) % 2 === 0;
    ctx.shadowColor = flicker ? '#fff3ba' : 'rgba(255,163,63,.86)';
    ctx.shadowBlur = flicker ? 22 : 14;
    ctx.fillStyle = flicker ? '#fff0a3' : '#292725';
    ctx.strokeStyle = '#ffd477';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x, y, 10, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#f7d56f';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(x + 3, y - 9); ctx.quadraticCurveTo(x + 8, y - 17, x + 13, y - 12); ctx.stroke();
    ctx.fillStyle = '#fff1a0';
    ctx.beginPath(); ctx.arc(x + 14, y - 12, 2.2 + (flicker ? 1 : 0), 0, TAU); ctx.fill();
    ctx.restore();
  }

  function drawParticles() {
    game.particles.forEach((particle) => {
      const alpha = Math.max(0, particle.life / particle.maxLife);
      if (particle.kind === 'smoke') {
        ctx.fillStyle = `rgba(67, 70, 72, ${alpha * .62})`;
        ctx.beginPath(); ctx.arc(particle.x * 10, particle.y * 10, particle.size * 10 * (.72 + (1 - alpha) * .48), 0, TAU); ctx.fill();
      } else if (particle.kind === 'debris') {
        ctx.save();
        ctx.translate(particle.x * 10, particle.y * 10);
        ctx.rotate(particle.rotation || 0);
        ctx.fillStyle = `hsl(${particle.hue}, 84%, ${alpha > .35 ? 58 : 42}%)`;
        ctx.fillRect(-particle.size * 8, -particle.size * 4, particle.size * 16, particle.size * 8);
        ctx.restore();
      } else {
        ctx.fillStyle = `hsla(${particle.hue}, 95%, 67%, ${alpha})`;
        ctx.beginPath(); ctx.arc(particle.x * 10, particle.y * 10, particle.size * 10 * alpha, 0, TAU); ctx.fill();
      }
    });
  }

  function render() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawFloor();
    drawWalls();
    drawTrails();
    players.forEach(drawPlayer);
    drawParticles();
    if (game.paused) {
      ctx.fillStyle = 'rgba(14, 19, 20, .22)';
      ctx.fillRect(0, 0, 1000, 1000);
    }
  }

  function frame(now) {
    const dt = game.lastFrame ? Math.min((now - game.lastFrame) / 1000, .035) : 0;
    game.lastFrame = now;
    if (dt > 0) update(dt);
    render();
    requestAnimationFrame(frame);
  }

  mapCards.forEach((card) => card.addEventListener('click', () => setMap(card.dataset.map)));
  timerInput.addEventListener('input', configChanged);
  roundsInput.addEventListener('input', configChanged);
  $('startButton').addEventListener('click', () => {
    if (window.airplaneCollection?.startCurrent()) return;
    ensureAudio();
    startMatch();
  });
  $('modalPrimary').addEventListener('click', () => game.modalPrimaryAction?.());
  $('modalSecondary').addEventListener('click', () => game.modalSecondaryAction?.());
  function toggleSound() {
    game.sound = !game.sound;
    for (const button of [$('soundSetup'), $('soundGame')]) {
      button.classList.toggle('muted', !game.sound);
      button.setAttribute('aria-label', game.sound ? 'Mute sound' : 'Enable sound');
      button.textContent = game.sound ? '♫' : '♪';
    }
    if (game.sound) { ensureAudio(); tone(540, .08); }
  }
  $('soundSetup').addEventListener('click', toggleSound);
  $('soundGame').addEventListener('click', toggleSound);
  window.addEventListener('keydown', (event) => {
    const key = event.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
    if (key === 'escape') { togglePause(); return; }
    heldKeys.add(key);
    if (key === 'enter' && !game.inMatch && !$('setupScreen').classList.contains('is-hidden')) {
      if (window.airplaneCollection?.startCurrent()) return;
      ensureAudio();
      startMatch();
    }
  });
  window.addEventListener('keyup', (event) => heldKeys.delete(event.key.toLowerCase()));
  window.addEventListener('blur', () => heldKeys.clear());
  setMap('flats');
  configChanged();
  $('soundSetup').setAttribute('aria-label', 'Mute sound');
  $('soundGame').setAttribute('aria-label', 'Mute sound');
  updateHud();
  requestAnimationFrame(frame);
})();
