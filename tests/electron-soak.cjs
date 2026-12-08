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
  await pause(3200);
  const pausedLabel = await evaluate("document.getElementById('otherPause').textContent");
  assert.equal(pausedLabel, 'PAUSE', `${mode}: pause button starts in its ready state`);
  await evaluate("document.getElementById('otherPause').click()");
  await waitFor("document.getElementById('otherPause').textContent === 'RESUME'");
  await waitFor("document.querySelector('.tanks-round-message').textContent.includes('PAUSED')");
  const pauseMessage = await evaluate("document.querySelector('.tanks-round-message').textContent");
  assert.match(pauseMessage, /PAUSED/, `${mode}: manual pause message is visible`);
  await evaluate("document.getElementById('otherPause').click()");
  await waitFor("document.getElementById('otherPause').textContent === 'PAUSE'");
  await evaluate("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await waitFor("document.getElementById('otherPause').textContent === 'RESUME'");
  await evaluate("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await waitFor("document.getElementById('otherPause').textContent === 'PAUSE'");
  await evaluate("document.getElementById('otherBack').click()");
  await waitFor("document.getElementById('otherGameScreen').classList.contains('is-hidden')");
}

app.whenReady().then(async () => {
  windowRef = new BrowserWindow({
    show: false,
    width: 1440,
    height: 900,
    webPreferences: { contextIsolation: true, sandbox: true, backgroundThrottling: false }
  });
  windowRef.webContents.on('render-process-gone', (_event, details) => failures.push(`Renderer exited: ${details.reason}`));
  windowRef.webContents.on('console-message', (...args) => {
    const details = args[1];
    const level = typeof details === 'object' ? details.level : args[1];
    const message = typeof details === 'object' ? details.message : args[2];
    if (Number(level) >= 2 && !String(message).includes('Electron Security Warning')) {
      failures.push(`Renderer console error: ${message}`);
    }
  });

  try {
    await windowRef.loadFile(path.join(__dirname, '..', 'src', 'index.html'));
    await waitFor('Boolean(window.tanksCollection)');
    await evaluate(`
      window.__soakErrors = [];
      window.addEventListener('error', event => window.__soakErrors.push(event.message));
      window.addEventListener('unhandledrejection', event => window.__soakErrors.push(String(event.reason)));
      localStorage.clear();
      const difficulty = document.getElementById('botDifficulty');
      difficulty.value = 'hard';
      difficulty.dispatchEvent(new Event('change', { bubbles: true }));
      const volume = document.getElementById('soundVolume');
      volume.value = '42';
      volume.dispatchEvent(new Event('input', { bubbles: true }));
    `);
    let preferences = await evaluate("JSON.parse(localStorage.getItem('tanks.setup.preferences.v1'))");
    assert.equal(preferences.botDifficulty, 'hard', 'difficulty is saved');
    assert.equal(preferences.soundVolume, .42, 'sound level is saved');
    await windowRef.loadFile(path.join(__dirname, '..', 'src', 'index.html'));
    await waitFor('Boolean(window.tanksCollection)');
    assert.equal(await evaluate("document.getElementById('botDifficulty').value"), 'hard', 'difficulty survives relaunch');
    assert.equal(await evaluate("document.getElementById('soundVolume').value"), '42', 'volume survives relaunch');
    await evaluate("document.getElementById('soundSetup').click()");
    assert.equal(await evaluate("document.getElementById('soundSetup').getAttribute('aria-pressed')"), 'true', 'mute button updates its state');
    await evaluate("document.getElementById('soundSettingsToggle').click()");
    assert.equal(await evaluate("document.getElementById('soundSetup').getAttribute('aria-pressed')"), 'false', 'settings can restore sound');

    for (const mode of ['battle', 'survival', 'hill', 'ctf', 'soccer']) await startMode(mode);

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
    console.log(`Electron gameplay soak passed: all modes, pause/settings persistence, and ${soakSeconds}s with 24 bots.`);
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
