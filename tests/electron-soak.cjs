const assert = require('node:assert/strict');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');

app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let windowRef;
let failures = [];

async function evaluate(script) {
  if (!windowRef || windowRef.isDestroyed() || windowRef.webContents.isCrashed()) {
    throw new Error('The Tanks window or renderer exited during the soak run.');
  }
  return windowRef.webContents.executeJavaScript(script, true);
}

async function waitFor(script, timeoutMs = 5000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (await evaluate(script)) return;
    await pause(50);
  }
  throw new Error(`Timed out waiting for: ${script}`);
}

async function startMode(mode) {
  await evaluate(`document.querySelector('[data-game="${mode}"]').click()`);
  await evaluate(`document.getElementById('startButton').click()`);
  await waitFor("document.querySelector('.tanks-canvas') && !document.getElementById('otherGameScreen').classList.contains('is-hidden')");
  assert.ok(await evaluate("document.querySelector('.tanks-canvas').getAttribute('aria-label').includes('Press P')"),
    `${mode}: accessible canvas hint mentions the pause shortcut`);
  assert.equal(await evaluate("document.getElementById('otherMute').getAttribute('aria-keyshortcuts')"), 'M',
    `${mode}: mute button exposes its keyboard shortcut`);
  await evaluate("localStorage.removeItem('tanks.setup.preferences.v1')");
  await evaluate("document.querySelector('.tanks-canvas').dispatchEvent(new MouseEvent('click', { bubbles: true }))");
  assert.equal(await evaluate("localStorage.getItem('tanks.setup.preferences.v1')"), null,
    `${mode}: gameplay clicks do not write setup preferences`);
  const shouldShowTimer = ['hill', 'ctf', 'soul'].includes(mode);
  assert.equal(await evaluate("document.getElementById('otherGameClock').hidden"), !shouldShowTimer,
    `${mode}: timer is shown below the game name only when the mode has a time limit`);
  if (shouldShowTimer) {
    assert.equal(await evaluate("document.getElementById('otherGameClock').textContent"), '3:00',
      `${mode}: selected timer appears in the top bar`);
  }
  if (mode === 'ctf') {
    assert.equal(await evaluate("document.querySelector('.tanks-game').dataset.humanPlayers"), '1',
      'Flag Capture Solo starts with the selected single local player');
    assert.equal(await evaluate("document.querySelector('.tanks-game').dataset.botCount"), '1',
      'Flag Capture fills the opposing solo slot with a bot');
  }
  if (mode === 'payload') {
    assert.equal(await evaluate("document.querySelectorAll('.tanks-player').length"), 2,
      'Payload has one progress card for each team');
    assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('.tanks-player-score')).map(node => node.textContent)"), ['0%', '0%'],
      'Payload progress starts at the midpoint');
  }
  await pause(3200);
  await evaluate("document.getElementById('soundVolume').value = '0'; document.getElementById('soundVolume').dispatchEvent(new Event('input', { bubbles: true }))");
  const soundBeforeShortcut = await evaluate("document.getElementById('otherMute').getAttribute('aria-pressed')");
  await evaluate("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', bubbles: true }))");
  await waitFor(`document.getElementById('otherMute').getAttribute('aria-pressed') !== ${JSON.stringify(soundBeforeShortcut)}`);
  assert.equal(await evaluate("document.getElementById('soundVolume').value"), '45',
    `${mode}: restoring sound also restores a visible volume level`);
  await evaluate("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', bubbles: true }))");
  await waitFor(`document.getElementById('otherMute').getAttribute('aria-pressed') === ${JSON.stringify(soundBeforeShortcut)}`);
  const pausedLabel = await evaluate("document.getElementById('otherPause').textContent");
  assert.equal(pausedLabel, 'PAUSE', `${mode}: pause button starts in its ready state`);
  await evaluate("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', bubbles: true }))");
  await waitFor("document.getElementById('otherPause').textContent === 'RESUME'");
  assert.equal(await evaluate("document.getElementById('otherPause').getAttribute('aria-label')"), 'Resume match (P)',
    `${mode}: pause shortcut updates the accessible action`);
  const pauseChoices = await evaluate(`({
    visible: !document.querySelector('.tanks-pause-overlay').classList.contains('is-hidden'),
    continue: document.querySelector('.tanks-pause-continue').textContent,
    menu: document.querySelector('.tanks-pause-menu').textContent
  })`);
  assert.equal(pauseChoices.visible, true, `${mode}: pause menu is visible`);
  assert.equal(pauseChoices.continue, 'CONTINUE', `${mode}: pause menu can resume`);
  assert.equal(pauseChoices.menu, 'BACK TO HOME', `${mode}: pause menu can exit`);
  await evaluate("document.querySelector('.tanks-pause-continue').click()");
  await waitFor("document.getElementById('otherPause').textContent === 'PAUSE'");
  await evaluate("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await waitFor("document.getElementById('otherPause').textContent === 'RESUME'");
  await evaluate("document.querySelector('.tanks-pause-menu').click()");
  await waitFor("document.getElementById('otherGameScreen').classList.contains('is-hidden')");
  assert.equal(await evaluate("document.activeElement.id"), 'startButton', `${mode}: keyboard focus returns to setup`);
}

