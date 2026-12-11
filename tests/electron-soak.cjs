const assert = require('node:assert/strict');
const path = require('node:path');
const { app, BrowserWindow, ipcMain } = require('electron');
const expectedAppVersion = require(path.join(__dirname, '..', 'package.json')).version;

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
  await evaluate(`document.querySelector('[data-game="${mode}"]').click(); document.querySelector('[data-count="${mode === 'ctf' ? 1 : 2}"]').click()`);
  await evaluate(`document.getElementById('startButton').click()`);
  await waitFor("document.querySelector('.tanks-canvas') && !document.getElementById('otherGameScreen').classList.contains('is-hidden')");
  if (mode === 'survival') {
    assert.deepEqual(await evaluate(`(() => {
      const score = document.querySelector('.tanks-survival-score');
      return { label: score?.querySelector('.tanks-player-name')?.textContent,
        wave: score?.querySelector('.tanks-player-score')?.textContent,
        aria: score?.getAttribute('aria-label') };
    })()`), { label: 'WAVE', wave: '1', aria: 'Survival wave' },
    'Survival footer displays the wave number instead of kills');
    const survivalFacingError = await evaluate(`(() => {
      const snapshot = window.tanksCollection.getRuntimeSnapshot();
      const human = snapshot.tanks.find(tank => tank.player === 0);
      const bots = snapshot.tanks.filter(tank => tank.isBot);
      const center = bots.reduce((sum, bot) => ({ x: sum.x + bot.x, y: sum.y + bot.y }), { x: 0, y: 0 });
      const expectedAngle = Math.atan2(center.y / bots.length - human.y, center.x / bots.length - human.x);
      return Math.abs(Math.atan2(Math.sin(human.angle - expectedAngle), Math.cos(human.angle - expectedAngle)));
    })()`);
    assert.ok(survivalFacingError < .02,
      `the Survival player faces the bot group (${survivalFacingError} rad error)`);
  }
  if (mode === 'battle') {
    const heldMovement = await evaluate(`(async () => {
      const canvas = document.querySelector('.tanks-canvas');
      const before = window.tanksCollection.getRuntimeSnapshot().tanks.find(tank => tank.player === 0);
      canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'w', code: 'KeyW', bubbles: true, cancelable: true }));
      const deadline = performance.now() + 2200;
      while (performance.now() < deadline && window.tanksCollection.getRuntimeSnapshot().roundCountdown > 0) {
        await new Promise(requestAnimationFrame);
      }
      await new Promise(resolve => setTimeout(resolve, 160));
      const after = window.tanksCollection.getRuntimeSnapshot().tanks.find(tank => tank.player === 0);
      canvas.dispatchEvent(new KeyboardEvent('keyup', { key: 'w', code: 'KeyW', bubbles: true }));
      return Math.hypot(after.x - before.x, after.y - before.y);
    })()`);
    assert.ok(heldMovement > 5, `movement held through the start countdown moves the tank (${heldMovement}px)`);
  }
  await evaluate("window.dispatchEvent(new Event('blur'))");
  assert.equal(await evaluate("document.getElementById('otherPause').textContent"), 'PAUSE',
    `${mode}: fullscreen startup blur does not pause a newly opened match`);
  await evaluate("window.dispatchEvent(new Event('focus'))");
  if (mode === 'battle') {
    await evaluate("Object.defineProperty(document, 'hasFocus', { configurable: true, value: () => false }); window.dispatchEvent(new Event('blur'))");
    await pause(2700);
    assert.equal(await evaluate("document.getElementById('otherPause').textContent"), 'RESUME',
      'a real focus loss during fullscreen startup pauses after the transition grace ends');
    await evaluate("delete document.hasFocus; window.dispatchEvent(new Event('focus'))");
    await waitFor("document.getElementById('otherPause').textContent === 'PAUSE'");
  } else if (mode === 'survival') {
    await evaluate("Object.defineProperty(document, 'hasFocus', { configurable: true, value: () => false }); window.dispatchEvent(new Event('blur'))");
    await pause(100);
    await evaluate("delete document.hasFocus; window.dispatchEvent(new Event('focus'))");
    await pause(2700);
    assert.equal(await evaluate("document.getElementById('otherPause').textContent"), 'PAUSE',
      'regaining focus during fullscreen startup cancels its pending pause');
  }
  assert.ok(await evaluate("document.querySelector('.tanks-canvas').getAttribute('aria-label').includes('Press P')"),
    `${mode}: accessible canvas hint mentions the pause shortcut`);
  await evaluate("document.querySelector('.tanks-canvas').focus({ preventScroll: true })");
  assert.equal(await evaluate("document.activeElement.classList.contains('tanks-canvas')"), true,
    `${mode}: arena canvas can receive keyboard focus`);
  const activeTab = await evaluate(`(() => {
    const canvas = document.querySelector('.tanks-canvas');
    const tab = new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', bubbles: true, cancelable: true });
    canvas.dispatchEvent(tab);
    return { prevented: tab.defaultPrevented, focused: document.activeElement === canvas };
  })()`);
  assert.deepEqual(activeTab, { prevented: true, focused: true },
    `${mode}: Tab does not move focus out of active gameplay`);
  const focusedButtonInput = await evaluate(`(() => {
    const button = document.getElementById('otherPause');
    button.focus();
    const down = new KeyboardEvent('keydown', { key: 'w', code: 'KeyW', bubbles: true, cancelable: true });
    button.dispatchEvent(down);
    const accepted = down.defaultPrevented;
    button.dispatchEvent(new KeyboardEvent('keyup', { key: 'w', code: 'KeyW', bubbles: true }));
    document.querySelector('.tanks-canvas').focus({ preventScroll: true });
    return accepted;
  })()`);
  assert.equal(focusedButtonInput, true,
    `${mode}: movement input is still captured if a game button has focus`);
  const actionStyle = await evaluate(`(() => ({
    play: getComputedStyle(document.getElementById('startButton')).backgroundImage,
    tab: getComputedStyle(document.querySelector('.game-mode-tab.selected')).backgroundImage
  }))()`);
  assert.match(actionStyle.play, /rgb\(131, 185, 147\)/,
    `${mode}: Play action uses the requested soft green`);
  assert.match(actionStyle.tab, /rgb\(48, 75, 100\)/,
    `${mode}: selected mode retains the blue interface tint`);
  const canvasFocusCue = await evaluate(`(() => {
    const canvas = document.querySelector('.tanks-canvas');
    const style = getComputedStyle(canvas);
    const rules = Array.from(document.styleSheets).flatMap(sheet => {
      try { return Array.from(sheet.cssRules); } catch { return []; }
    }).filter(rule => rule.selectorText?.includes('tanks-canvas:focus')).map(rule => ({ selector: rule.selectorText, css: rule.style.cssText }));
    return { width: style.outlineWidth, style: style.outlineStyle, color: style.outlineColor,
      forcedColors: matchMedia('(forced-colors: active)').matches,
      active: document.activeElement === canvas, tabIndex: canvas.tabIndex, rules };
  })()`);
  if (process.platform === 'win32') {
    assert.ok(canvasFocusCue.rules.some(rule => rule.selector === '.tanks-canvas:focus' && rule.css.includes('1px')),
      `${mode}: app stylesheet configures its canvas focus cue while Windows keeps its native focus indicator (${JSON.stringify(canvasFocusCue)})`);
  } else {
    assert.equal(canvasFocusCue.width, '1px',
      `${mode}: focused gameplay canvas keeps a subtle focus cue around the arena (${JSON.stringify(canvasFocusCue)})`);
  }
  const renderScale = await evaluate(`({
    ratio: Number(document.querySelector('.tanks-canvas').dataset.pixelRatio),
    width: document.querySelector('.tanks-canvas').width,
    height: document.querySelector('.tanks-canvas').height,
    previewRatio: Number(document.getElementById('tanksPreviewCanvas').dataset.pixelRatio)
  })`);
  assert.ok(renderScale.ratio >= 1 && renderScale.ratio <= 2, `${mode}: render resolution stays within a safe scale`);
  assert.equal(renderScale.width, Math.round(1200 * renderScale.ratio), `${mode}: match canvas renders at high-DPI resolution`);
  assert.equal(renderScale.height, Math.round(600 * renderScale.ratio), `${mode}: match canvas keeps its 2:1 render scale`);
  assert.equal(renderScale.previewRatio, renderScale.ratio, `${mode}: map preview uses the same crisp render scale`);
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
  windowRef.focus();
  await waitFor("document.getElementById('otherPause').textContent === 'PAUSE'");
  await evaluate("document.getElementById('soundVolume').value = '0'; document.getElementById('soundVolume').dispatchEvent(new Event('input', { bubbles: true }))");
  const soundBeforeShortcut = await evaluate("document.getElementById('otherMute').getAttribute('aria-pressed')");
  await evaluate("document.getElementById('otherMute').dispatchEvent(new KeyboardEvent('keydown', { key: 'm', bubbles: true }))");
  await waitFor(`document.getElementById('otherMute').getAttribute('aria-pressed') !== ${JSON.stringify(soundBeforeShortcut)}`);
  assert.equal(await evaluate("document.getElementById('soundVolume').value"), '45',
    `${mode}: restoring sound also restores a visible volume level`);
  await evaluate("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', bubbles: true }))");
  await waitFor(`document.getElementById('otherMute').getAttribute('aria-pressed') === ${JSON.stringify(soundBeforeShortcut)}`);
  const pausedLabel = await evaluate("document.getElementById('otherPause').textContent");
  assert.equal(pausedLabel, 'PAUSE', `${mode}: pause button starts in its ready state`);
  await evaluate("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', bubbles: true }))");
  try {
    await waitFor("document.getElementById('otherPause').textContent === 'RESUME'");
  } catch (error) {
    const state = await evaluate(`({ label: document.getElementById('otherPause').textContent,
      hidden: document.hidden, focused: document.hasFocus(), activeId: document.activeElement?.id || '',
      activeClass: document.activeElement?.className || '',
      paused: !document.querySelector('.tanks-pause-overlay').classList.contains('is-hidden'),
      results: !document.querySelector('.tanks-overlay').classList.contains('is-hidden'),
      message: document.querySelector('.tanks-round-message')?.textContent || '' })`);
    throw new Error(`${error.message}; pause shortcut state: ${JSON.stringify(state)}`);
  }
  assert.equal(await evaluate("document.getElementById('otherPause').getAttribute('aria-label')"), 'Resume match (P)',
    `${mode}: pause shortcut updates the accessible action`);
  const pauseChoices = await evaluate(`({
    visible: !document.querySelector('.tanks-pause-overlay').classList.contains('is-hidden'),
    continue: document.querySelector('.tanks-pause-continue').textContent,
    menu: document.querySelector('.tanks-pause-menu').textContent,
    canvasInert: document.querySelector('.tanks-canvas').inert,
    hudInert: document.querySelector('.tanks-hud').inert,
    pauseInert: document.querySelector('.tanks-pause-overlay').inert,
    resultInert: document.querySelector('.tanks-overlay').inert
  })`);
  assert.equal(pauseChoices.visible, true, `${mode}: pause menu is visible`);
  assert.equal(pauseChoices.continue, 'CONTINUE', `${mode}: pause menu can resume`);
  assert.equal(pauseChoices.menu, 'BACK TO HOME', `${mode}: pause menu can exit`);
  assert.equal(pauseChoices.canvasInert, true, `${mode}: paused gameplay is removed from keyboard and screen-reader navigation`);
  assert.equal(pauseChoices.hudInert, true, `${mode}: the paused score HUD is inert`);
  assert.equal(pauseChoices.pauseInert, false, `${mode}: the active pause dialog remains usable`);
  assert.equal(pauseChoices.resultInert, true, `${mode}: the hidden results dialog stays inert while paused`);
  await evaluate("window.dispatchEvent(new Event('blur')); window.dispatchEvent(new Event('focus'))");
  assert.equal(await evaluate("document.getElementById('otherPause').textContent"), 'RESUME',
    `${mode}: returning to the window does not resume a manually paused match`);
  assert.equal(await evaluate("document.activeElement.classList.contains('tanks-pause-continue')"), true,
    `${mode}: returning to a manually paused match restores focus to Continue`);
  await evaluate(`
    (() => {
      const menuButton = document.querySelector('.tanks-pause-menu');
      menuButton.focus();
      menuButton.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    })();
  `);
  assert.equal(await evaluate("document.activeElement.classList.contains('tanks-pause-continue')"), true,
    `${mode}: Tab stays inside the pause dialog`);
  await evaluate(`
    (() => {
      const continueButton = document.querySelector('.tanks-pause-continue');
      continueButton.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }));
    })();
  `);
  assert.equal(await evaluate("document.activeElement.classList.contains('tanks-pause-menu')"), true,
    `${mode}: reverse Tab wraps inside the pause dialog`);
  await evaluate("document.querySelector('.tanks-pause-continue').click()");
  await waitFor("document.getElementById('otherPause').textContent === 'PAUSE'");
  assert.equal(await evaluate("document.querySelector('.tanks-canvas').inert || document.querySelector('.tanks-hud').inert"), false,
    `${mode}: resuming restores the game and HUD to keyboard navigation`);
  assert.equal(await evaluate("document.activeElement.classList.contains('tanks-canvas')"), true,
    `${mode}: Continue returns keyboard focus to the game`);
  if (mode === 'battle') {
    await evaluate("window.dispatchEvent(new Event('blur'))");
    await waitFor("document.getElementById('otherPause').textContent === 'RESUME'");
    await evaluate("window.dispatchEvent(new Event('focus'))");
    await waitFor("document.getElementById('otherPause').textContent === 'PAUSE'");
    assert.equal(await evaluate("document.activeElement.classList.contains('tanks-canvas')"), true,
      'returning to the app restores match focus after an automatic pause');
  }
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
    webPreferences: { contextIsolation: true, sandbox: true, backgroundThrottling: false,
      preload: path.join(__dirname, '..', 'preload.js') }
  });
  const testUpdateState = {
    supported: false, status: 'unsupported', currentVersion: expectedAppVersion,
    version: null, percent: 0, transferred: 0, total: 0, bytesPerSecond: 0, errorMessage: ''
  };
  ipcMain.handle('tanks:get-update-state', () => ({ ...testUpdateState }));
  ipcMain.handle('tanks:check-for-updates', () => ({ ...testUpdateState }));
  ipcMain.handle('tanks:install-update', () => ({ ...testUpdateState }));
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
    await waitFor("document.getElementById('currentVersion').textContent !== '—'");
    assert.equal(await evaluate("document.getElementById('currentVersion').textContent"), expectedAppVersion,
      'Settings shows the current app version supplied by Electron');
    assert.equal(await evaluate("document.getElementById('updateStatus').getAttribute('aria-live')"), 'polite',
      'update status changes are announced without interrupting the player');
    windowRef.webContents.send('tanks:update-state', {
      supported: true, status: 'downloading', currentVersion: expectedAppVersion,
      version: '9.9.9', percent: 37.5, transferred: 3 * 1024 * 1024,
      total: 8 * 1024 * 1024, bytesPerSecond: 1024 * 1024
    });
    await waitFor("document.getElementById('updateStatus').textContent === 'Downloading version 9.9.9'");
    assert.equal(await evaluate("document.getElementById('updatePercent').textContent"), '38%',
      'Settings rounds update progress for the visible percentage');
    assert.equal(await evaluate("document.getElementById('updateProgressBar').style.width"), '37.5%',
      'Settings progress bar tracks the measured download percentage');
    assert.equal(await evaluate("document.getElementById('updateProgressDetail').textContent"), '3.0 MB of 8.0 MB · 1.0 MB/s',
      'Settings shows downloaded size and transfer speed');
    windowRef.webContents.send('tanks:update-state', {
      supported: true, status: 'ready', currentVersion: expectedAppVersion,
      version: '9.9.9', percent: 100, transferred: 8 * 1024 * 1024,
      total: 8 * 1024 * 1024, bytesPerSecond: 0
    });
    await waitFor("document.getElementById('updateAction').textContent === 'Restart and install'");
    assert.equal(await evaluate("document.getElementById('updateProgressBar').style.width"), '100%',
      'Settings marks a fully downloaded update as ready');
    windowRef.webContents.send('tanks:update-state', {
      supported: false, status: 'unsupported', currentVersion: expectedAppVersion,
      version: null, percent: 0, transferred: 0, total: 0, bytesPerSecond: 0
    });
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
      const focusedCount = document.getElementById('tanksBotCount');
      focusedCount.focus();
      focusedCount.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      document.querySelector('[data-game="survival"]').focus();
      document.querySelector('[data-game="survival"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    `);
    assert.equal(await evaluate("document.getElementById('otherGameScreen').classList.contains('is-hidden')"), true,
      'Enter on a setting or mode button does not launch a match unexpectedly');
    await evaluate(`
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    `);
    await waitFor("!document.getElementById('otherGameScreen').classList.contains('is-hidden')");
    await evaluate("window.tanksCollection.returnToSetup()");
    await waitFor("document.getElementById('otherGameScreen').classList.contains('is-hidden')");
    await evaluate(`
      document.querySelector('[data-count="2"]').click();
      document.querySelector('[data-team-size="2"]').click();
      const firstColor = document.querySelector('[data-player-color="0"]');
      firstColor.value = '3';
      firstColor.dispatchEvent(new Event('change', { bubbles: true }));
      const teammateColors = Array.from(document.querySelectorAll('[data-player-color]')).slice(0, 2).map(select => select.value);
      if (teammateColors[0] !== teammateColors[1]) throw new Error('teammates should share their team color');
      document.querySelector('[data-team-size="0"]').click();
      const freeForAllColors = Array.from(document.querySelectorAll('[data-player-color]')).slice(0, 2).map(select => select.value);
      if (freeForAllColors[0] === freeForAllColors[1]) throw new Error('free-for-all players should have distinct colors');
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
    await windowRef.setSize(980, 700);
    await pause(150);
    assert.equal(await evaluate("document.querySelector('.setup-bar').getBoundingClientRect().height >= 100"), true,
      'mode buttons move to a roomy second row in narrower windows');
    assert.equal(await evaluate("document.getElementById('gameModeMenu').scrollWidth <= document.getElementById('gameModeMenu').clientWidth"), true,
      'all seven mode buttons fit across the second row at the app minimum width');
    await evaluate("document.querySelector('[data-game=\"survival\"]').click()");
    await pause(50);
    const minimumWindowLayouts = await evaluate(`(async () => {
      const layouts = [];
      for (const mode of ['battle', 'survival', 'hill', 'ctf', 'soul', 'payload', 'practice']) {
        const fields = document.querySelector('#tanksSettings .setup-fields');
        fields.scrollTop = 48;
        document.querySelector('[data-game="' + mode + '"]').click();
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const panel = document.getElementById('tanksSettings');
        const button = document.getElementById('startButton');
        layouts.push({ mode, panelBottom: panel.getBoundingClientRect().bottom,
          mainBottom: document.getElementById('setupMain').getBoundingClientRect().bottom,
          buttonBottom: button.getBoundingClientRect().bottom,
          fieldsHeight: fields.clientHeight, fieldsScrollHeight: fields.scrollHeight,
          fieldsScrollTop: fields.scrollTop });
      }
      document.querySelector('[data-game="battle"]').click();
      return layouts;
    })()`);
    assert.ok(minimumWindowLayouts.every(layout => layout.panelBottom <= layout.mainBottom + 1
      && layout.buttonBottom <= layout.panelBottom + 1 && layout.fieldsHeight > 0),
    'all mode settings keep their Play button visible at the minimum supported window height');
    assert.ok(minimumWindowLayouts.some(layout => layout.fieldsScrollHeight > layout.fieldsHeight),
      'long setup options scroll in their own panel while Play stays fixed');
    assert.ok(minimumWindowLayouts.every(layout => layout.fieldsScrollTop === 0),
      'switching between modes returns the settings panel to its top');
    await windowRef.setSize(600, 800);
    await pause(150);
    assert.equal(await evaluate("document.documentElement.scrollWidth <= innerWidth"), true,
      'the setup screen avoids accidental horizontal page overflow on narrow windows');
    assert.equal(await evaluate("document.getElementById('gameModeMenu').scrollWidth > document.getElementById('gameModeMenu').clientWidth"), true,
      'the mode picker becomes horizontally scrollable on a small window');
    await evaluate("document.querySelector('[data-game=\"practice\"]').click()");
    const lastModeVisibility = await evaluate(`(async () => {
      const nav = document.getElementById('gameModeMenu');
      const tab = nav.querySelector('[data-game="practice"]');
      const deadline = performance.now() + 1500;
      while (performance.now() < deadline) {
        const navRect = nav.getBoundingClientRect();
        const tabRect = tab.getBoundingClientRect();
        if (tabRect.left >= navRect.left - 1 && tabRect.right <= navRect.right + 1) return true;
        await new Promise(resolve => requestAnimationFrame(resolve));
      }
      return false;
    })()`);
    assert.equal(lastModeVisibility, true, 'selecting a mode scrolls its tab fully into view on a narrow window');
    await evaluate("document.querySelector('[data-game=\"battle\"]').click()");
    await pause(250);
    await windowRef.setSize(1440, 900);
    await pause(150);
    assert.equal(await evaluate("document.querySelectorAll('.range-default-mark').length"), 9, 'every Settings slider marks its default');
    assert.equal(await evaluate("document.getElementById('shotCooldownToggle').getAttribute('aria-checked')"), 'false', 'shot cooldown setting survives relaunch');
    assert.equal(await evaluate("document.getElementById('tankColoredBulletsToggle').getAttribute('aria-checked')"), 'true', 'bullet-color setting survives relaunch');
    await evaluate("document.getElementById('soundSetup').click()");
    assert.equal(await evaluate("document.getElementById('soundSetup').getAttribute('aria-pressed')"), 'true', 'mute button updates its state');
    await evaluate("document.getElementById('soundSettingsToggle').click()");
    assert.equal(await evaluate("document.getElementById('soundSetup').getAttribute('aria-pressed')"), 'false', 'settings can restore sound');
    await evaluate("document.getElementById('settingsNav').click()");
    await waitFor("document.activeElement.id === 'settingsBack'");
    assert.equal(await evaluate("document.activeElement.id"), 'settingsBack', 'Settings opens with focus on Back');
    await evaluate("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
    await waitFor("document.getElementById('settingsScreen').classList.contains('is-hidden')");
    await waitFor("document.activeElement.id === 'settingsNav'");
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
    await evaluate("window.dispatchEvent(new Event('focus'))");
    const soloPracticeShot = await evaluate(`(async () => {
      const canvas = document.querySelector('.tanks-canvas');
      const initialAmmo = window.tanksCollection.getRuntimeSnapshot().tanks[0].ammo;
      const enter = new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true });
      canvas.dispatchEvent(enter);
      const captured = enter.defaultPrevented;
      const deadline = performance.now() + 2600;
      while (performance.now() < deadline) {
        const current = window.tanksCollection.getRuntimeSnapshot();
        if (current.roundCountdown <= 0 && current.tanks[0]?.ammo < initialAmmo) break;
        await new Promise(requestAnimationFrame);
      }
      const finalAmmo = window.tanksCollection.getRuntimeSnapshot().tanks[0].ammo;
      canvas.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', bubbles: true }));
      return { captured, initialAmmo, finalAmmo };
    })()`);
    assert.equal(soloPracticeShot.captured, true, 'Enter is captured as an alternate solo shooting key');
    assert.ok(soloPracticeShot.finalAmmo < soloPracticeShot.initialAmmo,
      'Enter fires after the solo round countdown ends');
    await evaluate(`
      document.querySelector('.tanks-practice-toggle').click();
    `);
    assert.equal(await evaluate("document.activeElement.id"), 'tanksPracticePlayer',
      'opening Practice tools moves keyboard focus into the panel');
    await evaluate("document.getElementById('tanksPracticePlayer').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
    assert.equal(await evaluate("document.querySelector('.tanks-pause-overlay').classList.contains('is-hidden')"), true,
      'Escape remains available to an open Practice selector');
    assert.equal(await evaluate("document.getElementById('otherPause').textContent"), 'PAUSE',
      'Escape on a Practice selector does not pause the match unexpectedly');
    const practiceButtonMovement = await evaluate(`(async () => {
      await new Promise(resolve => setTimeout(resolve, 1700));
      const before = window.tanksCollection.getRuntimeSnapshot().tanks[0];
      const toolButton = document.querySelector('[data-practice-power="shield"]');
      toolButton.focus();
      toolButton.dispatchEvent(new KeyboardEvent('keydown', { key: 'w', code: 'KeyW', bubbles: true, cancelable: true }));
      await new Promise(resolve => setTimeout(resolve, 120));
      toolButton.dispatchEvent(new KeyboardEvent('keyup', { key: 'w', code: 'KeyW', bubbles: true }));
      const after = window.tanksCollection.getRuntimeSnapshot().tanks[0];
      return { xDelta: after.x - before.x, yDelta: after.y - before.y };
    })()`);
    assert.deepEqual(practiceButtonMovement, { xDelta: 0, yDelta: 0 },
      'game controls never leak through when a Practice tool button has focus');
    await evaluate("document.querySelector('.tanks-practice-close').click()");
    assert.equal(await evaluate("document.activeElement.classList.contains('tanks-practice-toggle')"), true,
      'closing Practice tools returns keyboard focus to its toggle');
    await evaluate(`
      document.querySelector('.tanks-practice-toggle').click();
      document.querySelector('[data-practice-power="railgun"]').click();
      document.querySelector('.tanks-practice-add-target').click();
    `);
    const practiceKeyboard = await evaluate(`(() => {
      const selector = document.getElementById('tanksPracticePlayer');
      selector.focus();
      const arrow = new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', bubbles: true, cancelable: true });
      selector.dispatchEvent(arrow);
      const power = document.querySelector('[data-practice-power="shield"]');
      power.focus();
      const space = new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true });
      power.dispatchEvent(space);
      return { arrowDefaultPrevented: arrow.defaultPrevented, spaceDefaultPrevented: space.defaultPrevented };
    })()`);
    assert.deepEqual(practiceKeyboard, { arrowDefaultPrevented: false, spaceDefaultPrevented: false },
      'practice selectors and buttons keep their native keyboard controls');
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
    while (Date.now() < ctfUntil && Number(ctfScore[1]) === 0) {
      await pause(1000);
      ctfScore = await evaluate("Array.from(document.querySelectorAll('.tanks-player-score')).map(node => node.textContent)");
      if (process.env.TANKS_CTF_DEBUG === '1') {
        console.log(`Flag Capture state: ${JSON.stringify(await evaluate('window.tanksCollection.getRuntimeSnapshot()'))}`);
      }
      assert.equal(await evaluate("(window.__soakErrors || []).length"), 0, 'Flag Capture AI runs without renderer exceptions');
    }
    const ctfSnapshot = await evaluate('window.tanksCollection.getRuntimeSnapshot()');
    assert.ok(Number(ctfScore[1]) > 0,
      `Flag Capture bot failed to complete a capture during the ${Number(process.env.TANKS_CTF_SOAK_SECONDS) || 40}s solo soak (scores: ${ctfScore.join(', ')}; state: ${JSON.stringify(ctfSnapshot)})`);
    await evaluate("document.getElementById('otherBack').click()");
    await waitFor("document.getElementById('otherGameScreen').classList.contains('is-hidden')");

    await evaluate(`
      document.querySelector('[data-game="payload"]').click();
      document.querySelector('[data-count="1"]').click();
      document.getElementById('startButton').click();
    `);
    await waitFor("document.querySelector('.tanks-game[data-mode=\"payload\"]')");
    const payloadUntil = Date.now() + (Number(process.env.TANKS_PAYLOAD_SOAK_SECONDS) || 45) * 1000;
    let payloadProgress = ['0%', '0%'];
    while (Date.now() < payloadUntil && payloadProgress.every(score => score === '0%')) {
      await pause(1000);
      payloadProgress = await evaluate("Array.from(document.querySelectorAll('.tanks-player-score')).map(node => node.textContent)");
      if (process.env.TANKS_PAYLOAD_DEBUG === '1') {
        console.log(`Payload state: ${JSON.stringify(await evaluate('window.tanksCollection.getRuntimeSnapshot()'))}`);
      }
      assert.equal(await evaluate("(window.__soakErrors || []).length"), 0, 'Payload AI runs without renderer exceptions');
    }
    assert.ok(payloadProgress.some(score => Number.parseInt(score, 10) > 0),
      `Payload bots failed to move the cart during the ${Number(process.env.TANKS_PAYLOAD_SOAK_SECONDS) || 45}s solo soak (progress: ${payloadProgress.join(', ')})`);
    await evaluate("document.getElementById('otherBack').click()");
    await waitFor("document.getElementById('otherGameScreen').classList.contains('is-hidden')");

    await evaluate(`
      document.querySelector('[data-game="hill"]').click();
      document.querySelector('[data-count="1"]').click();
      const bots = document.getElementById('tanksBotCount');
      bots.value = '1';
      bots.dispatchEvent(new Event('input', { bubbles: true }));
      bots.dispatchEvent(new Event('change', { bubbles: true }));
      const duration = document.getElementById('objectiveMatchDuration');
      duration.value = '30';
      duration.dispatchEvent(new Event('input', { bubbles: true }));
      duration.dispatchEvent(new Event('change', { bubbles: true }));
      document.getElementById('startButton').click();
    `);
    await waitFor("document.querySelector('.tanks-game[data-mode=\"hill\"]')");
    await evaluate("window.dispatchEvent(new Event('focus'))");
    try {
      await waitFor("!document.querySelector('.tanks-overlay').classList.contains('is-hidden')", 50000);
    } catch (error) {
      const state = await evaluate(`({ clock: document.getElementById('otherGameClock').textContent,
        paused: document.getElementById('otherPause').textContent,
        focus: document.hasFocus(), hidden: document.hidden,
        pauseMenu: !document.querySelector('.tanks-pause-overlay').classList.contains('is-hidden'),
        countdown: window.tanksCollection.getRuntimeSnapshot()?.roundCountdown })`);
      throw new Error(`${error.message}; timed Gladiator state: ${JSON.stringify(state)}`);
    }
    assert.equal(await evaluate("document.querySelector('.tanks-game').classList.contains('has-result')"), true,
      'finished matches mark their result state');
    assert.deepEqual(await evaluate("({ hidden: document.querySelector('.tanks-hud').hidden, display: getComputedStyle(document.querySelector('.tanks-hud')).display })"),
      { hidden: true, display: 'none' },
      'the live scoreboard clears away while final results are shown');
    assert.equal(await evaluate("document.getElementById('otherPause').disabled"), true,
      'Pause is disabled when the match has ended');
    assert.equal(await evaluate("document.getElementById('otherPause').hidden"), true,
      'the top-bar Pause control clears away on the results screen');
    assert.equal(await evaluate("document.getElementById('otherRestart').hidden"), true,
      'the top-bar Restart control clears away so Play Again is the single restart action');
    assert.equal(await evaluate("document.querySelector('.tanks-canvas').inert"), true,
      'finished matches remove gameplay from keyboard and screen-reader navigation');
    assert.equal(await evaluate("document.querySelector('.tanks-overlay').inert"), false,
      'the results dialog remains available');
    const resultLabels = await evaluate("Array.from(document.querySelectorAll('.tanks-final-player')).map(node => node.textContent)");
    assert.ok(resultLabels.includes('PLAYER 1') && resultLabels.some(label => label.startsWith('BOT ')),
      'result cards identify the local player and bot separately');
    assert.equal(await evaluate("document.activeElement.classList.contains('tanks-result-button')"), true,
      'finished matches move keyboard focus to Play Again');
    assert.equal(await evaluate(`(() => {
      const enter = new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true });
      document.activeElement.dispatchEvent(enter);
      return enter.defaultPrevented;
    })()`), false, 'solo shooting keys do not block Enter on the results dialog');
    await evaluate(`
      (() => {
        const playAgain = document.querySelector('.tanks-result-button');
        const back = document.querySelector('.tanks-result-menu-button');
        playAgain.focus();
        playAgain.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
      })();
    `);
    assert.equal(await evaluate("document.activeElement.classList.contains('tanks-final-grid')"), true,
      'Tab can reach and scroll the final player lineup');
    await evaluate(`
      (() => {
        const back = document.querySelector('.tanks-result-menu-button');
        back.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }));
      })();
    `);
    assert.equal(await evaluate("document.activeElement.classList.contains('tanks-result-button')"), true,
      'keyboard focus stays within the results dialog');
    await evaluate("document.querySelector('.tanks-result-button').click()");
    await waitFor("document.querySelector('.tanks-overlay').classList.contains('is-hidden')");
    assert.equal(await evaluate("document.querySelector('.tanks-game').classList.contains('has-result')"), false,
      'Play Again clears the finished-match layout');
    assert.equal(await evaluate("document.getElementById('otherPause').disabled"), false,
      'Pause is ready again after a new match starts');
    assert.equal(await evaluate("document.getElementById('otherPause').hidden"), false,
      'Pause returns when Play Again starts a new match');
    assert.equal(await evaluate("document.getElementById('otherRestart').hidden"), false,
      'Restart returns when Play Again starts a new match');
    assert.equal(await evaluate("document.querySelector('.tanks-hud').hidden"), false,
      'the live scoreboard returns during the next match');
    await evaluate("document.getElementById('otherBack').click()");
    await waitFor("document.getElementById('otherGameScreen').classList.contains('is-hidden')");

    await evaluate(`
      document.querySelector('[data-game="battle"]').click();
      document.getElementById('startButton').click();
      if (document.getElementById('otherPause').disabled || document.getElementById('otherPause').hidden
        || document.getElementById('otherRestart').hidden) throw new Error('top-bar actions did not reset after returning home');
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
    assert.equal(await evaluate("document.activeElement.classList.contains('tanks-pause-menu')"), true,
      'recovery focuses the available Back to Home action while restart is unavailable');
    assert.equal(await evaluate("document.querySelector('.tanks-canvas').inert"), true,
      'recovery prevents interaction with the paused game');
    await evaluate("document.querySelector('.tanks-canvas').dispatchEvent(new Event('contextrestored'))");
    assert.equal(await evaluate("document.querySelector('.tanks-pause-continue').disabled"), false,
      'canvas recovery enables restart after context restoration');
    assert.equal(await evaluate("document.querySelector('.tanks-canvas').width === Math.round(1200 * Number(document.querySelector('.tanks-canvas').dataset.pixelRatio))"), true,
      'canvas recovery keeps the selected high-DPI render scale');
    await evaluate("document.querySelector('.tanks-pause-continue').click()");
    await waitFor("document.querySelector('.tanks-pause-overlay').classList.contains('is-hidden')");
    await waitFor("document.getElementById('otherPause').textContent === 'PAUSE'");
    assert.equal(await evaluate("document.querySelector('.tanks-canvas').inert"), false,
      'restarting after display recovery restores gameplay access');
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
    await evaluate("window.dispatchEvent(new Event('focus'))");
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
    const returnedHome = await evaluate(`(() => {
      document.getElementById('otherBack').click();
      const screen = document.getElementById('otherGameScreen');
      return { hidden: screen.classList.contains('is-hidden'), inert: screen.inert,
        backDisabled: document.getElementById('otherBack').disabled,
        setupVisible: !document.getElementById('setupScreen').classList.contains('is-hidden') };
    })()`);
    assert.equal(returnedHome.hidden, true,
      `Back to Home exits a 24-bot match synchronously (${JSON.stringify(returnedHome)})`);
    await evaluate(`
      (() => {
        document.querySelector('[data-game="battle"]').click();
        document.querySelector('[data-count="1"]').click();
        const bots = document.getElementById('tanksBotCount');
        bots.value = '24';
        bots.dispatchEvent(new Event('input', { bubbles: true }));
        bots.dispatchEvent(new Event('change', { bubbles: true }));
        const rounds = document.getElementById('battleRoundsToWin');
        rounds.value = '1';
        rounds.dispatchEvent(new Event('input', { bubbles: true }));
        rounds.dispatchEvent(new Event('change', { bubbles: true }));
        document.getElementById('startButton').click();
      })();
    `);
    await evaluate("window.dispatchEvent(new Event('focus'))");
    await waitFor("!document.querySelector('.tanks-overlay').classList.contains('is-hidden')", 120000);
    const crowdedResult = await evaluate(`({
      cards: document.querySelectorAll('.tanks-final-card').length,
      humans: document.querySelectorAll('.tanks-final-card.is-human').length,
      bots: document.querySelectorAll('.tanks-final-card.is-bot').length,
      headline: document.querySelector('.tanks-result-title').textContent,
      winner: document.querySelector('.tanks-final-card.is-winner .tanks-final-player')?.textContent || ''
    })`);
    assert.equal(crowdedResult.cards, 25, 'a 24-bot match renders every player in the final lineup');
    assert.equal(crowdedResult.humans, 1, 'the large final lineup retains the local player marker');
    assert.equal(crowdedResult.bots, 24, 'the large final lineup marks every bot correctly');
    assert.equal(crowdedResult.headline, `${crowdedResult.winner} WINS`,
      'the 24-bot winner banner uses the same human or bot identity as the winning card');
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
