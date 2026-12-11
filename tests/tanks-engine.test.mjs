import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

let source = await readFile(new URL('../src/tanks-game.js', import.meta.url), 'utf8');
source = source.replace('export const PALETTES =', 'const PALETTES =');
source = source.replace(/\nexport \{[^}]+\};\s*$/, '');
source += '\nexport { createMaze, getMapDimensions, MAP_SIZES, findMazeCellPath, getMazeRouteField, findWallHit, findBankShotAngle, traceLaserPath, laserPathLength, chooseGroupedTeamSpawnCells, choosePayloadSpawnCells, payloadCaptureState, payloadSpeedForPlayers, payloadProgressForTeam, payloadTrackGeometry, payloadPointAtDistance, hillBoundsForCell, flagDefenderPatrolPoint, maxLocalPlayersForTeams, requiredTeamBotCount, powerupSpawnRate, speedBoostScale, chooseSoccerSpawnCells, soulSpawnPockets, soulTeamSpawnPockets, chooseSoulSpawnCells, chooseSoulTeamSpawnCells, tankMaxSpeed, resultEntriesForMatch, resultDisplayName, resultWinnerLabel, playerResultCardScore, awardTeamPoints, shotTimingFor, survivalBotsForWave, survivalFacingAngle, SOLO_SHOOT_KEY_CODES, rocketBlastVictims, markRocketDestroyed, rocketAimPoint, ROCKET_TURN_RATE, protectSoccerBotKickX, soccerApproachPoint, soccerBotRole, advanceSoccerSpin, soccerSurfacePoint, botPowerupPriority, objectiveBotAimScale, BOT_TUNING };\n';
const engineUrl = `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const engine = await import(engineUrl);

function assertMazeStructure(maze) {
  assert.equal(maze.grid.length, maze.rows);
  assert.ok(maze.grid.every((row) => row.length === maze.cols));
  for (let row = 0; row < maze.rows; row += 1) {
    for (let col = 0; col < maze.cols; col += 1) {
      const cell = maze.grid[row][col];
      if (col < maze.cols - 1) assert.equal(cell.right, maze.grid[row][col + 1].left);
      if (row < maze.rows - 1) assert.equal(cell.bottom, maze.grid[row + 1][col].top);
    }
  }
}

test('all map sizes and match-scale layouts generate connected, symmetric mazes', () => {
  let seed = 101;
  for (const sizeName of Object.keys(engine.MAP_SIZES)) {
    for (const players of [2, 8, 25]) {
      for (const mode of ['battle', 'objective', 'soccer', 'payload']) {
        const payload = mode === 'payload';
        const maze = engine.createMaze(sizeName, seed++, players, mode === 'objective' || payload,
          mode === 'soccer', false, false, false, false, payload);
        assertMazeStructure(maze);
        if (mode === 'soccer') {
          for (let row = 0; row < maze.rows; row += 1) {
            for (let col = 0; col < maze.cols; col += 1) {
              const cell = maze.grid[row][col];
              assert.equal(cell.top, row === 0);
              assert.equal(cell.right, col === maze.cols - 1);
              assert.equal(cell.bottom, row === maze.rows - 1);
              assert.equal(cell.left, col === 0);
            }
          }
        }
        const start = { col: 0, row: 0 };
        const field = engine.getMazeRouteField(maze, start);
        assert.ok([...field.distances].every((distance) => distance >= 0), `${sizeName}/${players}/${mode} disconnected`);
        assert.equal(engine.getMazeRouteField(maze, start), field, 'route field should be reused for a repeated source cell');
        const goal = { col: maze.cols - 1, row: maze.rows - 1 };
        const path = engine.findMazeCellPath(maze, start, goal);
        assert.ok(path?.length > 1);
        assert.deepEqual(path[0], start);
        assert.deepEqual(path.at(-1), goal);
        for (let index = 1; index < path.length; index += 1) {
          assert.equal(Math.abs(path[index].col - path[index - 1].col)
            + Math.abs(path[index].row - path[index - 1].row), 1);
        }
      }
    }
  }
});

test('mirrored objective and soccer maps remain connected across varied seeds', () => {
  for (let seed = 1; seed <= 120; seed += 1) {
    const sizeName = seed % 2 ? 'classic' : 'large';
    const players = seed % 3 ? 8 : 25;
    const soccer = seed % 2 === 0;
    const maze = engine.createMaze(sizeName, seed * 7919, players, !soccer, soccer);
    const field = engine.getMazeRouteField(maze, { col: 0, row: 0 });
    assert.ok([...field.distances].every((distance) => distance >= 0), `${sizeName}/${players}/${seed}`);
  }
});

test('Flag Capture keeps connected layouts while opening fewer extra passages', () => {
  const internalWalls = (maze) => {
    let count = 0;
    for (let row = 0; row < maze.rows; row += 1) {
      for (let col = 0; col < maze.cols; col += 1) {
        if (col < maze.cols - 1 && maze.grid[row][col].right) count += 1;
        if (row < maze.rows - 1 && maze.grid[row][col].bottom) count += 1;
      }
    }
    return count;
  };
  for (let seed = 1; seed <= 40; seed += 1) {
    const openMap = engine.createMaze('tiny', seed, 8, true);
    const flagMap = engine.createMaze('tiny', seed, 8, true, false, false, false, false, true);
    assert.ok(internalWalls(flagMap) >= internalWalls(openMap), `Flag Capture has fewer walls at seed ${seed}`);
    const routes = engine.getMazeRouteField(flagMap, { col: 0, row: 0 });
    assert.ok([...routes.distances].every((distance) => distance >= 0), `Flag Capture disconnected at seed ${seed}`);
  }
});

test('Payload keeps the central two-entry keep connected across seeds', () => {
  for (let seed = 1; seed <= 36; seed += 1) {
    const maze = engine.createMaze('tiny', seed * 3181, 8, true, false, false, false, false, false, true);
    assertMazeStructure(maze);
    assert.equal(maze.payloadMode, true);
    const centerRow = Math.floor(maze.rows / 2);
    const keepWidth = maze.cols % 2 ? 5 : 6;
    const keepHeight = maze.rows % 2 ? 3 : 2;
    const leftCol = Math.max(1, Math.floor((maze.cols - keepWidth) / 2));
    const rightCol = Math.min(maze.cols - 2, leftCol + keepWidth - 1);
    const topRow = Math.max(1, Math.floor((maze.rows - keepHeight) / 2));
    const bottomRow = Math.min(maze.rows - 2, topRow + keepHeight - 1);
    const entranceRows = maze.rows % 2 ? [centerRow] : [centerRow - 1, centerRow];
    for (let col = leftCol; col <= rightCol; col += 1) {
      assert.equal(maze.grid[topRow][col].top, true);
      assert.equal(maze.grid[bottomRow][col].bottom, true);
    }
    for (let row = topRow; row <= bottomRow; row += 1) {
      assert.equal(maze.grid[row][leftCol].left, !entranceRows.includes(row));
      assert.equal(maze.grid[row][rightCol].right, !entranceRows.includes(row));
    }
    const routes = engine.getMazeRouteField(maze, { col: 0, row: 0 });
    assert.ok([...routes.distances].every((distance) => distance >= 0), `Payload disconnected at seed ${seed}`);
  }
});

test('Payload always uses the 4v4 arena and keeps both corner spawn groups clear of the cart', () => {
  const maze = engine.createMaze('tiny', 717, 8, true, false, false, false, false, false, true);
  const route = engine.payloadTrackGeometry(maze);
  const objective = engine.payloadPointAtDistance(route, route.midpoint);
  for (const players of [2, 4, 6, 8]) {
    const sameSize = engine.createMaze('tiny', 717, players, true, false, false, false, false, false, true);
    assert.equal(sameSize.cols, maze.cols);
    assert.equal(sameSize.rows, maze.rows);
  }
  for (const teamSize of [1, 2, 3, 4]) {
    const spawns = engine.choosePayloadSpawnCells(maze, teamSize);
    assert.equal(spawns.length, teamSize * 2);
    for (const team of [0, 1]) {
      const members = spawns.filter((spawn) => spawn.teamIndex === team);
      assert.equal(members.length, teamSize);
      const corner = team === 0 ? route.startCorner : route.endCorner;
      assert.ok(members.every(({ col }) => corner.x === 'left' ? col < maze.cols / 2 : col >= maze.cols / 2));
      assert.ok(members.every(({ row }) => corner.y === 'top' ? row < maze.rows / 2 : row >= maze.rows / 2));
    }
    assert.ok(spawns.every(({ col, row }) => Math.hypot(
      maze.left + (col + .5) * maze.cell - objective.x,
      maze.top + (row + .5) * maze.cell - objective.y
    ) >= maze.cell * 1.72), 'no team starts inside the initial Payload control ring');
  }
});

test('Payload control follows the largest team and only ties stop it', () => {
  assert.deepEqual(engine.payloadCaptureState([]), { teamIndex: null, contested: false });
  assert.deepEqual(engine.payloadCaptureState([0, 0, 0]), { teamIndex: 0, contested: false });
  assert.deepEqual(engine.payloadCaptureState([0, 0, 0, 1]), { teamIndex: 0, contested: false });
  assert.deepEqual(engine.payloadCaptureState([0, 1, 1]), { teamIndex: 1, contested: false });
  assert.deepEqual(engine.payloadCaptureState([0, 1]), { teamIndex: null, contested: true });
  assert.deepEqual(engine.payloadCaptureState([0, 0, 1, 1]), { teamIndex: null, contested: true });
  assert.equal(engine.payloadSpeedForPlayers(1), 17.5);
  assert.equal(engine.payloadSpeedForPlayers(4), 28);
  assert.equal(engine.payloadSpeedForPlayers(1, 150), 26.25);
  assert.equal(engine.payloadSpeedForPlayers(4, 50), 14);
  assert.equal(engine.payloadProgressForTeam(50, 50, 0, 100, 0), 0);
  assert.equal(engine.payloadProgressForTeam(100, 50, 0, 100, 0), 100);
  assert.equal(engine.payloadProgressForTeam(0, 50, 0, 100, 1), 100);
});

test('Payload route uses mirrored right-angle switchbacks and cart points follow its distance', () => {
  const maze = engine.createMaze('tiny', 887, 8, true, false, false, false, false, false, true);
  const route = engine.payloadTrackGeometry(maze);
  assert.ok(route.points.length > 100);
  assert.ok(route.length > maze.width * 1.7, 'route winds well beyond a straight crossing');
  assert.ok(Math.max(...route.points.map((point) => point.y))
    - Math.min(...route.points.map((point) => point.y)) > maze.height * .65);
  for (let index = 1; index < route.points.length; index += 1) {
    const dx = Math.abs(route.points[index].x - route.points[index - 1].x);
    const dy = Math.abs(route.points[index].y - route.points[index - 1].y);
    assert.ok(dx < 1e-8 || dy < 1e-8, 'every track segment is horizontal or vertical');
  }
  for (const distance of [route.start, route.midpoint, route.end]) {
    const point = engine.payloadPointAtDistance(route, distance);
    assert.ok(point.x >= maze.left && point.x <= maze.left + maze.width);
    assert.ok(point.y >= maze.top && point.y <= maze.top + maze.height);
    assert.ok(Number.isFinite(point.angle));
  }
  assert.equal(engine.payloadProgressForTeam(route.midpoint, route.midpoint, route.start, route.end, 0), 0);
  assert.equal(engine.payloadProgressForTeam(route.end, route.midpoint, route.start, route.end, 0), 100);
  assert.equal(engine.payloadProgressForTeam(route.start, route.midpoint, route.start, route.end, 1), 100);
});

test('Payload route templates support independent horizontal and vertical inversion', () => {
  const options = { left: 0, top: 0, width: 1000, height: 500, rows: 6, cols: 12, cell: 80 };
  const routes = [0, 16, 32, 48].map((seed) => engine.payloadTrackGeometry({ ...options,
    payloadRouteVariant: (seed >>> 2) & 1, payloadFlipX: Boolean(seed & 0x10), payloadFlipY: Boolean(seed & 0x20) }));
  assert.deepEqual(routes.map((route) => `${route.startCorner.x}-${route.startCorner.y}`),
    ['left-bottom', 'right-bottom', 'left-top', 'right-top']);
  assert.ok(routes.every((route) => route.endCorner.x !== route.startCorner.x
    && route.endCorner.y !== route.startCorner.y));
});

test('bots can calculate a legal ricochet shot when walls block a direct path', () => {
  const maze = engine.createMaze('tiny', 1, 8, false);
  const shooter = { x: maze.left + 11.5 * maze.cell, y: maze.top + 4.5 * maze.cell, radius: 18 };
  const target = { x: maze.left + 8.5 * maze.cell, y: maze.top + 1.5 * maze.cell, radius: 18 };
  const blocker = engine.findWallHit({ ...shooter, radius: 5 }, target.x - shooter.x, target.y - shooter.y, maze);
  assert.ok(blocker && blocker.time < .99, 'direct line is blocked');
  assert.ok(Number.isFinite(engine.findBankShotAngle(shooter, target, maze)), 'bot finds a wall bank toward the target');
});

test('Gladiator hill remains square and is slightly larger', () => {
  const bounds = engine.hillBoundsForCell(100);
  assert.equal(bounds.halfWidth, 187.5);
  assert.equal(bounds.halfHeight, 187.5);
});

test('Flag Capture defender patrol pushes forward with its team and falls back under threat', () => {
  const home = { x: 0, y: 0 };
  const center = { x: 100, y: 0 };
  const cell = 10;
  const fallback = engine.flagDefenderPatrolPoint(home, center, 0, cell, 0);
  const advanced = engine.flagDefenderPatrolPoint(home, center, 30, cell, 0);
  const threatened = engine.flagDefenderPatrolPoint(home, center, 30, cell, 0, 0, true);
  assert.ok(advanced.x > fallback.x);
  assert.ok(threatened.x < fallback.x);
});

test('Flag Capture fills open team slots with bots while allowing local solo and group play', () => {
  assert.equal(engine.maxLocalPlayersForTeams(2, 1), 2);
  assert.equal(engine.maxLocalPlayersForTeams(2, 2), 3);
  assert.equal(engine.requiredTeamBotCount(2, 1, 1), 1);
  assert.equal(engine.requiredTeamBotCount(2, 2, 1), 3);
  assert.equal(engine.requiredTeamBotCount(2, 2, 3), 1);
  assert.equal(engine.requiredTeamBotCount(2, 4, 3), 5);
  assert.equal(engine.ctfBotShouldPrioritizeObjective(1, false, true), true);
  assert.equal(engine.ctfBotShouldPrioritizeObjective(1, true, true), false);
  assert.equal(engine.ctfBotShouldPrioritizeObjective(2, false, true), false);
});

test('tank-colored bullets are opt-in and piercing lasers only hit each opponent once', () => {
  const tank = { paletteIndex: 3 };
  assert.equal(engine.projectileColorFor(tank, false), null, 'dark gray remains the default shot color');
  assert.equal(engine.projectileColorFor(tank, true), '#e68b32', 'colored bullets use the shooter palette');
  const bullet = { type: 'laser', owner: 0, originalOwner: 0, hitPlayers: [1] };
  const shooter = { teamId: 'blue' };
  assert.equal(engine.projectileCanHitTank(bullet, 0, {}, shooter), false, 'a shot never hits its owner');
  assert.equal(engine.projectileCanHitTank(bullet, 1, {}, shooter), false, 'a piercing laser cannot double-hit one tank');
  assert.equal(engine.projectileCanHitTank(bullet, 2, { teamId: 'red' }, shooter), true, 'the same laser can hit another opponent');
  assert.equal(engine.projectileCanHitTank(bullet, 3, { teamId: 'blue' }, shooter), false, 'team shots remain safe');
  assert.equal(engine.projectileCanHitTank(bullet, 4, { spawnProtection: 1 }, shooter), false, 'spawn protection remains effective');
});

test('power-up spawn chance accounts for the full roster in every mode', () => {
  assert.equal(engine.powerupSpawnRate(1), 1.02);
  assert.equal(engine.powerupSpawnRate(24), 1.48);
  assert.equal(engine.powerupSpawnRate(0, true), 4 / 3);
  assert.ok(Math.abs(engine.powerupSpawnRate(6, true) - (4 / 3) * 1.12) < 1e-12);
});

test('movement settings change tank speed, flag speed, and Speed power-up strength', () => {
  const map = { movementScale: 1 };
  assert.equal(engine.tankMaxSpeed({}, map), 198);
  assert.equal(engine.tankMaxSpeed({ movementSpeedMultiplier: 1.25 }, map), 247.5);
  assert.ok(Math.abs(engine.tankMaxSpeed({ carryingFlag: true }, map) - 168.3) < 1e-9);
  assert.ok(Math.abs(engine.tankMaxSpeed({ movementSpeedMultiplier: 1.2, carryingFlag: true, flagSpeedMultiplier: .7 }, map) - 166.32) < 1e-9);
  assert.equal(engine.speedBoostScale(125), 1.25);
  assert.equal(engine.speedBoostScale(300), 2);
});

test('Soul Hunter FFA bases keep a full grid cell between every pair', () => {
  for (const players of [1, 2, 4, 9, 24, 27]) {
    const maze = engine.createMaze('tiny', players * 313, players, false, false, false, true);
    const bases = engine.chooseSoulSpawnCells(maze, players);
    assert.equal(bases.length, players);
    for (const base of bases) {
      assert.ok(base.col > 0 && base.col < maze.cols - 1);
      assert.ok(base.row > 0 && base.row < maze.rows - 1);
    }
    for (let left = 0; left < bases.length; left += 1) {
      for (let right = left + 1; right < bases.length; right += 1) {
        const separation = Math.max(Math.abs(bases[left].col - bases[right].col), Math.abs(bases[left].row - bases[right].row));
        assert.ok(separation >= 2, `FFA bases ${left} and ${right} are adjacent for ${players} players`);
      }
    }
  }
});

test('Soul Hunter Duos bases and team spawn pockets use the four outer corners', () => {
  const maze = engine.createMaze('tiny', 1122, 8, false, false, false, true, true);
  const pockets = engine.soulTeamSpawnPockets(maze);
  assert.deepEqual(pockets.map(({ base }) => base), [
    { col: 0, row: 0 }, { col: maze.cols - 1, row: 0 },
    { col: maze.cols - 1, row: maze.rows - 1 }, { col: 0, row: maze.rows - 1 }
  ]);
  const spawns = engine.chooseSoulTeamSpawnCells(maze, 4, 2);
  assert.equal(spawns.length, 8);
  for (let team = 0; team < 4; team += 1) {
    const base = pockets[team].base;
    assert.ok(spawns.filter((spawn) => spawn.teamIndex === team).every((spawn) =>
      spawn.teamSpawnCol === base.col && spawn.teamSpawnRow === base.row));
  }
});

test('Soul weight is adjustable, Flag carriers move slower, and result cards label bots', () => {
  assert.equal(engine.tankMaxSpeed({ carryingFlag: false }, {}), 198);
  assert.equal(engine.tankMaxSpeed({ carryingFlag: true }, {}), 198 * .85);
  assert.ok(Math.abs(engine.tankMaxSpeed({ carriedSouls: 2 }, {}, 10) - (198 * .9 ** 2)) < 1e-9);
  const lineup = [{ isBot: false }, { isBot: true }, { isBot: false }, { isBot: true }];
  assert.deepEqual(engine.resultEntriesForMatch(lineup, true).map(({ index }) => index), [0, 2]);
  assert.deepEqual(engine.resultEntriesForMatch(lineup, false).map(({ index }) => index), [0, 1, 2, 3]);
  assert.equal(engine.resultDisplayName(lineup[0], 0, 2), 'PLAYER 1');
  assert.equal(engine.resultDisplayName({ isBot: true }, 2, 2), 'BOT 1');
  assert.equal(engine.resultWinnerLabel(lineup[0], 0, 2), 'PLAYER 1 WINS');
  assert.equal(engine.resultWinnerLabel(lineup[1], 1, 1), 'BOT 1 WINS');
  assert.equal(engine.resultWinnerLabel(lineup[3], 3, 1), 'BOT 3 WINS');
});

test('reload duration is adjustable and Rapid Fire halves both cooldown times', () => {
  assert.deepEqual(engine.shotTimingFor(null, .34), { shotCooldown: .34, reloadSeconds: 2 });
  assert.deepEqual(engine.shotTimingFor(null, .34, 3, true), { shotCooldown: .34, reloadSeconds: 3 });
  assert.deepEqual(engine.shotTimingFor('rapid', .34, 3, true), { shotCooldown: .17, reloadSeconds: 1.5 });
  assert.deepEqual(engine.shotTimingFor('rapid', .34, 1.7, true), { shotCooldown: .17, reloadSeconds: .85 });
  assert.deepEqual(engine.shotTimingFor('rapid', .34, .1, false), { shotCooldown: 0, reloadSeconds: .05 });
  assert.deepEqual(engine.shotTimingFor(null, .34, 5, true), { shotCooldown: .34, reloadSeconds: 5 });
});

test('result card scores use the individual player contribution', () => {
  assert.deepEqual(engine.playerResultCardScore({ points: 65, flagsCaptured: 1 }, 'ctf'), { value: 65, label: 'POINTS' });
  assert.deepEqual(engine.playerResultCardScore({ points: 15, hillSeconds: 3 }, 'hill'), { value: 15, label: 'POINTS' });
  assert.deepEqual(engine.playerResultCardScore({ roundsWon: 2 }, 'battle'), { value: 2, label: 'ROUNDS' });
  assert.deepEqual(engine.playerResultCardScore({ kills: 9 }, 'survival'), { value: 9, label: 'KILLS' });
  const scores = [0, 0];
  const matchStats = [{ points: 0 }, { points: 0 }];
  engine.awardTeamPoints(scores, matchStats, 0, 50, 1);
  assert.deepEqual(scores, [50, 0]);
  assert.deepEqual(matchStats, [{ points: 0 }, { points: 50 }]);
});

test('player-scaled maps grow while preserving a valid arena size', () => {
  const small = engine.getMapDimensions('tiny', 2);
  const crowded = engine.getMapDimensions('tiny', 25);
  assert.ok(crowded.cols > small.cols);
  assert.ok(crowded.rows > small.rows);
  assert.ok(crowded.cols <= 20 && crowded.rows <= 10);
});

test('soccer and corner-team spawns stay within the maze and form full teams', () => {
  const maze = engine.createMaze('tiny', 77, 8, true, true);
  for (const teamSize of [1, 2, 3, 4]) {
    const soccer = engine.chooseSoccerSpawnCells(maze, teamSize);
    assert.equal(soccer.length, teamSize * 2);
    assert.deepEqual(new Set(soccer.map((spawn) => spawn.teamIndex)), new Set([0, 1]));
    assert.ok(soccer.every((spawn) => spawn.col >= 0 && spawn.col < maze.cols && spawn.row >= 0 && spawn.row < maze.rows));
    assert.ok(soccer.filter((spawn) => spawn.teamIndex === 0).every((spawn) => spawn.col < maze.cols / 2));
    assert.ok(soccer.filter((spawn) => spawn.teamIndex === 1).every((spawn) => spawn.col >= maze.cols / 2));
  }
  const teams = engine.chooseGroupedTeamSpawnCells(maze, 4, 3);
  assert.equal(teams.length, 12);
  assert.deepEqual([...new Set(teams.map((spawn) => spawn.teamIndex))].sort(), [0, 1, 2, 3]);
  assert.ok(teams.every((spawn) => spawn.col >= 0 && spawn.col < maze.cols && spawn.row >= 0 && spawn.row < maze.rows));
});

test('Soccer bots cannot kick the ball toward their own goal', () => {
  assert.equal(engine.protectSoccerBotKickX(0, -72), 0);
  assert.equal(engine.protectSoccerBotKickX(1, 72), 0);
  assert.equal(engine.protectSoccerBotKickX(0, 72), 72);
  assert.equal(engine.protectSoccerBotKickX(1, -72), -72);
});

test('Soccer bot approach points line up behind the ball toward goal center', () => {
  const approach = engine.soccerApproachPoint(100, 80, 200, 80, 35);
  assert.deepEqual(approach, { x: 65, y: 80 });
  const offset = engine.soccerApproachPoint(100, 80, 200, 80, 35, 12);
  assert.deepEqual(offset, { x: 65, y: 92 });
});

test('the first Soccer bot on a full team remains a goalkeeper while others attack', () => {
  assert.equal(engine.soccerBotRole(0, 2), 'goalkeeper');
  assert.equal(engine.soccerBotRole(0, 4), 'goalkeeper');
  assert.equal(engine.soccerBotRole(1, 2), 'striker');
  assert.equal(engine.soccerBotRole(0, 1), 'striker');
});

test('Soccer ball panels roll around the travel axis and project across a sphere', () => {
  const ball = { radius: 30, vx: 120, vy: 0, orientation: { x: 0, y: 0, z: 0, w: 1 } };
  const atRest = engine.soccerSurfacePoint(ball, 0, 0);
  engine.advanceSoccerSpin(ball, .25);
  const rolling = engine.soccerSurfacePoint(ball, 0, 0);
  assert.deepEqual(atRest, { x: 0, y: 0, z: 30 });
  assert.ok(Math.abs(rolling.x) > 1);
  assert.ok(rolling.z < 30 && rolling.z > 0);
});

test('bots use the fixed hard-mode reaction, aim, and firing settings', () => {
  assert.ok(engine.BOT_TUNING.thinkMax <= .17);
  assert.ok(engine.BOT_TUNING.dodgeMax <= .12);
  assert.ok(engine.BOT_TUNING.aimMin >= .23);
  assert.equal(engine.BOT_TUNING.fireChance, .97);
  assert.equal(engine.BOT_TUNING.sprayChance, .5);
});

test('objective-mode bots use slightly tighter aim without changing Battle aim', () => {
  assert.equal(engine.objectiveBotAimScale('battle'), 1);
  for (const mode of ['ctf', 'payload', 'soul']) assert.equal(engine.objectiveBotAimScale(mode), .9);
});

test('bots prefer useful powerups and deprioritize duplicates and rapid fire', () => {
  const emptyTank = { shieldCharges: 0, power: null, powerQueue: [] };
  assert.ok(engine.botPowerupPriority('shield', emptyTank) > engine.botPowerupPriority('rapid', emptyTank));
  assert.ok(engine.botPowerupPriority('rocket', emptyTank) > engine.botPowerupPriority('rapid', emptyTank));
  assert.ok(engine.botPowerupPriority('rapid', emptyTank) > 0);
  assert.ok(engine.botPowerupPriority('rapid', { ...emptyTank, powerQueue: [{ type: 'rapid' }] })
    < engine.botPowerupPriority('rapid', emptyTank));
  assert.equal(engine.botPowerupPriority('speed', { speedBoost: true }), 0);
});

test('laser preview is bounded to the configured eight-cell range', () => {
  const maze = engine.createMaze('classic', 421, 4);
  const tank = { x: maze.left + maze.width / 2, y: maze.top + maze.height / 2, angle: .37, radius: 13 };
  const path = engine.traceLaserPath(tank, maze);
  assert.ok(path.length >= 2);
  assert.ok(engine.laserPathLength(path) <= maze.cell * 8 + 5);
});

test('survival wave counts follow the configured human team size and cap safely', () => {
  assert.equal(engine.survivalBotsForWave(1, 1), 2);
  assert.equal(engine.survivalBotsForWave(2, 1), 3);
  assert.equal(engine.survivalBotsForWave(1, 2), 2);
  assert.equal(engine.survivalBotsForWave(2, 2), 4);
  assert.equal(engine.survivalBotsForWave(20, 3), 24);
});

test('Survival spawns face the opposing team and solo players get alternate fire keys', () => {
  const humanFacing = engine.survivalFacingAngle(20, 50, [{ x: 220, y: 40 }, { x: 220, y: 60 }]);
  const botFacing = engine.survivalFacingAngle(220, 50, [{ x: 20, y: 50 }]);
  assert.ok(Math.abs(humanFacing) < .001, 'human spawn faces the bot group');
  assert.ok(Math.abs(Math.abs(botFacing) - Math.PI) < .001, 'bot spawn faces the human group');
  assert.deepEqual([...engine.SOLO_SHOOT_KEY_CODES].sort(), ['Enter', 'ShiftLeft', 'ShiftRight', 'Space'].sort());
});

test('Hard Survival doubles solo, duo, and trio waves, up to 48 bots', () => {
  assert.equal(engine.survivalBotsForWave(1, 1, true), 4);
  assert.equal(engine.survivalBotsForWave(1, 2, true), 4);
  assert.equal(engine.survivalBotsForWave(1, 3, true), 6);
  assert.equal(engine.survivalBotsForWave(20, 3, true), 48);
});

test('rocket blasts hit nearby enemies but spare the shooter and their teammates', () => {
  const tanks = [
    { x: 0, y: 0, radius: 10, teamId: 'red' },
    { x: 35, y: 0, radius: 10, teamId: 'red' },
    { x: 35, y: 0, radius: 10, teamId: 'blue' },
    { x: 45, y: 0, radius: 10, teamId: 'green' },
    { x: 90, y: 0, radius: 10, teamId: 'purple' },
    { x: 5, y: 0, radius: 10, teamId: 'yellow', exploding: true }
  ];
  const rocket = { x: 0, y: 0, owner: 0, originalOwner: 0 };
  assert.deepEqual(engine.rocketBlastVictims(tanks, rocket), [2, 3]);
});

test('shooting down a rocket only hits the shooter when they are in blast range', () => {
  const tanks = [
    { x: 0, y: 0, radius: 10, teamId: 'red' },
    { x: 35, y: 0, radius: 10, teamId: 'red' },
    { x: 50, y: 0, radius: 10, teamId: 'blue' },
    { x: 80, y: 0, radius: 10, teamId: 'green' },
    { x: 45, y: 0, radius: 10, teamId: 'purple' },
    { x: 5, y: 0, radius: 10, teamId: 'yellow', exploding: true }
  ];
  const rocket = { x: 0, y: 0, owner: 0, originalOwner: 0 };
  assert.deepEqual(engine.rocketBlastVictims(tanks, rocket, 38, 4), [4]);
});

test('a rocket detonates on its first valid bullet hit', () => {
  const rocket = { x: 0, y: 0, dead: false };
  assert.equal(engine.markRocketDestroyed(rocket, 24, 31), true);
  assert.deepEqual(rocket, { x: 24, y: 31, dead: true });
  assert.equal(engine.markRocketDestroyed(rocket, 90, 90), false);
  assert.deepEqual(rocket, { x: 24, y: 31, dead: true });
});

test('homing rockets aim slightly behind and beside moving tanks', () => {
  assert.ok(engine.ROCKET_TURN_RATE < 3, 'homing turns more gently than the previous tracking rate');
  const target = { x: 100, y: 120, vx: 0, vy: 200, radius: 18 };
  const aim = engine.rocketAimPoint(target, 1);
  assert.ok(aim.y < target.y, 'rocket follows behind a target moving downward');
  assert.ok(aim.x < target.x, 'rocket aims to the side instead of the exact center');
  assert.ok(Math.hypot(target.x - aim.x, target.y - aim.y) > target.radius + 7,
    'aim point falls outside the combined tank and rocket collision radius');
});

test('swept projectile collision detects outer walls before a bullet exits the map', () => {
  const maze = engine.createMaze('tiny', 910, 2);
  const bullet = { x: maze.left + maze.cell / 2, y: maze.top + maze.cell / 2, radius: 5 };
  const hit = engine.findWallHit(bullet, -maze.cell, 0, maze);
  assert.ok(hit);
  assert.ok(hit.time >= 0 && hit.time <= 1);
  assert.equal(hit.nx, 1);
});
