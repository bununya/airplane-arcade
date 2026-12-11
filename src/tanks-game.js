const WIDTH = 1200;
const HEIGHT = 600;
const WALL_THICKNESS = 7;
const TANK_RADIUS = 18;
const TINY_MAP_MOVE_SPEED = 198;
const TINY_MAP_ACCELERATION = 540;
const BULLET_RADIUS = 5;
const BULLET_SPEED = 207;
const BULLET_LIFETIME = 8;
const ROCKET_BLAST_RADIUS = 38;
const MAGAZINE_SIZE = 6;
const RELOAD_SECONDS = 2;
const MAX_CONTACTS_PER_FRAME = 24;
const TAU = Math.PI * 2;
const POWERUP_MIN_GAP = 6;
const POWERUP_MAX_GAP = 18;
const LASER_SPEED = 1800;
const ROCKET_TURN_RATE = 2.4;
const MAX_BOTS = 24;
const MAX_SURVIVAL_BOTS = 24;
const MAX_PRACTICE_TARGETS = 12;
const DUO_TEAM_COUNT = 4;
const TRIO_TEAM_COUNT = 4;
const MAX_POWER_QUEUE = 8;
const MAX_PARTICLES = 1400;
const PAYLOAD_BASE_SPEED = 14;
const ROUTE_FIELD_CACHE_LIMIT = 32;
const ROUTE_WAYPOINT_CACHE_LIMIT = 384;

const BOT_TUNING = {
  thinkMin: .09, thinkMax: .17, dodgeMin: .075, dodgeMax: .12,
  aimBias: .018, aimMin: .23, aimMax: .36,
  fireMin: .1, fireMax: .18, fireChance: .97, sprayChance: .5
};

function botPowerupPriority(type, tank = {}) {
  if (type === 'speed') return tank.speedBoost ? 0 : 1.8;
  if (type === 'shield') return Math.max(.35, 3.2 - (Number(tank.shieldCharges) || 0) * .8);
  const queued = [tank.power, ...(tank.powerQueue || []).map((item) => item.type)];
  const base = { rocket: 2.8, laser: 2.65, spread: 2.5, railgun: 2.4, rapid: 1.45 }[type] || 1.5;
  return queued.includes(type) ? base * .2 : base;
}

function shotTimingFor(power, cooldown, reloadSeconds = RELOAD_SECONDS, shotCooldownEnabled = true) {
  const reloadDuration = Math.max(.1, Math.min(5, Number(reloadSeconds) || RELOAD_SECONDS));
  const speedMultiplier = power === 'rapid' ? 2 : 1;
  return {
    shotCooldown: shotCooldownEnabled ? cooldown / speedMultiplier : 0,
    reloadSeconds: reloadDuration / speedMultiplier
  };
}

export function projectileColorFor(tank, tankColoredBullets, fallback = null) {
  return tankColoredBullets ? PALETTES[tank?.paletteIndex]?.base || fallback : fallback;
}

export function projectileCanHitTank(bullet, index, tank, owner) {
  if (index === bullet.owner || index === bullet.originalOwner
    || (owner?.teamId && tank.teamId === owner.teamId)
    || tank.exploding || tank.spawnProtection > 0) return false;
  return bullet.type !== 'laser' || !bullet.hitPlayers?.includes(index);
}

function rocketBlastVictims(tanks, rocket, blastRadius = ROCKET_BLAST_RADIUS, shotDownBy = null) {
  const protectedOwners = [rocket.owner, rocket.originalOwner].filter(Number.isInteger);
  const protectedTeams = new Set(protectedOwners.map((owner) => tanks[owner]?.teamId)
    .filter((teamId) => teamId !== null && teamId !== undefined));
  const victims = tanks.map((tank, index) => ({ tank, index,
    distance: Math.hypot(tank.x - rocket.x, tank.y - rocket.y) }))
    .filter(({ tank, index, distance }) => !protectedOwners.includes(index) && !tank.exploding
      && !protectedTeams.has(tank.teamId) && distance < blastRadius + tank.radius)
    .sort((a, b) => a.distance - b.distance)
    .map(({ index }) => index);
  if (Number.isInteger(shotDownBy) && tanks[shotDownBy] && !tanks[shotDownBy].exploding
    && !victims.includes(shotDownBy)) {
    const shooter = tanks[shotDownBy];
    if (Math.hypot(shooter.x - rocket.x, shooter.y - rocket.y) < blastRadius + shooter.radius) {
      victims.push(shotDownBy);
    }
  }
  return victims;
}

function markRocketDestroyed(rocket, x, y) {
  if (!rocket || rocket.dead) return false;
  rocket.x = x;
  rocket.y = y;
  rocket.dead = true;
  return true;
}

export function ctfBotShouldPrioritizeObjective(teamSize, carryingFlag, ownFlagHome) {
  return Number(teamSize) === 1 && !carryingFlag && ownFlagHome;
}

function objectiveBotAimScale(mode) {
  return ['ctf', 'payload', 'soul'].includes(mode) ? .9 : 1;
}

function awardTeamPoints(scores, matchStats, teamIndex, points, playerIndex = null) {
  if (!Number.isInteger(teamIndex) || teamIndex < 0 || teamIndex >= scores.length || !Number.isFinite(points)) return false;
  scores[teamIndex] += points;
  if (Number.isInteger(playerIndex) && matchStats[playerIndex]) {
    matchStats[playerIndex].points = (matchStats[playerIndex].points || 0) + points;
  }
  return true;
}

function playerResultCardScore(stats, mode) {
  if (mode === 'ctf' || mode === 'hill') return { value: stats.points || 0, label: 'POINTS' };
  if (mode === 'payload') return { value: Math.floor(stats.payloadSeconds || 0), label: 'PUSH TIME' };
  if (mode === 'soul') return { value: stats.soulsBanked || 0, label: 'BANKED' };
  if (mode === 'survival') return { value: stats.kills || 0, label: 'KILLS' };
  if (mode === 'soccer') return { value: stats.goals || 0, label: 'GOALS' };
  return { value: stats.roundsWon || 0, label: 'ROUNDS' };
}

function soccerBotRole(botSlot, teamSize) {
  if (teamSize < 2 || botSlot !== 0) return 'striker';
  return 'goalkeeper';
}

function payloadCaptureState(teamIndices) {
  const counts = new Map();
  for (const teamIndex of teamIndices) {
    if (Number.isInteger(teamIndex) && teamIndex >= 0) counts.set(teamIndex, (counts.get(teamIndex) || 0) + 1);
  }
  const largestGroup = Math.max(0, ...counts.values());
  const leaders = [...counts].filter(([, count]) => count === largestGroup);
  return {
    teamIndex: largestGroup > 0 && leaders.length === 1 ? leaders[0][0] : null,
    contested: largestGroup > 0 && leaders.length > 1
  };
}

function payloadSpeedForPlayers(playerCount, speedPercent = 100) {
  const setting = Number.isFinite(Number(speedPercent)) ? Number(speedPercent) : 100;
  const speedScale = Math.max(.5, Math.min(2, setting / 100));
  return PAYLOAD_BASE_SPEED * speedScale * (1 + .25 * Math.max(0, Math.floor(Number(playerCount) || 0)));
}

function maxLocalPlayersForTeams(teamCount, teamSize) {
  return Math.max(1, Math.min(3, Math.floor(Number(teamCount) * Number(teamSize) || 1)));
}

function requiredTeamBotCount(teamCount, teamSize, localPlayers) {
  const slots = Math.max(2, Math.floor(Number(teamCount) || 2) * Math.max(1, Math.floor(Number(teamSize) || 1)));
  return Math.max(0, slots - Math.max(1, Math.min(maxLocalPlayersForTeams(teamCount, teamSize), Math.floor(Number(localPlayers) || 1))));
}

function payloadProgressForTeam(distance, midpoint, start, end, teamIndex) {
  const span = teamIndex === 0 ? end - midpoint : midpoint - start;
  if (span <= 0) return 0;
  const progress = teamIndex === 0 ? distance - midpoint : midpoint - distance;
  return Math.max(0, Math.min(100, Math.round(progress / span * 100)));
}

function hillBoundsForCell(cellSize) {
  const halfSize = Math.max(0, Number(cellSize) || 0) * 1.875;
  return { halfWidth: halfSize, halfHeight: halfSize };
}

function flagDefenderPatrolPoint(home, center, frontline, cell, time, phase = 0, underThreat = false) {
  const dx = center.x - home.x;
  const dy = center.y - home.y;
  const length = Math.hypot(dx, dy) || 1;
  const forwardX = dx / length;
  const forwardY = dy / length;
  const patrolDistance = underThreat ? cell * .42
    : frontline > cell * 1.8 ? cell * 2.05
      : frontline > cell * .65 ? cell * 1.42 : cell * .8;
  const sway = !underThreat && frontline > cell * .65
    ? Math.sin(time * .72 + phase) * cell * .32 : 0;
  return {
    x: home.x + forwardX * patrolDistance - forwardY * sway,
    y: home.y + forwardY * patrolDistance + forwardX * sway
  };
}

function speedBoostScale(percent) {
  return Math.max(1, Math.min(2, (Number(percent) || 125) / 100));
}

function powerupSpawnRate(playerCount, objectiveMode = false) {
  return (objectiveMode ? 4 / 3 : 1) * (1 + Math.max(0, Number(playerCount) || 0) * .02);
}

function advanceSoccerSpin(ball, dt) {
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed < 5 || dt <= 0) return;
  const halfTurn = speed * dt / Math.max(1, ball.radius) * .5;
  const sine = Math.sin(halfTurn);
  const delta = { x: ball.vy / speed * sine, y: -ball.vx / speed * sine, z: 0, w: Math.cos(halfTurn) };
  const q = ball.orientation || { x: 0, y: 0, z: 0, w: 1 };
  const next = {
    x: delta.w * q.x + delta.x * q.w + delta.y * q.z - delta.z * q.y,
    y: delta.w * q.y - delta.x * q.z + delta.y * q.w + delta.z * q.x,
    z: delta.w * q.z + delta.x * q.y - delta.y * q.x + delta.z * q.w,
    w: delta.w * q.w - delta.x * q.x - delta.y * q.y - delta.z * q.z
  };
  const norm = Math.hypot(next.x, next.y, next.z, next.w) || 1;
  ball.orientation = { x: next.x / norm, y: next.y / norm, z: next.z / norm, w: next.w / norm };
}

function soccerSurfacePoint(ball, x, y) {
  const radius = ball.radius;
  const planarLength = Math.hypot(x, y);
  if (planarLength > radius) { x *= radius / planarLength; y *= radius / planarLength; }
  const z = Math.sqrt(Math.max(0, radius * radius - x * x - y * y));
  const q = ball.orientation || { x: 0, y: 0, z: 0, w: 1 };
  const tx = 2 * (q.y * z - q.z * y);
  const ty = 2 * (q.z * x - q.x * z);
  const tz = 2 * (q.x * y - q.y * x);
  return {
    x: x + q.w * tx + (q.y * tz - q.z * ty),
    y: y + q.w * ty + (q.z * tx - q.x * tz),
    z: z + q.w * tz + (q.x * ty - q.y * tx)
  };
}

const MAP_SIZES = {
  tiny: { label: 'TINY', cols: 8, rows: 4 },
  compact: { label: 'COMPACT', cols: 10, rows: 6 },
  classic: { label: 'CLASSIC', cols: 12, rows: 6 },
  large: { label: 'LARGE', cols: 16, rows: 8 },
  huge: { label: 'HUGE', cols: 20, rows: 10 }
};

function getMapDimensions(sizeName = 'classic', playerCount = 2) {
  const size = MAP_SIZES[sizeName] || MAP_SIZES.classic;
  const players = Math.max(2, Number(playerCount) || 2);
  const growth = players < 3 ? 1 : Math.min(1.6, 1.2 + .2 * Math.floor((players - 3) / 2));
  return {
    cols: Math.round(size.cols * growth),
    rows: Math.round(size.rows * growth)
  };
}

const CONTROL_PROFILES = {
  wasd: {
    label: 'WASD + Q',
    forward: 'KeyW', backward: 'KeyS', left: 'KeyA', right: 'KeyD',
    shoot: ['KeyQ', 'ShiftLeft', 'KeyR', 'AltLeft', 'AltRight']
  },
  arrows: {
    label: 'ARROWS + SPACE',
    forward: 'ArrowUp', backward: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight',
    shoot: ['Space']
  },
  mouse: { label: 'MOUSE + CLICK', mouse: true, shoot: [] }
};

const SUPPORTED_KEY_CODES = new Set(Object.values(CONTROL_PROFILES).flatMap((profile) => [
  profile.forward, profile.backward, profile.left, profile.right, ...profile.shoot
].filter(Boolean)));
const SOLO_SHOOT_KEY_CODES = new Set(['Space', 'ShiftLeft', 'ShiftRight', 'Enter']);

const MAZE_DIRECTIONS = [
  { dc: 0, dr: -1, wall: 'top' },
  { dc: 1, dr: 0, wall: 'right' },
  { dc: 0, dr: 1, wall: 'bottom' },
  { dc: -1, dr: 0, wall: 'left' }
];

export const PALETTES = [
  { name: 'Red', base: '#df2727', light: '#ff6960', dark: '#8c1718', track: '#28272a', shot: '#bebebe' },
  { name: 'Green', base: '#2acb43', light: '#82f17a', dark: '#11752a', track: '#28272a', shot: '#bebebe' },
  { name: 'Blue', base: '#287fe0', light: '#78b9ff', dark: '#174b91', track: '#28272a', shot: '#bebebe' },
  { name: 'Orange', base: '#e68b32', light: '#ffc078', dark: '#9b5019', track: '#28272a', shot: '#bebebe' },
  { name: 'Purple', base: '#a65ad8', light: '#d8a3f5', dark: '#63308c', track: '#28272a', shot: '#bebebe' },
  { name: 'Gold', base: '#d3b72b', light: '#f4df6a', dark: '#89721c', track: '#28272a', shot: '#bebebe' },
  { name: 'Teal', base: '#24b8b6', light: '#83e8e3', dark: '#126d70', track: '#28272a', shot: '#bebebe' },
  { name: 'Pink', base: '#e84da8', light: '#ff9ad0', dark: '#923365', track: '#28272a', shot: '#bebebe' }
];

const POWERS = {
  shield: { label: 'SHIELD', color: '#3186e8', symbol: 'S' },
  rapid: { label: 'RAPID FIRE', color: '#e4b62e', symbol: '»' },
  spread: { label: 'SHOTGUN', color: '#e67b32', symbol: '5' },
  railgun: { label: 'RAILGUN', color: '#35a7d3', symbol: 'R' },
  rocket: { label: 'ROCKET', color: '#e34a3d', symbol: '↗' },
  laser: { label: 'LASER', color: '#55d8f2', symbol: 'L' },
  speed: { label: 'SPEED', color: '#65d874', symbol: '↑' }
};

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

function protectSoccerBotKickX(teamIndex, velocityX) {
  const attackingDirection = teamIndex === 0 ? 1 : -1;
  return velocityX * attackingDirection < 0 ? 0 : velocityX;
}

function soccerApproachPoint(ballX, ballY, goalX, goalY, distance, laneOffset = 0) {
  let directionX = goalX - ballX;
  let directionY = goalY - ballY;
  const length = Math.hypot(directionX, directionY) || 1;
  directionX /= length;
  directionY /= length;
  return {
    x: ballX - directionX * distance - directionY * laneOffset,
    y: ballY - directionY * distance + directionX * laneOffset
  };
}

function createMaze(sizeName = 'classic', seed = Math.random() * 0xffffffff, playerCount = 2, objectiveMode = false, soccerMode = false, survivalMode = false, soulMode = false, soulTeamMode = false, ctfMode = false, payloadMode = false) {
  const openObjectiveMap = objectiveMode || soccerMode || payloadMode;
  const baseDimensions = getMapDimensions(sizeName, payloadMode ? 8 : playerCount);
  const soulColumns = Math.ceil(Math.sqrt(Math.max(1, 2 * playerCount)));
  const soulRows = Math.ceil(playerCount / soulColumns);
  const cols = soulMode && !soulTeamMode
    ? Math.max(baseDimensions.cols, soulColumns * 2 + 1) : baseDimensions.cols;
  const rows = soulMode && !soulTeamMode
    ? Math.max(baseDimensions.rows, soulRows * 2 + 1) : baseDimensions.rows;
  const mapMargin = soulTeamMode ? 8 : 44;
  const cell = Math.min((WIDTH - mapMargin) / cols, (HEIGHT - mapMargin) / rows);
  const tinyDimensions = getMapDimensions('tiny', playerCount);
  const tinyCell = Math.min((WIDTH - 44) / tinyDimensions.cols, (HEIGHT - 44) / tinyDimensions.rows);
  // Keep driving and projectile speeds at the Tiny-map baseline as the arena
  // grows to fit more players. Tank size still follows the grid cell below.
  const movementScale = 1;
  const left = (WIDTH - cols * cell) / 2;
  const top = (HEIGHT - rows * cell) / 2;
  let state = seed >>> 0 || 1;
  const payloadRouteVariant = (state >>> 2) & 1;
  const payloadFlipX = Boolean(state & 0x10);
  const payloadFlipY = Boolean(state & 0x20);
  const random = () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x100000000;
  };
  const grid = Array.from({ length: rows }, () => Array.from({ length: cols }, () => ({
    top: true, right: true, bottom: true, left: true, visited: false
  })));

  const stack = [[0, 0]];
  grid[0][0].visited = true;
  const directions = [
    { dc: 0, dr: -1, wall: 'top', opposite: 'bottom' },
    { dc: 1, dr: 0, wall: 'right', opposite: 'left' },
    { dc: 0, dr: 1, wall: 'bottom', opposite: 'top' },
    { dc: -1, dr: 0, wall: 'left', opposite: 'right' }
  ];
  while (stack.length) {
    const [col, row] = stack[stack.length - 1];
    const options = directions.filter((direction) => {
      const nextCol = col + direction.dc;
      const nextRow = row + direction.dr;
      return nextCol >= 0 && nextCol < cols && nextRow >= 0 && nextRow < rows
        && !grid[nextRow][nextCol].visited;
    });
    if (!options.length) { stack.pop(); continue; }
    const direction = options[Math.floor(random() * options.length)];
    const nextCol = col + direction.dc;
    const nextRow = row + direction.dr;
    grid[row][col][direction.wall] = false;
    grid[nextRow][nextCol][direction.opposite] = false;
    grid[nextRow][nextCol].visited = true;
    stack.push([nextCol, nextRow]);
  }

  // Open some extra passages so the maze has the broad, irregular lanes in the reference.
  const closed = [];
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      if (col < cols - 1 && grid[row][col].right) closed.push([col, row, 'right', col + 1, row, 'left']);
      if (row < rows - 1 && grid[row][col].bottom) closed.push([col, row, 'bottom', col, row + 1, 'top']);
    }
  }
  for (let index = closed.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    [closed[index], closed[swap]] = [closed[swap], closed[index]];
  }
  const layoutStyle = Math.floor(random() * 5);
  const openingRates = survivalMode ? [.13, .16, .19, .22, .25]
    : soulMode ? [.09, .13, .17, .21, .25]
      : [.10, .14, .18, .22, .26];
  const extraOpenings = Math.max(8, Math.round(cols * rows * openingRates[layoutStyle]));
  closed.slice(0, extraOpenings).forEach(([col, row, wall, nextCol, nextRow, opposite]) => {
    grid[row][col][wall] = false;
    grid[nextRow][nextCol][opposite] = false;
  });

  if (openObjectiveMap) {
    // Build the upper-left quarter once, then mirror every passage into the
    // other three quarters so teams get matching routes and cover.
    for (const row of grid) for (const tile of row) {
      tile.top = true; tile.right = true; tile.bottom = true; tile.left = true; tile.visited = false;
    }
    const halfCols = Math.floor(cols / 2);
    const halfRows = Math.floor(rows / 2);
    const openVertical = (col, row) => {
      for (const [mirrorCol, mirrorRow] of [
        [col, row], [cols - 2 - col, row], [col, rows - 1 - row], [cols - 2 - col, rows - 1 - row]
      ]) {
        grid[mirrorRow][mirrorCol].right = false;
        grid[mirrorRow][mirrorCol + 1].left = false;
      }
    };
    const openHorizontal = (col, row) => {
      for (const [mirrorCol, mirrorRow] of [
        [col, row], [cols - 1 - col, row], [col, rows - 2 - row], [cols - 1 - col, rows - 2 - row]
      ]) {
        grid[mirrorRow][mirrorCol].bottom = false;
        grid[mirrorRow + 1][mirrorCol].top = false;
      }
    };
    const quarterVisited = Array.from({ length: halfRows }, () => Array(halfCols).fill(false));
    const quarterStack = [[halfCols - 1, halfRows - 1]];
    quarterVisited[halfRows - 1][halfCols - 1] = true;
    const quarterDirections = [
      { dc: 0, dr: -1, open: openHorizontal },
      { dc: 1, dr: 0, open: openVertical },
      { dc: 0, dr: 1, open: openHorizontal },
      { dc: -1, dr: 0, open: openVertical }
    ];
    while (quarterStack.length) {
      const [col, row] = quarterStack[quarterStack.length - 1];
      const options = quarterDirections.filter((direction) => {
        const nextCol = col + direction.dc;
        const nextRow = row + direction.dr;
        return nextCol >= 0 && nextCol < halfCols && nextRow >= 0 && nextRow < halfRows
          && !quarterVisited[nextRow][nextCol];
      });
      if (!options.length) { quarterStack.pop(); continue; }
      const direction = options[Math.floor(random() * options.length)];
      const nextCol = col + direction.dc;
      const nextRow = row + direction.dr;
      if (direction.dc) direction.open(Math.min(col, nextCol), row);
      else direction.open(col, Math.min(row, nextRow));
      quarterVisited[nextRow][nextCol] = true;
      quarterStack.push([nextCol, nextRow]);
    }

    // Six mirrored passage-density presets create distinct, fair team layouts.
    const style = Math.floor(random() * 6);
    const extraRatios = ctfMode ? [.01, .025, .045, .065, .085, .11] : [.035, .08, .13, .19, .26, .34];
    const extraEdges = [];
    for (let row = 0; row < halfRows; row += 1) {
      for (let col = 0; col < halfCols; col += 1) {
        if (col < halfCols - 1 && grid[row][col].right) extraEdges.push({ col, row, open: openVertical });
        if (row < halfRows - 1 && grid[row][col].bottom) extraEdges.push({ col, row, open: openHorizontal });
      }
    }
    for (let index = extraEdges.length - 1; index > 0; index -= 1) {
      const swap = Math.floor(random() * (index + 1));
      [extraEdges[index], extraEdges[swap]] = [extraEdges[swap], extraEdges[index]];
    }
    extraEdges.slice(0, Math.round(extraEdges.length * extraRatios[style]))
      .forEach((edge) => edge.open(edge.col, edge.row));
  }

  // Objective arenas favor open routes over strict symmetry so teams can
  // reach the center and power-ups without long dead-end corridors.
  if (openObjectiveMap) {
    const extraEdges = [];
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        if (col < cols - 1 && grid[row][col].right) extraEdges.push([col, row, 'right', col + 1, row, 'left']);
        if (row < rows - 1 && grid[row][col].bottom) extraEdges.push([col, row, 'bottom', col, row + 1, 'top']);
      }
    }
    for (let index = extraEdges.length - 1; index > 0; index -= 1) {
      const swap = Math.floor(random() * (index + 1));
      [extraEdges[index], extraEdges[swap]] = [extraEdges[swap], extraEdges[index]];
    }
    extraEdges.slice(0, Math.max(ctfMode ? 3 : 8, Math.round(cols * rows * (ctfMode ? .09 : .28))))
      .forEach(([col, row, wall, nextCol, nextRow, opposite]) => {
        grid[row][col][wall] = false;
        grid[nextRow][nextCol][opposite] = false;
      });
  }

  // Objective modes need a genuinely roomy center so the hill/flag can fit
  // several tanks at once. Clear the inner edges of a 3x3 patch.
  if (openObjectiveMap) {
    const centerCol = Math.floor(cols / 2);
    const centerRow = Math.floor(rows / 2);
    for (let row = Math.max(0, centerRow - 1); row <= Math.min(rows - 1, centerRow + 1); row += 1) {
      for (let col = Math.max(0, centerCol - 1); col <= Math.min(cols - 1, centerCol + 1); col += 1) {
        if (col < cols - 1) { grid[row][col].right = false; grid[row][col + 1].left = false; }
        if (row < rows - 1) { grid[row][col].bottom = false; grid[row + 1][col].top = false; }
      }
    }

    // Odd-sized arenas can leave a single center-row or center-column tile
    // sealed off by mirrored walls. Open the full center seams so every
    // quarter remains reachable while keeping the layout fair and mirrored.
    for (let row = 0; row < rows; row += 1) {
      const seams = cols % 2 === 0 ? [[centerCol - 1, centerCol]]
        : [[centerCol - 1, centerCol], [centerCol, centerCol + 1]];
      for (const [leftCol, rightCol] of seams) {
        if (leftCol >= 0 && rightCol < cols) {
          grid[row][leftCol].right = false;
          grid[row][rightCol].left = false;
        }
      }
    }
    for (let col = 0; col < cols; col += 1) {
      const seams = rows % 2 === 0 ? [[centerRow - 1, centerRow]]
        : [[centerRow - 1, centerRow], [centerRow, centerRow + 1]];
      for (const [topRow, bottomRow] of seams) {
        if (topRow >= 0 && bottomRow < rows) {
          grid[topRow][col].bottom = false;
          grid[bottomRow][col].top = false;
        }
      }
    }

    // Keep each corner start and flag base from getting boxed into a dead end.
    const bases = [
      { col: 1, row: 1 }, { col: cols - 4, row: 1 },
      { col: cols - 4, row: rows - 3 }, { col: 1, row: rows - 3 }
    ];
    for (const base of bases) {
      const right = Math.min(cols - 2, base.col + 2);
      const bottom = Math.min(rows - 2, base.row + 1);
      for (let row = Math.max(1, base.row); row <= bottom; row += 1) {
        for (let col = Math.max(1, base.col); col <= right; col += 1) {
          if (col < right) {
            grid[row][col].right = false;
            grid[row][col + 1].left = false;
          }
          if (row < bottom) {
            grid[row][col].bottom = false;
            grid[row + 1][col].top = false;
          }
        }
      }
    }
  }

  if (soccerMode) {
    // Soccer is played on an open pitch. Keep only the outer boundary so the
    // tanks and ball stay in the arena while goals sit just inside each end.
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const tile = grid[row][col];
        tile.top = row === 0;
        tile.right = col === cols - 1;
        tile.bottom = row === rows - 1;
        tile.left = col === 0;
      }
    }
  }

  if (survivalMode || soulMode) {
    const extraOpen = [];
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        if (col < cols - 1 && grid[row][col].right) extraOpen.push([col, row, 'right', col + 1, row, 'left']);
        if (row < rows - 1 && grid[row][col].bottom) extraOpen.push([col, row, 'bottom', col, row + 1, 'top']);
      }
    }
    for (let index = extraOpen.length - 1; index > 0; index -= 1) {
      const swap = Math.floor(random() * (index + 1));
      [extraOpen[index], extraOpen[swap]] = [extraOpen[swap], extraOpen[index]];
    }
    const extraWallOpenRate = survivalMode ? .06 : .045;
    extraOpen.slice(0, Math.round(cols * rows * extraWallOpenRate)).forEach(([col, row, wall, nextCol, nextRow, opposite]) => {
      grid[row][col][wall] = false;
      grid[nextRow][nextCol][opposite] = false;
    });
  }

  if (soulMode) {
    const pockets = soulTeamMode
      ? soulTeamSpawnPockets({ cols, rows })
      : soulSpawnPockets({ cols, rows }, playerCount);
    for (const { cells } of pockets) {
      const pocketCells = new Set(cells.map(({ col, row }) => `${col},${row}`));
      for (const { col, row } of cells) {
        if (pocketCells.has(`${col + 1},${row}`)) {
          grid[row][col].right = false;
          grid[row][col + 1].left = false;
        }
        if (pocketCells.has(`${col},${row + 1}`)) {
          grid[row][col].bottom = false;
          grid[row + 1][col].top = false;
        }
      }
    }
  }

  if (payloadMode) {
    // A compact stone keep creates two readable entrances around the rail.
    const centerRow = Math.floor(rows / 2);
    const keepWidth = cols % 2 ? 5 : 6;
    const keepHeight = rows % 2 ? 3 : 2;
    const leftCol = Math.max(1, Math.floor((cols - keepWidth) / 2));
    const rightCol = Math.min(cols - 2, leftCol + keepWidth - 1);
    const topRow = Math.max(1, Math.floor((rows - keepHeight) / 2));
    const bottomRow = Math.min(rows - 2, topRow + keepHeight - 1);
    const entranceRows = rows % 2 ? [centerRow] : [centerRow - 1, centerRow];
    for (let row = topRow; row <= bottomRow; row += 1) {
      for (let col = leftCol; col <= rightCol; col += 1) {
        if (col < rightCol) {
          grid[row][col].right = false;
          grid[row][col + 1].left = false;
        }
        if (row < bottomRow) {
          grid[row][col].bottom = false;
          grid[row + 1][col].top = false;
        }
      }
    }
    for (let col = leftCol; col <= rightCol; col += 1) {
      grid[topRow][col].top = true;
      grid[topRow - 1][col].bottom = true;
      grid[bottomRow][col].bottom = true;
      grid[bottomRow + 1][col].top = true;
    }
    for (let row = topRow; row <= bottomRow; row += 1) {
      const entranceRow = entranceRows.includes(row);
      grid[row][leftCol].left = !entranceRow;
      grid[row][leftCol - 1].right = !entranceRow;
      grid[row][rightCol].right = !entranceRow;
      grid[row][rightCol + 1].left = !entranceRow;
    }
    // Keep two slim bypass lanes outside the keep so its north and south
    // routes remain connected without adding more doors into the chamber.
    const isKeepCell = (col, row) => col >= leftCol && col <= rightCol && row >= topRow && row <= bottomRow;
    const openEdge = (col, row, direction, mirrored = true) => {
      const nextCol = col + direction.dc;
      const nextRow = row + direction.dr;
      if (col < 0 || col >= cols || row < 0 || row >= rows
        || nextCol < 0 || nextCol >= cols || nextRow < 0 || nextRow >= rows) return;
      grid[row][col][direction.wall] = false;
      grid[nextRow][nextCol][direction.opposite] = false;
      if (!mirrored) return;
      const mirrors = direction.dc
        ? [[cols - 2 - col, row], [col, rows - 1 - row], [cols - 2 - col, rows - 1 - row]]
        : [[cols - 1 - col, row], [col, rows - 2 - row], [cols - 1 - col, rows - 2 - row]];
      mirrors.forEach(([mirrorCol, mirrorRow]) => openEdge(mirrorCol, mirrorRow, direction, false));
    };
    // The keep walls can divide the already-generated maze into regions.
    // Reopen mirrored corridors outside the keep until every tile is reachable.
    for (let attempt = 0; attempt < cols * rows; attempt += 1) {
      const seen = new Set(['0,0']);
      const queue = [[0, 0]];
      for (let cursor = 0; cursor < queue.length; cursor += 1) {
        const [col, row] = queue[cursor];
        for (const direction of directions) {
          const nextCol = col + direction.dc;
          const nextRow = row + direction.dr;
          const key = `${nextCol},${nextRow}`;
          if (nextCol < 0 || nextCol >= cols || nextRow < 0 || nextRow >= rows
            || grid[row][col][direction.wall] || seen.has(key)) continue;
          seen.add(key);
          queue.push([nextCol, nextRow]);
        }
      }
      if (seen.size === cols * rows) break;
      let candidate = null;
      for (const [col, row] of queue) {
        candidate = directions.find((direction) => {
          const nextCol = col + direction.dc;
          const nextRow = row + direction.dr;
          return nextCol >= 0 && nextCol < cols && nextRow >= 0 && nextRow < rows
            && !seen.has(`${nextCol},${nextRow}`) && grid[row][col][direction.wall]
            && isKeepCell(col, row) === isKeepCell(nextCol, nextRow);
        });
        if (candidate) {
          candidate = { col, row, direction: candidate };
          break;
        }
      }
      if (!candidate) break;
      openEdge(candidate.col, candidate.row, candidate.direction);
    }
  }

  if (payloadMode) {
    // Clear a one-cell path beneath the curved payload line so it never
    // appears painted over a wall the tanks still collide with.
    const track = payloadTrackGeometry({ left, top, width: cols * cell, height: rows * cell, rows, cols, cell,
      payloadRouteVariant, payloadFlipX, payloadFlipY });
    let previous = null;
    const openBetween = (col, row, nextCol, nextRow) => {
      if (nextCol > col) { grid[row][col].right = false; grid[nextRow][nextCol].left = false; }
      else if (nextCol < col) { grid[row][col].left = false; grid[nextRow][nextCol].right = false; }
      else if (nextRow > row) { grid[row][col].bottom = false; grid[nextRow][nextCol].top = false; }
      else if (nextRow < row) { grid[row][col].top = false; grid[nextRow][nextCol].bottom = false; }
    };
    for (const point of track.points) {
      const next = {
        col: Math.max(0, Math.min(cols - 1, Math.floor((point.x - left) / cell))),
        row: Math.max(0, Math.min(rows - 1, Math.floor((point.y - top) / cell)))
      };
      if (previous) {
        let col = previous.col;
        let row = previous.row;
        while (col !== next.col || row !== next.row) {
          if (col !== next.col) {
            const step = Math.sign(next.col - col);
            openBetween(col, row, col + step, row);
            col += step;
          }
          if (row !== next.row) {
            const step = Math.sign(next.row - row);
            openBetween(col, row, col, row + step);
            row += step;
          }
        }
      }
      previous = next;
    }
  }

  const walls = [];
  const addWall = (horizontal, x, y) => {
    const length = cell + WALL_THICKNESS;
    const half = WALL_THICKNESS / 2;
    const rect = horizontal
      ? { left: x - half, top: y - half, right: x + cell + half, bottom: y + half }
      : { left: x - half, top: y - half, right: x + half, bottom: y + cell + half };
    walls.push({ ...rect, horizontal, x, y, length });
  };
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const x = left + col * cell;
      const y = top + row * cell;
      const tile = grid[row][col];
      if (tile.top) addWall(true, x, y);
      if (tile.left) addWall(false, x, y);
      if (col === cols - 1 && tile.right) addWall(false, x + cell, y);
      if (row === rows - 1 && tile.bottom) addWall(true, x, y + cell);
    }
  }
  const wallBuckets = Array.from({ length: cols * rows }, () => []);
  const clampCell = (value, count) => Math.max(0, Math.min(count - 1, value));
  for (const wall of walls) {
    wall.queryStamp = 0;
    const minCol = clampCell(Math.floor((wall.left - left) / cell), cols);
    const maxCol = clampCell(Math.floor((wall.right - left) / cell), cols);
    const minRow = clampCell(Math.floor((wall.top - top) / cell), rows);
    const maxRow = clampCell(Math.floor((wall.bottom - top) / cell), rows);
    for (let row = minRow; row <= maxRow; row += 1) {
      for (let col = minCol; col <= maxCol; col += 1) wallBuckets[row * cols + col].push(wall);
    }
  }
  return {
    sizeName, cols, rows, cell,
    left, top, width: cols * cell, height: rows * cell, grid, walls, wallBuckets, wallQueryStamp: 0,
    movementScale,
    payloadMode, payloadRouteVariant, payloadFlipX, payloadFlipY
  };
}

function roundedRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
}

function prepareCanvas(canvas, logicalWidth, logicalHeight) {
  const pixelRatio = Math.min(2, Math.max(1, Number(window.devicePixelRatio) || 1));
  const pixelWidth = Math.round(logicalWidth * pixelRatio);
  const pixelHeight = Math.round(logicalHeight * pixelRatio);
  if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
  canvas.dataset.pixelRatio = String(pixelRatio);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  return { ctx, pixelRatio };
}