app.whenReady().then(async () => {
  windowRef = new BrowserWindow({
    show: false,
    width: 1440,
    height: 900,
    webPreferences: { contextIsolation: true, sandbox: true, backgroundThrottling: false }
  });
  windowRef.webContents.setBackgroundThrottling(false);
  windowRef.webContents.on('render-process-gone', (_event, details) => failures.push(`Renderer exited: ${details.reason}`));
  windowRef.webContents.on('console-message', (...args) => {
    const details = args[1];
    const level = typeof details === 'object' ? details.level : args[1];
    const message = typeof details === 'object' ? details.message : args[2];
    if (Number(level) >= 2 && !String(message).includes('Electron Security Warning')
      && !String(message).includes('Tanks canvas context was lost; pausing for recovery')) {
      failures.push(`Renderer console error: ${message}`);
    }
  });

  try {
    await windowRef.loadFile(path.join(__dirname, '..', 'src', 'index.html'));
    await waitFor('Boolean(window.tanksCollection)');
    windowRef.show();
    windowRef.focus();
    await evaluate(`
      localStorage.clear();
      localStorage.setItem('tanks.setup.preferences.v1', JSON.stringify({ bulletReloadSeconds: 3, payloadSpeedPercent: 150 }));
    `);
    await windowRef.loadFile(path.join(__dirname, '..', 'src', 'index.html'));
    await waitFor('Boolean(window.tanksCollection)');
    assert.equal(await evaluate("document.getElementById('reloadTime').value"), '2', 'old default reload setting migrates to 2 seconds');
    assert.equal(await evaluate("document.getElementById('payloadSpeed').value"), '100', 'old 150% Payload setting migrates to new 100% default');
    await evaluate(`
      window.__soakErrors = [];
      window.addEventListener('error', event => window.__soakErrors.push(event.message));
      window.addEventListener('unhandledrejection', event => window.__soakErrors.push(String(event.reason)));
      localStorage.clear();
      document.querySelector('[data-count="1"]').click();
      const volume = document.getElementById('soundVolume');
      volume.value = '42';
      volume.dispatchEvent(new Event('input', { bubbles: true }));
      const reloadTime = document.getElementById('reloadTime');
      reloadTime.value = '1.7';
      reloadTime.dispatchEvent(new Event('input', { bubbles: true }));
      for (const [id, value] of [['tankSpeed', '130'], ['flagCarrierSpeed', '70'], ['speedBoostStrength', '150'], ['payloadSpeed', '125'], ['soulWeight', '9']]) {
        const slider = document.getElementById(id);
        slider.value = value;
        slider.dispatchEvent(new Event('input', { bubbles: true }));
      }
      const cooldown = document.getElementById('shotCooldownToggle');
      if (cooldown.getAttribute('aria-checked') !== 'false') cooldown.click();
      document.getElementById('tankColoredBulletsToggle').click();
    `);
    let preferences = await evaluate("JSON.parse(localStorage.getItem('tanks.setup.preferences.v1'))");
    assert.equal(preferences.players, 1, 'player count is saved');
    assert.equal(preferences.soundVolume, .42, 'sound level is saved');
    assert.equal(preferences.bulletReloadSeconds, 1.7, 'reload time is saved');
    assert.equal(preferences.bulletReloadCustomized, true, 'reload-time preference is marked as customized');
    assert.equal(preferences.tankSpeedPercent, 130, 'tank speed is saved');
    assert.equal(preferences.flagCarrierSpeedPercent, 70, 'flag carrier speed is saved');
    assert.equal(preferences.speedBoostPercent, 150, 'Speed power-up strength is saved');
    assert.equal(preferences.payloadSpeedPercent, 125, 'Payload speed is saved on the new scale');
    assert.equal(preferences.payloadSpeedSettingVersion, 2, 'Payload speed scale version is saved');
    assert.equal(preferences.soulWeightPercent, 9, 'Soul weight setting is saved');
    assert.equal(preferences.shotCooldownEnabled, false, 'shot cooldown toggle is saved');
    assert.equal(preferences.tankColoredBullets, true, 'tank-colored bullet setting is saved');
    await windowRef.loadFile(path.join(__dirname, '..', 'src', 'index.html'));
    await waitFor('Boolean(window.tanksCollection)');
    assert.equal(await evaluate("document.querySelector('[data-count=\"1\"]').classList.contains('selected')"), true, 'player count survives relaunch');
    assert.equal(await evaluate("document.getElementById('soundVolume').value"), '42', 'volume survives relaunch');
    assert.equal(await evaluate("document.getElementById('reloadTime').value"), '1.7', 'reload time survives relaunch');
    assert.equal(await evaluate("document.getElementById('tankSpeed').value"), '130', 'tank speed survives relaunch');
    assert.equal(await evaluate("document.getElementById('flagCarrierSpeed').value"), '70', 'flag carrier speed survives relaunch');
    assert.equal(await evaluate("document.getElementById('speedBoostStrength').value"), '150', 'Speed power-up strength survives relaunch');
    assert.equal(await evaluate("document.getElementById('payloadSpeed').value"), '125', 'Payload speed survives relaunch');
    assert.equal(await evaluate("document.getElementById('soulWeight').value"), '9', 'Soul weight survives relaunch');
    assert.equal(await evaluate("document.querySelectorAll('.range-default-mark').length"), 9, 'every Settings slider marks its default');
    assert.equal(await evaluate("document.getElementById('shotCooldownToggle').getAttribute('aria-checked')"), 'false', 'shot cooldown setting survives relaunch');
    assert.equal(await evaluate("document.getElementById('tankColoredBulletsToggle').getAttribute('aria-checked')"), 'true', 'bullet-color setting survives relaunch');
    await evaluate("document.getElementById('soundSetup').click()");
    assert.equal(await evaluate("document.getElementById('soundSetup').getAttribute('aria-pressed')"), 'true', 'mute button updates its state');
    await evaluate("document.getElementById('soundSettingsToggle').click()");
    assert.equal(await evaluate("document.getElementById('soundSetup').getAttribute('aria-pressed')"), 'false', 'settings can restore sound');
    await evaluate("document.getElementById('settingsNav').click()");
    assert.equal(await evaluate("document.activeElement.id"), 'settingsBack', 'Settings opens with focus on Back');
    await evaluate("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
    assert.equal(await evaluate("document.activeElement.id"), 'settingsNav', 'Escape returns focus to the Settings button');
    await evaluate("document.getElementById('resetGameplaySettings').click()");
    assert.equal(await evaluate("document.getElementById('reloadTime').value"), '2', 'reset restores the new 2-second reload default');
    assert.equal(await evaluate("document.getElementById('tankColoredBulletsToggle').getAttribute('aria-checked')"), 'false', 'reset restores gray bullets');
    assert.equal(await evaluate("document.getElementById('payloadSpeed').value"), '100', 'reset restores default Payload speed');
    assert.equal(await evaluate("document.getElementById('soulWeight').value"), '5', 'reset restores default Soul weight');

    for (const mode of ['battle', 'survival', 'hill', 'ctf', 'soul', 'payload']) await startMode(mode);

    for (const [players, expectedBots] of [[1, 4], [2, 4], [3, 6]]) {
      await evaluate(`
        document.querySelector('[data-game="survival"]').click();
        document.querySelector('[data-count="${players}"]').click();
        document.querySelector('[data-survival-difficulty="hard"]').click();
        document.getElementById('startButton').click();
      `);
      await waitFor("document.querySelector('.tanks-game[data-mode=\"survival\"]')");
      assert.equal(await evaluate("document.querySelector('.tanks-game').dataset.humanPlayers"), String(players),
        `Hard Survival supports ${players} local player${players === 1 ? '' : 's'}`);
      assert.equal(await evaluate("document.querySelector('.tanks-game').dataset.botCount"), String(expectedBots),
        `Hard Survival starts ${players} player${players === 1 ? '' : 's'} with twice the normal bot count`);
      await evaluate("document.getElementById('otherBack').click()");
      await waitFor("document.getElementById('otherGameScreen').classList.contains('is-hidden')");
    }

    await evaluate(`
      document.querySelector('[data-game="practice"]').click();
      document.querySelector('[data-practice-mode="battle"]').click();
      document.querySelector('[data-count="1"]').click();
      document.getElementById('startButton').click();
    `);
    await waitFor("document.querySelector('.tanks-game[data-practice=\"true\"]')");
    assert.equal(await evaluate("document.querySelector('.tanks-game').dataset.botCount"), '0',
      'Practice starts without bots');
    await evaluate(`
      document.querySelector('.tanks-practice-toggle').click();
      document.querySelector('[data-practice-power="railgun"]').click();
      document.querySelector('.tanks-practice-add-target').click();
    `);
    const practiceSnapshot = await evaluate('window.tanksCollection.getRuntimeSnapshot()');
    assert.equal(practiceSnapshot.tanks.filter(tank => tank.practiceDummy).length, 1,
      'Practice adds a stationary target tank');
    assert.equal(practiceSnapshot.tanks[0].power, 'railgun',
      'Practice grants a selected power-up to the local player');
    await evaluate("document.querySelector('.tanks-practice-clear-targets').click()");
    assert.equal((await evaluate('window.tanksCollection.getRuntimeSnapshot()')).tanks.length, 1,
      'Practice can clear its target tanks');
    await evaluate("document.getElementById('otherBack').click()");
    await waitFor("document.getElementById('otherGameScreen').classList.contains('is-hidden')");

    await evaluate(`
      document.querySelector('[data-game="practice"]').click();
      document.querySelector('[data-practice-mode="dodge"]').click();
      const rate = document.getElementById('practiceDodgeRate');
      rate.value = '4';
      rate.dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('startButton').click();
    `);
    await waitFor("document.querySelector('.tanks-game[data-practice-dodge=\"true\"]')");
    await waitFor("window.tanksCollection.getRuntimeSnapshot().bulletCount > 0", 6000);
    assert.equal(await evaluate("document.querySelector('.tanks-practice-dodge-control').classList.contains('is-hidden')"), false,
      'Bullet Dodge exposes the in-game spawn-rate control');
    await evaluate("document.getElementById('otherBack').click()");
    await waitFor("document.getElementById('otherGameScreen').classList.contains('is-hidden')");

    await evaluate(`
      document.querySelector('[data-game="ctf"]').click();
      document.querySelector('[data-count="1"]').click();
      document.getElementById('startButton').click();
    `);
    await waitFor("document.querySelector('.tanks-game[data-mode=\"ctf\"]')");
    assert.equal(await evaluate("document.querySelector('.tanks-game').dataset.botCount"), '1',
      'solo Flag Capture supplies an opposing bot');
    const ctfUntil = Date.now() + (Number(process.env.TANKS_CTF_SOAK_SECONDS) || 40) * 1000;
    let ctfScore = ['0', '0'];
    while (Date.now() < ctfUntil && ctfScore.every(score => score === '0')) {
      await pause(1000);
      ctfScore = await evaluate("Array.from(document.querySelectorAll('.tanks-player-score')).map(node => node.textContent)");
      if (process.env.TANKS_CTF_DEBUG === '1') {
        console.log(`Flag Capture state: ${JSON.stringify(await evaluate('window.tanksCollection.getRuntimeSnapshot()'))}`);
      }
      assert.equal(await evaluate("(window.__soakErrors || []).length"), 0, 'Flag Capture AI runs without renderer exceptions');
    }
    const ctfSnapshot = await evaluate('window.tanksCollection.getRuntimeSnapshot()');
    assert.ok(ctfScore.some(score => Number(score) > 0),
      `Flag Capture bots failed to complete a capture during the ${Number(process.env.TANKS_CTF_SOAK_SECONDS) || 40}s solo soak (scores: ${ctfScore.join(', ')}; state: ${JSON.stringify(ctfSnapshot)})`);
    await evaluate("document.getElementById('otherBack').click()");
    await waitFor("document.getElementById('otherGameScreen').classList.contains('is-hidden')");

    await evaluate(`
      document.querySelector('[data-game="battle"]').click();
      document.getElementById('startButton').click();
      const canvas = document.querySelector('.tanks-canvas');
      canvas.dispatchEvent(new Event('contextlost', { cancelable: true }));
    `);
    await waitFor("document.querySelector('.tanks-pause-overlay.is-recovery')");
    assert.equal(await evaluate("document.querySelector('.tanks-pause-overlay').getAttribute('role')"), 'dialog',
      'render recovery is announced as an accessible dialog');
    assert.equal(await evaluate("document.querySelector('.tanks-pause-continue').textContent"), 'RESTART MATCH',
      'recovery gives a direct restart action');
    assert.equal(await evaluate("document.querySelector('.tanks-pause-menu').textContent"), 'BACK TO HOME',
      'recovery keeps a safe way back to setup');
    assert.equal(await evaluate("document.querySelector('.tanks-pause-continue').disabled"), true,
      'canvas recovery waits for the display context to return');
    await evaluate("document.querySelector('.tanks-canvas').dispatchEvent(new Event('contextrestored'))");
    assert.equal(await evaluate("document.querySelector('.tanks-pause-continue').disabled"), false,
      'canvas recovery enables restart after context restoration');
    await evaluate("document.querySelector('.tanks-pause-continue').click()");
    await waitFor("document.querySelector('.tanks-pause-overlay').classList.contains('is-hidden')");
    await waitFor("document.getElementById('otherPause').textContent === 'PAUSE'");
    await evaluate("document.getElementById('otherBack').click()");
    await waitFor("document.getElementById('otherGameScreen').classList.contains('is-hidden')");

    await evaluate(`
      document.querySelector('[data-game="battle"]').click();
      document.querySelector('[data-count="1"]').click();
      const count = document.getElementById('tanksBotCount');
      count.value = '24';
      count.dispatchEvent(new Event('input', { bubbles: true }));
      count.dispatchEvent(new Event('change', { bubbles: true }));
      document.getElementById('startButton').click();
    `);
    await waitFor("document.querySelectorAll('.tanks-player').length === 25");
    await waitFor("document.querySelector('.tanks-canvas')", 10000);
    const soakSeconds = Number(process.env.TANKS_SOAK_SECONDS) || 75;
    const until = Date.now() + soakSeconds * 1000;
    while (Date.now() < until) {
      await pause(1000);
      const gameState = await evaluate(`({
        players: document.querySelectorAll('.tanks-player').length,
        message: document.querySelector('.tanks-round-message')?.textContent || '',
        errors: window.__soakErrors || []
      })`);
      assert.equal(gameState.players, 25, '24 bot battle remains active');
      assert.doesNotMatch(gameState.message, /GAME PAUSED · RESTART MATCH/, 'no frame crash message');
      assert.deepEqual(gameState.errors, [], 'no renderer exceptions during play');
      if (failures.length) throw new Error(failures.join('\n'));
    }
    console.log(`Electron gameplay soak passed: all modes, Practice, Hard Survival, pause/settings persistence, and ${soakSeconds}s with 24 bots.`);
  } catch (error) {
    failures.push(error.stack || String(error));
  } finally {
    if (windowRef && !windowRef.isDestroyed()) windowRef.destroy();
    if (failures.length) {
      console.error(failures.join('\n\n'));
      process.exitCode = 1;
    }
    app.exit(failures.length ? 1 : 0);
  }
}).catch((error) => {
  console.error(error.stack || String(error));
  app.exit(1);
});