function drawBoard(ctx, maze) {
  ctx.clearRect(0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = '#c6c6c6';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  for (let row = 0; row < maze.rows; row += 1) {
    for (let col = 0; col < maze.cols; col += 1) {
      const x = maze.left + col * maze.cell;
      const y = maze.top + row * maze.cell;
      ctx.fillStyle = (row + col) % 2 ? '#d4d4d4' : '#e5e5e5';
      ctx.fillRect(x, y, maze.cell, maze.cell);
      ctx.strokeStyle = 'rgba(83,83,83,.12)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + .5, y + .5, maze.cell - 1, maze.cell - 1);
    }
  }

  ctx.fillStyle = '#626262';
  for (const wall of maze.walls) {
    if (wall.horizontal) {
      ctx.fillRect(wall.x - WALL_THICKNESS / 2, wall.y - WALL_THICKNESS / 2,
        wall.length, WALL_THICKNESS);
      ctx.fillStyle = 'rgba(255,255,255,.24)';
      ctx.fillRect(wall.x, wall.y - WALL_THICKNESS / 2, maze.cell, 1.2);
      ctx.fillStyle = '#626262';
    } else {
      ctx.fillRect(wall.x - WALL_THICKNESS / 2, wall.y - WALL_THICKNESS / 2,
        WALL_THICKNESS, wall.length);
      ctx.fillStyle = 'rgba(255,255,255,.24)';
      ctx.fillRect(wall.x - WALL_THICKNESS / 2, wall.y, 1.2, maze.cell);
      ctx.fillStyle = '#626262';
    }
  }
}

function payloadTrackGeometry(maze) {
  // Two squared, mirrored routes use the open lanes around the central keep.
  // Their 90-degree switchbacks can be inverted while starts stay in opposite
  // corners, keeping every Payload roster on the same full 4v4 arena.
  const routeTemplates = [
    [[.035, .94], [.12, .94], [.12, .17], [.88, .17], [.88, .83], [.965, .83], [.965, .06]],
    [[.035, .94], [.035, .20], [.20, .20], [.20, .83], [.80, .83], [.80, .15], [.965, .15]]
  ];
  const transform = ([x, y]) => ({
    x: maze.left + (maze.payloadFlipX ? 1 - x : x) * maze.width,
    y: maze.top + (maze.payloadFlipY ? 1 - y : y) * maze.height
  });
  const anchors = routeTemplates[maze.payloadRouteVariant ? 1 : 0].map(transform);
  const points = [];
  let length = 0;
  for (let segment = 0; segment < anchors.length - 1; segment += 1) {
    const p1 = anchors[segment];
    const p2 = anchors[segment + 1];
    const segmentLength = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const steps = Math.max(1, Math.ceil(segmentLength / Math.max(5, maze.cell * .14)));
    for (let step = 0; step < steps; step += 1) {
      const t = step / steps;
      const x = p1.x + (p2.x - p1.x) * t;
      const y = p1.y + (p2.y - p1.y) * t;
      if (points.length) length += Math.hypot(x - points.at(-1).x, y - points.at(-1).y);
      points.push({ x, y, distance: length });
    }
  }
  const last = anchors.at(-1);
  length += Math.hypot(last.x - points.at(-1).x, last.y - points.at(-1).y);
  points.push({ ...last, distance: length });
  const cornerFor = (point) => ({ x: point.x < maze.left + maze.width / 2 ? 'left' : 'right',
    y: point.y < maze.top + maze.height / 2 ? 'top' : 'bottom' });
  return { points, start: 0, end: length, midpoint: length / 2, length,
    startCorner: cornerFor(points[0]), endCorner: cornerFor(points.at(-1)) };
}

function payloadPointAtDistance(track, distance) {
  const target = Math.max(track.start, Math.min(track.end, Number(distance) || 0));
  let low = 0;
  let high = track.points.length - 1;
  while (low < high - 1) {
    const middle = (low + high) >> 1;
    if (track.points[middle].distance < target) low = middle;
    else high = middle;
  }
  const from = track.points[low];
  const to = track.points[high];
  const span = to.distance - from.distance || 1;
  const t = Math.max(0, Math.min(1, (target - from.distance) / span));
  return {
    x: from.x + (to.x - from.x) * t,
    y: from.y + (to.y - from.y) * t,
    angle: Math.atan2(to.y - from.y, to.x - from.x),
    distance: target
  };
}

function createPayloadState(maze) {
  const track = payloadTrackGeometry(maze);
  return {
    track, distance: track.midpoint, ...payloadPointAtDistance(track, track.midpoint),
    teamIndex: null, contested: false, pushers: 0
  };
}

function drawPayloadScene(ctx, maze, state, teamPalettes, time = 0) {
  const track = state?.track || payloadTrackGeometry(maze);
  const position = Number.isFinite(state?.distance)
    ? payloadPointAtDistance(track, state.distance)
    : { x: state?.x ?? payloadPointAtDistance(track, track.midpoint).x,
      y: state?.y ?? payloadPointAtDistance(track, track.midpoint).y, angle: 0 };
  const controlled = Number.isInteger(state?.teamIndex) && !state?.contested;
  const controlColor = controlled ? teamPalettes[state.teamIndex]?.light || '#aeb4bd' : '#aeb4bd';
  const zoneRadius = maze.cell * 1.12;
  const pointAt = (distance) => payloadPointAtDistance(track, distance);
  const drawTrackLine = (offset, color, width) => {
    ctx.beginPath();
    track.points.forEach((point, index) => {
      const before = track.points[Math.max(0, index - 1)];
      const after = track.points[Math.min(track.points.length - 1, index + 1)];
      const incomingLength = Math.hypot(point.x - before.x, point.y - before.y) || 1;
      const outgoingLength = Math.hypot(after.x - point.x, after.y - point.y) || 1;
      const incoming = { x: (point.x - before.x) / incomingLength, y: (point.y - before.y) / incomingLength };
      const outgoing = { x: (after.x - point.x) / outgoingLength, y: (after.y - point.y) / outgoingLength };
      const normalIn = { x: -incoming.y, y: incoming.x };
      const normalOut = { x: -outgoing.y, y: outgoing.x };
      let normalX = index === 0 ? normalOut.x : index === track.points.length - 1 ? normalIn.x : normalIn.x + normalOut.x;
      let normalY = index === 0 ? normalOut.y : index === track.points.length - 1 ? normalIn.y : normalIn.y + normalOut.y;
      const normalLength = Math.hypot(normalX, normalY) || 1;
      normalX /= normalLength; normalY /= normalLength;
      const projection = index === 0 || index === track.points.length - 1 ? 1
        : Math.max(.35, normalX * normalOut.x + normalY * normalOut.y);
      const miter = Math.min(Math.abs(offset) * 2.5, Math.abs(offset / projection)) * Math.sign(offset || 1);
      const x = point.x + normalX * miter;
      const y = point.y + normalY * miter;
      if (index === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'butt'; ctx.lineJoin = 'miter'; ctx.miterLimit = 3; ctx.stroke();
  };
  ctx.save();

  // Squared track bed with paired rails and ties aligned to each straight leg.
  drawTrackLine(0, '#4b4d50', maze.cell * .4);
  drawTrackLine(0, '#2d2f32', maze.cell * .28);
  for (let distance = 0; distance <= track.length; distance += maze.cell * .38) {
    const point = pointAt(distance);
    const normal = point.angle + Math.PI / 2;
    const dx = Math.cos(normal) * maze.cell * .15;
    const dy = Math.sin(normal) * maze.cell * .15;
    ctx.strokeStyle = '#686a6c'; ctx.lineWidth = Math.max(3, maze.cell * .065);
    ctx.beginPath(); ctx.moveTo(point.x - dx, point.y - dy); ctx.lineTo(point.x + dx, point.y + dy); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.16)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(point.x - dx, point.y - dy - 1); ctx.lineTo(point.x + dx, point.y + dy - 1); ctx.stroke();
  }
  drawTrackLine(-maze.cell * .085, '#17191b', Math.max(5, maze.cell * .07));
  drawTrackLine(maze.cell * .085, '#17191b', Math.max(5, maze.cell * .07));
  drawTrackLine(-maze.cell * .085, '#b8bdc1', Math.max(2, maze.cell * .032));
  drawTrackLine(maze.cell * .085, '#b8bdc1', Math.max(2, maze.cell * .032));
  drawTrackLine(-maze.cell * .085 - 1, 'rgba(255,255,255,.38)', 1);
  drawTrackLine(maze.cell * .085 - 1, 'rgba(255,255,255,.38)', 1);

  // Team-colored destination pylons replace the oversized mine artwork.
  for (const teamIndex of [0, 1]) {
    const palette = teamPalettes[teamIndex] || PALETTES[teamIndex];
    const endpoint = pointAt(teamIndex === 0 ? track.start : track.end);
    ctx.save(); ctx.translate(endpoint.x, endpoint.y); ctx.rotate(endpoint.angle);
    ctx.fillStyle = '#3b3d40'; ctx.strokeStyle = '#85898d'; ctx.lineWidth = 2;
    roundedRect(ctx, -maze.cell * .24, -maze.cell * .34, maze.cell * .48, maze.cell * .68, maze.cell * .08);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = palette.base; ctx.fillRect(-maze.cell * .12, -maze.cell * .2, maze.cell * .24, maze.cell * .4);
    ctx.fillStyle = palette.light; ctx.beginPath(); ctx.arc(0, 0, Math.max(3, maze.cell * .07), 0, TAU); ctx.fill();
    ctx.restore();
  }

  const pulse = .5 + .5 * Math.sin(time * 4.4);
  ctx.globalAlpha = controlled ? .22 + pulse * .08 : .13 + pulse * .035;
  ctx.fillStyle = controlColor;
  ctx.beginPath(); ctx.arc(position.x, position.y, zoneRadius, 0, TAU); ctx.fill();
  ctx.globalAlpha = 1;
  ctx.save();
  ctx.shadowColor = controlColor; ctx.shadowBlur = controlled ? 17 + pulse * 7 : 8;
  ctx.strokeStyle = controlColor; ctx.lineWidth = controlled ? 4 : 3;
  ctx.beginPath(); ctx.arc(position.x, position.y, zoneRadius, 0, TAU); ctx.stroke();
  ctx.setLineDash([5, 8]); ctx.globalAlpha = .55 + pulse * .18; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(position.x, position.y, zoneRadius - 7, time * .45, time * .45 + TAU * .72); ctx.stroke();
  ctx.setLineDash([]); ctx.restore();

  // A polished crown medallion makes the escort objective read like Gladiator.
  ctx.save(); ctx.translate(position.x, position.y);
  const size = maze.cell * .38;
  ctx.shadowColor = controlled ? controlColor : '#000'; ctx.shadowBlur = controlled ? 14 : 5;
  ctx.fillStyle = '#25272a'; ctx.strokeStyle = '#d5d8da'; ctx.lineWidth = Math.max(3, maze.cell * .055);
  ctx.beginPath(); ctx.arc(0, 0, size, 0, TAU); ctx.fill(); ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = controlled ? controlColor : '#777c81'; ctx.lineWidth = Math.max(2, maze.cell * .035);
  ctx.beginPath(); ctx.arc(0, 0, size * .78, time * .55, time * .55 + TAU * .82); ctx.stroke();
  ctx.scale(size / 18, size / 18);
  ctx.fillStyle = '#f0c64d'; ctx.strokeStyle = '#6c5012'; ctx.lineWidth = 1.7;
  ctx.beginPath(); ctx.moveTo(-12, -7); ctx.lineTo(-8, 4); ctx.lineTo(-3, -1);
  ctx.lineTo(0, 5); ctx.lineTo(4, -1); ctx.lineTo(9, 4); ctx.lineTo(12, -7);
  ctx.lineTo(9, 9); ctx.lineTo(-9, 9); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#ffe58a'; ctx.fillRect(-8, 5, 16, 2);
  for (const x of [-12, 12, 0]) {
    ctx.beginPath(); ctx.arc(x, x === 0 ? 5 : -7, 2, 0, TAU); ctx.fill();
  }
  ctx.restore();

  ctx.globalAlpha = .72;
  for (let spark = 0; spark < (controlled ? 6 : 3); spark += 1) {
    const angle = time * .68 + spark * TAU / 6;
    const radius = zoneRadius * (.72 + .1 * Math.sin(time * 2 + spark));
    const sx = position.x + Math.cos(angle) * radius;
    const sy = position.y + Math.sin(angle) * radius * .72;
    ctx.fillStyle = spark % 2 ? '#f5e9bf' : controlColor;
    ctx.beginPath(); ctx.moveTo(sx, sy - 2.4); ctx.lineTo(sx + 2.1, sy);
    ctx.lineTo(sx, sy + 2.4); ctx.lineTo(sx - 2.1, sy); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

function makeTank(player, col, row, maze, paletteIndex = player) {
  const cell = maze.grid[row][col];
  const exits = [
    { open: !cell.right, angle: 0 },
    { open: !cell.bottom, angle: Math.PI / 2 },
    { open: !cell.left, angle: Math.PI },
    { open: !cell.top, angle: -Math.PI / 2 }
  ].filter((direction) => direction.open);
  let angle = exits.length ? exits[Math.floor(Math.random() * exits.length)].angle : 0;
  if (player > 0) angle += Math.PI;
  // Keep tanks at a consistent fraction of a grid tile on every map size.
  const scale = Math.max(.32, Math.min(.86, maze.cell * .11 / TANK_RADIUS));
  return {
    player,
    paletteIndex,
    isBot: false,
    bot: null,
    scale,
    radius: TANK_RADIUS * scale,
    movementScale: maze.movementScale || 1,
    speedScale: 1,
    x: maze.left + (col + .5) * maze.cell,
    y: maze.top + (row + .5) * maze.cell,
    angle,
    vx: 0,
    vy: 0,
    speed: 0,
    cooldown: 0,
    ammo: MAGAZINE_SIZE,
    reloadTimer: 0,
    recoil: 0,
    speedBoost: false,
    speedUntil: 0,
    trailTimer: randomBetween(0, .06),
    power: null,
    powerUntil: 0,
    powerClock: 0,
    powerUses: 0,
    shieldCharges: 0,
    powerQueue: [],
    carriedSouls: 0,
    carryingFlag: false
  };
}

function createBotBrain() {
  return {
    thinkIn: randomBetween(0, .14),
    fireCheckIn: randomBetween(.12, .3),
    dodgeCheckIn: randomBetween(0, .1),
    dodgeUntil: 0,
    dodgePoint: null,
    angleBias: randomBetween(-.04, .04),
    sprayShotsLeft: 0,
    sprayIndex: 0,
    sprayCenterAngle: 0,
    sprayCooldownUntil: 0,
    reverseFireUntil: 0,
    reverseFireReadyAt: 0,
    targetPoint: null,
    targetKind: 'none',
    targetPlayer: null,
    orbitSign: Math.random() < .5 ? -1 : 1,
    attackStyle: Math.random() < .64 ? 'orbit' : 'approach',
    attackStyleIn: randomBetween(1.4, 3.1),
    planMode: null,
    planUntil: 0,
    safeSpot: null,
    bankShotAngle: null,
    bankShotTarget: null,
    bankShotUntil: 0,
    bankShotCooldownUntil: 0,
    keeperAdvanceActiveUntil: 0,
    keeperAdvanceNextAt: 0,
    ctfRallyUntil: 0,
    ctfRallySpent: false,
    ctfRallyKey: '',
    targetPowerup: null,
    riskMap: null,
    riskMapExpires: 0,
    wasReloading: false,
    reloadRetreatPoint: null,
    input: { forward: false, backward: false, left: false, right: false, shoot: false }
  };
}

function powerUsesFor(type) {
  if (type === 'rapid') return MAGAZINE_SIZE * 2;
  if (type === 'speed' || type === 'shield') return 0;
  return 1;
}

function activateQueuedPower(tank) {
  const next = tank.powerQueue?.shift();
  tank.power = next?.type || null;
  tank.powerUses = next ? next.uses : 0;
  tank.powerUntil = 0;
  tank.powerClock = 0;
}

function insertQueuedPower(tank, entry) {
  if (tank.powerQueue.length >= MAX_POWER_QUEUE) return false;
  if (entry.type === 'rapid') {
    tank.powerQueue.push(entry);
    return true;
  }
  const firstRapid = tank.powerQueue.findIndex((queued) => queued.type === 'rapid');
  if (firstRapid < 0) tank.powerQueue.push(entry);
  else tank.powerQueue.splice(firstRapid, 0, entry);
  return true;
}

function queuePower(tank, type) {
  if (type === 'shield') {
    tank.shieldCharges = (tank.shieldCharges || 0) + 1;
    return true;
  }
  if (!tank.power) {
    tank.power = type;
    tank.powerUses = powerUsesFor(type);
    tank.powerUntil = 0;
    return true;
  }
  if (tank.power === 'rapid' && type !== 'rapid') {
    if (tank.powerQueue.length >= MAX_POWER_QUEUE) return false;
    const interruptedRapid = { type: 'rapid', uses: tank.powerUses };
    tank.power = type;
    tank.powerUses = powerUsesFor(type);
    insertQueuedPower(tank, interruptedRapid);
    return true;
  }
  if (!insertQueuedPower(tank, { type, uses: powerUsesFor(type) })) return false;
  return true;
}

function chooseSpawnCells(maze, count) {
  const cells = [];
  for (let row = 0; row < maze.rows; row += 1) {
    for (let col = 0; col < maze.cols; col += 1) cells.push({ col, row });
  }
  const chosen = [];
  while (chosen.length < Math.min(count, cells.length)) {
    let bestIndex = -1;
    let bestScore = -Infinity;
    for (let index = 0; index < cells.length; index += 1) {
      const candidate = cells[index];
      const score = chosen.length
        ? Math.min(...chosen.map((other) => Math.abs(candidate.col - other.col) + Math.abs(candidate.row - other.row)))
          + Math.random() * .08
        : Math.abs(candidate.col - (maze.cols - 1) / 2) + Math.abs(candidate.row - (maze.rows - 1) / 2)
          + Math.random() * .08;
      if (score > bestScore) { bestScore = score; bestIndex = index; }
    }
    chosen.push(cells.splice(bestIndex, 1)[0]);
  }
  return chosen;
}

function chooseTeamSpawnCells(maze, humanCount, botCount) {
  const available = [];
  for (let row = 0; row < maze.rows; row += 1) {
    for (let col = 0; col < maze.cols; col += 1) available.push({ col, row });
  }
  const pickCluster = (count, centerCol) => {
    available.sort((a, b) => {
      const aScore = Math.abs(a.col - centerCol) + Math.abs(a.row - (maze.rows - 1) / 2);
      const bScore = Math.abs(b.col - centerCol) + Math.abs(b.row - (maze.rows - 1) / 2);
      return aScore - bScore || Math.random() - .5;
    });
    return available.splice(0, Math.min(count, available.length));
  };
  return [
    ...pickCluster(humanCount, (maze.cols - 1) * .18),
    ...pickCluster(botCount, (maze.cols - 1) * .82)
  ];
}

function chooseGroupedTeamSpawnCells(maze, teamCount, teamSize) {
  const right = maze.cols - 2;
  const bottom = maze.rows - 2;
  const corners = [
    [{ col: 1, row: 1 }, { col: 2, row: 1 }, { col: 1, row: 2 }, { col: 2, row: 2 }],
    [{ col: right, row: 1 }, { col: right - 1, row: 1 }, { col: right, row: 2 }, { col: right - 1, row: 2 }],
    [{ col: right, row: bottom }, { col: right - 1, row: bottom }, { col: right, row: bottom - 1 }, { col: right - 1, row: bottom - 1 }],
    [{ col: 1, row: bottom }, { col: 2, row: bottom }, { col: 1, row: bottom - 1 }, { col: 2, row: bottom - 1 }]
  ];
  const selectedCorners = teamCount === 2 ? [corners[0], corners[2]] : corners.slice(0, teamCount);
  const shuffled = selectedCorners;
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled.flatMap((corner, teamIndex) => corner.slice(0, teamSize).map((cell, slot) => ({
    ...cell,
    teamIndex,
    teamSpawnCol: corner[0].col,
    teamSpawnRow: corner[0].row,
    slot
  })));
}

function soulSpawnPockets(maze, playerCount = 0) {
  const candidates = [];
  for (let row = 1; row < maze.rows - 1; row += 2) {
    for (let col = 1; col < maze.cols - 1; col += 2) candidates.push({ col, row });
  }
  const corners = [
    { col: 1, row: 1 },
    { col: candidates.reduce((max, cell) => Math.max(max, cell.col), 1), row: 1 },
    { col: candidates.reduce((max, cell) => Math.max(max, cell.col), 1), row: candidates.reduce((max, cell) => Math.max(max, cell.row), 1) },
    { col: 1, row: candidates.reduce((max, cell) => Math.max(max, cell.row), 1) }
  ];
  const selected = [];
  const addCell = (cell) => {
    if (candidates.some((candidate) => candidate.col === cell.col && candidate.row === cell.row)
      && !selected.some((candidate) => candidate.col === cell.col && candidate.row === cell.row)) selected.push(cell);
  };
  corners.forEach(addCell);
  while (selected.length < Math.min(playerCount, candidates.length)) {
    const available = candidates.filter((candidate) => !selected.some((cell) => cell.col === candidate.col && cell.row === candidate.row));
    const farthest = available.map((candidate) => ({
      candidate,
      separation: Math.min(...selected.map((cell) => (candidate.col - cell.col) ** 2 + (candidate.row - cell.row) ** 2))
    })).sort((a, b) => b.separation - a.separation);
    if (!farthest.length) break;
    const bestDistance = farthest[0].separation;
    const equallyFar = farthest.filter((entry) => entry.separation === bestDistance);
    addCell(equallyFar[Math.floor(Math.random() * equallyFar.length)].candidate);
  }
  return selected.map((base) => ({ base, cells: [base] }));
}

function soulTeamSpawnPockets(maze) {
  const pocket = (col, row, inwardX, inwardY) => {
    const base = { col, row };
    return {
      base,
      cells: [base, { col: col + inwardX, row }, { col, row: row + inwardY }]
    };
  };
  const rightCol = maze.cols - 1;
  const bottomRow = maze.rows - 1;
  return [
    pocket(0, 0, 1, 1),
    pocket(rightCol, 0, -1, 1),
    pocket(rightCol, bottomRow, -1, -1),
    pocket(0, bottomRow, 1, -1)
  ];
}

function chooseSoulTeamSpawnCells(maze, teamCount, teamSize) {
  const pockets = teamCount === 4
    ? soulTeamSpawnPockets(maze)
    : soulSpawnPockets(maze, teamCount * teamSize).slice(0, teamCount);
  return pockets.flatMap(({ base, cells }, teamIndex) => {
    const rest = cells.filter((cell) => cell.col !== base.col || cell.row !== base.row);
    for (let index = rest.length - 1; index > 0; index -= 1) {
      const swap = Math.floor(Math.random() * (index + 1));
      [rest[index], rest[swap]] = [rest[swap], rest[index]];
    }
    return [base, ...rest].slice(0, teamSize).map((cell, slot) => ({
      ...cell, teamIndex, teamSpawnCol: base.col, teamSpawnRow: base.row, slot
    }));
  });
}

function chooseSoulSpawnCells(maze, playerCount) {
  const bases = soulSpawnPockets(maze, playerCount).map(({ base }) => base);
  for (let index = bases.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    [bases[index], bases[swap]] = [bases[swap], bases[index]];
  }
  return bases.slice(0, playerCount).map((cell, player) => ({
    ...cell, teamIndex: player, teamSpawnCol: cell.col, teamSpawnRow: cell.row
  }));
}

function chooseSoccerSpawnCells(maze, teamSize) {
  const topRow = 1;
  const bottomRow = maze.rows - 2;
  const teamSpawns = [];
  for (let teamIndex = 0; teamIndex < 2; teamIndex += 1) {
    const rightSide = teamIndex === 1;
    const outerCol = rightSide ? maze.cols - 2 : 1;
    const innerCol = rightSide ? maze.cols - 3 : 2;
    const slots = [
      { col: outerCol, row: topRow },
      { col: outerCol, row: bottomRow },
      { col: innerCol, row: topRow },
      { col: innerCol, row: bottomRow }
    ];
    for (let index = slots.length - 1; index > 0; index -= 1) {
      const swap = Math.floor(Math.random() * (index + 1));
      [slots[index], slots[swap]] = [slots[swap], slots[index]];
    }
    teamSpawns.push(...slots.slice(0, teamSize).map((cell, slot) => ({
      ...cell, teamIndex, teamSpawnCol: cell.col, teamSpawnRow: cell.row, slot
    })));
  }
  return teamSpawns;
}

function choosePayloadSpawnCells(maze, teamSize) {
  const spawns = [];
  const track = payloadTrackGeometry(maze);
  const objective = payloadPointAtDistance(track, track.midpoint);
  const safeRadius = maze.cell * 1.72;
  const chosen = new Set();
  for (let teamIndex = 0; teamIndex < 2; teamIndex += 1) {
    const corner = teamIndex === 0 ? track.startCorner : track.endCorner;
    const outerCol = corner.x === 'left' ? 1 : maze.cols - 2;
    const innerCol = corner.x === 'left' ? 2 : maze.cols - 3;
    const baseRow = corner.y === 'top' ? 1 : maze.rows - 2;
    const innerRow = corner.y === 'top' ? 2 : maze.rows - 3;
    const cornerSlots = [
      { col: outerCol, row: baseRow }, { col: innerCol, row: baseRow },
      { col: outerCol, row: innerRow }, { col: innerCol, row: innerRow }
    ];
    const objectiveDistance = ({ col, row }) => Math.hypot(
      maze.left + (col + .5) * maze.cell - objective.x,
      maze.top + (row + .5) * maze.cell - objective.y
    );
    const slots = cornerSlots.filter((cell) => objectiveDistance(cell) >= safeRadius
      && !chosen.has(`${cell.col},${cell.row}`));
    if (slots.length < teamSize) {
      const fallback = [];
      for (let row = 1; row < maze.rows - 1; row += 1) {
        for (let col = 1; col < maze.cols - 1; col += 1) {
          const cell = { col, row };
          if (Math.hypot(col - outerCol, row - baseRow) < 1.5
            || objectiveDistance(cell) < safeRadius || chosen.has(`${col},${row}`)) continue;
          fallback.push(cell);
        }
      }
      fallback.sort((a, b) => objectiveDistance(b) - objectiveDistance(a));
      for (const cell of fallback) {
        if (slots.length >= teamSize) break;
        if (!slots.some((candidate) => candidate.col === cell.col && candidate.row === cell.row)) slots.push(cell);
      }
    }
    slots.sort((a, b) => Math.hypot(a.col - outerCol, a.row - baseRow)
      - Math.hypot(b.col - outerCol, b.row - baseRow));
    for (let index = slots.length - 1; index > 0; index -= 1) {
      const swap = Math.floor(Math.random() * (index + 1));
      [slots[index], slots[swap]] = [slots[swap], slots[index]];
    }
    const teamSpawns = slots.slice(0, teamSize).map((cell, slot) => ({
      ...cell, teamIndex, teamSpawnCol: outerCol, teamSpawnRow: baseRow, slot
    }));
    teamSpawns.forEach((cell) => chosen.add(`${cell.col},${cell.row}`));
    spawns.push(...teamSpawns);
  }
  return spawns;
}

function resolvePaletteIndices(playerCount, humanPlayerCount, humanColorIndices = []) {
  const paletteIndices = Array(playerCount).fill(null);
  const used = new Set();
  for (let player = 0; player < humanPlayerCount; player += 1) {
    const requested = Number(humanColorIndices[player]);
    const preferred = Number.isInteger(requested) && requested >= 0 && requested < PALETTES.length
      ? requested
      : player % PALETTES.length;
    let paletteIndex = preferred;
    if (used.has(paletteIndex)) paletteIndex = PALETTES.findIndex((_, index) => !used.has(index));
    paletteIndices[player] = paletteIndex;
    used.add(paletteIndex);
  }
  let nextPalette = 0;
  for (let player = humanPlayerCount; player < playerCount; player += 1) {
    while (used.has(nextPalette) && nextPalette < PALETTES.length) nextPalette += 1;
    if (nextPalette >= PALETTES.length) nextPalette = 0;
    paletteIndices[player] = nextPalette;
    used.add(nextPalette);
    nextPalette += 1;
  }
  return paletteIndices;
}

function resolveTeamPaletteIndices(teamCount, humanColorIndices = [], teamSize = 2, humanPlayerCount = 1) {
  const indices = [];
  const used = new Set();
  for (let team = 0; team < teamCount; team += 1) {
    const requested = teamSize === 1 && team < humanPlayerCount
      ? Number(humanColorIndices[team])
      : team === 0 ? Number(humanColorIndices[0]) : NaN;
    let paletteIndex = Number.isInteger(requested) && requested >= 0 && requested < PALETTES.length && !used.has(requested)
      ? requested : PALETTES.findIndex((_, index) => !used.has(index));
    if (paletteIndex < 0) paletteIndex = team % PALETTES.length;
    indices.push(paletteIndex);
    used.add(paletteIndex);
  }
  return indices;
}

function createTanks(maze, playerCount = 2, humanPlayerCount = playerCount, humanColorIndices = [], options = {}) {
  const spawns = options.payloadMode
    ? choosePayloadSpawnCells(maze, options.teamSize)
    : options.soccerMode
    ? chooseSoccerSpawnCells(maze, options.teamSize)
    : options.soulMode ? options.teamMode
      ? chooseSoulTeamSpawnCells(maze, options.teamCount, options.teamSize)
      : chooseSoulSpawnCells(maze, playerCount)
    : options.teamMode
    ? chooseGroupedTeamSpawnCells(maze, options.teamCount, options.teamSize)
    : options.survival
      ? chooseTeamSpawnCells(maze, humanPlayerCount, playerCount - humanPlayerCount)
    : chooseSpawnCells(maze, playerCount);
  const paletteIndices = options.teamMode
    ? Array.from({ length: playerCount }, (_, player) => options.teamPaletteIndices[Math.floor(player / options.teamSize)] ?? 0)
    : resolvePaletteIndices(playerCount, humanPlayerCount, humanColorIndices);
  return spawns.slice(0, playerCount).map(({ col, row, teamIndex: spawnTeamIndex, teamSpawnCol, teamSpawnRow }, player) => {
    let tankPalette = paletteIndices[player];
    if (options.teamMode && Number.isInteger(spawnTeamIndex)) tankPalette = options.teamPaletteIndices[spawnTeamIndex] ?? tankPalette;
    if (player < humanPlayerCount && options.largeMatchBlueBots) {
      tankPalette = resolvePaletteIndices(humanPlayerCount, humanPlayerCount, humanColorIndices)[player];
    }
    if (player >= humanPlayerCount) {
      if (options.largeMatchBlueBots) tankPalette = options.bluePaletteIndex;
      else if (options.survival) tankPalette = options.bluePaletteIndex;
    }
    const tank = makeTank(player, col, row, maze, tankPalette);
    if (options.soulMode) {
      const protection = Number(options.spawnProtectionSeconds);
      tank.spawnProtection = Number.isFinite(protection) ? Math.max(0, Math.min(5, protection)) : 1.5;
    }
    if (options.soccerMode) tank.angle = Math.atan2(maze.top + maze.height / 2 - tank.y, maze.left + maze.width / 2 - tank.x);
    if (options.payloadMode) tank.angle = Math.atan2(maze.top + maze.height / 2 - tank.y, maze.left + maze.width / 2 - tank.x);
    if (options.survival) {
      const opposingSpawns = player < humanPlayerCount
        ? spawns.slice(humanPlayerCount, playerCount) : spawns.slice(0, humanPlayerCount);
      const opponents = opposingSpawns.map((spawn) => ({
        x: maze.left + (spawn.col + .5) * maze.cell,
        y: maze.top + (spawn.row + .5) * maze.cell
      }));
      tank.angle = survivalFacingAngle(tank.x, tank.y, opponents);
    }
    tank.spawnCell = { col, row };
    tank.teamSpawnCell = { col: teamSpawnCol ?? col, row: teamSpawnRow ?? row };
    tank.isBot = player >= humanPlayerCount;
    if (options.survival) tank.teamId = player < humanPlayerCount ? 'human-team' : 'bot-team';
    if (options.teamMode) {
      const teamIndex = spawnTeamIndex ?? Math.floor(player / options.teamSize);
      tank.teamId = `team-${teamIndex}`;
      tank.teamIndex = teamIndex;
    } else if (options.soulMode) {
      tank.teamIndex = player;
    }
    if (tank.isBot) tank.bot = createBotBrain();
    return tank;
  });
}

function drawTank(ctx, tank, simTime = 0, { drawBadges = true, drawGroundShadow = true } = {}) {
  if (tank.exploding) return;
  const palette = PALETTES[tank.paletteIndex ?? (tank.player % PALETTES.length)];
  const recoil = Math.max(0, Math.min(1, tank.recoil / .15));
  ctx.save();
  ctx.translate(tank.x, tank.y);
  ctx.rotate(tank.angle);
  ctx.scale(tank.scale, tank.scale);

  if (drawGroundShadow) {
    ctx.fillStyle = 'rgba(30,25,30,.27)';
    ctx.beginPath();
    ctx.ellipse(-1, 4, 22, 18, 0, 0, TAU);
    ctx.fill();
  }

  // Low-profile chassis, twin tracks and an extended cannon.
  for (const side of [-1, 1]) {
    ctx.fillStyle = palette.track;
    ctx.strokeStyle = '#19191b';
    ctx.lineWidth = 2.3;
    roundedRect(ctx, -17, side * 13 - 4.5, 36, 9, 1.5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#77777b';
    for (let mark = -13; mark <= 15; mark += 7) ctx.fillRect(mark, side * 13 - 1.2, 4, 2.4);
  }

  ctx.fillStyle = palette.base;
  ctx.strokeStyle = '#171719';
  ctx.lineWidth = 2.7;
  ctx.beginPath();
  ctx.moveTo(-13, -17);
  ctx.lineTo(12, -17);
  ctx.lineTo(17, -12);
  ctx.lineTo(17, 14);
  ctx.lineTo(12, 18);
  ctx.lineTo(-13, 18);
  ctx.lineTo(-16, 13);
  ctx.lineTo(-16, -12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = palette.light;
  ctx.fillRect(-10, -13, 4, 23);
  ctx.fillStyle = palette.dark;
  ctx.fillRect(11, -12, 3, 24);

  ctx.save();
  ctx.translate(-4 * recoil, 0);
  if (tank.power === 'rapid') {
    ctx.fillStyle = palette.dark;
    roundedRect(ctx, 4, -6, 33, 12, 2);
    ctx.fill();
    ctx.strokeStyle = '#171719'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#e4b62e';
    ctx.fillRect(18, -4.2, 2.5, 8.4);
    ctx.fillRect(24, -4.2, 2.5, 8.4);
    ctx.fillStyle = palette.light; ctx.fillRect(31, -2.5, 6, 5);
  } else if (tank.power === 'rocket') {
    ctx.fillStyle = '#404246';
    roundedRect(ctx, 4, -6.5, 28, 13, 2);
    ctx.fill();
    ctx.strokeStyle = '#171719';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#85888c';
    ctx.fillRect(9, -4.2, 17, 8.4);
    ctx.fillStyle = '#d7dbdf';
    ctx.beginPath();
    ctx.moveTo(40, 0);
    ctx.lineTo(32, -4.5);
    ctx.lineTo(17, -4.5);
    ctx.lineTo(17, 4.5);
    ctx.lineTo(32, 4.5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#343538';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#b6bbc0';
    ctx.beginPath();
    ctx.moveTo(20, -4.5); ctx.lineTo(15, -8); ctx.lineTo(25, -4.5);
    ctx.moveTo(20, 4.5); ctx.lineTo(15, 8); ctx.lineTo(25, 4.5);
    ctx.fill();
  } else if (tank.power === 'spread') {
    ctx.fillStyle = '#35373a';
    ctx.beginPath();
    ctx.moveTo(2, -5); ctx.lineTo(25, -7); ctx.lineTo(36, -8.5);
    ctx.lineTo(36, 8.5); ctx.lineTo(25, 7); ctx.lineTo(2, 5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#171719'; ctx.lineWidth = 2.1; ctx.stroke();
    ctx.fillStyle = '#b2b5b8'; ctx.fillRect(28, -5.4, 7, 10.8);
    ctx.fillStyle = '#242629'; ctx.fillRect(34, -5.4, 2.5, 10.8);
    ctx.strokeStyle = '#d0d2d4'; ctx.lineWidth = 1; ctx.strokeRect(4, -3.7, 22, 7.4);
  } else if (tank.power === 'railgun') {
    for (const side of [-4.5, 4.5]) {
      ctx.fillStyle = '#3b4247';
      roundedRect(ctx, 4, side - 2.4, 34, 4.8, 1);
      ctx.fill();
      ctx.strokeStyle = '#171719'; ctx.lineWidth = 1.6; ctx.stroke();
    }
    ctx.fillStyle = '#62dfff';
    ctx.shadowColor = '#39c8f3'; ctx.shadowBlur = 7;
    ctx.fillRect(11, -1.3, 27, 2.6);
    ctx.shadowBlur = 0;
  } else if (tank.power === 'laser') {
    ctx.fillStyle = '#3a4549';
    roundedRect(ctx, 4, -5, 34, 10, 2);
    ctx.fill();
    ctx.strokeStyle = '#171719'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#73e8fa'; ctx.shadowColor = '#43d9f4'; ctx.shadowBlur = 8;
    ctx.fillRect(13, -1.8, 25, 3.6);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#d9fdff'; ctx.fillRect(35, -3, 4, 6);
  } else {
    ctx.fillStyle = palette.dark;
    roundedRect(ctx, 4, -4, 31, 8, 1.5);
    ctx.fill();
    ctx.strokeStyle = '#171719'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.fillStyle = palette.light; ctx.fillRect(30, -2.2, 6, 4.4);
  }
  if (recoil > .65 && tank.power !== 'rocket') {
    ctx.globalAlpha = (recoil - .65) / .35;
    ctx.fillStyle = '#fff3a1';
    ctx.beginPath();
    ctx.moveTo(39, 0); ctx.lineTo(47, -5); ctx.lineTo(44, 0); ctx.lineTo(47, 5);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();

  ctx.fillStyle = palette.base;
  ctx.beginPath();
  ctx.arc(-2, 0, 9, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#171719';
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.fillStyle = palette.light;
  ctx.beginPath();
  ctx.ellipse(-4.5, -3, 2.8, 1.8, -.3, 0, TAU);
  ctx.fill();

  if ((tank.shieldCharges || 0) > 0) {
    for (let charge = 0; charge < tank.shieldCharges; charge += 1) {
      ctx.strokeStyle = charge === 0 ? '#42a5ff' : '#91d0ff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 24 + charge * 5, 0, TAU);
      ctx.stroke();
    }
  }
  if (tank.speedBoost) {
    ctx.strokeStyle = POWERS.speed.color;
    ctx.lineWidth = 2;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(0, 0, (tank.shieldCharges || 0) > 0 ? 31 + (tank.shieldCharges - 1) * 5 : 25, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
  if (drawBadges) {
    const badgeY = tank.y - Math.max(25, tank.radius + 10);
    let badgeOffset = 0;
    if (tank.power) {
      drawPowerBadge(ctx, tank.x, badgeY + badgeOffset, tank.power, tank.powerUses, null, tank.powerQueue?.length || 0);
      badgeOffset += 13;
    }
    if ((tank.shieldCharges || 0) > 0) {
      drawPowerBadge(ctx, tank.x, badgeY + badgeOffset, 'shield', tank.shieldCharges);
      badgeOffset += 13;
    }
    if (tank.speedBoost) drawPowerBadge(ctx, tank.x, badgeY + badgeOffset,
      'speed', 0, Math.max(0, tank.speedUntil - simTime));
    if (!tank.isBot && tank.powerQueue?.length) {
      const queued = tank.powerQueue.slice(0, 3);
      const iconY = badgeY - 9;
      const spacing = 11;
      const firstX = tank.x - (queued.length - 1) * spacing / 2;
      queued.forEach((entry, queueIndex) => drawPowerIcon(ctx,
        firstX + queueIndex * spacing, iconY, entry.type, 5));
      if (tank.powerQueue.length > queued.length) {
        ctx.save();
        ctx.fillStyle = '#fff';
        ctx.font = '700 7px Consolas, monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(`+${tank.powerQueue.length - queued.length}`, firstX + queued.length * spacing, iconY);
        ctx.restore();
      }
    }
  }
}

function drawHumanStartIndicator(ctx, tank) {
  if (tank.exploding) return;
  const palette = PALETTES[tank.paletteIndex ?? (tank.player % PALETTES.length)];
  const label = 'P' + (tank.player + 1);
  const x = tank.x;
  const y = tank.y - 50;
  ctx.save();
  roundedRect(ctx, x - 15, y - 8, 30, 17, 4);
  ctx.fillStyle = '#17181bee';
  ctx.fill();
  ctx.strokeStyle = palette.light;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = palette.light;
  ctx.beginPath();
  ctx.moveTo(x - 4, y + 9);
  ctx.lineTo(x + 4, y + 9);
  ctx.lineTo(x, y + 14);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = '700 10px Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x, y + .5);
  ctx.restore();
}

function drawPowerIcon(ctx, x, y, type, radius = 13) {
  const power = POWERS[type];
  if (!power) return;
  ctx.save();
  ctx.fillStyle = '#292a2c';
  ctx.strokeStyle = power.color;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  for (let side = 0; side < 6; side += 1) {
    const angle = Math.PI / 3 * side - Math.PI / 6;
    const px = x + Math.cos(angle) * radius;
    const py = y + Math.sin(angle) * radius;
    if (!side) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = power.color;
  ctx.font = '700 ' + Math.max(8, radius * .88) + 'px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(power.symbol, x, y + .5);
  ctx.restore();
}

function drawPowerBadge(ctx, x, y, type, uses, secondsLeft = null, queuedCount = 0) {
  const power = POWERS[type];
  if (!power) return;
  ctx.save();
  const label = type === 'shield' && secondsLeft !== null
    ? power.label + ' ' + Math.max(0, secondsLeft) + 's'
    : type === 'speed' && secondsLeft !== null
      ? power.label + ' ' + Math.ceil(secondsLeft) + 's'
    : power.label + (uses > 0 ? ' ×' + uses : '') + (queuedCount ? ' +' + queuedCount : '');
  ctx.font = '700 7px Consolas, monospace';
  const width = ctx.measureText(label).width + 8;
  roundedRect(ctx, x - width / 2, y - 6, width, 12, 3);
  ctx.fillStyle = '#252629';
  ctx.fill();
  ctx.strokeStyle = power.color;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x, y);
  ctx.restore();
}

function drawPowerup(ctx, powerup) {
  const pulse = 1 + Math.sin(powerup.pulse) * .06;
  ctx.save();
  ctx.fillStyle = 'rgba(30,30,30,.22)';
  ctx.beginPath();
  ctx.ellipse(powerup.x + 2, powerup.y + 4, 18, 14, 0, 0, TAU);
  ctx.fill();
  drawPowerIcon(ctx, powerup.x, powerup.y, powerup.type, 13 * pulse);
  ctx.font = '700 8px Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(245,245,245,.9)';
  ctx.strokeText(POWERS[powerup.type].label, powerup.x, powerup.y + 16);
  ctx.fillStyle = '#262626';
  ctx.fillText(POWERS[powerup.type].label, powerup.x, powerup.y + 16);
  ctx.restore();
}

function drawTanksPreview(canvas, sizeName = 'classic', playerCount = 2, botCount = 0, humanColorIndices = [], options = {}) {
  if (!canvas) return;
  const { ctx } = prepareCanvas(canvas, WIDTH, HEIGHT);
  const totalPlayers = playerCount + botCount;
  const mazePlayers = options.survival ? playerCount + MAX_SURVIVAL_BOTS : totalPlayers;
  const seed = Number.isFinite(Number(options.mapSeed)) ? Number(options.mapSeed) : 0x54a91c3d;
  const maze = createMaze(sizeName, seed, mazePlayers, Boolean(options.objectiveMode || options.soccerMode || options.payloadMode), Boolean(options.soccerMode), Boolean(options.survival), Boolean(options.soulMode), Boolean(options.soulMode && options.teamMode && options.teamCount === 4), options.mode === 'ctf', Boolean(options.payloadMode));
  drawBoard(ctx, maze);
  const largeMatchBlueBots = totalPlayers > 8 && !options.teamMode;
  const bluePaletteIndex = PALETTES.findIndex((palette) => palette.name === 'Blue');
  const botPaletteIndex = largeMatchBlueBots ? bluePaletteIndex
    : PALETTES.findIndex((_, index) => !humanColorIndices.slice(0, playerCount).includes(index));
  const teamPaletteIndices = options.teamMode
    ? resolveTeamPaletteIndices(options.teamCount, humanColorIndices, options.teamSize, playerCount).map((paletteIndex, index) =>
      largeMatchBlueBots && index > 0 ? bluePaletteIndex : paletteIndex)
    : [];
  if (options.payloadMode) {
    const palettes = teamPaletteIndices.map((index) => PALETTES[index] || PALETTES[0]);
    drawPayloadScene(ctx, maze, createPayloadState(maze), palettes, 0);
  }
  if (options.soccerMode) {
    const centerX = maze.left + maze.width / 2;
    const centerY = maze.top + (Math.floor((maze.rows - 2) / 2) + 1) * maze.cell;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,.65)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(centerX, maze.top + 5); ctx.lineTo(centerX, maze.top + maze.height - 5); ctx.stroke();
    ctx.beginPath(); ctx.arc(centerX, centerY, maze.cell * 1.05, 0, TAU); ctx.stroke();
    for (const team of [0, 1]) {
      const depth = maze.cell * .92;
      const halfHeight = maze.cell * .82;
      const left = team === 0 ? maze.left : maze.left + maze.width - depth;
      const color = PALETTES[teamPaletteIndices[team] ?? team].light;
      ctx.fillStyle = `${color}20`; ctx.fillRect(left, centerY - halfHeight, depth, halfHeight * 2);
      ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.strokeRect(left + 2, centerY - halfHeight, depth - 4, halfHeight * 2);
    }
    const ballRadius = Math.min(30, maze.cell * .28) * .7;
    ctx.fillStyle = '#f4f4f0'; ctx.strokeStyle = '#202124'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(centerX, centerY, ballRadius, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#242528'; ctx.beginPath(); ctx.arc(centerX, centerY, ballRadius * .26, 0, TAU); ctx.fill();
    for (let point = 0; point < 5; point += 1) {
      const angle = point * TAU / 5 - Math.PI / 2;
      ctx.beginPath(); ctx.arc(centerX + Math.cos(angle) * ballRadius * .66,
        centerY + Math.sin(angle) * ballRadius * .66, ballRadius * .16, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
  createTanks(maze, totalPlayers, playerCount, humanColorIndices,
    { ...options, teamPaletteIndices, botPaletteIndex: Math.max(0, botPaletteIndex), largeMatchBlueBots,
      bluePaletteIndex: Math.max(0, bluePaletteIndex) })
    .forEach((tank) => drawTank(ctx, tank));
}

function circleTouchesRect(x, y, radius, rect) {
  const closestX = Math.max(rect.left, Math.min(x, rect.right));
  const closestY = Math.max(rect.top, Math.min(y, rect.bottom));
  const dx = x - closestX;
  const dy = y - closestY;
  return dx * dx + dy * dy < radius * radius;
}

function collidesWithWall(x, y, radius, maze) {
  for (const wall of maze.walls) {
    if (x + radius < wall.left || x - radius > wall.right
      || y + radius < wall.top || y - radius > wall.bottom) continue;
    if (circleTouchesRect(x, y, radius, wall)) return true;
  }
  return false;
}

function tankMaxSpeed(tank, maze, soulWeightPercent = 5) {
  const movementSpeed = Number.isFinite(tank.movementSpeedMultiplier) ? tank.movementSpeedMultiplier : 1;
  const weightPercent = Math.max(0, Math.min(95, Number.isFinite(Number(soulWeightPercent)) ? Number(soulWeightPercent) : 5));
  const soulWeight = Math.pow(1 - weightPercent / 100, Math.max(0, Math.floor(tank.carriedSouls || 0)));
  const flagWeight = tank.carryingFlag
    ? Number.isFinite(tank.flagSpeedMultiplier) ? tank.flagSpeedMultiplier : .85 : 1;
  return TINY_MAP_MOVE_SPEED * movementSpeed * (tank.speedScale || 1) * (maze.movementScale || 1) * soulWeight * flagWeight;
}

function resultEntriesForMatch(tanks, survivalMode) {
  return tanks.map((tank, index) => ({ tank, index }))
    .filter(({ tank }) => !survivalMode || !tank.isBot);
}

function survivalFacingAngle(x, y, opponents) {
  if (!opponents?.length) return 0;
  const center = opponents.reduce((sum, opponent) => ({ x: sum.x + opponent.x, y: sum.y + opponent.y }), { x: 0, y: 0 });
  return Math.atan2(center.y / opponents.length - y, center.x / opponents.length - x);
}

function resultDisplayName(tank, index, humanPlayerCount) {
  return tank.isBot ? `BOT ${index - humanPlayerCount + 1}` : `PLAYER ${index + 1}`;
}

function resultWinnerLabel(tank, index, humanPlayerCount) {
  return `${resultDisplayName(tank, index, humanPlayerCount)} WINS`;
}

function bulletSpeedFor(tank, baseSpeed, type = 'normal') {
  if (!tank.speedBoost || type === 'rocket' || type === 'laser') return baseSpeed;
  const boostedTankSpeed = TINY_MAP_MOVE_SPEED * (tank.speedScale || 1) * (tank.movementScale || 1)
    * (tank.movementSpeedMultiplier || 1);
  return Math.max(baseSpeed, boostedTankSpeed * 1.06);
}

function moveTank(tank, dt, keys, profile, maze, mouseTarget, botInput = null, soulWeightPercent = 5) {
  let headingError = 0;
  const speedScale = tank.speedScale || 1;
  const configuredSpeed = tank.movementSpeedMultiplier || 1;
  const mapScale = maze.movementScale || 1;
  const acceleration = TINY_MAP_ACCELERATION * speedScale * configuredSpeed * mapScale;
  const maxSpeed = tankMaxSpeed(tank, maze, soulWeightPercent);
  if (profile?.mouse) {
    const dx = mouseTarget.x - tank.x;
    const dy = mouseTarget.y - tank.y;
    const distance = Math.hypot(dx, dy);
    const desiredAngle = Math.atan2(dy, dx);
    headingError = Math.atan2(Math.sin(desiredAngle - tank.angle), Math.cos(desiredAngle - tank.angle));
    tank.angle += Math.max(-4.35 * dt, Math.min(4.35 * dt, headingError));
    const approachDistance = Math.max(0, distance - tank.radius * .8);
    const desiredSpeed = Math.min(maxSpeed, Math.sqrt(2 * acceleration * approachDistance))
      * Math.max(0, Math.cos(headingError));
    tank.speed += Math.max(-720 * speedScale * mapScale * dt, Math.min(acceleration * dt, desiredSpeed - tank.speed));
  } else {
    const forward = botInput ? botInput.forward : keys.has(profile.forward);
    const backward = botInput ? botInput.backward : keys.has(profile.backward);
    const left = botInput ? botInput.left : keys.has(profile.left);
    const right = botInput ? botInput.right : keys.has(profile.right);
    const throttle = Number(forward) - Number(backward);
    const turn = Number(right) - Number(left);

    tank.angle += turn * 4.35 * dt;
    tank.speed = tank.vx * Math.cos(tank.angle) + tank.vy * Math.sin(tank.angle);
    if (throttle) tank.speed += throttle * acceleration * dt;
    else tank.speed *= Math.exp(-11 * dt);
  }
  tank.speed = Math.max(-maxSpeed, Math.min(maxSpeed, tank.speed));
  tank.vx = Math.cos(tank.angle) * tank.speed;
  tank.vy = Math.sin(tank.angle) * tank.speed;

  const dx = tank.vx * dt;
  const dy = tank.vy * dt;
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 3));
  for (let step = 0; step < steps; step += 1) {
    const stepX = dx / steps;
    const nextX = tank.x + stepX;
    if (!collidesWithWall(nextX, tank.y, tank.radius, maze)) tank.x = nextX;
    const stepY = dy / steps;
    const nextY = tank.y + stepY;
    if (!collidesWithWall(tank.x, nextY, tank.radius, maze)) tank.y = nextY;
  }
}

function resolveTankBump(first, second, maze) {
  if (first.exploding || second.exploding) return;
  let dx = second.x - first.x;
  let dy = second.y - first.y;
  let distance = Math.hypot(dx, dy);
  const minimum = first.radius + second.radius;
  if (distance >= minimum) return;
  if (distance < .001) { dx = 1; dy = 0; distance = 1; }
  const nx = dx / distance;
  const ny = dy / distance;
  const push = (minimum - distance) / (first.practiceDummy || second.practiceDummy ? 1 : 2) + .1;
  const nextFirst = { x: first.x - nx * push, y: first.y - ny * push };
  const nextSecond = { x: second.x + nx * push, y: second.y + ny * push };
  if (!first.practiceDummy && !collidesWithWall(nextFirst.x, nextFirst.y, first.radius, maze)) Object.assign(first, nextFirst);
  if (!second.practiceDummy && !collidesWithWall(nextSecond.x, nextSecond.y, second.radius, maze)) Object.assign(second, nextSecond);
  const firstNormal = first.vx * nx + first.vy * ny;
  const secondNormal = second.vx * nx + second.vy * ny;
  if (secondNormal < firstNormal) {
    const average = (firstNormal + secondNormal) / 2;
    first.vx += (average - firstNormal) * nx;
    first.vy += (average - firstNormal) * ny;
    second.vx += (average - secondNormal) * nx;
    second.vy += (average - secondNormal) * ny;
  }
  if (first.practiceDummy) { first.vx = 0; first.vy = 0; }
  if (second.practiceDummy) { second.vx = 0; second.vy = 0; }
}

function segmentCircleHit(px, py, dx, dy, cx, cy, radius) {
  const fx = px - cx;
  const fy = py - cy;
  const a = dx * dx + dy * dy;
  const c = fx * fx + fy * fy - radius * radius;
  if (c <= 0) return 0;
  if (a < 1e-12) return null;
  const b = 2 * (fx * dx + fy * dy);
  const discriminant = b * b - 4 * a * c;
  if (discriminant < 0) return null;
  const hit = (-b - Math.sqrt(discriminant)) / (2 * a);
  return hit >= 0 && hit <= 1 ? hit : null;
}

function sweepPointAabb(px, py, dx, dy, rect) {
  let enterX = -Infinity, exitX = Infinity, normalX = 0;
  let enterY = -Infinity, exitY = Infinity, normalY = 0;
  const epsilon = 1e-10;
  if (Math.abs(dx) < epsilon) {
    if (px < rect.left || px > rect.right) return null;
  } else if (dx > 0) {
    enterX = (rect.left - px) / dx;
    exitX = (rect.right - px) / dx;
    normalX = -1;
  } else {
    enterX = (rect.right - px) / dx;
    exitX = (rect.left - px) / dx;
    normalX = 1;
  }
  if (Math.abs(dy) < epsilon) {
    if (py < rect.top || py > rect.bottom) return null;
  } else if (dy > 0) {
    enterY = (rect.top - py) / dy;
    exitY = (rect.bottom - py) / dy;
    normalY = -1;
  } else {
    enterY = (rect.bottom - py) / dy;
    exitY = (rect.top - py) / dy;
    normalY = 1;
  }
  const entry = Math.max(enterX, enterY);
  const exit = Math.min(exitX, exitY);
  if (entry > exit || exit < 0 || entry > 1) return null;
  if (entry < 0) {
    const distances = [
      { distance: px - rect.left, nx: -1, ny: 0 },
      { distance: rect.right - px, nx: 1, ny: 0 },
      { distance: py - rect.top, nx: 0, ny: -1 },
      { distance: rect.bottom - py, nx: 0, ny: 1 }
    ].sort((a, b) => a.distance - b.distance);
    const nearest = distances[0];
    if (dx * nearest.nx + dy * nearest.ny >= 0) return null;
    return { time: 0, nx: nearest.nx, ny: nearest.ny, overlap: true };
  }
  let nx = 0, ny = 0;
  if (Math.abs(enterX - enterY) < 1e-7) { nx = normalX; ny = normalY; }
  else if (enterX > enterY) nx = normalX;
  else ny = normalY;
  return { time: Math.max(0, entry), nx, ny, overlap: false };
}

function findWallHit(bullet, dx, dy, maze) {
  let best = null;
  const radius = bullet.radius || BULLET_RADIUS;
  let walls = maze.walls;
  if (maze.wallBuckets) {
    if (maze.wallQueryStamp >= 0x7fffffff) {
      maze.walls.forEach((wall) => { wall.queryStamp = 0; });
      maze.wallQueryStamp = 0;
    }
    const queryStamp = ++maze.wallQueryStamp;
    const clampCell = (value, count) => Math.max(0, Math.min(count - 1, value));
    const minCol = clampCell(Math.floor((Math.min(bullet.x, bullet.x + dx) - radius - maze.left) / maze.cell), maze.cols);
    const maxCol = clampCell(Math.floor((Math.max(bullet.x, bullet.x + dx) + radius - maze.left) / maze.cell), maze.cols);
    const minRow = clampCell(Math.floor((Math.min(bullet.y, bullet.y + dy) - radius - maze.top) / maze.cell), maze.rows);
    const maxRow = clampCell(Math.floor((Math.max(bullet.y, bullet.y + dy) + radius - maze.top) / maze.cell), maze.rows);
    walls = [];
    for (let row = minRow; row <= maxRow; row += 1) {
      for (let col = minCol; col <= maxCol; col += 1) {
        for (const wall of maze.wallBuckets[row * maze.cols + col]) {
          if (wall.queryStamp === queryStamp) continue;
          wall.queryStamp = queryStamp;
          walls.push(wall);
        }
      }
    }
  }
  for (const wall of walls) {
    if (Math.max(bullet.x, bullet.x + dx) + radius < wall.left
      || Math.min(bullet.x, bullet.x + dx) - radius > wall.right
      || Math.max(bullet.y, bullet.y + dy) + radius < wall.top
      || Math.min(bullet.y, bullet.y + dy) - radius > wall.bottom) continue;
    const rect = {
      left: wall.left - radius,
      top: wall.top - radius,
      right: wall.right + radius,
      bottom: wall.bottom + radius
    };
    const hit = sweepPointAabb(bullet.x, bullet.y, dx, dy, rect);
    if (hit && (!best || hit.time < best.time)) best = hit;
  }
  return best;
}

function findBankShotAngle(shooter, target, maze) {
  const bulletRadius = BULLET_RADIUS;
  const maxRange = maze.cell * 10;
  let best = null;
  for (const wall of maze.walls) {
    const horizontal = wall.right - wall.left >= wall.bottom - wall.top;
    const surfaces = horizontal
      ? [
        { axis: 'y', value: wall.top - bulletRadius, normalX: 0, normalY: -1 },
        { axis: 'y', value: wall.bottom + bulletRadius, normalX: 0, normalY: 1 }
      ]
      : [
        { axis: 'x', value: wall.left - bulletRadius, normalX: -1, normalY: 0 },
        { axis: 'x', value: wall.right + bulletRadius, normalX: 1, normalY: 0 }
      ];
    for (const surface of surfaces) {
      const mirrorX = surface.axis === 'x' ? surface.value * 2 - target.x : target.x;
      const mirrorY = surface.axis === 'y' ? surface.value * 2 - target.y : target.y;
      const angle = Math.atan2(mirrorY - shooter.y, mirrorX - shooter.x);
      const directionX = Math.cos(angle);
      const directionY = Math.sin(angle);
      const muzzleDistance = (shooter.radius || TANK_RADIUS) + bulletRadius + 1;
      const startX = shooter.x + directionX * muzzleDistance;
      const startY = shooter.y + directionY * muzzleDistance;
      const rayX = mirrorX - startX;
      const rayY = mirrorY - startY;
      const firstLeg = Math.hypot(rayX, rayY);
      if (firstLeg <= 1 || firstLeg > maxRange) continue;
      const surfaceVelocity = surface.axis === 'x' ? directionX : directionY;
      if (Math.abs(surfaceVelocity) < .001) continue;
      const surfaceDistance = (surface.value - (surface.axis === 'x' ? startX : startY)) / surfaceVelocity;
      if (surfaceDistance <= 1 || surfaceDistance >= firstLeg) continue;
      const surfaceX = startX + directionX * surfaceDistance;
      const surfaceY = startY + directionY * surfaceDistance;
      const onWallSegment = surface.axis === 'x'
        ? surfaceY >= wall.top - bulletRadius - 2 && surfaceY <= wall.bottom + bulletRadius + 2
        : surfaceX >= wall.left - bulletRadius - 2 && surfaceX <= wall.right + bulletRadius + 2;
      if (!onWallSegment) continue;
      const hit = findWallHit({ x: startX, y: startY, radius: bulletRadius }, rayX, rayY, maze);
      if (!hit) continue;
      const bounceX = startX + rayX * hit.time;
      const bounceY = startY + rayY * hit.time;
      const horizontalHit = surface.axis === 'y'
        && Math.abs(hit.ny) > .9
        && Math.abs(bounceY - surface.value) < 2.5
        && bounceX >= wall.left - bulletRadius - 2 && bounceX <= wall.right + bulletRadius + 2;
      const verticalHit = surface.axis === 'x'
        && Math.abs(hit.nx) > .9
        && Math.abs(bounceX - surface.value) < 2.5
        && bounceY >= wall.top - bulletRadius - 2 && bounceY <= wall.bottom + bulletRadius + 2;
      if (!horizontalHit && !verticalHit) continue;
      if (hit.nx * surface.normalX + hit.ny * surface.normalY < .9) continue;

      const reflectedX = directionX - 2 * (directionX * hit.nx + directionY * hit.ny) * hit.nx;
      const reflectedY = directionY - 2 * (directionX * hit.nx + directionY * hit.ny) * hit.ny;
      const legStartX = bounceX + hit.nx * (bulletRadius + 1);
      const legStartY = bounceY + hit.ny * (bulletRadius + 1);
      const targetX = target.x - legStartX;
      const targetY = target.y - legStartY;
      const secondLeg = Math.hypot(targetX, targetY);
      if (secondLeg <= 1 || firstLeg + secondLeg > maxRange) continue;
      const alignment = (reflectedX * targetX + reflectedY * targetY) / secondLeg;
      if (alignment < .992) continue;
      const blocker = findWallHit({ x: legStartX, y: legStartY, radius: bulletRadius }, targetX, targetY, maze);
      if (blocker && blocker.time < .985) continue;
      const length = firstLeg + secondLeg;
      if (!best || length < best.length) best = { angle, length };
    }
  }
  return best?.angle ?? null;
}

function mazeCellAt(maze, x, y) {
  return {
    col: Math.max(0, Math.min(maze.cols - 1, Math.floor((x - maze.left) / maze.cell))),
    row: Math.max(0, Math.min(maze.rows - 1, Math.floor((y - maze.top) / maze.cell)))
  };
}

const mazeRouteFieldCache = new WeakMap();
const mazeWaypointCache = new WeakMap();

function getMazeRouteField(maze, start) {
  const startKey = start.row * maze.cols + start.col;
  let fields = mazeRouteFieldCache.get(maze);
  if (!fields) {
    fields = new Map();
    mazeRouteFieldCache.set(maze, fields);
  }
  if (fields.has(startKey)) {
    const field = fields.get(startKey);
    fields.delete(startKey);
    fields.set(startKey, field);
    return field;
  }

  const cellCount = maze.cols * maze.rows;
  const parents = new Int32Array(cellCount).fill(-1);
  const distances = new Int16Array(cellCount).fill(-1);
  const queue = new Int32Array(cellCount);
  let head = 0;
  let tail = 0;
  parents[startKey] = startKey;
  distances[startKey] = 0;
  queue[tail++] = startKey;
  while (head < tail) {
    const currentKey = queue[head++];
    const col = currentKey % maze.cols;
    const row = Math.floor(currentKey / maze.cols);
    for (const direction of MAZE_DIRECTIONS) {
      const nextCol = col + direction.dc;
      const nextRow = row + direction.dr;
      if (nextCol < 0 || nextCol >= maze.cols || nextRow < 0 || nextRow >= maze.rows
        || maze.grid[row][col][direction.wall]) continue;
      const nextKey = nextRow * maze.cols + nextCol;
      if (parents[nextKey] >= 0) continue;
      parents[nextKey] = currentKey;
      distances[nextKey] = distances[currentKey] + 1;
      queue[tail++] = nextKey;
    }
  }

  const field = { parents, distances };
  fields.set(startKey, field);
  if (fields.size > ROUTE_FIELD_CACHE_LIMIT) fields.delete(fields.keys().next().value);
  return field;
}

function findMazeCellPath(maze, start, goal) {
  const startKey = start.row * maze.cols + start.col;
  const goalKey = goal.row * maze.cols + goal.col;
  if (startKey === goalKey) return [{ col: start.col, row: start.row }];
  const field = getMazeRouteField(maze, start);
  if (field.parents[goalKey] < 0) return null;
  const path = [];
  for (let current = goalKey; current !== startKey; current = field.parents[current]) {
    path.push({ col: current % maze.cols, row: Math.floor(current / maze.cols) });
  }
  path.push({ col: start.col, row: start.row });
  return path.reverse();
}

function rocketHeading(x, y, target, maze) {
  const path = findMazeCellPath(maze, mazeCellAt(maze, x, y), mazeCellAt(maze, target.x, target.y));
  if (path?.length > 1) {
    const next = path[1];
    const nextX = maze.left + (next.col + .5) * maze.cell;
    const nextY = maze.top + (next.row + .5) * maze.cell;
    return Math.atan2(nextY - y, nextX - x);
  }
  return Math.atan2(target.y - y, target.x - x);
}

function rocketAimPoint(target, side = 1) {
  const speed = Math.hypot(target.vx || 0, target.vy || 0);
  const heading = speed > 10 ? Math.atan2(target.vy, target.vx) : (target.angle || 0);
  const offset = Math.min(30, (target.radius || TANK_RADIUS) * 1.6);
  const lag = Math.min(16, speed * .07);
  return {
    x: target.x - Math.cos(heading) * lag - Math.sin(heading) * offset * side,
    y: target.y - Math.sin(heading) * lag + Math.cos(heading) * offset * side
  };
}

function traceLaserPath(tank, maze) {
  let angle = tank.angle;
  let remaining = maze.cell * 8;
  const radius = 3.2;
  let x = tank.x + Math.cos(angle) * (tank.radius + radius + 1);
  let y = tank.y + Math.sin(angle) * (tank.radius + radius + 1);
  const points = [{ x, y }];
  for (let bounce = 0; bounce < 16 && remaining > 1; bounce += 1) {
    const dx = Math.cos(angle) * remaining;
    const dy = Math.sin(angle) * remaining;
    const hit = findWallHit({ x, y, radius }, dx, dy, maze);
    if (!hit) {
      points.push({ x: x + dx, y: y + dy });
      break;
    }
    const distance = remaining * hit.time;
    x += dx * hit.time + hit.nx * .2;
    y += dy * hit.time + hit.ny * .2;
    points.push({ x, y });
    remaining -= distance;
    const vx = Math.cos(angle), vy = Math.sin(angle);
    angle = Math.atan2(vy - 2 * (vx * hit.nx + vy * hit.ny) * hit.ny,
      vx - 2 * (vx * hit.nx + vy * hit.ny) * hit.nx);
  }
  return points;
}

function survivalBotsForWave(wave, humanPlayerCount, hardMode = false) {
  const scaledWave = humanPlayerCount === 1 ? wave + 1 : humanPlayerCount * wave;
  const normalCount = Math.min(Math.max(2, scaledWave), MAX_SURVIVAL_BOTS);
  return Math.min(normalCount * (hardMode ? 2 : 1), MAX_SURVIVAL_BOTS * (hardMode ? 2 : 1));
}

function laserPathLength(points) {
  let length = 0;
  for (let index = 1; index < points.length; index += 1) {
    length += Math.hypot(points[index].x - points[index - 1].x, points[index].y - points[index - 1].y);
  }
  return length;
}

function makeBullet(tank, player, angle, simTime, options = {}) {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const side = options.side || 0;
  const radius = options.radius ?? BULLET_RADIUS;
  const type = options.type || 'normal';
  const speed = bulletSpeedFor(tank, options.speed ?? BULLET_SPEED * (tank.movementScale || 1), type);
  return {
    x: tank.x + dx * (tank.radius + radius + 1) - dy * side,
    y: tank.y + dy * (tank.radius + radius + 1) + dx * side,
    vx: dx * speed,
    vy: dy * speed,
    owner: player,
    originalOwner: player,
    age: 0,
    firedAt: simTime,
    radius,
    lifetime: options.lifetime || BULLET_LIFETIME,
    fadeDuration: options.fadeDuration || .55,
    type,
    weapon: options.weapon || options.type || 'normal',
    trail: options.type === 'laser' ? [] : null,
    hitPlayers: options.type === 'laser' ? [] : null,
    hitRockets: options.type === 'laser' ? [] : null,
    targetPlayer: options.targetPlayer ?? null,
    rocketSide: options.rocketSide ?? 1,
    color: options.color || null,
    rangeRemaining: options.rangeRemaining ?? null,
    rangeExpired: false,
    dead: false
  };
}

function projectileInterceptTime(shooter, target, projectileSpeed) {
  const offsetX = target.x - shooter.x;
  const offsetY = target.y - shooter.y;
  const velocityX = target.vx || 0;
  const velocityY = target.vy || 0;
  const a = velocityX * velocityX + velocityY * velocityY - projectileSpeed * projectileSpeed;
  const b = 2 * (offsetX * velocityX + offsetY * velocityY);
  const c = offsetX * offsetX + offsetY * offsetY;
  const fallback = Math.sqrt(c) / Math.max(1, projectileSpeed);
  let time = fallback;

  if (Math.abs(a) < .001) {
    if (Math.abs(b) > .001) {
      const candidate = -c / b;
      if (candidate > 0) time = candidate;
    }
  } else {
    const discriminant = b * b - 4 * a * c;
    if (discriminant >= 0) {
      const root = Math.sqrt(discriminant);
      const first = (-b - root) / (2 * a);
      const second = (-b + root) / (2 * a);
      const positive = [first, second].filter((candidate) => candidate > 0 && Number.isFinite(candidate));
      if (positive.length) time = Math.min(...positive);
    }
  }

  return Math.max(.04, Math.min(1, Number.isFinite(time) ? time : fallback));
}

function aimAtNearbyPlayer(tank, player, tanks) {
  let closest = null;
  for (let index = 0; index < tanks.length; index += 1) {
    if (index === player || (tank.teamId && tanks[index].teamId === tank.teamId)) continue;
    const target = tanks[index];
    if (target.exploding) continue;
    const direction = Math.atan2(target.y - tank.y, target.x - tank.x);
    const difference = Math.atan2(Math.sin(direction - tank.angle), Math.cos(direction - tank.angle));
    const distance = Math.hypot(target.x - tank.x, target.y - tank.y);
    if (Math.abs(difference) <= .68 && (!closest || distance < closest.distance)) closest = { index, distance };
  }
  return closest ? closest.index : null;
}

function fire(tank, player, bullets, simTime, tanks, maze, settings = {}) {
  const reloadSeconds = Math.max(.1, Math.min(5, Number(settings.reloadSeconds) || RELOAD_SECONDS));
  const shotCooldownEnabled = settings.shotCooldownEnabled !== false;
  if (tank.reloadTimer > 0 || tank.ammo <= 0) return;
  const power = tank.power;
  const tankColor = projectileColorFor(tank, settings.tankColoredBullets, null);
  const muzzleRadius = power === 'rocket' ? 7 : power === 'laser' ? 3.2 : power === 'railgun' ? 1.8 : BULLET_RADIUS;
  const muzzleDistance = tank.radius + muzzleRadius + 1;
  const muzzleWall = findWallHit({ x: tank.x, y: tank.y, radius: .01 },
    Math.cos(tank.angle) * muzzleDistance, Math.sin(tank.angle) * muzzleDistance, maze);
  if (muzzleWall) {
    if (shotCooldownEnabled) tank.cooldown = Math.max(tank.cooldown, .12);
    return;
  }
  tank.recoil = .15;
  const consumeShotPower = () => {
    activateQueuedPower(tank);
  };
  const finishShot = (cooldown) => {
    const timing = shotTimingFor(power, cooldown, reloadSeconds, shotCooldownEnabled);
    tank.ammo = Math.max(0, tank.ammo - 1);
    tank.cooldown = timing.shotCooldown;
    if (tank.ammo === 0) tank.reloadTimer = timing.reloadSeconds;
  };
  if (power === 'spread') {
    for (let index = -2; index <= 2; index += 1) {
      bullets.push(makeBullet(tank, player, tank.angle + index * .13, simTime, {
        speed: 218 * (tank.movementScale || 1), weapon: 'shotgun', color: tankColor
      }));
    }
    consumeShotPower();
    finishShot(.42);
    return;
  }
  if (power === 'railgun') {
    const burstSize = 36;
    for (let index = 0; index < burstSize; index += 1) {
      const offset = ((index / (burstSize - 1)) - .5) * .18 + randomBetween(-.012, .012);
      bullets.push(makeBullet(tank, player, tank.angle + offset, simTime, {
        type: 'mini', radius: 1.8, speed: randomBetween(190, 300) * (tank.movementScale || 1), lifetime: 2,
        fadeDuration: .45, weapon: 'railgun', color: tankColor
      }));
    }
    consumeShotPower();
    finishShot(1);
    return;
  }
  if (power === 'rocket') {
    const targetPlayer = aimAtNearbyPlayer(tank, player, tanks);
    const target = targetPlayer === null ? null : tanks[targetPlayer];
    const rocketSide = targetPlayer === null ? 1 : (player + targetPlayer) % 2 ? -1 : 1;
    const aimPoint = target ? rocketAimPoint(target, rocketSide) : null;
    const angle = aimPoint ? rocketHeading(tank.x, tank.y, aimPoint, maze) : tank.angle;
    bullets.push(makeBullet(tank, player, angle, simTime, {
      type: 'rocket', radius: 7, speed: tankMaxSpeed(tank, maze, settings.soulWeightPercent), lifetime: 6,
      fadeDuration: .25, color: projectileColorFor(tank, settings.tankColoredBullets, PALETTES[tank.paletteIndex].base), weapon: 'rocket',
      targetPlayer, rocketSide
    }));
    consumeShotPower();
    finishShot(.55);
    return;
  }
  if (power === 'laser') {
    const range = laserPathLength(traceLaserPath(tank, maze));
    bullets.push(makeBullet(tank, player, tank.angle, simTime, {
      type: 'laser', radius: 3.2, speed: LASER_SPEED,
      rangeRemaining: range, lifetime: range / LASER_SPEED + .18, fadeDuration: .18,
      color: projectileColorFor(tank, settings.tankColoredBullets, PALETTES[tank.paletteIndex].base)
    }));
    consumeShotPower();
    finishShot(.42);
    return;
  }
  const botSprayShot = Boolean(tank.isBot && tank.bot?.sprayShotsLeft > 0 && !power);
  bullets.push(makeBullet(tank, player, tank.angle, simTime, { weapon: power || 'normal', color: tankColor }));
  finishShot(.34);
  if (power === 'rapid') {
    tank.powerUses = Math.max(0, tank.powerUses - 1);
    if (tank.powerUses === 0) consumeShotPower();
  }
  if (botSprayShot) {
    tank.bot.sprayShotsLeft -= 1;
    tank.bot.sprayIndex += 1;
  }
}

function drawBullet(ctx, bullet) {
  const fade = Math.min(1, Math.max(0, (bullet.lifetime - bullet.age) / bullet.fadeDuration));
  if (bullet.type === 'laser') {
    const trailLifetime = .12;
    ctx.save();
    ctx.lineCap = 'round';
    for (const segment of bullet.trail || []) {
      const trailFade = Math.max(0, 1 - (bullet.age - segment.age) / trailLifetime) * fade;
      if (trailFade <= 0) continue;
      ctx.beginPath();
      ctx.moveTo(segment.x1, segment.y1);
      ctx.lineTo(segment.x2, segment.y2);
      ctx.globalAlpha = trailFade * .28;
      ctx.strokeStyle = bullet.color || '#35d8ff';
      ctx.lineWidth = 15;
      ctx.shadowColor = bullet.color || '#35d8ff';
      ctx.shadowBlur = 18;
      ctx.stroke();
      ctx.globalAlpha = trailFade * .92;
      ctx.strokeStyle = bullet.color || '#34c5ed';
      ctx.lineWidth = 6;
      ctx.shadowBlur = 5;
      ctx.stroke();
      ctx.globalAlpha = trailFade;
      ctx.strokeStyle = '#e8fcff';
      ctx.lineWidth = 2;
      ctx.shadowBlur = 0;
      ctx.stroke();
    }
    if (!bullet.rangeExpired) {
      ctx.globalAlpha = fade;
      ctx.translate(bullet.x, bullet.y);
      ctx.rotate(Math.atan2(bullet.vy, bullet.vx));
      ctx.shadowColor = bullet.color || '#dffaff';
      ctx.shadowBlur = 13;
      ctx.fillStyle = '#f3fdff';
      ctx.beginPath();
      ctx.ellipse(0, 0, 6, 2.6, 0, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
    return;
  }
  ctx.save();
  ctx.globalAlpha = fade;
  ctx.translate(bullet.x, bullet.y);
  ctx.rotate(Math.atan2(bullet.vy, bullet.vx));
  if (bullet.type === 'rocket') {
    ctx.fillStyle = bullet.color || '#b83831';
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.lineTo(2, -5);
    ctx.lineTo(-8, -4);
    ctx.lineTo(-5, 0);
    ctx.lineTo(-8, 4);
    ctx.lineTo(2, 5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = bullet.color || '#f0a34c';
    ctx.beginPath();
    ctx.moveTo(-7, -2.5);
    ctx.lineTo(-12, 0);
    ctx.lineTo(-7, 2.5);
    ctx.fill();
  } else {
    const radius = bullet.radius || BULLET_RADIUS;
    ctx.fillStyle = bullet.color || '#45474a';
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawLaserAim(ctx, tank, maze) {
  if (tank.power !== 'laser' || tank.exploding) return;
  const points = traceLaserPath(tank, maze);
  const palette = PALETTES[tank.paletteIndex] || PALETTES[0];
  ctx.save();
  ctx.strokeStyle = palette.base;
  ctx.lineWidth = 3;
  ctx.globalAlpha = .56;
  ctx.shadowColor = palette.base;
  ctx.shadowBlur = 8;
  ctx.beginPath();
  points.forEach((point, index) => {
    if (index === 0) ctx.moveTo(point.x, point.y);
    else ctx.lineTo(point.x, point.y);
  });
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.globalAlpha = .86;
  ctx.fillStyle = palette.light;
  const first = points[0];
  ctx.beginPath();
  ctx.arc(first.x, first.y, 3, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function startTanksGame(mount, sizeName = 'classic', humanPlayerCount = 2, controlIds = ['wasd', 'arrows', 'mouse'], botCount = 0, humanColorIndices = [], gameOptions = {}) {
  const practiceMode = gameOptions.practice === true;
  const practiceDodge = practiceMode && gameOptions.practiceDodge === true;
  const survivalHardMode = gameOptions.survivalHardMode === true;
  let practiceDodgeRate = Math.max(1, Math.min(12, Math.round(Number(gameOptions.practiceDodgeRate) || 2)));
  let practiceDodgeSpawnTimer = 0;
  let practiceSelectedPlayer = 0;
  const survivalMode = gameOptions.mode === 'survival';
  const soccerMode = gameOptions.mode === 'soccer';
  const payloadMode = gameOptions.mode === 'payload';
  const objectiveMode = gameOptions.mode === 'hill' || gameOptions.mode === 'ctf' || payloadMode;
  const soulMode = gameOptions.mode === 'soul';
  const timedMode = (objectiveMode && !payloadMode) || soulMode;
  const reloadSeconds = Math.max(.1, Math.min(5, Number(gameOptions.reloadSeconds) || RELOAD_SECONDS));
  const shotCooldownEnabled = gameOptions.shotCooldownEnabled !== false;
  const tankColoredBullets = gameOptions.tankColoredBullets === true;
  const respawnDelaySeconds = Math.max(.5, Math.min(5, Number(gameOptions.respawnDelaySeconds) || 2.2));
  const protectionSetting = Number(gameOptions.spawnProtectionSeconds);
  const spawnProtectionSeconds = Number.isFinite(protectionSetting)
    ? Math.max(0, Math.min(5, protectionSetting)) : 1.1;
  const tankSpeedMultiplier = Math.max(.5, Math.min(1.5, (Number(gameOptions.tankSpeedPercent) || 100) / 100));
  const flagCarrierSpeedMultiplier = Math.max(.5, Math.min(1, (Number(gameOptions.flagCarrierSpeedPercent) || 85) / 100));
  const configuredSpeedBoost = speedBoostScale(gameOptions.speedBoostPercent);
  const payloadSpeedPercent = Number.isFinite(Number(gameOptions.payloadSpeedPercent))
    ? Math.max(50, Math.min(150, Number(gameOptions.payloadSpeedPercent))) : 100;
  const requestedSoulWeight = Number(gameOptions.soulWeightPercent);
  const soulWeightPercent = Number.isFinite(requestedSoulWeight)
    ? Math.max(0, Math.min(95, requestedSoulWeight)) : 5;
  const applyMovementSettings = (tank) => {
    tank.movementSpeedMultiplier = tankSpeedMultiplier;
    tank.flagSpeedMultiplier = flagCarrierSpeedMultiplier;
    return tank;
  };
  const botTuning = BOT_TUNING;
  const playSound = typeof gameOptions.playSound === 'function' ? gameOptions.playSound : () => {};
  const reportPauseState = typeof gameOptions.onPauseState === 'function' ? gameOptions.onPauseState : () => {};
  const respawnMode = objectiveMode || soccerMode || soulMode || practiceMode;
  const targetWins = gameOptions.mode === 'battle'
    ? Math.max(1, Math.min(20, Math.round(Number(gameOptions.targetWins) || 8))) : 0;
  const targetGoals = soccerMode
    ? Math.max(1, Math.min(20, Math.round(Number(gameOptions.targetGoals) || 5))) : 0;
  const objectiveDurationSeconds = timedMode
    ? Math.max(30, Math.min(300, Math.round(Number(gameOptions.matchDurationSeconds) || 180))) : 0;
  const teamSize = objectiveMode
    ? gameOptions.mode === 'ctf'
      ? Math.max(1, Math.min(4, Math.round(Number(gameOptions.teamSize) || 1)))
      : payloadMode
        ? Math.max(1, Math.min(4, Math.round(Number(gameOptions.teamSize) || 1)))
        : (Number(gameOptions.teamSize) === 1 ? 1 : 2)
    : soccerMode ? Math.max(1, Math.min(4, Math.round(Number(gameOptions.teamSize) || 2)))
    : soulMode ? Number(gameOptions.teamSize) === 2 ? 2 : 0
    : gameOptions.mode === 'battle' && [2, 3].includes(Number(gameOptions.teamSize)) ? Number(gameOptions.teamSize) : 0;
  const teamMode = teamSize > 0;
  const teamCount = teamMode ? (soccerMode || gameOptions.mode === 'ctf' || payloadMode ? 2 : objectiveMode ? DUO_TEAM_COUNT : teamSize === 2 ? DUO_TEAM_COUNT : TRIO_TEAM_COUNT) : 0;
  humanPlayerCount = Math.max(1, Math.min(soccerMode ? Math.min(3, teamSize * 2)
    : gameOptions.mode === 'ctf' || payloadMode ? maxLocalPlayersForTeams(2, teamSize)
    : teamMode && !objectiveMode ? teamSize : objectiveMode && teamSize === 2 ? 2 : 3, Number(humanPlayerCount) || 2));
  botCount = practiceMode ? 0
    : gameOptions.mode === 'ctf' || payloadMode ? requiredTeamBotCount(2, teamSize, humanPlayerCount)
    : survivalMode ? survivalBotsForWave(1, humanPlayerCount, survivalHardMode)
    : soccerMode ? Math.max(0, Math.min(2 * teamSize - humanPlayerCount, Number(botCount) || 0))
      : teamMode ? Math.max(0, Math.min(teamCount * teamSize - humanPlayerCount, Number(botCount) || 0))
      : Math.max(0, Math.min(MAX_BOTS, Number(botCount) || 0));
  if (!practiceMode && !survivalMode && !teamMode && humanPlayerCount === 1 && botCount === 0) botCount = 1;
  let playerCount = humanPlayerCount + botCount;
  const bluePaletteIndex = Math.max(0, PALETTES.findIndex((palette) => palette.name === 'Blue'));
  const largeMatchBlueBots = playerCount > 8 && !teamMode;
  const teamPaletteIndices = teamMode ? resolveTeamPaletteIndices(teamCount, humanColorIndices, teamSize, humanPlayerCount).map((paletteIndex, index) =>
    largeMatchBlueBots && index > 0 ? bluePaletteIndex : paletteIndex) : [];
  let paletteIndices = teamMode
    ? Array.from({ length: playerCount }, (_, index) => teamPaletteIndices[Math.floor(index / teamSize)])
    : resolvePaletteIndices(playerCount, humanPlayerCount, humanColorIndices);
  if (largeMatchBlueBots && !teamMode) {
    paletteIndices = paletteIndices.map((paletteIndex, index) => index < humanPlayerCount ? paletteIndex : bluePaletteIndex);
  }
  const regularBotPaletteIndex = Math.max(0, PALETTES.findIndex((_, index) => !humanColorIndices.slice(0, humanPlayerCount).includes(index)));
  const mapPlayerCount = survivalMode
    ? humanPlayerCount + (practiceMode ? 0 : MAX_SURVIVAL_BOTS * (survivalHardMode ? 2 : 1)) : playerCount;
  const defaultControlIds = ['wasd', 'arrows', 'mouse'];
  const assignedControlIds = Array.from({ length: humanPlayerCount }, (_, index) => (
    CONTROL_PROFILES[controlIds[index]] ? controlIds[index] : defaultControlIds[index]
  ));
  const controls = assignedControlIds.map((id) => CONTROL_PROFILES[id]);
  const initialMapSeed = Number.isFinite(Number(gameOptions.mapSeed)) ? Number(gameOptions.mapSeed) : Math.random() * 0xffffffff;
  let maze = createMaze(sizeName, initialMapSeed, mapPlayerCount, objectiveMode || soccerMode, soccerMode, survivalMode, soulMode, soulMode && teamMode && teamCount === 4, gameOptions.mode === 'ctf', payloadMode);
  let payloadCart = payloadMode ? createPayloadState(maze) : null;
  const objectiveCenter = () => ({ x: maze.left + maze.width / 2, y: maze.top + maze.height / 2 });
  const soccerCenterY = () => maze.top + (Math.floor((maze.rows - 2) / 2) + 1) * maze.cell;
  const hillBounds = () => hillBoundsForCell(maze.cell);
  const soccerGoal = (teamIndex) => {
    const depth = maze.cell * 1.04;
    const halfHeight = maze.cell * .9;
    const centerY = soccerCenterY();
    return teamIndex === 0
      ? { left: maze.left, right: maze.left + depth, top: centerY - halfHeight, bottom: centerY + halfHeight }
      : { left: maze.left + maze.width - depth, right: maze.left + maze.width, top: centerY - halfHeight, bottom: centerY + halfHeight };
  };
  const makeSoccerBall = () => ({
    x: maze.left + maze.width / 2, y: soccerCenterY(),
    vx: 0, vy: 0, radius: Math.min(30, maze.cell * .28),
    orientation: { x: 0, y: 0, z: 0, w: 1 }, lastToucher: null
  });
  let soccerBall = soccerMode ? makeSoccerBall() : null;
  let hillScoreClock = 0;
  let ctfFlags = [];
  function resetObjectiveState() {
    hillScoreClock = 0;
    tanks.forEach((tank) => { tank.carryingFlag = false; });
    ctfFlags = objectiveMode && gameOptions.mode === 'ctf'
      ? Array.from({ length: teamCount }, (_, teamIndex) => {
        const member = tanks.find((tank) => tank.teamIndex === teamIndex);
        const home = member ? teamHome(member) : objectiveCenter();
        return { teamIndex, x: home.x, y: home.y, homeX: home.x, homeY: home.y, carrier: null };
      })
      : [];
  }
  function returnCtfFlagToHome(teamIndex) {
    const flag = ctfFlags.find((candidate) => candidate.teamIndex === teamIndex);
    if (!flag) return;
    if (Number.isInteger(flag.carrier) && tanks[flag.carrier]) tanks[flag.carrier].carryingFlag = false;
    flag.x = flag.homeX;
    flag.y = flag.homeY;
    flag.carrier = null;
  }
  const humanPalettes = resolvePaletteIndices(humanPlayerCount, humanPlayerCount, humanColorIndices);
  const survivalLead = PALETTES[humanPalettes[0]];
  const survivalIcons = humanPalettes.map((paletteIndex) => {
    const palette = PALETTES[paletteIndex];
    return `<svg class="tanks-player-icon tanks-team-icon" viewBox="0 0 52 32" aria-hidden="true">
      <rect x="5" y="2" width="37" height="9" rx="2" fill="#29292b" stroke="#111" stroke-width="1.5"/>
      <rect x="5" y="21" width="37" height="9" rx="2" fill="#29292b" stroke="#111" stroke-width="1.5"/>
      <path d="M11 5h3v3h-3zm8 0h3v3h-3zm8 0h3v3h-3zm8 0h3v3h-3zM11 24h3v3h-3zm8 0h3v3h-3zm8 0h3v3h-3zm8 0h3v3h-3z" fill="#858588"/>
      <rect x="11" y="8" width="28" height="16" rx="4" fill="${palette.base}" stroke="#171719" stroke-width="1.7"/>
      <rect x="29" y="12" width="20" height="8" rx="2" fill="${palette.dark}" stroke="#171719" stroke-width="1.5"/>
      <circle cx="22" cy="16" r="7" fill="${palette.base}" stroke="#171719" stroke-width="1.5"/>
      <ellipse cx="20" cy="14" rx="2.2" ry="1.4" fill="${palette.light}"/>
    </svg>`;
  }).join('');
  const teamFooterScores = teamMode ? Array.from({ length: teamCount }, (_, index) => {
    const palette = PALETTES[teamPaletteIndices[index]];
    const teamName = payloadMode ? palette.name.toUpperCase()
      : soccerMode ? index === 0 ? 'HOME' : 'AWAY' : index === 0 ? 'YOU' : 'T' + (index + 1);
    return `<div class="tanks-player" style="--team-color:${palette.base};--team-light:${palette.light};--team-dark:${palette.dark}" aria-label="Team ${index + 1} points">
      <svg class="tanks-player-icon" viewBox="0 0 52 32" role="img" aria-label="${palette.name} tank">
        <rect x="5" y="2" width="37" height="9" rx="2" fill="#29292b" stroke="#111" stroke-width="1.5"/>
        <rect x="5" y="21" width="37" height="9" rx="2" fill="#29292b" stroke="#111" stroke-width="1.5"/>
        <rect x="11" y="8" width="28" height="16" rx="4" fill="var(--team-color)" stroke="#171719" stroke-width="1.7"/>
        <rect x="29" y="12" width="20" height="8" rx="2" fill="var(--team-dark)" stroke="#171719" stroke-width="1.5"/>
        <circle cx="22" cy="16" r="7" fill="var(--team-color)" stroke="#171719" stroke-width="1.5"/>
      </svg>
      <span class="tanks-player-name">${teamName}</span><strong class="tanks-player-score">0</strong></div>`;
  }).join('') : '';
  const footerScores = survivalMode
    ? `<div class="tanks-player tanks-survival-score" style="--team-color:${survivalLead.base};--team-light:${survivalLead.light};--team-dark:${survivalLead.dark}" aria-label="Survival wave">
        <span class="tanks-team-icons">${survivalIcons}</span><span class="tanks-player-name">WAVE</span><strong class="tanks-player-score">1</strong></div>`
    : teamMode ? teamFooterScores : Array.from({ length: playerCount }, (_, index) => {
      const palette = PALETTES[paletteIndices[index]];
      const botLabel = index >= humanPlayerCount ? ' BOT' : '';
      return `<div class="tanks-player" style="--team-color:${palette.base};--team-light:${palette.light};--team-dark:${palette.dark}" aria-label="Player ${index + 1}${botLabel} points" title="Player ${index + 1}${index >= humanPlayerCount ? ' · BOT' : ''}">
        <svg class="tanks-player-icon" viewBox="0 0 52 32" role="img" aria-label="${palette.name} tank">
          <rect x="5" y="2" width="37" height="9" rx="2" fill="#29292b" stroke="#111" stroke-width="1.5"/>
          <rect x="5" y="21" width="37" height="9" rx="2" fill="#29292b" stroke="#111" stroke-width="1.5"/>
          <path d="M11 5h3v3h-3zm8 0h3v3h-3zm8 0h3v3h-3zm8 0h3v3h-3zM11 24h3v3h-3zm8 0h3v3h-3zm8 0h3v3h-3zm8 0h3v3h-3z" fill="#858588"/>
          <rect x="11" y="8" width="28" height="16" rx="4" fill="var(--team-color)" stroke="#171719" stroke-width="1.7"/>
          <rect x="29" y="12" width="20" height="8" rx="2" fill="var(--team-dark)" stroke="#171719" stroke-width="1.5"/>
          <circle cx="22" cy="16" r="7" fill="var(--team-color)" stroke="#171719" stroke-width="1.5"/>
          <ellipse cx="20" cy="14" rx="2.2" ry="1.4" fill="var(--team-light)"/>
        </svg>
        <span class="tanks-player-name">P${index + 1}${botLabel}</span><strong class="tanks-player-score">0</strong></div>`;
    }).join('');
  const practiceToolsMarkup = practiceMode ? [
    '<button class="tanks-practice-toggle" type="button" aria-expanded="false" aria-controls="tanksPracticeTools"><span aria-hidden="true">✦</span> PRACTICE</button>',
    '<aside id="tanksPracticeTools" class="tanks-practice-tools is-hidden" aria-label="Practice tools">',
    '<div class="tanks-practice-heading"><div><small>PRACTICE</small><strong>Training tools</strong></div><button class="tanks-practice-close" type="button" aria-label="Close practice tools">×</button></div>',
    `<label class="tanks-practice-give-label" for="tanksPracticePlayer">GIVE POWER-UPS TO</label><select id="tanksPracticePlayer" class="tanks-practice-player">${Array.from({ length: humanPlayerCount }, (_, index) => `<option value="${index}">PLAYER ${index + 1}</option>`).join('')}</select>`,
    '<div class="tanks-practice-power-grid">',
    ...Object.entries(POWERS).map(([type, power]) => `<button class="tanks-practice-power" type="button" data-practice-power="${type}" style="--power-color:${power.color}" aria-label="Give ${power.label.toLowerCase()} power-up"><i>${power.symbol}</i><span>${power.label}</span></button>`),
    '</div>',
    `<div class="tanks-practice-dodge-control${practiceDodge ? '' : ' is-hidden'}"><label for="tanksPracticeDodgeRate">BULLETS PER SECOND <strong class="tanks-practice-dodge-value">${practiceDodgeRate}</strong></label><input id="tanksPracticeDodgeRate" type="range" min="1" max="12" step="1" value="${practiceDodgeRate}" aria-label="Practice bullets per second"><div class="tanks-practice-rate-ends"><span>1</span><span>12</span></div></div>`,
    '<div class="tanks-practice-target-row"><span class="tanks-practice-target-count">0 targets</span><button class="tanks-practice-add-target" type="button">+ ADD TARGET</button></div>',
    '<button class="tanks-practice-clear-targets" type="button">CLEAR TARGETS</button>',
    '<p class="tanks-practice-status" role="status" aria-live="polite">Power-ups are added to your active queue.</p>',
    '</aside>'
  ].join('') : '';
  const root = document.createElement('section');
  root.className = `${playerCount > 10 ? 'tanks-game has-many-players' : 'tanks-game'}${practiceMode ? ' is-practice' : ''}`;
  root.dataset.mode = gameOptions.mode || 'battle';
  root.dataset.practice = String(practiceMode);
  root.dataset.practiceDodge = String(practiceDodge);
  root.dataset.humanPlayers = String(humanPlayerCount);
  root.dataset.botCount = String(botCount);
  root.innerHTML = [
    '<div class="tanks-stage">',
    '<canvas class="tanks-canvas" width="1200" height="600" tabindex="0" role="application" aria-roledescription="tank game" aria-label="Tanks match. Use the selected controls to move and shoot. Press P or Escape to pause."></canvas>',
    practiceToolsMarkup,
    '<div class="tanks-round-message" role="status" aria-live="polite"></div>',
    '<div class="tanks-pause-overlay is-hidden" role="dialog" aria-modal="true" aria-labelledby="tanksPauseTitle" aria-describedby="tanksPauseMessage"><div class="tanks-pause-card"><span class="tanks-pause-kicker">MATCH PAUSED</span><strong id="tanksPauseTitle">Paused</strong><p id="tanksPauseMessage" class="tanks-pause-message"></p><div class="tanks-pause-actions"><button class="tanks-pause-continue" type="button">CONTINUE</button><button class="tanks-pause-menu" type="button">BACK TO HOME</button></div></div></div>',
    '<div class="tanks-overlay is-hidden" role="dialog" aria-modal="true" aria-labelledby="tanksResultTitle"><div class="tanks-overlay-card">',
    '<div class="tanks-result-hero"><span class="tanks-result-emblem" aria-hidden="true">✦</span><div class="tanks-result-heading"><span class="tanks-result-kicker">MATCH COMPLETE</span><strong class="tanks-result-title" id="tanksResultTitle"></strong><span class="tanks-result-score"></span></div></div>',
    '<div class="tanks-result-stats"></div>',
    '<div class="tanks-result-actions"><button class="play-button tanks-result-menu-button" type="button">BACK TO HOME</button><button class="play-button tanks-result-button" type="button">PLAY AGAIN</button></div>',
    '</div></div></div>',
    '<footer class="tanks-hud">',
    `<div class="tanks-scores" role="group" aria-label="Match scores">${footerScores}</div>`,
    '</footer>'
  ].join('');
  mount.replaceChildren(root);

  const $ = (selector) => root.querySelector(selector);
  const stage = $('.tanks-stage');
  const canvas = $('.tanks-canvas');
  const { pixelRatio: canvasPixelRatio } = prepareCanvas(canvas, WIDTH, HEIGHT);
  const ctx = canvas.getContext('2d');
  const overlay = $('.tanks-overlay');
  const pauseOverlay = $('.tanks-pause-overlay');
  const hud = $('.tanks-hud');
  const pauseContinueButton = $('.tanks-pause-continue');
  const pauseMenuButton = $('.tanks-pause-menu');
  const pauseKicker = $('.tanks-pause-kicker');
  const pauseTitle = $('#tanksPauseTitle');
  const pauseMessage = $('#tanksPauseMessage');
  const resultTitle = $('.tanks-result-title');
  const resultKicker = $('.tanks-result-kicker');
  const resultScore = $('.tanks-result-score');
  const resultStats = $('.tanks-result-stats');
  const resultCard = $('.tanks-overlay-card');
  const resultButton = $('.tanks-result-button');
  const resultMenuButton = $('.tanks-result-menu-button');
  const roundMessage = $('.tanks-round-message');
  const practiceToggle = $('.tanks-practice-toggle');
  const practicePanel = $('.tanks-practice-tools');
  const practicePlayerSelect = $('#tanksPracticePlayer');
  const practiceDodgeSlider = $('#tanksPracticeDodgeRate');
  const matchClockNode = document.getElementById('otherGameClock');
  const scoreNodes = Array.from(root.querySelectorAll('.tanks-player-score'));
  function setModalBackground(dialog = null) {
    for (const child of stage.children) child.inert = Boolean(dialog && child !== dialog);
    if (hud) hud.inert = Boolean(dialog);
  }
  const keys = new Set();
  let tanks = createTanks(maze, playerCount, humanPlayerCount, humanColorIndices,
    { survival: survivalMode, teamMode, teamSize, teamCount, teamPaletteIndices, objectiveMode, soccerMode, soulMode, payloadMode,
      spawnProtectionSeconds,
      botPaletteIndex: largeMatchBlueBots ? bluePaletteIndex : regularBotPaletteIndex,
      largeMatchBlueBots, bluePaletteIndex }).map(applyMovementSettings);
  resetObjectiveState();
  let mouseTarget = { x: tanks[0].x, y: tanks[0].y };
  let mouseDown = false;
  let bullets = [];
  let powerups = [];
  let particles = [];
  let explosions = [];
  const teamAttackOrders = new Map();
  let scores = survivalMode ? [0] : Array(teamMode ? teamCount : playerCount).fill(0);
  let matchStats = Array.from({ length: playerCount }, () => ({ points: 0, kills: 0, deaths: 0, aliveSeconds: 0, roundsWon: 0, flagsCaptured: 0, hillSeconds: 0, goals: 0, soulsBanked: 0, payloadSeconds: 0 }));
  let survivalWave = 1;
  let survivalKills = 0;
  let mapWinsOnLayout = 0;
  let mapChangedInIntermission = false;
  let survivalWaveCleared = false;
  let matchOver = false;
  let matchTimeRemaining = objectiveDurationSeconds;
  let simTime = 0;
  if (survivalMode && survivalHardMode && !practiceMode) {
    tanks.slice(humanPlayerCount).forEach(giveRandomSurvivalPower);
  }
  let lastFrame = 0;
  let frameId = 0;
  let destroyed = false;
  let isGamePaused = false;
  let pauseReason = null;
  let transitionBlurTimer = 0;
  let frameFailed = false;
  let canvasContextLost = false;
  let lastRoundMessage = null;
  let lastRoundMessageClass = null;
  let lastMatchClockText = null;
  let lastMatchClockUrgent = null;
  let roundCountdown = 1.5;
  let intermissionTimer = 0;
  let intermissionWinner = null;
  let eliminationMessage = '';
  let eliminationMessageTimer = 0;
  let captureMessage = '';
  let captureMessageTimer = 0;
  let powerSpawnIn = nextPowerSpawnDelay();

  function giveRandomSurvivalPower(tank) {
    const types = Object.keys(POWERS);
    const type = types[Math.floor(Math.random() * types.length)];
    if (type === 'speed') {
      tank.speedBoost = true;
      tank.speedScale = configuredSpeedBoost;
      tank.speedUntil = simTime + 9.5;
    } else queuePower(tank, type);
    tank.powerClock = simTime;
  }

  function ensureMatchStats() {
    while (matchStats.length < playerCount) {
      matchStats.push({ points: 0, kills: 0, deaths: 0, aliveSeconds: 0, roundsWon: 0, flagsCaptured: 0, hillSeconds: 0, goals: 0, soulsBanked: 0, payloadSeconds: 0 });
    }
  }

  function resetMatchStats() {
    matchStats = Array.from({ length: playerCount }, () => ({ points: 0, kills: 0, deaths: 0, aliveSeconds: 0, roundsWon: 0, flagsCaptured: 0, hillSeconds: 0, goals: 0, soulsBanked: 0, payloadSeconds: 0 }));
  }

  function formatStatsTime(seconds) {
    const total = Math.max(0, Math.floor(seconds));
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
  }

  function renderResultStats(leader = null) {
    ensureMatchStats();
    const entries = resultEntriesForMatch(tanks, survivalMode);
    const rankingValue = ({ index }) => playerResultCardScore(matchStats[index] || {}, gameOptions.mode).value;
    entries.sort((a, b) => rankingValue(b) - rankingValue(a)
      || (matchStats[b.index]?.kills || 0) - (matchStats[a.index]?.kills || 0)
      || (matchStats[a.index]?.deaths || 0) - (matchStats[b.index]?.deaths || 0));
    const resultPortraits = [];
    resultStats.innerHTML = `<div class="tanks-stats-heading">FINAL LINEUP</div><div class="tanks-final-grid ${entries.length > 6 ? 'is-crowded' : ''}" tabindex="0" role="region" aria-label="Final lineup">${entries.map(({ tank, index }, place) => {
      const palette = PALETTES[tank.paletteIndex] || PALETTES[0];
      const label = resultDisplayName(tank, index, humanPlayerCount);
      const stats = matchStats[index] || { points: 0, kills: 0, deaths: 0, aliveSeconds: 0, roundsWon: 0, flagsCaptured: 0, hillSeconds: 0, goals: 0, soulsBanked: 0, payloadSeconds: 0 };
      const personalScore = playerResultCardScore(stats, gameOptions.mode);
      const scoreValue = personalScore.value;
      const scoreLabel = personalScore.label;
      const isWinner = Boolean(leader && (leader.teamIndex !== undefined
        ? tank.teamIndex === leader.teamIndex : index === leader.playerIndex));
      resultPortraits.push({ tank, index });
      const metrics = gameOptions.mode === 'payload' ? [['PUSH', formatStatsTime(stats.payloadSeconds)], ['KILLS', stats.kills]]
        : gameOptions.mode === 'ctf' ? [['CAPTURES', stats.flagsCaptured], ['KILLS', stats.kills]]
        : soulMode ? [['KILLS', stats.kills], ['DEATHS', stats.deaths]]
          : gameOptions.mode === 'hill' ? [['HILL', formatStatsTime(stats.hillSeconds)], ['KILLS', stats.kills]]
            : survivalMode ? [['DEATHS', stats.deaths], ['TIME', formatStatsTime(stats.aliveSeconds)]]
              : [['KILLS', stats.kills], ['DEATHS', stats.deaths]];
      return `<article class="tanks-final-card ${isWinner ? 'is-winner' : ''} ${tank.isBot ? 'is-bot' : 'is-human'}" style="--tank-color:${palette.base};--tank-light:${palette.light};--tank-dark:${palette.dark}" aria-label="${label}, ${scoreLabel} ${scoreValue}, ${stats.kills} kills">
        <div class="tanks-final-rank">${isWinner ? '★ WINNER' : `#${place + 1}`}</div>
        <canvas class="tanks-final-tank" data-result-tank="${index}" width="122" height="100" aria-hidden="true"></canvas>
        <div class="tanks-final-player">${label}</div>
        <div class="tanks-final-score-label">${scoreLabel}</div><strong class="tanks-final-score">${scoreValue}</strong>
        <div class="tanks-final-metrics">${metrics.map(([label, value]) => `<span><small>${label}</small><b>${value}</b></span>`).join('')}</div>
      </article>`;
    }).join('')}</div>`;
    for (const { tank, index } of resultPortraits) {
      const canvas = resultStats.querySelector(`[data-result-tank="${index}"]`);
      if (!canvas) continue;
      const { ctx } = prepareCanvas(canvas, 122, 100);
      if (!ctx) continue;
      drawTank(ctx, {
        ...tank,
        x: 61,
        y: 51,
        angle: 0,
        scale: 1.3,
        radius: TANK_RADIUS * 1.3,
        exploding: false,
        recoil: 0,
        shieldCharges: 0,
        speedBoost: false,
        powerQueue: []
      }, simTime, { drawBadges: false, drawGroundShadow: false });
    }
  }

  function showResult(title, summary, leader = null) {
    resultTitle.textContent = title;
    resultKicker.textContent = 'WELL PLAYED';
    resultScore.textContent = '';
    resultButton.textContent = 'PLAY AGAIN';
    resultCard.dataset.resultMode = survivalMode ? 'survival' : soulMode ? 'soul' : payloadMode ? 'payload'
      : soccerMode ? 'soccer' : gameOptions.mode === 'battle' ? 'battle' : 'objective';
    let accent = survivalMode ? '#e4c15b' : '#e5e5e5';
    if (leader?.teamIndex !== undefined) accent = PALETTES[teamPaletteIndices[leader.teamIndex] ?? 0]?.light || accent;
    else if (leader?.playerIndex !== undefined) accent = PALETTES[tanks[leader.playerIndex]?.paletteIndex ?? 0]?.light || accent;
    resultCard.style.setProperty('--result-accent', accent);
    renderResultStats(leader);
    root.classList.add('has-result');
    if (hud) hud.hidden = true;
    const externalPause = document.getElementById('otherPause');
    const externalRestart = document.getElementById('otherRestart');
    externalPause?.setAttribute('disabled', '');
    if (externalPause) externalPause.hidden = true;
    if (externalRestart) externalRestart.hidden = true;
    overlay.classList.remove('is-hidden');
    pauseOverlay.classList.add('is-hidden');
    setModalBackground(overlay);
    setRoundMessage('', 'tanks-round-message');
    resultButton.focus({ preventScroll: true });
  }

  function showCrashRecovery() {
    frameFailed = true;
    isGamePaused = true;
    keys.clear();
    mouseDown = false;
    cancelAnimationFrame(frameId);
    frameId = 0;
    pauseKicker.textContent = 'MATCH RECOVERY';
    pauseTitle.textContent = 'The match paused';
    pauseMessage.textContent = 'A display error interrupted this round. Restart the match to keep playing.';
    pauseContinueButton.textContent = 'RESTART MATCH';
    pauseContinueButton.disabled = canvasContextLost;
    pauseOverlay.classList.add('is-recovery');
    pauseOverlay.classList.remove('is-hidden');
    setModalBackground(pauseOverlay);
    reportPauseState(true);
    (pauseContinueButton.disabled ? pauseMenuButton : pauseContinueButton).focus({ preventScroll: true });
  }

  function nextPowerSpawnDelay() {
    const rate = 1 / powerupSpawnRate(tanks.length, objectiveMode);
    return randomBetween(POWERUP_MIN_GAP * rate, POWERUP_MAX_GAP * rate);
  }

  function addTeamPoints(teamIndex, points, playerIndex = null) {
    if (!awardTeamPoints(scores, matchStats, teamIndex, points, playerIndex)) return;
    updateScore();
  }

  function formatMatchClock(seconds) {
    const wholeSeconds = Math.max(0, Math.ceil(seconds));
    return `${Math.floor(wholeSeconds / 60)}:${String(wholeSeconds % 60).padStart(2, '0')}`;
  }

  function updateMatchClock() {
    if (!matchClockNode) return;
    const shouldHideClock = !timedMode;
    if (matchClockNode.hidden !== shouldHideClock) matchClockNode.hidden = shouldHideClock;
    if (!timedMode) return;
    const text = formatMatchClock(matchTimeRemaining);
    const urgent = matchTimeRemaining <= 10;
    if (text !== lastMatchClockText) {
      matchClockNode.textContent = text;
      lastMatchClockText = text;
    }
    if (urgent !== lastMatchClockUrgent) {
      matchClockNode.classList.toggle('is-urgent', urgent);
      lastMatchClockUrgent = urgent;
    }
  }

  function setRoundMessage(text, className) {
    if (text !== lastRoundMessage) {
      roundMessage.textContent = text;
      lastRoundMessage = text;
    }
    if (className !== lastRoundMessageClass) {
      roundMessage.className = className;
      lastRoundMessageClass = className;
    }
  }

  function finishObjectiveMatch() {
    if (matchOver) return;
    matchOver = true;
    bullets = [];
    keys.clear();
    mouseDown = false;
    const highestScore = Math.max(...scores);
    const winners = scores.map((score, index) => score === highestScore ? index : -1).filter((index) => index >= 0);
    const winner = winners.length === 1 ? winners[0] : null;
    const winnerLabel = winner === null ? 'DRAW'
      : teamMode ? winner === 0 ? 'YOUR TEAM WINS' : `TEAM ${winner + 1} WINS`
        : resultWinnerLabel(tanks[winner], winner, humanPlayerCount);
    showResult(winnerLabel, 'MATCH COMPLETE', winner === null ? null
      : teamMode ? { teamIndex: winner } : { playerIndex: winner });
  }

  function finishBattleMatch(winner) {
    if (matchOver) return;
    matchOver = true;
    bullets = [];
    keys.clear();
    mouseDown = false;
    const label = teamMode ? `TEAM ${winner + 1} WINS`
      : resultWinnerLabel(tanks[winner], winner, humanPlayerCount);
    showResult(label, `FIRST TO ${targetWins}`,
      teamMode ? { teamIndex: winner } : { playerIndex: winner });
  }

  function finishSoccerMatch(winner) {
    if (matchOver) return;
    matchOver = true;
    bullets = [];
    keys.clear();
    mouseDown = false;
    const winnerName = (PALETTES[teamPaletteIndices[winner] ?? winner]?.name || `TEAM ${winner + 1}`).toUpperCase();
    const homeName = (PALETTES[teamPaletteIndices[0] ?? 0]?.name || 'RED').toUpperCase();
    const awayName = (PALETTES[teamPaletteIndices[1] ?? 1]?.name || 'BLUE').toUpperCase();
    showResult(`${winnerName} TEAM WINS`, `${homeName} ${scores[0]} — ${scores[1]} ${awayName}`, { teamIndex: winner });
  }

  function finishPayloadMatch(winner) {
    if (matchOver) return;
    matchOver = true;
    bullets = [];
    keys.clear();
    mouseDown = false;
    const teamName = (PALETTES[teamPaletteIndices[winner] ?? winner]?.name || `TEAM ${winner + 1}`).toUpperCase();
    showResult(`${teamName} TEAM WINS`, 'CROWN DELIVERED', { teamIndex: winner });
  }

  function teamHome(tank) {
    return {
      x: maze.left + (tank.teamSpawnCell.col + .5) * maze.cell,
      y: maze.top + (tank.teamSpawnCell.row + .5) * maze.cell
    };
  }

  function updateObjectives(dt) {
    if (soulMode) {
      tanks.forEach((tank, index) => {
        const carried = Math.max(0, Math.floor(tank.carriedSouls || 0));
        if (tank.exploding || carried === 0) return;
        const home = teamHome(tank);
        if (Math.hypot(tank.x - home.x, tank.y - home.y) > maze.cell * .48) return;
        const scoreIndex = teamMode ? tank.teamIndex : index;
        scores[scoreIndex] = (scores[scoreIndex] || 0) + carried;
        matchStats[index].points += carried;
        tank.carriedSouls = 0;
        matchStats[index].soulsBanked = (matchStats[index].soulsBanked || 0) + carried;
        updateScore();
        const palette = PALETTES[tank.paletteIndex] || PALETTES[0];
        addSoulBurst(home.x, home.y, palette.light, carried);
        captureMessage = `+${carried} SOUL${carried === 1 ? '' : 'S'} BANKED`;
        roundMessage.style.setProperty('--capture-team-color', palette.light);
        captureMessageTimer = 1.05;
        eliminationMessageTimer = 0;
        playSound('score');
      });
      return;
    }
    if (payloadMode && payloadCart) {
      const captureRadius = maze.cell * 1.16;
      const inside = tanks.map((tank, index) => ({ tank, index })).filter(({ tank }) => !tank.exploding
        && Math.hypot(tank.x - payloadCart.x, tank.y - payloadCart.y) <= captureRadius);
      const control = payloadCaptureState(inside.map(({ tank }) => tank.teamIndex));
      payloadCart.contested = control.contested;
      payloadCart.teamIndex = control.teamIndex;
      payloadCart.pushers = payloadCart.teamIndex === null ? 0
        : inside.filter(({ tank }) => tank.teamIndex === payloadCart.teamIndex).length;
      if (payloadCart.teamIndex !== null) {
        for (const { index } of inside) {
          if (tanks[index].teamIndex === payloadCart.teamIndex) matchStats[index].payloadSeconds += dt;
        }
        const direction = payloadCart.teamIndex === 0 ? 1 : -1;
        payloadCart.distance = Math.max(payloadCart.track.start, Math.min(payloadCart.track.end,
          payloadCart.distance + direction * payloadSpeedForPlayers(payloadCart.pushers, payloadSpeedPercent + 50) * dt));
        Object.assign(payloadCart, payloadPointAtDistance(payloadCart.track, payloadCart.distance));
        if ((payloadCart.teamIndex === 0 && payloadCart.distance >= payloadCart.track.end)
          || (payloadCart.teamIndex === 1 && payloadCart.distance <= payloadCart.track.start)) {
          finishPayloadMatch(payloadCart.teamIndex);
        }
        // Track each side's distance along the squared route to the other base.
        for (let team = 0; team < scoreNodes.length; team += 1) {
          const progress = payloadProgressForTeam(payloadCart.distance, payloadCart.track.midpoint,
            payloadCart.track.start, payloadCart.track.end, team);
          if (scoreNodes[team].textContent !== `${progress}%`) scoreNodes[team].textContent = `${progress}%`;
          const label = `Team ${team + 1} crown progress ${progress}%`;
          if (scoreNodes[team].getAttribute('aria-label') !== label) scoreNodes[team].setAttribute('aria-label', label);
        }
      }
      return;
    }
    if (!objectiveMode) return;
    if (gameOptions.mode === 'hill') {
      const center = objectiveCenter();
      const bounds = hillBounds();
      const controlling = tanks.map((tank, index) => ({ tank, index })).filter(({ tank }) => !tank.exploding
        && Math.abs(tank.x - center.x) <= bounds.halfWidth && Math.abs(tank.y - center.y) <= bounds.halfHeight);
      const teams = new Set(controlling.map(({ tank }) => tank.teamIndex));
      if (teams.size === 1) {
        controlling.forEach(({ index }) => { matchStats[index].hillSeconds += dt; });
        hillScoreClock += dt;
        while (hillScoreClock >= 1) {
          hillScoreClock -= 1;
          addTeamPoints([...teams][0], 5);
          for (const { tank, index } of controlling) {
            matchStats[index].points += 5;
            particles.push({ x: tank.x, y: tank.y - tank.radius - 10,
              vx: randomBetween(-3, 3), vy: -25, life: 1.12, maxLife: 1.12,
              color: PALETTES[tank.paletteIndex]?.light || '#f5d35d', size: 14,
              shape: 'text', text: '+5', alpha: .9 });
          }
        }
      } else hillScoreClock = 0;
      return;
    }
    if (!ctfFlags.length) return;
    for (const flag of ctfFlags) {
      if (flag.carrier === null) continue;
      const carrier = tanks[flag.carrier];
      if (!carrier || carrier.exploding) {
        returnCtfFlagToHome(flag.teamIndex);
        continue;
      }
      carrier.carryingFlag = true;
      flag.x = carrier.x;
      flag.y = carrier.y - carrier.radius - 15;
      const home = teamHome(carrier);
      const ownFlag = ctfFlags.find((candidate) => candidate.teamIndex === carrier.teamIndex);
      const hasOwnFlag = ownFlag && ownFlag.carrier === null;
      if (flag.teamIndex !== carrier.teamIndex && hasOwnFlag
        && Math.hypot(carrier.x - home.x, carrier.y - home.y) <= maze.cell * .48) {
        const scoringTeam = carrier.teamIndex;
        matchStats[flag.carrier].flagsCaptured += 1;
        addTeamPoints(scoringTeam, 50, flag.carrier);
        const palette = PALETTES[teamPaletteIndices[scoringTeam] ?? carrier.paletteIndex];
        captureMessage = `${palette.name.toUpperCase()} TEAM SCORED +50`;
        roundMessage.style.setProperty('--capture-team-color', palette.light);
        captureMessageTimer = 1.05;
        eliminationMessageTimer = 0;
        addSoulBurst(home.x, home.y, palette.light, 12);
        playSound('score');
        returnCtfFlagToHome(flag.teamIndex);
      }
    }
    for (const flag of ctfFlags) {
      if (flag.carrier !== null) continue;
      const pickup = tanks.findIndex((tank) => !tank.exploding && tank.teamIndex !== flag.teamIndex
        && Math.hypot(tank.x - flag.x, tank.y - flag.y) <= tank.radius + 13);
      if (pickup >= 0) {
        flag.carrier = pickup;
        tanks[pickup].carryingFlag = true;
      }
    }
  }

  function addSoulBurst(x, y, color, count = 1) {
    const particlesToAdd = Math.min(24, 7 + Math.max(0, count - 1) * 2);
    for (let index = 0; index < particlesToAdd; index += 1) {
      const angle = index * TAU / particlesToAdd + Math.random() * .18;
      const speed = randomBetween(45, 155) * (count > 1 ? 1.12 : 1);
      particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 28,
        life: randomBetween(.42, .9), maxLife: .9, size: randomBetween(2.2, 4.8),
        color: index % 3 === 0 ? '#f4ffff' : color, glow: true });
    }
  }

  function drawSoulBase(tank) {
    const home = teamHome(tank);
    const palette = PALETTES[tank.paletteIndex] || PALETTES[0];
    const scale = Math.max(.72, Math.min(1.2, maze.cell / 36));
    const pulse = .5 + .5 * Math.sin(simTime * 3.2 + tank.player);
    ctx.save();
    ctx.translate(home.x, home.y);
    ctx.scale(scale, scale);
    ctx.fillStyle = `${palette.base}30`;
    ctx.strokeStyle = `${palette.light}a8`;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(0, 5, 18 + pulse * 2, 7 + pulse, 0, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.shadowColor = palette.light; ctx.shadowBlur = 7 + pulse * 7;
    ctx.lineCap = 'round'; ctx.strokeStyle = '#22252b'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(0, 8); ctx.lineTo(0, -24); ctx.stroke();
    ctx.strokeStyle = palette.light; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, 7); ctx.lineTo(0, -24); ctx.stroke();
    const wave = Math.sin(simTime * 4 + tank.player) * 1.8;
    ctx.fillStyle = palette.base; ctx.strokeStyle = palette.dark; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(2, -23); ctx.lineTo(19 + wave, -19); ctx.lineTo(15 + wave, -9);
    ctx.lineTo(2, -13); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.globalAlpha = .45 + pulse * .28;
    ctx.fillStyle = palette.light;
    ctx.beginPath(); ctx.arc(10, -17, 2, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function drawSoulFollowers(tank) {
    if (!soulMode || tank.exploding) return;
    const count = Math.max(0, Math.floor(tank.carriedSouls || 0));
    if (!count) return;
    const visible = Math.min(6, count);
    const palette = PALETTES[tank.paletteIndex] || PALETTES[0];
    const velocity = Math.hypot(tank.vx || 0, tank.vy || 0);
    const travelAngle = velocity > 12 ? Math.atan2(tank.vy, tank.vx) : tank.angle;
    const backX = -Math.cos(travelAngle);
    const backY = -Math.sin(travelAngle);
    const sideX = -backY;
    const sideY = backX;
    for (let index = 0; index < visible; index += 1) {
      const phase = simTime * 1.7 + index * 1.91 + tank.player * 2.37;
      const row = Math.floor(index / 3);
      const rowCount = Math.min(3, visible - row * 3);
      const column = index % 3 - (rowCount - 1) / 2;
      const distance = tank.radius * (1.35 + row * 2.05 + Math.sin(phase * .55) * .1);
      const drift = (column * 1.28 + Math.sin(phase) * .12 + Math.sin(phase * .63 + 1.4) * .08) * tank.radius;
      const x = tank.x + backX * distance + sideX * drift;
      const trailY = tank.y + backY * distance + sideY * drift;
      const hover = tank.radius * (.38 + Math.sin(phase * 1.08) * .27);
      const y = trailY - hover;
      const alpha = .5 + .18 * (.5 + .5 * Math.sin(simTime * 4 + index));
      ctx.save();
      ctx.globalAlpha = .13;
      ctx.fillStyle = '#090b10';
      ctx.beginPath(); ctx.ellipse(x + 3, trailY + tank.radius * .14, tank.radius * .23, tank.radius * .1, 0, 0, TAU); ctx.fill();
      ctx.globalAlpha = alpha;
      ctx.shadowColor = palette.light; ctx.shadowBlur = 10;
      ctx.fillStyle = palette.light;
      ctx.beginPath(); ctx.arc(x, y, Math.max(3, tank.radius * .42), 0, TAU); ctx.fill();
      ctx.shadowBlur = 0;
      drawTank(ctx, { ...tank, x, y, angle: tank.angle + Math.sin(phase * .7) * .08, scale: tank.scale * .4,
        radius: tank.radius * .4, recoil: 0, shieldCharges: 0, power: null, exploding: false }, simTime);
      ctx.restore();
    }
    const label = String(count);
    const labelY = tank.y - tank.radius * 2.12;
    ctx.save();
    ctx.font = `800 ${Math.max(11, tank.radius * .78)}px Consolas,monospace`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const labelWidth = Math.max(tank.radius * 1.25, ctx.measureText(label).width + 10);
    roundedRect(ctx, tank.x - labelWidth / 2, labelY - tank.radius * .48,
      labelWidth, tank.radius * .96, tank.radius * .3);
    ctx.fillStyle = '#17191de8'; ctx.fill();
    ctx.strokeStyle = `${palette.light}dc`; ctx.lineWidth = 1.25; ctx.stroke();
    ctx.fillStyle = '#f5fbff'; ctx.fillText(label, tank.x, labelY);
    ctx.restore();
  }

  function pushSoccerBall(tank) {
    if (!soccerBall || tank.exploding) return;
    let dx = soccerBall.x - tank.x;
    let dy = soccerBall.y - tank.y;
    let distance = Math.hypot(dx, dy);
    const contact = tank.radius + soccerBall.radius;
    if (distance >= contact) return;
    if (distance < .001) { dx = Math.cos(tank.angle); dy = Math.sin(tank.angle); distance = 1; }
    const nx = dx / distance;
    const ny = dy / distance;
    const correction = contact + .45 - distance;
    let pushX = nx * correction;
    const pushY = ny * correction;
    if (tank.isBot && pushX * (tank.teamIndex === 0 ? 1 : -1) < 0) pushX = 0;
    const wall = findWallHit(soccerBall, pushX, pushY, maze);
    if (wall) {
      const travel = Math.max(0, wall.time - .002);
      soccerBall.x += pushX * travel;
      soccerBall.y += pushY * travel;
      const intoWall = soccerBall.vx * wall.nx + soccerBall.vy * wall.ny;
      if (intoWall < 0) {
        soccerBall.vx -= 1.25 * intoWall * wall.nx;
        soccerBall.vy -= 1.25 * intoWall * wall.ny;
      }
    } else {
      soccerBall.x += pushX;
      soccerBall.y += pushY;
    }
    const closingSpeed = tank.vx * nx + tank.vy * ny - soccerBall.vx * nx - soccerBall.vy * ny;
    const impulse = Math.max(52, Math.min(205, 52 + Math.max(0, closingSpeed) * .72));
    const tangentSpeed = (tank.vx * -ny + tank.vy * nx) * .06;
    const nextVelocityX = soccerBall.vx + nx * impulse - ny * tangentSpeed;
    soccerBall.vx = tank.isBot ? protectSoccerBotKickX(tank.teamIndex, nextVelocityX) : nextVelocityX;
    soccerBall.vy += ny * impulse + nx * tangentSpeed;
    limitSoccerBallSpeed(soccerBall);
    soccerBall.lastToucher = tank.player;
  }

  function limitSoccerBallSpeed(ball) {
    const speed = Math.hypot(ball.vx, ball.vy);
    const maxSpeed = 410;
    if (speed > maxSpeed) {
      ball.vx *= maxSpeed / speed;
      ball.vy *= maxSpeed / speed;
    }
  }

  function scoreSoccerGoal(defendingTeam) {
    if (!soccerBall || matchOver) return;
    const scoringTeam = 1 - defendingTeam;
    const lastToucher = Number.isInteger(soccerBall.lastToucher) ? tanks[soccerBall.lastToucher] : null;
    if (lastToucher?.teamIndex === scoringTeam) matchStats[soccerBall.lastToucher].goals += 1;
    addTeamPoints(scoringTeam, 1, lastToucher?.teamIndex === scoringTeam ? soccerBall.lastToucher : null);
    const teamColor = PALETTES[teamPaletteIndices[scoringTeam] ?? 0];
    captureMessage = `${teamColor.name.toUpperCase()} TEAM SCORED`;
    playSound('score');
    roundMessage.style.setProperty('--capture-team-color', teamColor.light);
    captureMessageTimer = .55;
    soccerBall = makeSoccerBall();
    beginRound({ countdown: 0, preserveCaptureMessage: true });
    intermissionTimer = .55;
    roundCountdown = 0;
    if (scores[scoringTeam] >= targetGoals) finishSoccerMatch(scoringTeam);
  }

  function scoreSoccerGoalOnSegment(fromX, fromY, toX, toY) {
    if (!soccerBall || matchOver) return false;
    for (const defendingTeam of [0, 1]) {
      const goal = soccerGoal(defendingTeam);
      const bounds = {
        left: goal.left + soccerBall.radius,
        right: goal.right - soccerBall.radius,
        top: goal.top + soccerBall.radius,
        bottom: goal.bottom - soccerBall.radius
      };
      if (bounds.left > bounds.right || bounds.top > bounds.bottom) continue;
      let entry = 0;
      let exit = 1;
      for (const [start, delta, min, max] of [
        [fromX, toX - fromX, bounds.left, bounds.right],
        [fromY, toY - fromY, bounds.top, bounds.bottom]
      ]) {
        if (Math.abs(delta) < 1e-8) {
          if (start < min || start > max) { entry = 2; break; }
          continue;
        }
        let first = (min - start) / delta;
        let last = (max - start) / delta;
        if (first > last) [first, last] = [last, first];
        entry = Math.max(entry, first);
        exit = Math.min(exit, last);
        if (entry > exit) break;
      }
      if (entry <= exit && exit >= 0 && entry <= 1) {
        scoreSoccerGoal(defendingTeam);
        return true;
      }
    }
    return false;
  }

  function updateSoccerBall(dt) {
    if (!soccerBall) return;
    const ball = soccerBall;
    const damping = Math.exp(-.52 * dt);
    ball.vx *= damping;
    ball.vy *= damping;
    let remaining = dt;
    let contacts = 0;
    while (remaining > .0001 && contacts < 5) {
      const dx = ball.vx * remaining;
      const dy = ball.vy * remaining;
      if (Math.hypot(dx, dy) < .01) break;
      const wall = findWallHit(ball, dx, dy, maze);
      if (!wall) {
        const nextX = ball.x + dx;
        const nextY = ball.y + dy;
        if (scoreSoccerGoalOnSegment(ball.x, ball.y, nextX, nextY)) return;
        ball.x = nextX;
        ball.y = nextY;
        break;
      }
      const hitX = ball.x + dx * wall.time;
      const hitY = ball.y + dy * wall.time;
      if (scoreSoccerGoalOnSegment(ball.x, ball.y, hitX, hitY)) return;
      ball.x = hitX;
      ball.y = hitY;
      const dot = ball.vx * wall.nx + ball.vy * wall.ny;
      if (dot < 0) {
        ball.vx -= 1.38 * dot * wall.nx;
        ball.vy -= 1.38 * dot * wall.ny;
      }
      ball.x += wall.nx * (wall.overlap ? .9 : .15);
      ball.y += wall.ny * (wall.overlap ? .9 : .15);
      remaining *= 1 - wall.time;
      contacts += 1;
    }
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed < 5) { ball.vx = 0; ball.vy = 0; }
    advanceSoccerSpin(ball, dt);
  }

  function checkSoccerGoal() {
    if (!soccerBall || matchOver) return;
    for (const defendingTeam of [0, 1]) {
      const goal = soccerGoal(defendingTeam);
      const ball = soccerBall;
      const fullyInside = ball.x - ball.radius >= goal.left && ball.x + ball.radius <= goal.right
        && ball.y - ball.radius >= goal.top && ball.y + ball.radius <= goal.bottom;
      if (!fullyInside) continue;
      scoreSoccerGoal(defendingTeam);
      return;
    }
  }

  function drawSoccerBall() {
    if (!soccerBall) return;
    const ball = soccerBall;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,.27)';
    ctx.beginPath(); ctx.ellipse(ball.x + 3, ball.y + ball.radius * .68, ball.radius * .9, ball.radius * .34, 0, 0, TAU); ctx.fill();
    ctx.translate(ball.x, ball.y);
    const sphere = ctx.createRadialGradient(-ball.radius * .35, -ball.radius * .4, 1, 0, 0, ball.radius * 1.12);
    sphere.addColorStop(0, '#fff'); sphere.addColorStop(.7, '#f4f4f1'); sphere.addColorStop(1, '#bfc2c5');
    ctx.fillStyle = sphere;
    ctx.beginPath(); ctx.arc(0, 0, ball.radius, 0, TAU); ctx.fill();
    ctx.save();
    ctx.beginPath(); ctx.arc(0, 0, ball.radius - 1, 0, TAU); ctx.clip();

    const project = (point) => soccerSurfacePoint(ball, point.x, point.y);
    const clipToVisibleHemisphere = (vertices) => {
      const clipped = [];
      for (let index = 0; index < vertices.length; index += 1) {
        const start = vertices[(index + vertices.length - 1) % vertices.length];
        const end = vertices[index];
        const startVisible = start.z > .01;
        const endVisible = end.z > .01;
        if (startVisible !== endVisible) {
          const t = (.01 - start.z) / (end.z - start.z);
          clipped.push({
            x: start.x + (end.x - start.x) * t,
            y: start.y + (end.y - start.y) * t,
            z: .01
          });
        }
        if (endVisible) clipped.push(end);
      }
      return clipped;
    };
    const drawPanel = (cx, cy, size, sides, phase, fill, stroke, lineWidth) => {
      const vertices = [];
      for (let point = 0; point < sides; point += 1) {
        const angle = phase + point * TAU / sides - Math.PI / 2;
        vertices.push(project({ x: cx + Math.cos(angle) * size, y: cy + Math.sin(angle) * size }));
      }
      const visible = clipToVisibleHemisphere(vertices);
      if (visible.length < 3) return;
      const depth = visible.reduce((sum, point) => sum + point.z, 0) / visible.length / ball.radius;
      ctx.save();
      ctx.globalAlpha = Math.max(.35, Math.min(1, .55 + depth * .45));
      ctx.beginPath();
      visible.forEach((point, index) => index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
      ctx.closePath();
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); }
      ctx.restore();
    };

    // The honeycomb panels are projected onto the sphere and share its rolling
    // quaternion, so they travel over the ball instead of turning as a flat decal.
    const hexRadius = ball.radius * .27;
    const hexStepX = hexRadius * 1.5;
    const hexStepY = Math.sqrt(3) * hexRadius;
    const hexStroke = Math.max(.8, ball.radius * .035);
    for (let column = -3; column <= 3; column += 1) {
      const offsetY = Math.abs(column % 2) * hexStepY * .5;
      for (let row = -3; row <= 3; row += 1) {
        const x = column * hexStepX;
        const y = row * hexStepY + offsetY;
        if (Math.hypot(x, y) > ball.radius * .69) continue;
        const dark = Math.abs(column * 7 + row * 3) % 4 === 0;
        let fill = null;
        if (dark) {
          fill = ctx.createLinearGradient(x - hexRadius, y - hexRadius, x + hexRadius, y + hexRadius);
          fill.addColorStop(0, '#414448');
          fill.addColorStop(.5, '#1c1f22');
          fill.addColorStop(1, '#08090a');
        }
        drawPanel(x, y, hexRadius * .96, 6, 0, fill, dark ? '#e5e6e4' : '#62676b', hexStroke);
      }
    }

    const edgeShade = ctx.createRadialGradient(-ball.radius * .32, -ball.radius * .4,
      ball.radius * .2, 0, 0, ball.radius * 1.08);
    edgeShade.addColorStop(0, 'rgba(255,255,255,0)');
    edgeShade.addColorStop(.7, 'rgba(35,39,43,.02)');
    edgeShade.addColorStop(1, 'rgba(16,19,22,.38)');
    ctx.fillStyle = edgeShade;
    ctx.beginPath(); ctx.arc(0, 0, ball.radius, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.38)';
    ctx.beginPath(); ctx.ellipse(-ball.radius * .33, -ball.radius * .43,
      ball.radius * .22, ball.radius * .1, -.55, 0, TAU); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = '#252629';
    ctx.lineWidth = Math.max(1.5, ball.radius * .065);
    ctx.beginPath(); ctx.arc(0, 0, ball.radius, 0, TAU); ctx.stroke();
    ctx.restore();
  }

  function drawFlag(x, y, size = 1, carried = false, teamPalette = null) {
    const colors = teamPalette || { base: '#f4bd38', light: '#ffe58a', dark: '#8b501d' };
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size, size * .84);
    const sway = Math.sin(simTime * 4.1) * 2.1;
    const pulse = .5 + .5 * Math.sin(simTime * 3.2);
    const haloRadius = carried ? 24 : 35;
    const halo = ctx.createRadialGradient(7, -19, 2, 7, -19, haloRadius);
    halo.addColorStop(0, `${colors.light}${carried ? '58' : '50'}`);
    halo.addColorStop(.55, `${colors.base}${carried ? '28' : '30'}`);
    halo.addColorStop(1, `${colors.base}00`);
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(7, -19, haloRadius, 0, TAU); ctx.fill();

    if (!carried) {
      // A gentle beacon and expanding rings mark the loose flag only.
      const beam = ctx.createLinearGradient(0, -38, 0, 15);
      beam.addColorStop(0, `${colors.light}00`);
      beam.addColorStop(.55, `${colors.light}1f`);
      beam.addColorStop(1, `${colors.light}05`);
      ctx.fillStyle = beam;
      ctx.beginPath(); ctx.moveTo(-5, -37); ctx.lineTo(5, -37); ctx.lineTo(20, 15); ctx.lineTo(-20, 15); ctx.closePath(); ctx.fill();
      for (let ring = 0; ring < 2; ring += 1) {
        const phase = (simTime * .68 + ring * .5) % 1;
        ctx.globalAlpha = (1 - phase) * .38;
        ctx.strokeStyle = colors.light;
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.ellipse(0, 15, 8 + phase * 18, 3 + phase * 6, 0, 0, TAU); ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = `${colors.light}${Math.round((.55 + pulse * .2) * 255).toString(16).padStart(2, '0')}`;
      ctx.beginPath(); ctx.ellipse(0, 15, 7, 2.5, 0, 0, TAU); ctx.fill();
    }

    ctx.lineCap = 'round';
    ctx.strokeStyle = colors.dark; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(0, 14); ctx.lineTo(0, -33); ctx.stroke();
    ctx.strokeStyle = colors.light; ctx.lineWidth = 2.7;
    ctx.beginPath(); ctx.moveTo(0, 13); ctx.lineTo(0, -33); ctx.stroke();
    const flag = ctx.createLinearGradient(2, -31, 25, -17);
    flag.addColorStop(0, colors.light); flag.addColorStop(.34, colors.base); flag.addColorStop(1, colors.dark);
    ctx.fillStyle = flag;
    ctx.strokeStyle = colors.dark; ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(2, -32);
    ctx.quadraticCurveTo(13, -35 + sway, 25, -29 + sway * .55);
    ctx.lineTo(23, -16 + sway * .25);
    ctx.quadraticCurveTo(14, -20 + sway, 2, -21);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff8cf';
    ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('★', 13, -25 + sway * .35);

    // Small, slow sparks add movement without obscuring the tank or map.
    for (let spark = 0; spark < 3; spark += 1) {
      const angle = simTime * .8 + spark * TAU / 3;
      const radius = (carried ? 15 : 23) + Math.sin(simTime * 2 + spark) * 2;
      ctx.globalAlpha = .38 + .35 * (.5 + .5 * Math.sin(simTime * 3 + spark * 2));
      ctx.fillStyle = spark === 1 ? '#fff5bf' : colors.light;
      ctx.beginPath(); ctx.arc(7 + Math.cos(angle) * radius, -19 + Math.sin(angle) * radius * .66,
        spark === 1 ? 1.5 : 1.1, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  function drawObjectiveGround() {
    const center = soccerMode
      ? { x: maze.left + maze.width / 2, y: soccerCenterY() }
      : objectiveCenter();
    if (soccerMode) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,.65)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(center.x, maze.top + 5);
      ctx.lineTo(center.x, maze.top + maze.height - 5);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(center.x, center.y, maze.cell * 1.05, 0, TAU);
      ctx.stroke();
      for (const defendingTeam of [0, 1]) {
        const goal = soccerGoal(defendingTeam);
        const palette = PALETTES[teamPaletteIndices[defendingTeam] ?? defendingTeam];
        const goalWidth = goal.right - goal.left;
        const goalHeight = goal.bottom - goal.top;
        const shading = ctx.createLinearGradient(defendingTeam === 0 ? goal.left : goal.right, 0,
          defendingTeam === 0 ? goal.right : goal.left, 0);
        shading.addColorStop(0, `${palette.dark}90`);
        shading.addColorStop(.48, `${palette.base}42`);
        shading.addColorStop(1, `${palette.light}20`);
        ctx.fillStyle = shading;
        ctx.fillRect(goal.left, goal.top, goalWidth, goalHeight);

        // Recessed net panels, with a thicker, brightly lit goal mouth facing
        // the field. The painted backstop sits just inside the arena border.
        ctx.strokeStyle = `${palette.light}88`;
        ctx.lineWidth = 1.25;
        const netSpacing = Math.max(10, Math.min(16, maze.cell * .14));
        for (let x = goal.left + netSpacing; x < goal.right - 2; x += netSpacing) {
          ctx.beginPath(); ctx.moveTo(x, goal.top + 2); ctx.lineTo(x, goal.bottom - 2); ctx.stroke();
        }
        for (let y = goal.top + netSpacing; y < goal.bottom - 2; y += netSpacing) {
          ctx.beginPath(); ctx.moveTo(goal.left + 2, y); ctx.lineTo(goal.right - 2, y); ctx.stroke();
        }
        ctx.fillStyle = `${palette.dark}cc`;
        const backstopX = defendingTeam === 0 ? goal.left + 3 : goal.right - 7;
        ctx.fillRect(backstopX, goal.top + 2, 4, goalHeight - 4);

        const mouthX = defendingTeam === 0 ? goal.right - 2 : goal.left + 2;
        ctx.save();
        ctx.shadowColor = palette.light;
        ctx.shadowBlur = 11;
        ctx.strokeStyle = palette.light;
        ctx.lineWidth = Math.max(4, maze.cell * .055);
        ctx.beginPath(); ctx.moveTo(mouthX, goal.top + 2); ctx.lineTo(mouthX, goal.bottom - 2); ctx.stroke();
        ctx.shadowBlur = 0;
        for (const y of [goal.top + 2, goal.bottom - 2]) {
          ctx.fillStyle = '#f4f4f4';
          ctx.beginPath(); ctx.arc(mouthX, y, Math.max(4, maze.cell * .065), 0, TAU); ctx.fill();
          ctx.strokeStyle = palette.base;
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        ctx.restore();
        ctx.strokeStyle = `${palette.light}bb`;
        ctx.lineWidth = 2;
        ctx.strokeRect(goal.left + 2, goal.top + 2, goalWidth - 4, goalHeight - 4);
      }
      ctx.restore();
      return;
    }
    if (payloadMode && payloadCart) {
      const palettes = teamPaletteIndices.map((index) => PALETTES[index] || PALETTES[0]);
      drawPayloadScene(ctx, maze, payloadCart, palettes, simTime);
      const side = maze.cell * .74;
      for (let team = 0; team < 2; team += 1) {
        const palette = palettes[team] || PALETTES[team];
        const x = team === 0 ? maze.left + maze.cell * 1.5 : maze.left + maze.width - maze.cell * 1.5;
        const y = team === 0 ? maze.top + maze.cell * 1.5 : maze.top + maze.height - maze.cell * 1.5;
        ctx.fillStyle = `${palette.base}24`; ctx.strokeStyle = `${palette.light}bb`; ctx.lineWidth = 2.5;
        roundedRect(ctx, x - side / 2, y - side / 2, side, side, 6); ctx.fill(); ctx.stroke();
        ctx.fillStyle = palette.light; ctx.font = `800 ${Math.max(9, maze.cell * .12)}px Consolas,monospace`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('SPAWN', x, y);
      }
      return;
    }
    if (soulMode) {
      const seenTeams = new Set();
      tanks.forEach((tank) => {
        const key = teamMode ? tank.teamIndex : tank.player;
        if (seenTeams.has(key)) return;
        seenTeams.add(key);
        drawSoulBase(tank);
      });
      return;
    }
    if (!objectiveMode) return;
    const seenTeams = new Set();
    for (const tank of tanks) {
      if (seenTeams.has(tank.teamIndex)) continue;
      seenTeams.add(tank.teamIndex);
      const home = teamHome(tank);
      const color = PALETTES[teamPaletteIndices[tank.teamIndex] ?? tank.paletteIndex].base;
      const side = maze.cell * .72;
      ctx.fillStyle = `${color}30`;
      ctx.fillRect(home.x - side / 2, home.y - side / 2, side, side);
      ctx.strokeStyle = color; ctx.lineWidth = 3;
      ctx.strokeRect(home.x - side / 2, home.y - side / 2, side, side);
      ctx.fillStyle = color; ctx.font = '700 10px Consolas,monospace';
      ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillText('BASE', home.x, home.y - side / 2 - 5);
    }
    if (gameOptions.mode === 'hill') {
      const bounds = hillBounds();
      const left = center.x - bounds.halfWidth;
      const top = center.y - bounds.halfHeight;
      const width = bounds.halfWidth * 2;
      const height = bounds.halfHeight * 2;
      ctx.fillStyle = 'rgba(246,196,58,.22)';
      ctx.fillRect(left, top, width, height);
      ctx.strokeStyle = '#f3c747'; ctx.lineWidth = 4;
      ctx.strokeRect(left, top, width, height);
      ctx.fillStyle = '#f5d35d'; ctx.font = `700 ${Math.max(26, maze.cell * .52)}px sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('♛', center.x, center.y - 1);
      return;
    }
    for (const flag of ctfFlags) {
      if (flag.carrier !== null) continue;
      const palette = PALETTES[teamPaletteIndices[flag.teamIndex] ?? flag.teamIndex] || PALETTES[0];
      drawFlag(flag.x, flag.y, Math.max(.95, maze.cell / 70), false, palette);
    }
  }

  function saveSurvivalRecord() {
    if (!survivalMode) return;
    try {
      const key = 'airplane.tanks.survival.highscores.v1';
      const records = JSON.parse(localStorage.getItem(key) || '{}');
      const recordKey = String(humanPlayerCount);
      const previous = records[recordKey] || { wave: 0, kills: 0 };
      if (survivalWave > previous.wave || (survivalWave === previous.wave && survivalKills > previous.kills)) {
        records[recordKey] = { wave: survivalWave, kills: survivalKills };
        localStorage.setItem(key, JSON.stringify(records));
      }
    } catch {}
  }

  function updateScore() {
    scoreNodes.forEach((node, index) => {
      const value = survivalMode ? String(survivalWave) : payloadMode ? '0%' : String(scores[index]);
      if (node.textContent !== value) node.textContent = value;
      const name = node.parentElement?.querySelector('.tanks-player-name')?.textContent || `Player ${index + 1}`;
      const label = survivalMode ? `Wave ${value}` : `${name} score ${value}`;
      if (node.getAttribute('aria-label') !== label) node.setAttribute('aria-label', label);
    });
    updateMatchClock();
    if (survivalMode) saveSurvivalRecord();
  }

  function beginRound({ countdown = 1.5, preserveCaptureMessage = false } = {}) {
    ensureMatchStats();
    teamAttackOrders.clear();
    tanks = createTanks(maze, playerCount, humanPlayerCount, humanColorIndices,
      { survival: survivalMode, teamMode, teamSize, teamCount, teamPaletteIndices, objectiveMode, soccerMode, soulMode, payloadMode,
        spawnProtectionSeconds,
        botPaletteIndex: playerCount > 8 && !teamMode ? bluePaletteIndex : regularBotPaletteIndex,
        largeMatchBlueBots: playerCount > 8 && !teamMode, bluePaletteIndex }).map(applyMovementSettings);
    if (survivalMode && survivalHardMode && !practiceMode) {
      tanks.slice(humanPlayerCount).forEach(giveRandomSurvivalPower);
    }
    resetObjectiveState();
    if (!controls.some((profile) => profile.mouse)) mouseTarget = { x: tanks[0].x, y: tanks[0].y };
    else mouseDown = false;
    bullets = [];
    particles = [];
    explosions = [];
    roundCountdown = countdown;
    intermissionTimer = 0;
    intermissionWinner = null;
    mapChangedInIntermission = false;
    survivalWaveCleared = false;
    eliminationMessage = '';
    eliminationMessageTimer = 0;
    if (soccerMode) soccerBall = makeSoccerBall();
    if (payloadMode && payloadCart) Object.assign(payloadCart, createPayloadState(maze));
    if (!preserveCaptureMessage) captureMessageTimer = 0;
    setRoundMessage('', 'tanks-round-message');
    overlay.classList.add('is-hidden');
    root.classList.remove('has-result');
    if (hud) hud.hidden = false;
    const externalPause = document.getElementById('otherPause');
    const externalRestart = document.getElementById('otherRestart');
    externalPause?.removeAttribute('disabled');
    if (externalPause) externalPause.hidden = false;
    if (externalRestart) externalRestart.hidden = false;
    pauseOverlay.classList.add('is-hidden');
    pauseOverlay.classList.remove('is-recovery');
    pauseKicker.textContent = 'MATCH PAUSED';
    pauseTitle.textContent = 'Paused';
    pauseMessage.textContent = '';
    pauseContinueButton.textContent = 'CONTINUE';
    isGamePaused = false;
    pauseReason = null;
    setModalBackground(null);
    reportPauseState(false);
    lastFrame = 0;
    updateScore();
    if (frameFailed) {
      frameFailed = false;
      isGamePaused = false;
      frameId = requestAnimationFrame(frame);
    }
  }

  function beginNextSurvivalWave() {
    survivalWave += 1;
    botCount = practiceMode ? 0 : survivalBotsForWave(survivalWave, humanPlayerCount, survivalHardMode);
    playerCount = humanPlayerCount + botCount;
    ensureMatchStats();
    paletteIndices = resolvePaletteIndices(playerCount, humanPlayerCount, humanColorIndices);
    updateScore();
    saveSurvivalRecord();
    beginRound();
  }

  function restartMatch() {
    if (practiceMode) clearPracticeTargets();
    if (survivalMode) {
      survivalWave = 1;
      survivalKills = 0;
      botCount = practiceMode ? 0 : survivalBotsForWave(survivalWave, humanPlayerCount, survivalHardMode);
      playerCount = humanPlayerCount + botCount;
      paletteIndices = resolvePaletteIndices(playerCount, humanPlayerCount, humanColorIndices);
      maze = createMaze(sizeName, Math.random() * 0xffffffff, mapPlayerCount, objectiveMode, false, survivalMode, soulMode);
      scores = [0];
    } else {
      maze = createMaze(sizeName, Math.random() * 0xffffffff, playerCount, objectiveMode || soccerMode, soccerMode, survivalMode, soulMode, soulMode && teamMode && teamCount === 4, gameOptions.mode === 'ctf', payloadMode);
      if (payloadMode) payloadCart = createPayloadState(maze);
      scores = Array(teamMode ? teamCount : playerCount).fill(0);
      mapWinsOnLayout = 0;
    }
    if (soccerMode) soccerBall = makeSoccerBall();
    resetMatchStats();
    powerups = [];
    powerSpawnIn = nextPowerSpawnDelay();
    matchOver = false;
    matchTimeRemaining = objectiveDurationSeconds;
    captureMessageTimer = 0;
    updateMatchClock();
    updateScore();
    beginRound();
    canvas.focus({ preventScroll: true });
  }

  function respawnTank(index) {
    const previous = tanks[index];
    const teamSpawns = soccerMode
      ? chooseSoccerSpawnCells(maze, teamSize).filter((spawn) => spawn.teamIndex === previous.teamIndex)
      : [];
    const openSpawns = teamSpawns.filter((spawn) => tanks.every((other, otherIndex) => otherIndex === index
      || other.exploding
      || Math.hypot(other.x - (maze.left + (spawn.col + .5) * maze.cell),
        other.y - (maze.top + (spawn.row + .5) * maze.cell)) > maze.cell * .72));
    const choices = openSpawns.length ? openSpawns : teamSpawns;
    const soccerSpawn = soccerMode ? choices[Math.floor(Math.random() * choices.length)] : null;
    const cell = soccerSpawn || previous.spawnCell;
    const replacement = applyMovementSettings(makeTank(index, cell.col, cell.row, maze, previous.paletteIndex));
    replacement.isBot = previous.isBot;
    replacement.practiceDummy = Boolean(previous.practiceDummy);
    replacement.bot = replacement.isBot && !replacement.practiceDummy ? createBotBrain() : null;
    replacement.teamId = previous.teamId;
    replacement.teamIndex = previous.teamIndex;
    replacement.spawnCell = { col: cell.col, row: cell.row };
    replacement.teamSpawnCell = soccerMode
      ? { col: soccerSpawn.teamSpawnCol, row: soccerSpawn.teamSpawnRow }
      : { ...previous.teamSpawnCell };
    replacement.spawnProtection = spawnProtectionSeconds;
    const center = objectiveCenter();
    const survivalOpponents = survivalMode ? tanks.filter((other, otherIndex) =>
      (index < humanPlayerCount ? otherIndex >= humanPlayerCount : otherIndex < humanPlayerCount)
      && !other.exploding).map((other) => ({ x: other.x, y: other.y })) : [];
    replacement.angle = replacement.practiceDummy ? previous.angle
      : survivalOpponents.length ? survivalFacingAngle(replacement.x, replacement.y, survivalOpponents)
        : Math.atan2(center.y - replacement.y, center.x - replacement.x);
    tanks[index] = replacement;
  }

  function eliminateTank(victimIndex, cause = {}, deferOutcome = false) {
    const victim = tanks[victimIndex];
    if (!victim || victim.exploding) return;
    victim.exploding = true;
    victim.vx = 0;
    victim.vy = 0;
    victim.power = null;
    victim.shieldCharges = 0;
    victim.powerQueue = [];
    ensureMatchStats();
    matchStats[victimIndex].deaths += 1;
    const killerIndex = Number.isInteger(cause.owner) ? cause.owner : -1;
    const killer = killerIndex >= 0 ? tanks[killerIndex] : null;
    const validKiller = killer && killer !== victim && (!teamMode || killer.teamId !== victim.teamId);
    if (validKiller) matchStats[killerIndex].kills += 1;
    if (soulMode) {
      if (validKiller) {
        const loot = Math.max(0, Math.floor(victim.carriedSouls || 0)) + 1;
        killer.carriedSouls = Math.max(0, Math.floor(killer.carriedSouls || 0)) + loot;
        victim.carriedSouls = 0;
        const palette = PALETTES[killer.paletteIndex] || PALETTES[0];
        addSoulBurst(victim.x, victim.y, palette.light, loot);
        captureMessage = `+${loot} SOUL${loot === 1 ? '' : 'S'} STOLEN`;
        roundMessage.style.setProperty('--capture-team-color', palette.light);
        captureMessageTimer = 1.05;
        eliminationMessageTimer = 0;
      } else {
        victim.carriedSouls = 0;
      }
    }
    if ((killer && !killer.isBot) || !victim.isBot) playSound('hit');
    const palette = PALETTES[victim.paletteIndex];
    const weapon = cause.weapon || 'normal';
    if (weapon === 'laser') addZapExplosion(victim, palette);
    else if (weapon === 'shotgun') addExplosion(victim.x, victim.y, palette.light, { scale: 2.15, color: palette.base });
    else if (weapon === 'railgun') addRailgunExplosion(victim, palette);
    else addExplosion(victim.x, victim.y, palette.light, { color: palette.base });
    if (respawnMode) {
      if (gameOptions.mode === 'ctf') {
        ctfFlags.forEach((flag) => { if (flag.carrier === victimIndex) returnCtfFlagToHome(flag.teamIndex); });
      }
      if (objectiveMode && !payloadMode && killer && killer !== victim && killer.teamId !== victim.teamId) addTeamPoints(killer.teamIndex, 5, killerIndex);
      victim.respawnTimer = respawnDelaySeconds;
      eliminationMessage = `${resultDisplayName(tanks[victimIndex], victimIndex, humanPlayerCount)} DOWN`;
      eliminationMessageTimer = .7;
      return;
    }
    if (deferOutcome) return;
    resolveEliminationOutcome(victimIndex);
  }

  function resolveEliminationOutcome(victimIndex) {
    const alive = tanks.map((tank, index) => tank.exploding ? -1 : index).filter((index) => index >= 0);
    if (survivalMode) {
      const humansAlive = tanks.slice(0, humanPlayerCount).some((tank) => !tank.exploding);
      const botsAlive = tanks.slice(humanPlayerCount).some((tank) => !tank.exploding);
      if (victimIndex >= humanPlayerCount) {
        scores[0] += 1;
        survivalKills += 1;
        updateScore();
        saveSurvivalRecord();
      }
      if (!humansAlive) {
        bullets = [];
        keys.clear();
        mouseDown = false;
        matchOver = true;
        saveSurvivalRecord();
        let bestWave = survivalWave;
        try {
          const records = JSON.parse(localStorage.getItem('airplane.tanks.survival.highscores.v1') || '{}');
          bestWave = Math.max(bestWave, Number(records[String(humanPlayerCount)]?.wave) || 0);
        } catch {}
        showResult('SURVIVAL RUN OVER', `WAVE ${survivalWave} · ${survivalKills} BOTS DEFEATED · PERSONAL BEST WAVE ${bestWave}`);
        return;
      }
      if (!botsAlive) {
        bullets = [];
        keys.clear();
        mouseDown = false;
        survivalWaveCleared = true;
        intermissionTimer = .9;
        updateScore();
        return;
      }
      eliminationMessage = victimIndex >= humanPlayerCount
        ? `${resultDisplayName(tanks[victimIndex], victimIndex, humanPlayerCount)} ELIMINATED`
        : `${resultDisplayName(tanks[victimIndex], victimIndex, humanPlayerCount)} DOWN · RETURNS NEXT WAVE`;
      eliminationMessageTimer = .8;
      return;
    }
    if (teamMode) {
      const survivingTeams = [...new Set(alive.map((index) => tanks[index].teamId))];
      if (survivingTeams.length > 1) {
        eliminationMessage = `${resultDisplayName(tanks[victimIndex], victimIndex, humanPlayerCount)} ELIMINATED`;
        eliminationMessageTimer = .8;
        return;
      }
      bullets = [];
      keys.clear();
      mouseDown = false;
      if (survivingTeams.length === 0) {
        intermissionWinner = null;
        intermissionTimer = .85;
        updateScore();
        return;
      }
      const winner = Number(survivingTeams[0].slice('team-'.length));
      scores[winner] += 1;
      tanks.forEach((tank, index) => {
        if (tank.teamIndex === winner) matchStats[index].roundsWon += 1;
      });
      if (scores[winner] >= targetWins) {
        updateScore();
        finishBattleMatch(winner);
        return;
      }
      mapWinsOnLayout += 1;
      if (mapWinsOnLayout >= 8) {
        maze = createMaze(sizeName, Math.random() * 0xffffffff, playerCount);
        mapWinsOnLayout = 0;
        mapChangedInIntermission = true;
      }
      updateScore();
      intermissionWinner = winner;
      intermissionTimer = .85;
      return;
    }
    if (alive.length > 1) {
      eliminationMessage = `${resultDisplayName(tanks[victimIndex], victimIndex, humanPlayerCount)} ELIMINATED`;
      eliminationMessageTimer = .8;
      return;
    }
    bullets = [];
    keys.clear();
    mouseDown = false;
    if (alive.length === 0) {
      intermissionWinner = null;
      intermissionTimer = .85;
      updateScore();
      return;
    }
    const winner = alive[0];
    scores[winner] += 1;
    matchStats[winner].roundsWon += 1;
    if (scores[winner] >= targetWins) {
      updateScore();
      finishBattleMatch(winner);
      return;
    }
    mapWinsOnLayout += 1;
    if (mapWinsOnLayout >= 8) {
      maze = createMaze(sizeName, Math.random() * 0xffffffff, playerCount);
      mapWinsOnLayout = 0;
      mapChangedInIntermission = true;
    }
    matchOver = false;
    updateScore();
    intermissionWinner = winner;
    intermissionTimer = .85;
  }

  function updatePracticeTargetCount() {
    const node = $('.tanks-practice-target-count');
    if (node) {
      const count = tanks.filter((tank) => tank.practiceDummy).length;
      node.textContent = `${count} target${count === 1 ? '' : 's'}`;
    }
    const addButton = $('.tanks-practice-add-target');
    if (addButton) addButton.disabled = tanks.filter((tank) => tank.practiceDummy).length >= MAX_PRACTICE_TARGETS;
  }

  function showPracticeStatus(message) {
    const node = $('.tanks-practice-status');
    if (node) node.textContent = message;
  }

  function setPracticePanelOpen(open) {
    if (!practicePanel || !practiceToggle) return;
    practicePanel.classList.toggle('is-hidden', !open);
    practiceToggle.setAttribute('aria-expanded', String(open));
    if (open) {
      const firstControl = practicePanel.querySelector('select:not(:disabled), input:not(:disabled)')
        || practicePanel.querySelector('button:not(:disabled)');
      firstControl?.focus();
    } else {
      practiceToggle.focus({ preventScroll: true });
    }
  }

  function onPracticeToggle() {
    setPracticePanelOpen(practicePanel?.classList.contains('is-hidden') || false);
  }

  function onPracticeClose() { setPracticePanelOpen(false); }
  function onPracticePowerClick(event) {
    const button = event.target.closest('[data-practice-power]');
    if (button) givePracticePower(button.dataset.practicePower);
  }
  function onPracticeTargetClick() { spawnPracticeTarget(); }
  function onPracticeClearClick() { clearPracticeTargets(); }
  function onPracticePlayerChange() {
    practiceSelectedPlayer = Math.max(0, Math.min(humanPlayerCount - 1, Number(practicePlayerSelect?.value) || 0));
  }
  function onPracticeDodgeRateChange() {
    practiceDodgeRate = Math.max(1, Math.min(12, Math.round(Number(practiceDodgeSlider?.value) || 2)));
    const value = $('.tanks-practice-dodge-value');
    if (value) value.textContent = String(practiceDodgeRate);
    practiceDodgeSpawnTimer = Math.min(practiceDodgeSpawnTimer, 1 / practiceDodgeRate);
  }

  function practiceSpawnCell() {
    const candidates = [];
    for (let row = 1; row < maze.rows - 1; row += 1) {
      for (let col = 1; col < maze.cols - 1; col += 1) {
        const x = maze.left + (col + .5) * maze.cell;
        const y = maze.top + (row + .5) * maze.cell;
        if (collidesWithWall(x, y, maze.cell * .09, maze)) continue;
        const separation = Math.min(...tanks.filter((tank) => !tank.exploding)
          .map((tank) => Math.hypot(tank.x - x, tank.y - y)), Infinity);
        candidates.push({ col, row, x, y, separation, tie: Math.random() });
      }
    }
    candidates.sort((a, b) => b.separation - a.separation || a.tie - b.tie);
    return candidates.find((cell) => cell.separation > maze.cell * 1.15)
      || candidates.find((cell) => cell.separation > maze.cell * .8)
      || candidates[0] || null;
  }

  function spawnPracticeTarget() {
    if (!practiceMode) return false;
    const targets = tanks.filter((tank) => tank.practiceDummy).length;
    if (targets >= MAX_PRACTICE_TARGETS) {
      showPracticeStatus(`Practice is limited to ${MAX_PRACTICE_TARGETS} targets.`);
      return false;
    }
    const cell = practiceSpawnCell();
    if (!cell) {
      showPracticeStatus('No clear space left for another target.');
      return false;
    }
    const index = tanks.length;
    const targetOrdinal = targets;
    const teamIndex = teamMode ? (teamCount > 1 ? 1 : 0) : survivalMode ? 1 : index;
    const paletteIndex = teamMode
      ? teamPaletteIndices[teamIndex] ?? regularBotPaletteIndex
      : survivalMode ? bluePaletteIndex : (regularBotPaletteIndex + targetOrdinal) % PALETTES.length;
    const target = applyMovementSettings(makeTank(index, cell.col, cell.row, maze, paletteIndex));
    target.isBot = true;
    target.practiceDummy = true;
    target.bot = null;
    target.teamIndex = teamIndex;
    target.teamId = survivalMode ? 'bot-team' : teamMode ? `team-${teamIndex}` : `practice-target-${index}`;
    target.spawnCell = { col: cell.col, row: cell.row };
    target.teamSpawnCell = { col: cell.col, row: cell.row };
    target.spawnProtection = 0;
    const human = tanks.find((tank, humanIndex) => humanIndex < humanPlayerCount && !tank.exploding);
    if (human) target.angle = Math.atan2(human.y - target.y, human.x - target.x);
    tanks.push(target);
    playerCount += 1;
    paletteIndices.push(paletteIndex);
    matchStats.push({ points: 0, kills: 0, deaths: 0, aliveSeconds: 0, roundsWon: 0, flagsCaptured: 0, hillSeconds: 0, goals: 0, soulsBanked: 0, payloadSeconds: 0 });
    if (gameOptions.mode === 'ctf' && teamIndex > 0) {
      const flag = ctfFlags.find((candidate) => candidate.teamIndex === teamIndex);
      if (flag) {
        flag.x = cell.x; flag.y = cell.y;
        flag.homeX = cell.x; flag.homeY = cell.y;
      }
    }
    updatePracticeTargetCount();
    showPracticeStatus('Stationary target added.');
    return true;
  }

  function clearPracticeTargets() {
    if (!practiceMode) return;
    tanks = tanks.filter((tank) => !tank.practiceDummy);
    playerCount = tanks.length;
    paletteIndices = paletteIndices.slice(0, playerCount);
    matchStats = matchStats.slice(0, playerCount);
    bullets = bullets.filter((bullet) => bullet.owner < humanPlayerCount && bullet.originalOwner < humanPlayerCount);
    resetObjectiveState();
    updatePracticeTargetCount();
    showPracticeStatus('Practice targets cleared.');
  }

  function givePracticePower(type) {
    if (!practiceMode || !Object.hasOwn(POWERS, type)) return;
    const playerIndex = Math.max(0, Math.min(humanPlayerCount - 1, practiceSelectedPlayer));
    const tank = tanks[playerIndex];
    if (!tank || tank.exploding) {
      showPracticeStatus(`Player ${playerIndex + 1} must be active to receive a power-up.`);
      return;
    }
    if (type === 'speed') {
      tank.speedBoost = true;
      tank.speedScale = configuredSpeedBoost;
      tank.speedUntil = simTime + 8;
    } else if (!queuePower(tank, type)) {
      showPracticeStatus('That player’s power-up queue is full.');
      return;
    }
    tank.powerClock = simTime;
    showPracticeStatus(`${POWERS[type].label} added to P${playerIndex + 1}.`);
  }

  function spawnPracticeDodgeBullet() {
    const targets = tanks.slice(0, humanPlayerCount).filter((tank) => !tank.exploding);
    if (!targets.length) return;
    const target = targets[Math.floor(Math.random() * targets.length)];
    let spawn = null;
    for (let attempt = 0; attempt < 22; attempt += 1) {
      const around = Math.random() * TAU;
      const distance = randomBetween(Math.max(94, maze.cell * .86), Math.max(132, maze.cell * 1.55));
      const x = Math.max(maze.left + maze.cell * .38,
        Math.min(maze.left + maze.width - maze.cell * .38, target.x + Math.cos(around) * distance));
      const y = Math.max(maze.top + maze.cell * .38,
        Math.min(maze.top + maze.height - maze.cell * .38, target.y + Math.sin(around) * distance));
      if (Math.hypot(x - target.x, y - target.y) < maze.cell * .68 || collidesWithWall(x, y, BULLET_RADIUS + 1, maze)) continue;
      spawn = { x, y };
      break;
    }
    if (!spawn) return;
    const aimX = target.x + randomBetween(-target.radius * 2.6, target.radius * 2.6);
    const aimY = target.y + randomBetween(-target.radius * 2.6, target.radius * 2.6);
    const angle = Math.atan2(aimY - spawn.y, aimX - spawn.x);
    const emitter = { ...spawn, radius: 0, movementScale: 1, speedScale: 1 };
    const bullet = makeBullet(emitter, -1, angle, simTime, {
      speed: BULLET_SPEED * .92, lifetime: 5.5, fadeDuration: .48
    });
    bullet.owner = -1;
    bullet.originalOwner = -1;
    bullets.push(bullet);
  }

  function spawnPowerup() {
    const candidates = [];
    const fallback = [];
    const occupiedCells = new Set(powerups.map((powerup) => `${powerup.col},${powerup.row}`));
    for (let row = 1; row < maze.rows - 1; row += 1) {
      for (let col = 1; col < maze.cols - 1; col += 1) {
        if (occupiedCells.has(`${col},${row}`)) continue;
        const tile = maze.grid[row][col];
        const exits = Number(!tile.top) + Number(!tile.right) + Number(!tile.bottom) + Number(!tile.left);
        if (exits < 2) continue;
        const x = maze.left + (col + .5) * maze.cell;
        const y = maze.top + (row + .5) * maze.cell;
        const nearTank = tanks.some((tank) => !tank.exploding && Math.hypot(tank.x - x, tank.y - y) < maze.cell * 1.4);
        const cell = { col, row, x, y };
        fallback.push(cell);
        if (!nearTank) candidates.push(cell);
      }
    }
    if (!candidates.length) {
      candidates.push(...fallback);
    }
    if (!candidates.length) return;
    const cell = candidates[Math.floor(Math.random() * candidates.length)];
    const types = Object.keys(POWERS);
    powerups.push({
      ...cell,
      type: types[Math.floor(Math.random() * types.length)],
      pulse: Math.random() * TAU
    });
  }

  function collectPowerups() {
    powerups = powerups.filter((powerup) => {
      const tankIndex = tanks.findIndex((tank) => !tank.exploding
        && (powerup.type === 'speed' ? !tank.speedBoost
          : powerup.type === 'shield' || (!tank.power || tank.powerQueue.length < MAX_POWER_QUEUE))
        && Math.hypot(tank.x - powerup.x, tank.y - powerup.y) < tank.radius + 14);
      if (tankIndex < 0) return true;
      const tank = tanks[tankIndex];
      if (powerup.type === 'speed') {
        tank.speedBoost = true;
        tank.speedScale = configuredSpeedBoost;
        tank.speedUntil = simTime + 8;
      } else queuePower(tank, powerup.type);
      if (!tank.isBot) playSound('power');
      tank.powerClock = simTime;
      tank.cooldown = Math.min(tank.cooldown, .12);
      return false;
    });
  }

  function addExplosion(x, y, accent = '#e08d42', options = {}) {
    explosions.push({ x, y, age: 0, life: options.life || .62, scale: options.scale || 1,
      color: options.color || accent, kind: options.kind || 'standard' });
    const particleScale = options.particleScale ?? 1;
    for (let i = 0; i < 28; i += 1) {
      const angle = Math.random() * TAU;
      const speed = randomBetween(85, 290) * particleScale;
      particles.push({
        x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        life: randomBetween(.34, .72), maxLife: .72,
        size: randomBetween(1.8, 4.8) * particleScale,
        color: i % 2 ? accent : '#f0a64c'
      });
    }
    for (let i = 0; i < 12; i += 1) {
      const angle = Math.random() * TAU;
      const speed = randomBetween(12, 46) * particleScale;
      particles.push({
        x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 16,
        life: randomBetween(.62, 1.1), maxLife: 1.1,
        size: randomBetween(4, 8) * particleScale, alpha: .44, color: '#68696b'
      });
    }
    for (let i = 0; i < 10; i += 1) {
      const angle = Math.random() * TAU;
      const speed = randomBetween(95, 235) * particleScale;
      particles.push({
        x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        life: randomBetween(.45, .8), maxLife: .8,
        size: randomBetween(3, 6) * particleScale, rotation: Math.random() * TAU,
        spin: randomBetween(-12, 12), shape: 'fragment',
        color: i % 2 ? accent : '#44464a'
      });
    }
  }

  function addZapExplosion(tank, palette) {
    addExplosion(tank.x, tank.y, palette.light, { scale: 1.2, color: palette.base, kind: 'zap', life: .42 });
    for (let index = 0; index < 18; index += 1) {
      const angle = index / 18 * TAU + randomBetween(-.15, .15);
      const speed = randomBetween(90, 250);
      particles.push({ x: tank.x, y: tank.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        life: randomBetween(.18, .42), maxLife: .42, size: randomBetween(2, 5),
        shape: 'fragment', rotation: angle, spin: randomBetween(-18, 18), color: index % 2 ? palette.light : '#d9fcff' });
    }
  }

  function addRailgunExplosion(tank, palette) {
    addExplosion(tank.x, tank.y, palette.dark, { scale: .9, color: palette.light, kind: 'railgun' });
    for (let index = 0; index < 34; index += 1) {
      const angle = Math.random() * TAU;
      const speed = randomBetween(125, 340);
      particles.push({ x: tank.x, y: tank.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        life: randomBetween(.5, 1.15), maxLife: 1.15, size: randomBetween(3.5, 8),
        shape: 'fragment', rotation: Math.random() * TAU, spin: randomBetween(-16, 16),
        color: [palette.base, palette.light, palette.dark, '#45474a'][index % 4] });
    }
  }

  function addShieldBreak(tank) {
    explosions.push({ x: tank.x, y: tank.y, age: 0, life: .48, scale: 1.35, color: '#56aaff', kind: 'shield' });
    for (let index = 0; index < 16; index += 1) {
      const angle = index / 16 * TAU + randomBetween(-.12, .12);
      const speed = randomBetween(80, 230);
      particles.push({ x: tank.x, y: tank.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        life: randomBetween(.25, .5), maxLife: .5, size: randomBetween(2, 5),
        shape: 'fragment', rotation: angle, spin: randomBetween(-12, 12),
        color: index % 2 ? '#3b91ec' : '#b9e3ff' });
    }
  }

  function spawnTankTrail(tank, dt, movedDistance) {
    tank.trailTimer -= dt;
    if (movedDistance < .6 || Math.hypot(tank.vx, tank.vy) < 32 || tank.trailTimer > 0) return;
    const boosted = tank.speedBoost;
    tank.trailTimer = boosted ? .045 : .11;
    const angle = tank.angle + Math.PI + randomBetween(boosted ? -.2 : -.38, boosted ? .2 : .38);
    const speed = boosted ? randomBetween(30, 58) : randomBetween(8, 24);
    const palette = PALETTES[tank.paletteIndex] || PALETTES[0];
    const rearX = tank.x - Math.cos(tank.angle) * tank.radius * .78;
    const rearY = tank.y - Math.sin(tank.angle) * tank.radius * .78;
    if (boosted) {
      const color = ['#58df78', '#9cf7a8', '#d7ffb1'][Math.floor(Math.random() * 3)];
      particles.push({ x: rearX, y: rearY, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        life: randomBetween(.22, .36), maxLife: .36, size: randomBetween(2, 3.4), alpha: .72, glow: true, color });
      return;
    }
    const sideX = -Math.sin(tank.angle) * tank.radius * .45;
    const sideY = Math.cos(tank.angle) * tank.radius * .45;
    for (const side of [-1, 1]) {
      particles.push({
        x: rearX + sideX * side + randomBetween(-1.5, 1.5),
        y: rearY + sideY * side + randomBetween(-1.5, 1.5),
        vx: Math.cos(angle) * speed + randomBetween(-8, 8),
        vy: Math.sin(angle) * speed + randomBetween(-8, 8),
        life: randomBetween(.24, .4), maxLife: .4,
        size: randomBetween(2.2, 3.8), alpha: randomBetween(.32, .5),
        color: Math.random() < .28 ? palette.light : '#a4a6a9'
      });
    }
  }

  function routeDistance(fromX, fromY, toX, toY) {
    const start = mazeCellAt(maze, fromX, fromY);
    const goal = mazeCellAt(maze, toX, toY);
    const field = getMazeRouteField(maze, start);
    const distance = field.distances[goal.row * maze.cols + goal.col];
    if (distance < 0) return Infinity;
    const startX = maze.left + (start.col + .5) * maze.cell;
    const startY = maze.top + (start.row + .5) * maze.cell;
    const goalX = maze.left + (goal.col + .5) * maze.cell;
    const goalY = maze.top + (goal.row + .5) * maze.cell;
    return distance * maze.cell + Math.hypot(fromX - startX, fromY - startY)
      + Math.hypot(toX - goalX, toY - goalY);
  }

  function routeWaypoint(fromX, fromY, toX, toY) {
    const start = mazeCellAt(maze, fromX, fromY);
    const goal = mazeCellAt(maze, toX, toY);
    const startKey = start.row * maze.cols + start.col;
    const goalKey = goal.row * maze.cols + goal.col;
    if (startKey === goalKey) return { x: toX, y: toY };
    let cache = mazeWaypointCache.get(maze);
    if (!cache) {
      cache = new Map();
      mazeWaypointCache.set(maze, cache);
    }
    const cacheKey = `${startKey}:${goalKey}`;
    if (cache.has(cacheKey)) {
      const waypoint = cache.get(cacheKey);
      cache.delete(cacheKey);
      cache.set(cacheKey, waypoint);
      return waypoint;
    }
    const field = getMazeRouteField(maze, start);
    let current = goalKey;
    if (field.parents[current] < 0) return { x: toX, y: toY };
    while (field.parents[current] !== startKey && field.parents[current] !== current) current = field.parents[current];
    let waypoint = { x: toX, y: toY };
    if (field.parents[current] === startKey) {
      waypoint = { x: maze.left + ((current % maze.cols) + .5) * maze.cell,
        y: maze.top + (Math.floor(current / maze.cols) + .5) * maze.cell };
    }
    cache.set(cacheKey, waypoint);
    if (cache.size > ROUTE_WAYPOINT_CACHE_LIMIT) cache.delete(cache.keys().next().value);
    return waypoint;
  }

  // Check only the next 1.1 seconds of straight-line projectile travel. This is a
  // bounded scan; it deliberately avoids path searches and multi-bounce prediction.
  function findBotBulletThreat(tank, index) {
    let closest = null;
    const maxLookAhead = 1.1;
    for (let bulletIndex = Math.max(0, bullets.length - 96); bulletIndex < bullets.length; bulletIndex += 1) {
      const bullet = bullets[bulletIndex];
      if (bullet.dead || bullet.owner === index || bullet.rangeExpired
        || (tanks[bullet.owner]?.teamId && tanks[bullet.owner].teamId === tank.teamId)) continue;
      const relativeX = tank.x - bullet.x;
      const relativeY = tank.y - bullet.y;
      const relativeVx = tank.vx - bullet.vx;
      const relativeVy = tank.vy - bullet.vy;
      const relativeSpeedSq = relativeVx * relativeVx + relativeVy * relativeVy;
      if (relativeSpeedSq < 1) continue;
      const time = -(relativeX * relativeVx + relativeY * relativeVy) / relativeSpeedSq;
      if (time < .06 || time > maxLookAhead || (closest && time >= closest.time)) continue;

      const separation = Math.hypot(relativeX + relativeVx * time, relativeY + relativeVy * time);
      const radius = tank.radius + (bullet.radius || BULLET_RADIUS) + 15;
      if (separation > radius) continue;
      const travel = Math.hypot(bullet.vx, bullet.vy) * time;
      if (bullet.rangeRemaining !== null && bullet.rangeRemaining < travel + 2) continue;

      // Only react to the projectile's current segment. If it reaches a wall
      // first, its new direction will be checked on the next short interval.
      const wall = findWallHit(bullet, bullet.vx * time, bullet.vy * time, maze);
      if (wall && wall.time < .985) continue;
      closest = { bullet, time, separation, radius };
    }
    return closest;
  }

  function chooseBotDodgePoint(tank, threat, goal, riskMap) {
    const current = mazeCellAt(maze, tank.x, tank.y);
    const cell = maze.grid[current.row][current.col];
    const directions = [
      { dc: 0, dr: -1, wall: 'top' },
      { dc: 1, dr: 0, wall: 'right' },
      { dc: 0, dr: 1, wall: 'bottom' },
      { dc: -1, dr: 0, wall: 'left' }
    ];
    const bullet = threat.bullet;
    const pathX = bullet.vx * threat.time;
    const pathY = bullet.vy * threat.time;
    const pathLengthSq = pathX * pathX + pathY * pathY;
    let best = null;

    for (const direction of directions) {
      const col = current.col + direction.dc;
      const row = current.row + direction.dr;
      if (cell[direction.wall] || col < 0 || col >= maze.cols || row < 0 || row >= maze.rows) continue;
      const point = { x: maze.left + (col + .5) * maze.cell, y: maze.top + (row + .5) * maze.cell };
      const projection = pathLengthSq > 0
        ? Math.max(0, Math.min(1, ((point.x - bullet.x) * pathX + (point.y - bullet.y) * pathY) / pathLengthSq))
        : 0;
      const clearance = Math.hypot(point.x - bullet.x - pathX * projection, point.y - bullet.y - pathY * projection);
      const goalGain = goal
        ? Math.hypot(tank.x - goal.x, tank.y - goal.y) - Math.hypot(point.x - goal.x, point.y - goal.y)
        : 0;
      const bulletPressure = riskMap[row * maze.cols + col];
      const score = clearance + goalGain * .14 - bulletPressure * maze.cell * 1.6
        + Math.random() * maze.cell * .025;
      if (!best || score > best.score) best = { ...point, score };
    }
    return best ? { x: best.x, y: best.y } : null;
  }

  function botLineOfSight(tank, target) {
    const dx = target.x - tank.x;
    const dy = target.y - tank.y;
    const wall = findWallHit({ x: tank.x, y: tank.y, radius: BULLET_RADIUS }, dx, dy, maze);
    return !wall || wall.time >= .99;
  }

  function buildBotBulletRiskMap(index) {
    const brain = tanks[index]?.bot;
    if (brain?.riskMap && brain.riskMapExpires > simTime) return brain.riskMap;
    const risk = new Uint8Array(maze.cols * maze.rows);
    const firstBullet = Math.max(0, bullets.length - 96);
    for (let bulletIndex = firstBullet; bulletIndex < bullets.length; bulletIndex += 1) {
      const bullet = bullets[bulletIndex];
      if (bullet.dead || bullet.owner === index || bullet.rangeExpired
        || (tanks[bullet.owner]?.teamId && tanks[bullet.owner].teamId === tanks[index].teamId)) continue;
      // Count live projectiles where they are now; trajectory evasion is handled
      // separately by the short, local dodge check.
      const cell = mazeCellAt(maze, bullet.x, bullet.y);
      const key = cell.row * maze.cols + cell.col;
      risk[key] = Math.min(9, risk[key] + (bullet.type === 'rocket' ? 2 : 1));
    }
    if (brain) {
      brain.riskMap = risk;
      brain.riskMapExpires = simTime + .12;
    }
    return risk;
  }

  function botPathRisk(path, riskMap) {
    let risk = 0;
    for (let index = 1; index < path.length; index += 1) {
      const cell = path[index];
      risk += riskMap[cell.row * maze.cols + cell.col];
    }
    return risk;
  }

  function chooseBotSafeSpot(tank, enemies, riskMap) {
    const current = mazeCellAt(maze, tank.x, tank.y);
    const enemyCells = enemies.map((enemy) => mazeCellAt(maze, enemy.tank.x, enemy.tank.y));
    let best = null;
    for (let row = 0; row < maze.rows; row += 1) {
      for (let col = 0; col < maze.cols; col += 1) {
        const tile = maze.grid[row][col];
        const exits = Number(!tile.top) + Number(!tile.right) + Number(!tile.bottom) + Number(!tile.left);
        if (exits < 2) continue;
        let enemyDistance = Infinity;
        for (const enemy of enemyCells) {
          enemyDistance = Math.min(enemyDistance, Math.abs(col - enemy.col) + Math.abs(row - enemy.row));
        }
        if (!Number.isFinite(enemyDistance)) enemyDistance = 0;
        const travelDistance = Math.abs(col - current.col) + Math.abs(row - current.row);
        const bulletPressure = riskMap[row * maze.cols + col];
        const score = enemyDistance + exits * .48 - travelDistance * .24 - bulletPressure * 1.4
          + Math.random() * .12;
        if (!best || score > best.score) best = { col, row, score };
      }
    }
    return best ? {
      x: maze.left + (best.col + .5) * maze.cell,
      y: maze.top + (best.row + .5) * maze.cell
    } : null;
  }

  function refreshBotTarget(tank, index) {
    const brain = tank.bot;
    const bulletRisk = buildBotBulletRiskMap(index);
    const enemies = tanks.map((other, otherIndex) => ({
      tank: other,
      index: otherIndex,
      distance: routeDistance(tank.x, tank.y, other.x, other.y) * randomBetween(.94, 1.08)
    })).filter((candidate) => candidate.index !== index && !candidate.tank.exploding
      && !(tank.teamId && candidate.tank.teamId === tank.teamId)).sort((a, b) => a.distance - b.distance);
    let nearestEnemy = enemies[0];
    if (teamMode && tank.teamId) {
      const squad = tanks.filter((other) => other.isBot && !other.exploding && other.teamId === tank.teamId);
      if (squad.length >= 2) {
        const squadCenter = squad.reduce((center, member) => ({ x: center.x + member.x / squad.length,
          y: center.y + member.y / squad.length }), { x: 0, y: 0 });
        const closestToSquad = enemies.slice().sort((a, b) => (
          Math.hypot(a.tank.x - squadCenter.x, a.tank.y - squadCenter.y)
          - Math.hypot(b.tank.x - squadCenter.x, b.tank.y - squadCenter.y)
        ))[0];
        let order = teamAttackOrders.get(tank.teamId);
        let orderedEnemy = order ? enemies.find((candidate) => candidate.index === order.targetIndex) : null;
        const nearestDistance = closestToSquad
          ? Math.hypot(closestToSquad.tank.x - squadCenter.x, closestToSquad.tank.y - squadCenter.y)
          : Infinity;
        const orderedDistance = orderedEnemy
          ? Math.hypot(orderedEnemy.tank.x - squadCenter.x, orderedEnemy.tank.y - squadCenter.y)
          : Infinity;
        if (!orderedEnemy || orderedDistance > Math.max(maze.cell * 2.1, nearestDistance * 1.6)) {
          order = closestToSquad ? { targetIndex: closestToSquad.index } : null;
          if (order) teamAttackOrders.set(tank.teamId, order);
          else teamAttackOrders.delete(tank.teamId);
          orderedEnemy = order ? enemies.find((candidate) => candidate.index === order.targetIndex) : null;
        }
        if (orderedEnemy) nearestEnemy = orderedEnemy;
      }
    }
    let target = nearestEnemy ? {
      kind: 'enemy', index: nearestEnemy.index,
      x: nearestEnemy.tank.x, y: nearestEnemy.tank.y,
      distance: nearestEnemy.distance
    } : null;

    const reservedPowerupCells = new Set(tanks.flatMap((other, otherIndex) => {
      if (otherIndex === index || !other.isBot || other.exploding || !other.bot?.targetPowerup) return [];
      const targetCell = other.bot.targetPowerup;
      const stillAvailable = powerups.some((powerup) => powerup.col === targetCell.col && powerup.row === targetCell.row);
      return stillAvailable ? [`${targetCell.col},${targetCell.row}`] : [];
    }));
    const currentPower = brain.targetPowerup
      ? powerups.find((powerup) => powerup.col === brain.targetPowerup.col && powerup.row === brain.targetPowerup.row)
      : null;
    const powerOptions = powerups.map((powerup) => {
      if (reservedPowerupCells.has(`${powerup.col},${powerup.row}`)) return null;
      if (powerup.type === 'speed' && tank.speedBoost) return null;
      const start = mazeCellAt(maze, tank.x, tank.y);
      const end = mazeCellAt(maze, powerup.x, powerup.y);
      const path = findMazeCellPath(maze, start, end);
      if (!path) return null;
      const startX = maze.left + (start.col + .5) * maze.cell;
      const startY = maze.top + (start.row + .5) * maze.cell;
      const endX = maze.left + (end.col + .5) * maze.cell;
      const endY = maze.top + (end.row + .5) * maze.cell;
      const distance = (path.length - 1) * maze.cell + Math.hypot(tank.x - startX, tank.y - startY)
        + Math.hypot(powerup.x - endX, powerup.y - endY);
      const risk = botPathRisk(path, bulletRisk);
      const preference = botPowerupPriority(powerup.type, tank);
      return { powerup, path, distance, risk, preference,
        cost: distance + risk * maze.cell * 2.6 - preference * maze.cell * .68 };
    }).filter(Boolean);
    const selectedPower = powerOptions.find((option) => option.powerup === currentPower && option.risk < 2)
      || powerOptions.filter((option) => option.risk < 2).sort((a, b) => a.cost - b.cost)[0]
      || powerOptions.sort((a, b) => a.cost - b.cost)[0];
    const powerRouteAvailable = Boolean(selectedPower && (selectedPower.powerup.type === 'speed'
      ? !tank.speedBoost
      : selectedPower.powerup.type === 'shield' || !tank.power || tank.powerQueue.length < MAX_POWER_QUEUE));
    const powerRouteUnsafe = Boolean(powerRouteAvailable && selectedPower.risk >= 2);

    if (brain.planMode === 'powerup' && (!powerRouteAvailable || powerRouteUnsafe)) brain.planUntil = 0;
    if (brain.planUntil <= simTime) {
      if (powerRouteUnsafe) {
        brain.planMode = 'safe';
      } else if (powerRouteAvailable) {
        const choice = Math.random();
        brain.planMode = choice < .72 ? 'powerup' : choice < .9 ? 'enemy' : 'safe';
      } else {
        brain.planMode = Math.random() < .76 ? 'enemy' : 'safe';
      }
      brain.planUntil = simTime + randomBetween(2.7, 4.4);
      brain.safeSpot = brain.planMode === 'safe' ? chooseBotSafeSpot(tank, enemies, bulletRisk) : null;
      if (brain.planMode === 'safe' && !brain.safeSpot) brain.planMode = 'enemy';
    }

    if (brain.planMode === 'powerup' && selectedPower && !powerRouteUnsafe) {
      const powerup = selectedPower.powerup;
      target = { kind: 'powerup', index: null, x: powerup.x, y: powerup.y, distance: selectedPower.cost };
    } else if (brain.planMode === 'safe' && brain.safeSpot) {
      target = {
        kind: 'safe', index: nearestEnemy?.index ?? null,
        x: brain.safeSpot.x, y: brain.safeSpot.y,
        distance: nearestEnemy?.distance ?? 0
      };
    }

    brain.targetKind = target?.kind || 'none';
    brain.targetPlayer = target?.index ?? null;
    brain.targetPoint = target ? { x: target.x, y: target.y } : null;
    brain.targetPowerup = target?.kind === 'powerup'
      ? { col: mazeCellAt(maze, target.x, target.y).col, row: mazeCellAt(maze, target.x, target.y).row }
      : null;
    if (objectiveMode) {
      let objectivePoint = objectiveCenter();
      let priorityEnemy = null;
      let carryingTeamFlag = false;
      let ctfOwnFlag = null;
      let ctfEnemyFlag = null;
      let ctfGuardPoint = null;
      let ctfFlagDefender = false;
      let ctfAttackRallyPoint = null;
      let ctfGroupWaiting = false;
      let payloadEscortPoint = null;
      if (payloadMode && payloadCart) {
        const teamMembers = tanks.filter((member) => !member.exploding && member.teamIndex === tank.teamIndex)
          .sort((a, b) => a.player - b.player);
        const slot = Math.max(0, teamMembers.indexOf(tank));
        const angle = slot / Math.max(1, teamSize) * TAU - Math.PI / 2;
        const approach = maze.cell * .28;
        payloadEscortPoint = {
          x: payloadCart.x + Math.cos(angle) * approach,
          y: payloadCart.y + Math.sin(angle) * approach
        };
        objectivePoint = payloadEscortPoint;
      }
      if (gameOptions.mode === 'ctf' && ctfFlags.length) {
        const ownFlag = ctfFlags.find((flag) => flag.teamIndex === tank.teamIndex);
        const enemyFlag = ctfFlags.find((flag) => flag.teamIndex !== tank.teamIndex);
        ctfOwnFlag = ownFlag;
        ctfEnemyFlag = enemyFlag;
        const activeTeam = tanks.filter((member) => !member.exploding && member.teamIndex === tank.teamIndex);
        const activeTeamBots = activeTeam.filter((member) => member.isBot);
        const defenderBot = teamSize > 1 && activeTeamBots.length > 0
          ? activeTeamBots.reduce((best, member) => !best
            || Math.hypot(member.x - ownFlag.homeX, member.y - ownFlag.homeY)
              < Math.hypot(best.x - ownFlag.homeX, best.y - ownFlag.homeY) ? member : best, null)
          : null;
        ctfFlagDefender = defenderBot === tank;
        if (enemyFlag?.carrier === index) {
          objectivePoint = teamHome(tank);
          carryingTeamFlag = true;
          if (ownFlag?.carrier !== null && ownFlag?.carrier !== undefined && ownFlag.carrier !== index) {
            const carrier = tanks[ownFlag.carrier];
            if (carrier && !carrier.exploding) {
              priorityEnemy = { tank: carrier, index: ownFlag.carrier,
                distance: routeDistance(tank.x, tank.y, carrier.x, carrier.y) };
            }
          }
        } else if (ownFlag?.carrier !== null && ownFlag?.carrier !== undefined) {
          const carrier = tanks[ownFlag.carrier];
          if (carrier && !carrier.exploding) {
            priorityEnemy = { tank: carrier, index: ownFlag.carrier,
              distance: routeDistance(tank.x, tank.y, carrier.x, carrier.y) };
          }
        } else if (enemyFlag?.carrier !== null && enemyFlag?.carrier !== undefined) {
          const teammateCarrier = tanks[enemyFlag.carrier];
          if (teammateCarrier && !teammateCarrier.exploding) {
            objectivePoint = { x: teammateCarrier.x, y: teammateCarrier.y };
          }
        } else if (enemyFlag) {
          objectivePoint = { x: enemyFlag.homeX, y: enemyFlag.homeY };
        }
        if (ownFlag?.carrier === null) {
          const flagThreat = enemies.reduce((best, candidate) => {
            const distance = Math.hypot(candidate.tank.x - ownFlag.homeX, candidate.tank.y - ownFlag.homeY);
            return distance <= maze.cell * 4.4 && (!best || distance < best.distance)
              ? { ...candidate, distance } : best;
          }, null);
          if (flagThreat) priorityEnemy = flagThreat;
          const center = objectiveCenter();
          const towardCenterX = center.x - ownFlag.homeX;
          const towardCenterY = center.y - ownFlag.homeY;
          const centerDistance = Math.hypot(towardCenterX, towardCenterY) || 1;
          const frontline = activeTeam.reduce((sum, member) =>
            sum + (member.x - ownFlag.homeX) * towardCenterX + (member.y - ownFlag.homeY) * towardCenterY, 0)
            / (centerDistance * Math.max(1, activeTeam.length));
          ctfGuardPoint = flagDefenderPatrolPoint(ownFlag, center, frontline, maze.cell,
            simTime, tank.player * 1.9, Boolean(flagThreat));
          if (enemyFlag && enemyFlag.carrier === null && !carryingTeamFlag && !ctfFlagDefender) {
            const towardCenter = { x: towardCenterX / centerDistance, y: towardCenterY / centerDistance };
            ctfAttackRallyPoint = {
              x: ownFlag.homeX + towardCenter.x * maze.cell * 1.5,
              y: ownFlag.homeY + towardCenter.y * maze.cell * 1.5
            };
            const attackers = tanks.filter((member) => !member.exploding && member.teamIndex === tank.teamIndex
              && member !== defenderBot);
            const gathered = attackers.filter((member) => Math.hypot(
              member.x - ctfAttackRallyPoint.x, member.y - ctfAttackRallyPoint.y
            ) <= maze.cell * 1.15).length;
            const rallyKey = `${ownFlag.carrier ?? 'home'}:${enemyFlag.carrier ?? 'home'}`;
            if (brain.ctfRallyKey !== rallyKey) {
              brain.ctfRallyKey = rallyKey;
              brain.ctfRallyUntil = 0;
              brain.ctfRallySpent = false;
            }
            if (attackers.length >= 2 && gathered < Math.min(2, attackers.length)) {
              if (!brain.ctfRallySpent && brain.ctfRallyUntil <= 0) {
                if (Math.random() < .42) brain.ctfRallyUntil = simTime + randomBetween(.8, 1.6);
                else brain.ctfRallySpent = true;
              }
              if (brain.ctfRallyUntil > simTime) ctfGroupWaiting = true;
              else if (brain.ctfRallyUntil > 0) {
                brain.ctfRallyUntil = 0;
                brain.ctfRallySpent = true;
              }
            } else if (attackers.length >= 2) {
              brain.ctfRallyUntil = 0;
              brain.ctfRallySpent = true;
            }
          }
        }
      }
      if (payloadMode && payloadCart) {
        const cartThreat = enemies.map((candidate) => ({ ...candidate,
          cartDistance: Math.hypot(candidate.tank.x - payloadCart.x, candidate.tank.y - payloadCart.y)
        })).filter((candidate) => candidate.cartDistance <= maze.cell * 1.7)
          .sort((a, b) => a.cartDistance - b.cartDistance || a.distance - b.distance)[0];
        if (cartThreat) priorityEnemy = cartThreat;
      }
      const closeEnemy = priorityEnemy || (nearestEnemy && nearestEnemy.distance < maze.cell * 2.1 ? nearestEnemy : null);
      const enemyVisible = closeEnemy && !closeEnemy.tank.exploding && botLineOfSight(tank, closeEnemy.tank);
      const hillBoundsNow = gameOptions.mode === 'hill' ? hillBounds() : null;
      const hillIntruder = hillBoundsNow ? enemies.filter(({ tank: enemy }) =>
        Math.abs(enemy.x - objectivePoint.x) <= hillBoundsNow.halfWidth
        && Math.abs(enemy.y - objectivePoint.y) <= hillBoundsNow.halfHeight)
        .sort((a, b) => (Number(scores[b.tank.teamIndex]) || 0) - (Number(scores[a.tank.teamIndex]) || 0)
          || a.distance - b.distance)[0] : null;
      if (carryingTeamFlag && !priorityEnemy) {
        // Keep the homeward route as the bot's priority while carrying.
        brain.targetKind = 'objective';
        brain.targetPlayer = null;
        brain.targetPoint = objectivePoint;
        brain.targetPowerup = null;
      } else if (hillIntruder) {
        brain.targetKind = 'enemy';
        brain.targetPlayer = hillIntruder.index;
        brain.targetPoint = { x: hillIntruder.tank.x, y: hillIntruder.tank.y };
        brain.targetPowerup = null;
      } else if (priorityEnemy && !priorityEnemy.tank.exploding) {
        brain.targetKind = 'enemy';
        brain.targetPlayer = priorityEnemy.index;
        brain.targetPoint = { x: priorityEnemy.tank.x, y: priorityEnemy.tank.y };
        brain.targetPowerup = null;
      } else if (gameOptions.mode === 'ctf' && ctfFlagDefender && ctfOwnFlag?.carrier === null
        && !carryingTeamFlag && ctfGuardPoint) {
        brain.targetKind = 'objective';
        brain.targetPlayer = null;
        brain.targetPoint = ctfGuardPoint;
        brain.targetPowerup = null;
      } else if (gameOptions.mode === 'ctf'
        && ctfBotShouldPrioritizeObjective(teamSize, carryingTeamFlag, ctfOwnFlag?.carrier === null)
        && (!enemyVisible || closeEnemy.distance > maze.cell * 1.8)) {
        brain.targetKind = 'objective';
        brain.targetPlayer = null;
        brain.targetPoint = objectivePoint;
        brain.targetPowerup = null;
      } else if (enemyVisible && (!payloadMode || closeEnemy.distance <= maze.cell * 1.05)) {
        brain.targetKind = 'enemy';
        brain.targetPlayer = closeEnemy.index;
        brain.targetPoint = { x: closeEnemy.tank.x, y: closeEnemy.tank.y };
        brain.targetPowerup = null;
      } else if (ctfGroupWaiting && ctfAttackRallyPoint) {
        brain.targetKind = 'objective';
        brain.targetPlayer = null;
        brain.targetPoint = ctfAttackRallyPoint;
        brain.targetPowerup = null;
      } else if (gameOptions.mode === 'ctf' && !carryingTeamFlag && !ctfFlagDefender
        && ctfEnemyFlag?.carrier === null) {
        brain.targetKind = 'objective';
        brain.targetPlayer = null;
        brain.targetPoint = { x: ctfEnemyFlag.homeX, y: ctfEnemyFlag.homeY };
        brain.targetPowerup = null;
      } else if (payloadMode && payloadEscortPoint && (!enemyVisible || closeEnemy.distance > maze.cell * 1.3)) {
        brain.targetKind = 'objective';
        brain.targetPlayer = null;
        brain.targetPoint = payloadEscortPoint;
        brain.targetPowerup = null;
      } else if (selectedPower && selectedPower.risk < 1.25
        && selectedPower.distance < maze.cell * 1.7) {
        brain.targetKind = 'powerup';
        brain.targetPlayer = null;
        brain.targetPoint = { x: selectedPower.powerup.x, y: selectedPower.powerup.y };
        brain.targetPowerup = { col: selectedPower.powerup.col, row: selectedPower.powerup.row };
      } else {
        brain.targetKind = 'objective';
        brain.targetPlayer = null;
        brain.targetPoint = objectivePoint;
        brain.targetPowerup = null;
      }
    }
    if (soulMode) {
      const carried = Math.max(0, Math.floor(tank.carriedSouls || 0));
      const home = teamHome(tank);
      const ownScore = Number(scores[tank.teamIndex]) || 0;
      const matchLeaderScore = Math.max(0, ...scores.map((score) => Number(score) || 0));
      const protectingLead = matchLeaderScore > 0 && ownScore >= matchLeaderScore;
      const enemyClose = nearestEnemy && nearestEnemy.distance < maze.cell * (2.4 + carried * .22);
      const lowOnAmmo = tank.ammo <= 0 || tank.reloadTimer > 0;
      const lateMatch = matchTimeRemaining <= Math.max(20, carried * 5);
      const bankThreshold = protectingLead || lateMatch ? 1 : 2;
      const shouldBank = carried > 0 && (carried >= bankThreshold
        || (carried >= 2 && enemyClose) || (carried >= 1 && lowOnAmmo) || !enemies.length);
      if (shouldBank) {
        brain.targetKind = 'soul-base';
        brain.targetPlayer = null;
        brain.targetPoint = home;
        brain.targetPowerup = null;
      } else {
        const wealthyTarget = enemies.slice().sort((a, b) => {
          const aSouls = Math.max(0, Math.floor(a.tank.carriedSouls || 0));
          const bSouls = Math.max(0, Math.floor(b.tank.carriedSouls || 0));
          return (bSouls - aSouls) * maze.cell * 2.6 + a.distance - b.distance;
        })[0];
        const powerupWorthChasing = powerRouteAvailable && selectedPower && selectedPower.risk < 1.05
          && (!wealthyTarget || selectedPower.distance < wealthyTarget.distance * .6);
        if (powerupWorthChasing) {
          brain.targetKind = 'powerup';
          brain.targetPlayer = null;
          brain.targetPoint = { x: selectedPower.powerup.x, y: selectedPower.powerup.y };
          brain.targetPowerup = { col: selectedPower.powerup.col, row: selectedPower.powerup.row };
        } else if (wealthyTarget) {
          brain.targetKind = 'enemy';
          brain.targetPlayer = wealthyTarget.index;
          brain.targetPoint = { x: wealthyTarget.tank.x, y: wealthyTarget.tank.y };
          brain.targetPowerup = null;
        } else {
          brain.targetKind = 'soul-base';
          brain.targetPlayer = null;
          brain.targetPoint = home;
          brain.targetPowerup = null;
        }
      }
    }
    if (soccerMode && soccerBall) {
      const teammates = tanks.filter((member) => member.teamIndex === tank.teamIndex);
      const botSlot = teammates.filter((member) => member.isBot).indexOf(tank);
      const role = soccerBotRole(botSlot, teammates.length);
      brain.soccerRole = role;
      const laneOffset = (botSlot - (teammates.filter((member) => member.isBot).length - 1) / 2) * maze.cell * .1;
      const targetGoal = soccerGoal(1 - tank.teamIndex);
      const targetGoalX = (targetGoal.left + targetGoal.right) / 2;
      const targetGoalY = (targetGoal.top + targetGoal.bottom) / 2;
      const kickPoint = soccerApproachPoint(soccerBall.x, soccerBall.y,
        targetGoalX, targetGoalY, Math.max(0, soccerBall.radius + tank.radius - 7), laneOffset);
      const approachPoint = {
        x: Math.max(maze.left + maze.cell * .7, Math.min(maze.left + maze.width - maze.cell * .7, kickPoint.x)),
        y: Math.max(maze.top + maze.cell * .65, Math.min(maze.top + maze.height - maze.cell * .65, kickPoint.y))
      };
      const ownGoal = soccerGoal(tank.teamIndex);
      const keeperTop = ownGoal.top + Math.min(tank.radius, maze.cell * .24);
      const keeperBottom = ownGoal.bottom - Math.min(tank.radius, maze.cell * .24);
      const attackDirection = tank.teamIndex === 0 ? 1 : -1;
      const ballOnFarHalf = (soccerBall.x - (maze.left + maze.width / 2)) * attackDirection > maze.cell * .35;
      if (!brain.keeperAdvanceNextAt) brain.keeperAdvanceNextAt = simTime + randomBetween(3, 6);
      if (ballOnFarHalf && simTime >= brain.keeperAdvanceNextAt) {
        brain.keeperAdvanceActiveUntil = simTime + randomBetween(1.5, 2.6);
        brain.keeperAdvanceNextAt = brain.keeperAdvanceActiveUntil + randomBetween(5, 9);
      }
      const keeperAdvance = ballOnFarHalf && simTime < brain.keeperAdvanceActiveUntil
        ? attackDirection * maze.cell * 1.55 : 0;
      const guardPoint = {
        x: (tank.teamIndex === 0 ? ownGoal.right + tank.radius * .58 : ownGoal.left - tank.radius * .58) + keeperAdvance,
        y: Math.max(keeperTop, Math.min(keeperBottom, soccerBall.y + laneOffset))
      };
      const opponentNearBall = enemies
        .filter(({ tank: enemy, distance }) => distance < maze.cell * 1.05
          && Math.hypot(enemy.x - soccerBall.x, enemy.y - soccerBall.y) < maze.cell * 1.55)
        .sort((a, b) => a.distance - b.distance)[0];
      const goalkeeperThreat = role === 'goalkeeper' ? enemies
        .map((enemy) => ({ ...enemy, guardDistance: Math.hypot(enemy.tank.x - guardPoint.x, enemy.tank.y - guardPoint.y) }))
        .filter((enemy) => enemy.guardDistance < maze.cell * 2.4)
        .sort((a, b) => a.guardDistance - b.guardDistance)[0] : null;
      // Keep the keeper's movement target on the goal line. A nearby attacker
      // is an aiming target only; treating it as a movement target makes the
      // keeper abandon the goal to chase them across the pitch.
      brain.soccerThreatPlayer = goalkeeperThreat?.index ?? null;
      const strikerTarget = opponentNearBall
        || (nearestEnemy && nearestEnemy.distance < maze.cell * .9 ? nearestEnemy : null);
      brain.targetKind = role === 'goalkeeper' || !strikerTarget ? 'objective' : 'enemy';
      brain.targetPlayer = role === 'goalkeeper' ? null : strikerTarget?.index ?? null;
      brain.targetPoint = role === 'goalkeeper' ? guardPoint
        : strikerTarget ? { x: strikerTarget.tank.x, y: strikerTarget.tank.y } : approachPoint;
      brain.targetPowerup = null;
    }
  }

  function updateBot(tank, index, dt) {
    const brain = tank.bot;
    if (brain.targetKind === 'powerup' && brain.targetPowerup) {
      const { col, row } = brain.targetPowerup;
      const available = powerups.some((powerup) => powerup.col === col && powerup.row === row);
      const claimedByEarlierBot = tanks.some((other, otherIndex) => otherIndex < index
        && other.isBot && !other.exploding && other.bot?.targetPowerup?.col === col
        && other.bot?.targetPowerup?.row === row
        && powerups.some((powerup) => powerup.col === col && powerup.row === row));
      if (!available || claimedByEarlierBot) {
        refreshBotTarget(tank, index);
        brain.thinkIn = randomBetween(.16, .29);
      }
    }
    const decisionDue = brain.thinkIn <= 0;
    brain.thinkIn -= dt;
    brain.fireCheckIn -= dt;
    brain.attackStyleIn -= dt;
    brain.dodgeCheckIn -= dt;
    if (brain.dodgeUntil <= simTime) brain.dodgePoint = null;
    if (brain.dodgeCheckIn <= 0) {
      brain.dodgeCheckIn = randomBetween(botTuning.dodgeMin, botTuning.dodgeMax);
      if (!brain.dodgePoint) {
        const threat = findBotBulletThreat(tank, index);
        let point = threat && chooseBotDodgePoint(tank, threat, brain.targetPoint, buildBotBulletRiskMap(index));
        if (point && brain.soccerRole === 'goalkeeper' && brain.targetPoint
          && Math.abs(point.x - brain.targetPoint.x) > maze.cell * .32) point = null;
        if (point) {
          brain.dodgePoint = point;
          brain.dodgeUntil = simTime + randomBetween(.5, .78);
        }
      }
    }
    if (brain.thinkIn <= 0) {
      refreshBotTarget(tank, index);
      brain.thinkIn = randomBetween(botTuning.thinkMin, botTuning.thinkMax);
      brain.angleBias = randomBetween(-botTuning.aimBias, botTuning.aimBias);
      if (Math.random() < .12) brain.orbitSign *= -1;
      if (brain.attackStyleIn <= 0) {
      brain.attackStyle = Math.random() < .62 ? 'orbit' : 'approach';
        brain.attackStyleIn = randomBetween(1.5, 3.4);
      }
    }

    if (teamMode && !objectiveMode && !soccerMode && tank.teamId && brain.planMode === 'enemy') {
      const order = teamAttackOrders.get(tank.teamId);
      const sharedTarget = order ? tanks[order.targetIndex] : null;
      if (sharedTarget && !sharedTarget.exploding && sharedTarget.teamId !== tank.teamId) {
        brain.targetKind = 'enemy';
        brain.targetPlayer = order.targetIndex;
        brain.targetPoint = { x: sharedTarget.x, y: sharedTarget.y };
        brain.targetPowerup = null;
      }
    }

    let goal = brain.targetPoint;
    if (!goal) {
      refreshBotTarget(tank, index);
      goal = brain.targetPoint || { x: maze.left + maze.width / 2, y: maze.top + maze.height / 2 };
    }
    let waypoint = routeWaypoint(tank.x, tank.y, goal.x, goal.y);
    const canFight = brain.targetKind === 'enemy' || brain.targetKind === 'safe';
    const targetCandidate = canFight && brain.targetPlayer !== null ? tanks[brain.targetPlayer] : null;
    const soccerThreatCandidate = soccerMode && brain.soccerRole === 'goalkeeper'
      && Number.isInteger(brain.soccerThreatPlayer) ? tanks[brain.soccerThreatPlayer] : null;
    const outOfAmmo = tank.ammo <= 0 || tank.reloadTimer > 0;
    let reloadEnemy = null;
    if (outOfAmmo) {
      let nearestDistance = Infinity;
      for (let candidateIndex = 0; candidateIndex < tanks.length; candidateIndex += 1) {
        const candidate = tanks[candidateIndex];
        if (candidateIndex === index || candidate.exploding
          || (tank.teamId && candidate.teamId === tank.teamId)) continue;
        const distance = Math.hypot(candidate.x - tank.x, candidate.y - tank.y);
        if (distance < nearestDistance) {
          nearestDistance = distance;
          reloadEnemy = candidate;
        }
      }
    }
    const target = targetCandidate && !targetCandidate.exploding ? targetCandidate
      : soccerThreatCandidate && !soccerThreatCandidate.exploding ? soccerThreatCandidate
        : reloadEnemy;
    const holdingSoccerGoal = soccerMode && brain.soccerRole === 'goalkeeper';
    const aimingAtSoccerThreat = Boolean(holdingSoccerGoal && target === soccerThreatCandidate);
    if (!target && canFight && brain.targetPlayer !== null) {
      refreshBotTarget(tank, index);
      goal = brain.targetPoint || goal;
      waypoint = routeWaypoint(tank.x, tank.y, goal.x, goal.y);
    }
    if (outOfAmmo && !brain.wasReloading && target) {
      let awayX = tank.x - target.x;
      let awayY = tank.y - target.y;
      let distance = Math.hypot(awayX, awayY);
      if (distance < .001) {
        const fallbackAngle = tank.angle + Math.PI + randomBetween(-.5, .5);
        awayX = Math.cos(fallbackAngle);
        awayY = Math.sin(fallbackAngle);
        distance = 1;
      }
      const retreatDistance = maze.cell * .82;
      brain.reloadRetreatPoint = {
        x: Math.max(maze.left + maze.cell * .5, Math.min(maze.left + maze.width - maze.cell * .5,
          tank.x + awayX / distance * retreatDistance)),
        y: Math.max(maze.top + maze.cell * .5, Math.min(maze.top + maze.height - maze.cell * .5,
          tank.y + awayY / distance * retreatDistance))
      };
    } else if (!outOfAmmo) {
      brain.reloadRetreatPoint = null;
    }
    brain.wasReloading = outOfAmmo;
    const reloadRetreating = Boolean(outOfAmmo && brain.reloadRetreatPoint);
    if (reloadRetreating) {
      goal = brain.reloadRetreatPoint;
      waypoint = routeWaypoint(tank.x, tank.y, goal.x, goal.y);
    }
    const dodging = Boolean(brain.dodgePoint && brain.dodgeUntil > simTime);
    if (dodging) waypoint = brain.dodgePoint;
    const targetDistance = target ? Math.hypot(target.x - tank.x, target.y - tank.y) : Infinity;
    const hasSight = Boolean(target && botLineOfSight(tank, target));
    if (decisionDue && target && brain.targetKind === 'enemy' && !hasSight && !dodging
      && !tank.power && brain.sprayShotsLeft <= 0 && simTime >= brain.bankShotCooldownUntil) {
      brain.bankShotCooldownUntil = simTime + randomBetween(1.8, 2.8);
      const bankAngle = findBankShotAngle(tank, target, maze);
      if (bankAngle !== null) {
        brain.bankShotAngle = bankAngle;
        brain.bankShotTarget = brain.targetPlayer;
        brain.bankShotUntil = simTime + randomBetween(.9, 1.35);
        brain.bankShotCooldownUntil = simTime + randomBetween(3.2, 5.2);
      }
    }
    const bankShotActive = Boolean(target && !hasSight && brain.bankShotTarget === brain.targetPlayer
      && brain.bankShotUntil > simTime);
    const soccerTargetGoal = soccerMode && soccerBall ? soccerGoal(1 - tank.teamIndex) : null;
    const soccerGoalDX = soccerTargetGoal
      ? (soccerTargetGoal.left + soccerTargetGoal.right) / 2 - soccerBall.x : 0;
    const soccerGoalDY = soccerTargetGoal
      ? (soccerTargetGoal.top + soccerTargetGoal.bottom) / 2 - soccerBall.y : 0;
    const soccerGoalDistance = Math.hypot(soccerGoalDX, soccerGoalDY) || 1;
    const soccerGoalDirX = soccerGoalDX / soccerGoalDistance;
    const soccerGoalDirY = soccerGoalDY / soccerGoalDistance;
    const soccerBallDX = soccerBall ? soccerBall.x - tank.x : 0;
    const soccerBallDY = soccerBall ? soccerBall.y - tank.y : 0;
    const soccerBallForward = soccerBallDX * soccerGoalDirX + soccerBallDY * soccerGoalDirY;
    const soccerBallSide = Math.abs(soccerBallDX * soccerGoalDirY - soccerBallDY * soccerGoalDirX);
    const soccerBallAhead = Boolean(soccerMode && soccerBall
      && soccerBallForward > tank.radius * .5 && soccerBallSide < maze.cell * .62
      && Math.hypot(soccerBall.x - tank.x, soccerBall.y - tank.y) < maze.cell * 4
      && botLineOfSight(tank, soccerBall));
    const atSafeSpot = Boolean(brain.targetKind === 'safe' && brain.targetPoint
      && Math.hypot(tank.x - brain.targetPoint.x, tank.y - brain.targetPoint.y) < maze.cell * .22);
    if (decisionDue && !tank.power && brain.sprayShotsLeft <= 0 && brain.sprayCooldownUntil <= simTime
      && target && hasSight && !dodging && tank.ammo >= 3 && targetDistance < maze.cell * 3.4
      && Math.random() < botTuning.sprayChance) {
      const leadTime = projectileInterceptTime(tank, target,
        bulletSpeedFor(tank, BULLET_SPEED * (maze.movementScale || 1)));
      brain.sprayCenterAngle = Math.atan2(target.y + target.vy * leadTime - tank.y,
        target.x + target.vx * leadTime - tank.x);
      brain.sprayShotsLeft = 3;
      brain.sprayIndex = 0;
      brain.sprayCooldownUntil = simTime + randomBetween(3.5, 6);
    }
    if (target && hasSight && !dodging && !reloadRetreating && brain.targetKind === 'enemy' && !holdingSoccerGoal) {
      const aim = Math.atan2(target.y - tank.y, target.x - tank.x);
      waypoint = brain.attackStyle === 'orbit' && targetDistance < maze.cell * .95
        ? { x: tank.x + Math.cos(aim + brain.orbitSign * Math.PI / 2) * maze.cell * .72,
          y: tank.y + Math.sin(aim + brain.orbitSign * Math.PI / 2) * maze.cell * .72 }
        : targetDistance < maze.cell * 1.18 && brain.attackStyle !== 'orbit'
          ? { x: tank.x, y: tank.y }
          : { x: target.x, y: target.y };
    }
    if (target && hasSight && !dodging && atSafeSpot) waypoint = { x: tank.x, y: tank.y };

    const moveX = waypoint.x - tank.x;
    const moveY = waypoint.y - tank.y;
    const moveDistance = Math.hypot(moveX, moveY);
    const escapeVectorDot = target ? moveX * (tank.x - target.x) + moveY * (tank.y - target.y) : 0;
    const retreatingFromVisibleEnemy = Boolean(target && hasSight && !dodging && brain.targetKind === 'safe'
      && !atSafeSpot && escapeVectorDot > maze.cell * maze.cell * .04
      && targetDistance > tank.radius * 2.5 && targetDistance < maze.cell * 3.2);
    if (decisionDue && retreatingFromVisibleEnemy && simTime >= brain.reverseFireReadyAt && Math.random() < .3) {
      brain.reverseFireUntil = simTime + randomBetween(.65, 1.05);
      brain.reverseFireReadyAt = simTime + randomBetween(2.8, 4.6);
    }
    const reverseFiring = Boolean(brain.reverseFireUntil > simTime && retreatingFromVisibleEnemy);
    let desiredAngle = Math.atan2(moveY, moveX);
    if (bankShotActive && !dodging) {
      desiredAngle = brain.bankShotAngle;
    } else if (target && hasSight && !dodging && (brain.targetKind === 'enemy' || atSafeSpot || aimingAtSoccerThreat)) {
      const aim = Math.atan2(target.y - tank.y, target.x - tank.x);
      const orbitOffset = brain.attackStyle === 'orbit'
        && brain.targetKind === 'enemy'
        ? brain.orbitSign * (targetDistance < maze.cell * .8 ? .92 : .2)
        : 0;
      desiredAngle = aim + brain.angleBias + orbitOffset;
    } else {
      desiredAngle += brain.angleBias;
    }
    if (brain.sprayShotsLeft > 0 && !tank.power && target && hasSight && !dodging && !bankShotActive) {
      const offsets = [-.2, 0, .2];
      desiredAngle = brain.sprayCenterAngle + offsets[Math.min(2, brain.sprayIndex)];
    } else if (target && hasSight && !dodging && brain.fireCheckIn < .17
      && (brain.targetKind === 'enemy' || atSafeSpot || aimingAtSoccerThreat)) {
      desiredAngle = Math.atan2(target.y - tank.y, target.x - tank.x) + brain.angleBias;
    }
    if (reverseFiring) desiredAngle = Math.atan2(target.y - tank.y, target.x - tank.x) + brain.angleBias;
    const error = Math.atan2(Math.sin(desiredAngle - tank.angle), Math.cos(desiredAngle - tank.angle));
    const turnLeft = error < -.12;
    const turnRight = error > .12;
    const backingAway = Boolean((reloadRetreating && target && hasSight) || reverseFiring || (!dodging && brain.targetKind === 'enemy' && target && hasSight
      && brain.attackStyle !== 'orbit' && targetDistance < maze.cell * 1.18));
    const driveForward = dodging
      ? moveDistance > tank.radius * .7 && Math.abs(error) < 1.25
      : !backingAway && moveDistance > tank.radius * 1.3 && Math.abs(error) < 1.05;
    const driveBackward = !dodging && backingAway && Math.abs(error) < 1.2;

    let shoot = false;
    if (brain.fireCheckIn <= 0) {
      brain.fireCheckIn = tank.power === 'rapid' ? randomBetween(.06, .11)
        : randomBetween(botTuning.fireMin, botTuning.fireMax);
      if (!dodging && target && (hasSight || bankShotActive)
        && (brain.targetKind === 'enemy' || atSafeSpot || reverseFiring || aimingAtSoccerThreat || bankShotActive)) {
        let firingAngle = brain.bankShotAngle;
        if (!bankShotActive) {
          const mapScale = maze.movementScale || 1;
          const baseProjectileSpeed = tank.power === 'spread' ? 218 * mapScale
            : tank.power === 'railgun' ? 245 * mapScale
              : BULLET_SPEED * mapScale;
          const projectileSpeed = tank.power === 'rocket' ? tankMaxSpeed(tank, maze, soulWeightPercent)
            : tank.power === 'laser' ? LASER_SPEED
              : bulletSpeedFor(tank, baseProjectileSpeed);
          const leadTime = tank.power === 'rocket' ? .04 : projectileInterceptTime(tank, target, projectileSpeed);
          let aimX = target.x + target.vx * leadTime;
          let aimY = target.y + target.vy * leadTime;
          if (!botLineOfSight(tank, { x: aimX, y: aimY })) {
            aimX = target.x;
            aimY = target.y;
          }
          const aimAngle = Math.atan2(aimY - tank.y, aimX - tank.x);
          const sprayAimAngle = brain.sprayCenterAngle + [-.2, 0, .2][Math.min(2, brain.sprayIndex)];
          firingAngle = brain.sprayShotsLeft > 0 && !tank.power ? sprayAimAngle : aimAngle;
        }
        const aimError = Math.atan2(Math.sin(firingAngle - tank.angle), Math.cos(firingAngle - tank.angle));
        const baseTolerance = brain.sprayShotsLeft > 0 && !tank.power ? randomBetween(botTuning.aimMin * .75, botTuning.aimMax * .75)
          : randomBetween(botTuning.aimMin, botTuning.aimMax);
        const tolerance = baseTolerance * objectiveBotAimScale(gameOptions.mode);
        if (Math.abs(aimError) < tolerance && Math.random() < botTuning.fireChance) shoot = true;
      } else if (!dodging && soccerBallAhead) {
        const ballAngle = Math.atan2(soccerBall.y - tank.y, soccerBall.x - tank.x);
        const aimError = Math.atan2(Math.sin(ballAngle - tank.angle), Math.cos(ballAngle - tank.angle));
        if (Math.abs(aimError) < .2 && Math.random() < .62) shoot = true;
      }
    }
    return { forward: driveForward, backward: driveBackward, left: turnLeft, right: turnRight, shoot };
  }

  function detonateRocket(bullet, shotDownBy = null) {
    addExplosion(bullet.x, bullet.y, bullet.color || '#e08d42', {
      scale: .8, particleScale: .72, life: .72
    });
    const hits = [];
    for (const index of rocketBlastVictims(tanks, bullet, ROCKET_BLAST_RADIUS, shotDownBy)) {
      const tank = tanks[index];
      if ((tank.shieldCharges || 0) > 0) {
        consumeShield(tank);
        addShieldBreak(tank);
      } else hits.push({ victim: index, owner: bullet.owner, weapon: 'rocket' });
    }
    return hits;
  }

  function damageRocket(rocket, x, y, shotDownBy = null) {
    if (!markRocketDestroyed(rocket, x, y)) return null;
    return detonateRocket(rocket, shotDownBy);
  }

  function rocketCanBeHitBy(rocket, projectile) {
    const rocketOwners = [rocket.originalOwner, rocket.owner].filter(Number.isInteger);
    const shotOwners = [projectile.originalOwner, projectile.owner].filter(Number.isInteger);
    if (shotOwners.some((owner) => rocketOwners.includes(owner))) return false;
    const rocketTeams = rocketOwners.map((owner) => tanks[owner]?.teamId)
      .filter((teamId) => teamId !== null && teamId !== undefined);
    return !shotOwners.some((owner) => {
      const teamId = tanks[owner]?.teamId;
      return teamId !== null && teamId !== undefined && rocketTeams.includes(teamId);
    });
  }

  function findRocketHit(projectile, dx, dy, elapsed, frameDt, stepTime, rockets) {
    let best = null;
    const startFraction = frameDt > 0 ? Math.max(0, Math.min(1, elapsed / frameDt)) : 0;
    const endFraction = frameDt > 0 ? Math.max(startFraction, Math.min(1, (elapsed + stepTime) / frameDt)) : 1;
    const positionAt = (rocket, fraction) => {
      const startX = rocket.frameStartX ?? rocket.x;
      const startY = rocket.frameStartY ?? rocket.y;
      if (Number.isFinite(rocket.frameEndX) && Number.isFinite(rocket.frameEndY)) {
        return { x: startX + (rocket.frameEndX - startX) * fraction,
          y: startY + (rocket.frameEndY - startY) * fraction };
      }
      const moveTime = frameDt * fraction;
      return { x: startX + (rocket.frameVx ?? rocket.vx) * moveTime,
        y: startY + (rocket.frameVy ?? rocket.vy) * moveTime };
    };
    for (const rocket of rockets) {
      if (rocket === projectile || rocket.dead || !rocketCanBeHitBy(rocket, projectile)
        || projectile.hitRockets?.includes(rocket)) continue;
      const start = positionAt(rocket, startFraction);
      const end = positionAt(rocket, endFraction);
      const time = segmentCircleHit(projectile.x - start.x, projectile.y - start.y,
        dx - (end.x - start.x), dy - (end.y - start.y), 0, 0,
        (projectile.radius || BULLET_RADIUS) + (rocket.radius || 7));
      if (time !== null && (!best || time < best.time)) {
        best = { rocket, time,
          x: start.x + (end.x - start.x) * time,
          y: start.y + (end.y - start.y) * time };
      }
    }
    return best;
  }

  function hitTank(bullet, dx, dy, elapsed, frameDt, stepTime) {
    let best = null;
    for (let index = 0; index < tanks.length; index += 1) {
      const tank = tanks[index];
      // Keep both the current deflector and original shooter immune for the
      // entire projectile lifetime, including ricochets and bounced powerups.
      if (!projectileCanHitTank(bullet, index, tank, tanks[bullet.owner])) continue;
      const radius = tank.radius + (bullet.radius || BULLET_RADIUS);
      const startX = tank.frameStartX ?? tank.x;
      const startY = tank.frameStartY ?? tank.y;
      const travelX = (tank.frameEndX ?? tank.x) - startX;
      const travelY = (tank.frameEndY ?? tank.y) - startY;
      const bornThisFrame = Math.abs(bullet.firedAt - simTime) < 1e-6;
      const frameFraction = bornThisFrame ? 1 : frameDt > 0 ? Math.max(0, Math.min(1, elapsed / frameDt)) : 1;
      const stepFraction = bornThisFrame ? 0 : frameDt > 0 ? Math.max(0, Math.min(1 - frameFraction, stepTime / frameDt)) : 0;
      const targetX = startX + travelX * frameFraction;
      const targetY = startY + travelY * frameFraction;
      const targetDx = travelX * stepFraction;
      const targetDy = travelY * stepFraction;
      const time = segmentCircleHit(bullet.x, bullet.y, dx - targetDx, dy - targetDy, targetX, targetY, radius);
      if (time !== null && (!best || time < best.time)) {
        best = { time, index, x: targetX + targetDx * time, y: targetY + targetDy * time };
      }
    }
    return best;
  }

  function deflectBullet(bullet, targetIndex, hitTime, dx, dy, hitX, hitY) {
    const target = tanks[targetIndex];
    bullet.x += dx * hitTime;
    bullet.y += dy * hitTime;
    let nx = bullet.x - (hitX ?? target.x);
    let ny = bullet.y - (hitY ?? target.y);
    const distance = Math.hypot(nx, ny) || 1;
    nx /= distance;
    ny /= distance;
    bullet.x = (hitX ?? target.x) + nx * (target.radius + bullet.radius + .75);
    bullet.y = (hitY ?? target.y) + ny * (target.radius + bullet.radius + .75);
    const dot = bullet.vx * nx + bullet.vy * ny;
    bullet.vx -= 2 * dot * nx;
    bullet.vy -= 2 * dot * ny;
    bullet.owner = targetIndex;
    if (bullet.type === 'rocket') bullet.targetPlayer = null;
  }

  function consumeShield(tank) {
    tank.shieldCharges = Math.max(0, (tank.shieldCharges || 0) - 1);
  }

  function rememberLaserSegment(bullet, dx, dy) {
    if (bullet.type !== 'laser' || Math.hypot(dx, dy) < .1) return;
    bullet.trail.push({ x1: bullet.x, y1: bullet.y, x2: bullet.x + dx, y2: bullet.y + dy, age: bullet.age });
    bullet.trail = bullet.trail.filter((segment) => bullet.age - segment.age < .12);
  }

  function updateBullet(bullet, dt, rockets = []) {
    if (bullet.dead) return null;
    if (bullet.rangeExpired) {
      bullet.age += dt;
      bullet.trail = bullet.trail.filter((segment) => bullet.age - segment.age < .12);
      if (bullet.age >= bullet.lifetime || !bullet.trail.length) bullet.dead = true;
      return null;
    }
    bullet.age += dt;
    if (bullet.age >= bullet.lifetime) {
      bullet.dead = true;
      return null;
    }
    if (bullet.type === 'rocket' && bullet.targetPlayer !== null) {
      let target = tanks[bullet.targetPlayer];
      if (!target || target.exploding || bullet.targetPlayer === bullet.owner) {
        const nearest = tanks
          .map((tank, index) => ({ tank, index, distance: Math.hypot(tank.x - bullet.x, tank.y - bullet.y) }))
          .filter(({ tank, index }) => index !== bullet.owner && !tank.exploding
            && !(tanks[bullet.owner]?.teamId && tank.teamId === tanks[bullet.owner].teamId))
          .sort((a, b) => a.distance - b.distance)[0];
        bullet.targetPlayer = nearest?.index ?? null;
        bullet.rocketSide = nearest ? (bullet.owner + nearest.index) % 2 ? -1 : 1 : 1;
        target = nearest?.tank || null;
      }
      if (target) {
        const aimPoint = rocketAimPoint(target, bullet.rocketSide);
        const targetAngle = rocketHeading(bullet.x, bullet.y, aimPoint, maze);
        const currentAngle = Math.atan2(bullet.vy, bullet.vx);
        const difference = Math.atan2(Math.sin(targetAngle - currentAngle), Math.cos(targetAngle - currentAngle));
        const nextAngle = currentAngle + Math.max(-ROCKET_TURN_RATE * dt, Math.min(ROCKET_TURN_RATE * dt, difference));
        const speed = Math.hypot(bullet.vx, bullet.vy);
        bullet.vx = Math.cos(nextAngle) * speed;
        bullet.vy = Math.sin(nextAngle) * speed;
      }
    }
    let remaining = dt;
    let contacts = 0;
    const laserHits = bullet.type === 'laser' ? [] : null;
    while (remaining > 1e-5 && contacts < MAX_CONTACTS_PER_FRAME && !bullet.dead) {
      const speed = Math.hypot(bullet.vx, bullet.vy);
      const stepTime = bullet.rangeRemaining === null
        ? remaining
        : Math.min(remaining, bullet.rangeRemaining / Math.max(1, speed));
      if (stepTime <= 1e-5) {
        bullet.rangeExpired = true;
        bullet.vx = 0;
        bullet.vy = 0;
        break;
      }
      const dx = bullet.vx * stepTime;
      const dy = bullet.vy * stepTime;
      const wall = findWallHit(bullet, dx, dy, maze);
      const target = hitTank(bullet, dx, dy, dt - remaining, dt, stepTime);
      const rocketHit = findRocketHit(bullet, dx, dy, dt - remaining, dt, stepTime, rockets);
      const ballTime = soccerMode && soccerBall
        ? segmentCircleHit(bullet.x, bullet.y, dx, dy, soccerBall.x, soccerBall.y,
          soccerBall.radius + (bullet.radius || BULLET_RADIUS))
        : null;
      if (ballTime !== null && (!wall || ballTime < wall.time - 1e-7)
        && (!target || ballTime < target.time - 1e-7)
        && (!rocketHit || ballTime < rocketHit.time - 1e-7)) {
        const impact = Math.max(38, Math.min(88, Math.hypot(bullet.vx, bullet.vy) * .31));
        const bulletAngle = Math.atan2(bullet.vy, bullet.vx);
        const impactX = Math.max(-360, Math.min(360, soccerBall.vx + Math.cos(bulletAngle) * impact));
        const owner = tanks[bullet.owner];
        soccerBall.vx = owner?.isBot
          ? protectSoccerBotKickX(owner.teamIndex, impactX)
          : impactX;
        soccerBall.vy = Math.max(-360, Math.min(360, soccerBall.vy + Math.sin(bulletAngle) * impact));
        limitSoccerBallSpeed(soccerBall);
        soccerBall.lastToucher = bullet.owner;
        bullet.dead = true;
        return null;
      }
      if (rocketHit && (!wall || rocketHit.time < wall.time - 1e-7)
        && (!target || rocketHit.time < target.time - 1e-7)
        && (ballTime === null || rocketHit.time < ballTime - 1e-7)) {
        const impactX = bullet.x + dx * rocketHit.time;
        const impactY = bullet.y + dy * rocketHit.time;
        const traveled = Math.hypot(dx * rocketHit.time, dy * rocketHit.time);
        bullet.x = impactX;
        bullet.y = impactY;
        if (bullet.rangeRemaining !== null) bullet.rangeRemaining = Math.max(0, bullet.rangeRemaining - traveled);
        const explosionHit = damageRocket(rocketHit.rocket, rocketHit.x, rocketHit.y, bullet.owner);
        if (bullet.type === 'laser') {
          bullet.hitRockets ||= [];
          bullet.hitRockets.push(rocketHit.rocket);
          if (explosionHit?.length) laserHits.push(...explosionHit);
          if (bullet.rangeRemaining <= .01) {
            bullet.rangeExpired = true;
            bullet.vx = 0;
            bullet.vy = 0;
            break;
          }
          contacts += 1;
          remaining = Math.max(.001, remaining - stepTime * rocketHit.time);
          continue;
        }
        bullet.dead = true;
        if (bullet.type === 'rocket') {
          const ownExplosionHit = detonateRocket(bullet);
          return [...(explosionHit || []), ...ownExplosionHit].filter((hit, index, hits) =>
            hits.findIndex((candidate) => candidate?.victim === hit.victim) === index);
        }
        return explosionHit;
      }
      if (target && (!wall || target.time < wall.time - 1e-7)) {
        const victim = tanks[target.index];
        rememberLaserSegment(bullet, dx * target.time, dy * target.time);
        if (bullet.type === 'laser') {
          bullet.hitPlayers ||= [];
          bullet.hitPlayers.push(target.index);
          const impactX = dx * target.time;
          const impactY = dy * target.time;
          const traveled = Math.hypot(impactX, impactY);
          bullet.x += impactX;
          bullet.y += impactY;
          bullet.rangeRemaining = Math.max(0, bullet.rangeRemaining - traveled);
          if ((victim.shieldCharges || 0) > 0) {
            consumeShield(victim);
            addShieldBreak(victim);
          } else {
            laserHits.push({ victim: target.index, owner: bullet.owner, weapon: 'laser' });
          }
          if (bullet.rangeRemaining <= .01) {
            bullet.rangeExpired = true;
            bullet.vx = 0;
            bullet.vy = 0;
            break;
          }
          contacts += 1;
          remaining = Math.max(.001, remaining - stepTime * target.time);
          continue;
        }
        if ((victim.shieldCharges || 0) > 0) {
          if (bullet.rangeRemaining !== null) {
            bullet.rangeRemaining = Math.max(0, bullet.rangeRemaining - Math.hypot(dx * target.time, dy * target.time));
          }
          deflectBullet(bullet, target.index, target.time, dx, dy, target.x, target.y);
          consumeShield(victim);
          addShieldBreak(victim);
          remaining = Math.max(.001, remaining - stepTime * target.time);
          contacts += 1;
          if (bullet.rangeRemaining !== null && bullet.rangeRemaining <= .01) {
            bullet.rangeExpired = true;
            bullet.vx = 0;
            bullet.vy = 0;
            break;
          }
          continue;
        }
        bullet.x += dx * target.time;
        bullet.y += dy * target.time;
        bullet.dead = true;
        if (bullet.type === 'rocket') return detonateRocket(bullet);
        return { victim: target.index, owner: bullet.owner, weapon: bullet.weapon || bullet.type };
      }
      if (!wall) {
        rememberLaserSegment(bullet, dx, dy);
        bullet.x += dx;
        bullet.y += dy;
        if (bullet.rangeRemaining !== null) {
          bullet.rangeRemaining = Math.max(0, bullet.rangeRemaining - Math.hypot(dx, dy));
          if (bullet.rangeRemaining <= .01) {
            bullet.rangeExpired = true;
            bullet.vx = 0;
            bullet.vy = 0;
          }
        }
        break;
      }
      rememberLaserSegment(bullet, dx * wall.time, dy * wall.time);
      if (bullet.rangeRemaining !== null) {
        bullet.rangeRemaining = Math.max(0, bullet.rangeRemaining - Math.hypot(dx * wall.time, dy * wall.time));
      }
      bullet.x += dx * wall.time;
      bullet.y += dy * wall.time;
      if (bullet.type === 'rocket') {
        bullet.dead = true;
        return detonateRocket(bullet);
      }
      if (bullet.rangeRemaining !== null && bullet.rangeRemaining <= .01) {
        bullet.rangeExpired = true;
        bullet.vx = 0;
        bullet.vy = 0;
        break;
      }
      if (wall.overlap) {
        bullet.x += wall.nx * (bullet.radius + .75);
        bullet.y += wall.ny * (bullet.radius + .75);
      } else {
        bullet.x += wall.nx * .08;
        bullet.y += wall.ny * .08;
      }
      const dot = bullet.vx * wall.nx + bullet.vy * wall.ny;
      bullet.vx -= 2 * dot * wall.nx;
      bullet.vy -= 2 * dot * wall.ny;
      contacts += 1;
      remaining = Math.max(.001, remaining - stepTime * wall.time);
    }
    return laserHits?.length ? laserHits : null;
  }

  function updateParticles(dt) {
    const particleBudget = Math.max(640, MAX_PARTICLES - Math.max(0, tanks.length - 8) * 32);
    particles.forEach((particle) => {
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vx *= Math.exp(-2.2 * dt);
      particle.vy *= Math.exp(-2.2 * dt);
      if (particle.spin) particle.rotation = (particle.rotation || 0) + particle.spin * dt;
      particle.life -= dt;
    });
    particles = particles.filter((particle) => particle.life > 0);
    if (particles.length > particleBudget) particles.splice(0, particles.length - particleBudget);
    explosions.forEach((explosion) => { explosion.age += dt; });
    explosions = explosions.filter((explosion) => explosion.age < explosion.life);
  }

  function update(dt) {
    if (isGamePaused || frameFailed) return;
    simTime += dt;
    for (const tank of tanks) {
      if (!tank.speedBoost || simTime < tank.speedUntil) continue;
      tank.speedBoost = false;
      tank.speedScale = 1;
      tank.speedUntil = 0;
    }
    if (matchOver) {
      updateParticles(dt);
      return;
    }
    if (intermissionTimer > 0) {
      intermissionTimer -= dt;
      updateParticles(dt);
      if (intermissionTimer <= 0) {
        if (survivalMode && survivalWaveCleared) beginNextSurvivalWave();
        else beginRound();
      }
      return;
    }
    if (roundCountdown > 0) {
      roundCountdown = Math.max(0, roundCountdown - dt);
      updateParticles(dt);
      return;
    }
    if (timedMode && !practiceMode) {
      matchTimeRemaining = Math.max(0, matchTimeRemaining - dt);
      updateMatchClock();
      if (matchTimeRemaining <= 0) {
        finishObjectiveMatch();
        updateParticles(dt);
        return;
      }
    }
    eliminationMessageTimer = Math.max(0, eliminationMessageTimer - dt);
    captureMessageTimer = Math.max(0, captureMessageTimer - dt);

    if (practiceDodge) {
      practiceDodgeSpawnTimer -= dt;
      const spawnInterval = 1 / practiceDodgeRate;
      let spawned = 0;
      while (practiceDodgeSpawnTimer <= 0 && spawned < practiceDodgeRate * 2) {
        spawnPracticeDodgeBullet();
        practiceDodgeSpawnTimer += spawnInterval;
        spawned += 1;
      }
    }
    if (!practiceMode) {
      powerSpawnIn -= dt;
      if (powerSpawnIn <= 0) {
        if (!powerups.length) spawnPowerup();
        powerSpawnIn = nextPowerSpawnDelay();
      }
    }
    for (const powerup of powerups) powerup.pulse += dt * 4.2;

    for (let index = 0; index < tanks.length; index += 1) {
      let tank = tanks[index];
      if (respawnMode && tank.exploding && tank.respawnTimer > 0) {
        tank.respawnTimer = Math.max(0, tank.respawnTimer - dt);
        if (tank.respawnTimer === 0) {
          respawnTank(index);
          tank = tanks[index];
        }
      }
      tank.frameStartX = tank.x;
      tank.frameStartY = tank.y;
      if (tank.exploding) continue;
      matchStats[index].aliveSeconds += dt;
      tank.spawnProtection = Math.max(0, (tank.spawnProtection || 0) - dt);
      tank.powerClock = simTime;
      if (practiceMode && tank.practiceDummy) {
        tank.vx = 0;
        tank.vy = 0;
        tank.speed = 0;
        continue;
      }
      tank.recoil = Math.max(0, tank.recoil - dt);
      if (tank.reloadTimer > 0) {
        tank.reloadTimer = Math.max(0, tank.reloadTimer - dt);
        if (tank.reloadTimer === 0) tank.ammo = MAGAZINE_SIZE;
      }
      const profile = tank.isBot ? null : controls[index];
      const botInput = tank.isBot ? updateBot(tank, index, dt) : null;
      const singleHumanAlternateShot = humanPlayerCount === 1
        && [...SOLO_SHOOT_KEY_CODES].some((code) => keys.has(code));
      const shoot = botInput ? botInput.shoot
        : (profile.mouse ? mouseDown : profile.shoot.some((code) => keys.has(code))) || singleHumanAlternateShot;
      tank.cooldown = Math.max(0, tank.cooldown - dt);
      const oldX = tank.x;
      const oldY = tank.y;
      moveTank(tank, dt, keys, profile, maze, mouseTarget, botInput, soulWeightPercent);
      spawnTankTrail(tank, dt, Math.hypot(tank.x - oldX, tank.y - oldY));
      if (shoot && tank.cooldown <= 0 && tank.reloadTimer <= 0 && tank.ammo > 0) {
        if (!tank.isBot) playSound('shot');
        fire(tank, index, bullets, simTime, tanks, maze, { reloadSeconds, shotCooldownEnabled, tankColoredBullets, soulWeightPercent });
      }
    }
    for (let first = 0; first < tanks.length; first += 1) {
      for (let second = first + 1; second < tanks.length; second += 1) resolveTankBump(tanks[first], tanks[second], maze);
    }
    tanks.forEach((tank) => {
      tank.frameEndX = tank.x;
      tank.frameEndY = tank.y;
    });
    if (soccerMode) {
      tanks.forEach((tank) => pushSoccerBall(tank));
      updateSoccerBall(dt);
    }
    collectPowerups();
    for (const bullet of bullets) {
      bullet.frameStartX = bullet.x;
      bullet.frameStartY = bullet.y;
      bullet.frameVx = bullet.vx;
      bullet.frameVy = bullet.vy;
      delete bullet.frameEndX;
      delete bullet.frameEndY;
    }
    const rockets = bullets.filter((bullet) => bullet.type === 'rocket' && !bullet.dead);
    for (const bullet of bullets) {
      const hit = updateBullet(bullet, dt, rockets);
      bullet.frameEndX = bullet.x;
      bullet.frameEndY = bullet.y;
      if (hit) {
        const results = Array.isArray(hit) ? hit : [hit];
        const batchOutcome = results.length > 1 && !respawnMode;
        for (const result of results) {
          eliminateTank(result.victim, result, batchOutcome);
        }
        if (batchOutcome && results.length) {
          resolveEliminationOutcome(results[results.length - 1].victim);
        }
        if (intermissionTimer > 0 || matchOver) break;
      }
    }
    bullets = bullets.filter((bullet) => !bullet.dead);
    updateObjectives(dt);
    if (soccerMode) checkSoccerGoal();
    updateParticles(dt);
  }

  function render() {
    drawBoard(ctx, maze);
    drawObjectiveGround();
    drawSoccerBall();
    tanks.forEach((tank) => drawLaserAim(ctx, tank, maze));
    powerups.forEach((powerup) => drawPowerup(ctx, powerup));
    bullets.forEach((bullet) => drawBullet(ctx, bullet));
    tanks.forEach((tank) => drawSoulFollowers(tank));
    tanks.forEach((tank) => drawTank(ctx, tank, simTime));
    if (practiceMode) {
      ctx.save();
      ctx.font = `700 ${Math.max(8, maze.cell * .095)}px Consolas,monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      tanks.forEach((tank) => {
        if (!tank.practiceDummy || tank.exploding) return;
        const labelY = tank.y - tank.radius - Math.max(12, maze.cell * .16);
        const label = 'TARGET';
        const width = ctx.measureText(label).width + 12;
        roundedRect(ctx, tank.x - width / 2, labelY - 8, width, 16, 5);
        ctx.fillStyle = '#172635e8';
        ctx.fill();
        ctx.strokeStyle = '#75baffb0';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = '#d9edff';
        ctx.fillText(label, tank.x, labelY);
      });
      ctx.restore();
    }
    for (const flag of ctfFlags) {
      if (flag.carrier === null) continue;
      const palette = PALETTES[teamPaletteIndices[flag.teamIndex] ?? flag.teamIndex] || PALETTES[0];
      drawFlag(flag.x, flag.y, Math.max(.95, maze.cell / 70), true, palette);
    }
    tanks.slice(0, humanPlayerCount).forEach((tank) => drawHumanStartIndicator(ctx, tank));
    for (const explosion of explosions) {
      const progress = explosion.age / explosion.life;
      const scale = explosion.scale || 1;
      ctx.globalAlpha = 1 - progress;
      if (explosion.kind === 'zap') {
        ctx.save();
        ctx.translate(explosion.x, explosion.y);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.shadowColor = explosion.color;
        ctx.shadowBlur = 14;
        ctx.strokeStyle = explosion.color;
        ctx.lineWidth = 3.5 * (1 - progress) + .8;
        for (let branch = 0; branch < 6; branch += 1) {
          const angle = branch * TAU / 6 + .13;
          const reach = (15 + progress * 19) * scale;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          for (let point = 1; point <= 4; point += 1) {
            const distance = reach * point / 4;
            const jag = Math.sin(branch * 8 + point * 13 + explosion.age * 31) * (3.2 * (1 - progress));
            ctx.lineTo(Math.cos(angle) * distance - Math.sin(angle) * jag,
              Math.sin(angle) * distance + Math.cos(angle) * jag);
          }
          ctx.stroke();
        }
        ctx.shadowBlur = 0;
        ctx.strokeStyle = '#f5fdff';
        ctx.lineWidth = 1.2 * (1 - progress) + .4;
        ctx.beginPath(); ctx.arc(0, 0, 5 + progress * 10, 0, TAU); ctx.stroke();
        ctx.restore();
      } else {
        ctx.strokeStyle = explosion.kind === 'shield' ? '#56aaff'
          : explosion.kind === 'railgun' ? '#77818d' : '#b64a32';
        ctx.lineWidth = (explosion.kind === 'shield' ? 3.5 : 5) * (1 - progress) + 1;
        ctx.beginPath();
        ctx.arc(explosion.x, explosion.y, (8 + progress * 48) * scale, 0, TAU);
        ctx.stroke();
        ctx.strokeStyle = explosion.kind === 'shield' ? '#c7e9ff'
          : explosion.kind === 'railgun' ? explosion.color : '#f5c36a';
        ctx.lineWidth = 2.2 * (1 - progress) + .5;
        ctx.beginPath();
        ctx.arc(explosion.x, explosion.y, (4 + progress * 25) * scale, 0, TAU);
        ctx.stroke();
      }
    }
    for (const particle of particles) {
      ctx.globalAlpha = (particle.alpha ?? 1) * Math.max(0, particle.life / particle.maxLife);
      ctx.fillStyle = particle.color;
      if (particle.shape === 'text') {
        ctx.save();
        ctx.font = `800 ${particle.size}px Consolas,monospace`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.lineWidth = 3; ctx.strokeStyle = '#161719';
        ctx.strokeText(particle.text || '+5', particle.x, particle.y);
        ctx.fillText(particle.text || '+5', particle.x, particle.y);
        ctx.restore();
        ctx.globalAlpha = 1;
        continue;
      }
      if (particle.glow) {
        ctx.shadowColor = particle.color;
        ctx.shadowBlur = 7;
      }
      if (particle.shape === 'fragment') {
        ctx.save();
        ctx.translate(particle.x, particle.y);
        ctx.rotate(particle.rotation || 0);
        ctx.fillRect(-particle.size * 1.5, -particle.size * .55, particle.size * 3, particle.size * 1.1);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, particle.size || 4.5, 0, TAU);
        ctx.fill();
      }
      ctx.shadowBlur = 0;
    }
    ctx.globalAlpha = 1;

    if (frameFailed) {
      setRoundMessage('GAME PAUSED · RESTART MATCH', 'tanks-round-message visible is-result');
    } else if (isGamePaused) {
      setRoundMessage('', 'tanks-round-message');
    } else if (captureMessageTimer > 0) {
      setRoundMessage(captureMessage, 'tanks-round-message visible is-capture');
    } else if (intermissionTimer > 0) {
      setRoundMessage(survivalMode && survivalWaveCleared
        ? `WAVE ${survivalWave} CLEAR`
        : mapChangedInIntermission ? 'NEW MAP'
          : intermissionWinner === null ? 'DRAW' : teamMode ? 'TEAM ' + (intermissionWinner + 1) + ' WINS'
            : `${resultDisplayName(tanks[intermissionWinner], intermissionWinner, humanPlayerCount)} LAST TANK`, 'tanks-round-message visible is-result');
    } else if (roundCountdown > 0 && !matchOver) {
      setRoundMessage(String(Math.ceil(roundCountdown * 2)), 'tanks-round-message visible is-countdown');
    } else if (eliminationMessageTimer > 0 && !matchOver) {
      setRoundMessage(eliminationMessage, 'tanks-round-message visible is-result');
    } else {
      setRoundMessage('', 'tanks-round-message');
    }
  }

  function frame(now) {
    if (destroyed || frameFailed) return;
    try {
      // Use real elapsed time (with a pause/resume cap), so larger maps do not slow tanks.
      const dt = lastFrame ? Math.min((now - lastFrame) / 1000, .1) : 0;
      lastFrame = now;
      if (!isGamePaused && dt > 0) update(dt);
      render();
    } catch (error) {
      console.error('Tanks game paused after a frame error:', error);
      showCrashRecovery();
    } finally {
      if (!destroyed && !frameFailed && !isGamePaused) frameId = requestAnimationFrame(frame);
    }
  }

  function onKeyDown(event) {
    const target = event.target instanceof Element ? event.target : null;
    const isTextControl = target?.closest('input, select, textarea, [contenteditable="true"]');
    const isPracticeAction = practicePanel?.contains(target)
      && target?.closest('button, a[href], [role="button"]');
    const dialogOpen = !overlay.classList.contains('is-hidden') || !pauseOverlay.classList.contains('is-hidden');
    const practiceToolsOpen = practicePanel && !practicePanel.classList.contains('is-hidden');
    if (event.key === 'Tab' && !dialogOpen && !practiceToolsOpen && !isGamePaused && !frameFailed) {
      event.preventDefault();
      if (document.activeElement !== canvas) canvas.focus({ preventScroll: true });
      return;
    }
    if (isTextControl || isPracticeAction) return;
    const gameplayAcceptsKeys = !dialogOpen && !practiceToolsOpen && !isGamePaused && !frameFailed && !matchOver;
    if (gameplayAcceptsKeys && (SUPPORTED_KEY_CODES.has(event.code)
      || (humanPlayerCount === 1 && SOLO_SHOOT_KEY_CODES.has(event.code)))) {
      event.preventDefault();
      keys.add(event.code);
    }
  }
  function onKeyUp(event) { keys.delete(event.code); }
  function setMouseTarget(event) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    mouseTarget = {
      x: Math.max(maze.left, Math.min(maze.left + maze.width, (event.clientX - rect.left) * WIDTH / rect.width)),
      y: Math.max(maze.top, Math.min(maze.top + maze.height, (event.clientY - rect.top) * HEIGHT / rect.height))
    };
  }
  function onPointerMove(event) { setMouseTarget(event); }
  function onPointerDown(event) {
    setMouseTarget(event);
    if (isGamePaused && !frameFailed) {
      resumeGame();
      return;
    }
    if (event.button !== 0 || !controls.some((profile) => profile.mouse)) return;
    mouseDown = true;
    canvas.setPointerCapture?.(event.pointerId);
  }
  function onPointerUp() { mouseDown = false; }
  function onCanvasContextLost(event) {
    event.preventDefault();
    if (!destroyed && !frameFailed) {
      canvasContextLost = true;
      console.warn('Tanks canvas context was lost; pausing for recovery.');
      showCrashRecovery();
    }
  }
  function onCanvasContextRestored() {
    canvasContextLost = false;
    ctx.setTransform(canvasPixelRatio, 0, 0, canvasPixelRatio, 0, 0);
    if (frameFailed) {
      pauseContinueButton.disabled = false;
      pauseMessage.textContent = 'The display is ready. Restart the match to keep playing.';
      if (document.hasFocus()) pauseContinueButton.focus();
    }
  }
  function pauseGame(reason = 'manual') {
    if (destroyed || frameFailed || matchOver || isGamePaused) return;
    window.clearTimeout(transitionBlurTimer);
    transitionBlurTimer = 0;
    isGamePaused = true;
    pauseReason = reason;
    cancelAnimationFrame(frameId);
    frameId = 0;
    keys.clear();
    mouseDown = false;
    lastFrame = 0;
    pauseOverlay.classList.remove('is-hidden');
    setModalBackground(pauseOverlay);
    reportPauseState(true);
    if (document.hasFocus()) pauseContinueButton.focus();
  }
  function resumeGame(automatic = false) {
    if (destroyed || frameFailed || document.hidden || !isGamePaused) return;
    if (automatic && pauseReason !== 'focus') return;
    window.clearTimeout(transitionBlurTimer);
    transitionBlurTimer = 0;
    isGamePaused = false;
    pauseReason = null;
    keys.clear();
    mouseDown = false;
    lastFrame = 0;
    pauseOverlay.classList.add('is-hidden');
    setModalBackground(null);
    reportPauseState(false);
    canvas.focus({ preventScroll: true });
    frameId = requestAnimationFrame(frame);
  }
  function togglePause() {
    const wasPaused = isGamePaused;
    if (isGamePaused) resumeGame();
    else pauseGame();
    if (wasPaused !== isGamePaused) playSound('pause');
    return isGamePaused;
  }
  function onBlur() {
    const transitionDelay = Number(gameOptions.fullscreenTransitionBlurDelay?.()) || 0;
    if (transitionDelay > 0) {
      window.clearTimeout(transitionBlurTimer);
      transitionBlurTimer = window.setTimeout(() => {
        transitionBlurTimer = 0;
        if (document.hidden || !document.hasFocus()) pauseGame('focus');
      }, transitionDelay);
      return;
    }
    pauseGame('focus');
  }
  function onFocus() {
    window.clearTimeout(transitionBlurTimer);
    transitionBlurTimer = 0;
    if (!overlay.classList.contains('is-hidden')) {
      resultButton.focus({ preventScroll: true });
      return;
    }
    if (frameFailed || (isGamePaused && pauseReason === 'manual')) {
      (pauseContinueButton.disabled ? pauseMenuButton : pauseContinueButton).focus({ preventScroll: true });
      return;
    }
    resumeGame(true);
  }
  function onVisibilityChange() { if (document.hidden) pauseGame('focus'); else resumeGame(true); }
  function trapDialogTab(event) {
    if (event.key !== 'Tab') return;
    const dialog = overlay.classList.contains('is-hidden')
      ? pauseOverlay.classList.contains('is-hidden') ? null : pauseOverlay
      : overlay;
    if (!dialog) return;
    const focusable = Array.from(dialog.querySelectorAll(
      'button:not(:disabled), select:not(:disabled), input:not(:disabled), textarea:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])'
    )).filter((element) => element.getClientRects().length);
    if (!focusable.length) {
      event.preventDefault();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
      event.preventDefault();
      first.focus();
    }
  }

  resultButton.addEventListener('click', restartMatch);
  resultMenuButton.addEventListener('click', () => gameOptions.onMenu?.());
  pauseContinueButton.addEventListener('click', () => frameFailed ? restartMatch() : resumeGame());
  pauseMenuButton.addEventListener('click', () => gameOptions.onMenu?.());
  practiceToggle?.addEventListener('click', onPracticeToggle);
  $('.tanks-practice-close')?.addEventListener('click', onPracticeClose);
  $('.tanks-practice-power-grid')?.addEventListener('click', onPracticePowerClick);
  $('.tanks-practice-add-target')?.addEventListener('click', onPracticeTargetClick);
  $('.tanks-practice-clear-targets')?.addEventListener('click', onPracticeClearClick);
  practicePlayerSelect?.addEventListener('change', onPracticePlayerChange);
  practiceDodgeSlider?.addEventListener('input', onPracticeDodgeRateChange);
  updatePracticeTargetCount();
  window.addEventListener('keydown', trapDialogTab, true);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  window.addEventListener('focus', onFocus);
  document.addEventListener('visibilitychange', onVisibilityChange);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('contextlost', onCanvasContextLost);
  canvas.addEventListener('contextrestored', onCanvasContextRestored);
  reportPauseState(false);
  updateScore();
  canvas.focus({ preventScroll: true });
  frameId = requestAnimationFrame(frame);

  return {
    restart: restartMatch,
    togglePause,
    isPaused: () => isGamePaused,
    getRuntimeSnapshot: () => ({
      mode: gameOptions.mode,
      scores: [...scores],
      roundCountdown,
      tanks: tanks.map((tank) => ({
        player: tank.player, teamIndex: tank.teamIndex, isBot: tank.isBot, ammo: tank.ammo,
        x: Math.round(tank.x), y: Math.round(tank.y), angle: Number(tank.angle.toFixed(2)),
        exploding: Boolean(tank.exploding), carryingFlag: Boolean(tank.carryingFlag),
        practiceDummy: Boolean(tank.practiceDummy), power: tank.power || null,
        queuedPowers: (tank.powerQueue || []).map((power) => power.type),
        targetKind: tank.bot?.targetKind || null, targetPoint: tank.bot?.targetPoint || null,
        targetPlayer: tank.bot?.targetPlayer ?? null
      })),
      bulletCount: bullets.filter((bullet) => !bullet.dead).length,
      flags: ctfFlags.map((flag) => ({ teamIndex: flag.teamIndex, carrier: flag.carrier,
        x: Math.round(flag.x), y: Math.round(flag.y), homeX: Math.round(flag.homeX), homeY: Math.round(flag.homeY) }))
    }),
    destroy() {
      destroyed = true;
      cancelAnimationFrame(frameId);
      window.clearTimeout(transitionBlurTimer);
      transitionBlurTimer = 0;
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keydown', trapDialogTab, true);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('contextlost', onCanvasContextLost);
      canvas.removeEventListener('contextrestored', onCanvasContextRestored);
      practiceToggle?.removeEventListener('click', onPracticeToggle);
      $('.tanks-practice-close')?.removeEventListener('click', onPracticeClose);
      $('.tanks-practice-power-grid')?.removeEventListener('click', onPracticePowerClick);
      $('.tanks-practice-add-target')?.removeEventListener('click', onPracticeTargetClick);
      $('.tanks-practice-clear-targets')?.removeEventListener('click', onPracticeClearClick);
      practicePlayerSelect?.removeEventListener('change', onPracticePlayerChange);
      practiceDodgeSlider?.removeEventListener('input', onPracticeDodgeRateChange);
      keys.clear();
    }
  };
}

export { startTanksGame, drawTanksPreview, getMapDimensions, MAP_SIZES, CONTROL_PROFILES, maxLocalPlayersForTeams, requiredTeamBotCount };
