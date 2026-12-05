import { startTanksGame, drawTanksPreview, getMapDimensions, MAP_SIZES, PALETTES } from './tanks-game.js';
import { startGolfGame, drawGolfPreview } from './golf-game.js';

const $ = (id) => document.getElementById(id);
const modeNames = { timebomb: 'TIMEBOMB', tanks: 'TANKS', survival: 'SURVIVAL', golf: 'GOLF' };
let selectedGame = 'timebomb';
let selectedTanksSize = 'classic';
let selectedTanksPlayerCount = 2;
let selectedBotCount = 0;
const selectedTankColors = [0, 1, 2];
const defaultControlIds = ['wasd', 'yghj', 'arrows'];
const selectedControlIds = [...defaultControlIds];
let activeMode = null;
let activeGame = null;

function drawTanksSetupPreview() {
  const survival = selectedGame === 'survival';
  drawTanksPreview($('tanksPreviewCanvas'), selectedTanksSize, selectedTanksPlayerCount,
    survival ? selectedTanksPlayerCount : selectedBotCount, selectedTankColors, { survival });
}

const SURVIVAL_RECORDS_KEY = 'airplane.tanks.survival.highscores.v1';
function readSurvivalRecords() {
  try { return JSON.parse(localStorage.getItem(SURVIVAL_RECORDS_KEY) || '{}'); }
  catch { return {}; }
}

function refreshGolfRecord() {
  if (!$('golfRecord')) return;
  let best = 0;
  try { best = Math.max(0, Number(localStorage.getItem('airplane.golf.highscore.v1')) || 0); }
  catch { /* local storage can be unavailable */ }
  $('golfRecord').textContent = `BEST · ${best} POINT${best === 1 ? '' : 'S'}`;
}

function refreshSurvivalRecord() {
  if (!$('survivalRecord')) return;
  const record = readSurvivalRecords()[String(selectedTanksPlayerCount)] || { wave: 0, kills: 0 };
  $('survivalRecord').textContent = `BEST · WAVE ${Number(record.wave) || 0} · ${Number(record.kills) || 0} BOTS`;
  $('survivalRules').textContent = `Wave 1: ${selectedTanksPlayerCount} vs ${selectedTanksPlayerCount} · Wave 2: ${selectedTanksPlayerCount} vs ${selectedTanksPlayerCount * 2} · Wave 3: ${selectedTanksPlayerCount} vs ${selectedTanksPlayerCount * 3}. A fallen teammate returns when the next wave starts; the run ends only when everyone is down.`;
}

function selectGame(id) {
  if (!modeNames[id]) return;
  selectedGame = id;
  $('setupScreen').dataset.game = id;
  $('gameModeMenu').querySelectorAll('[data-game]').forEach((button) => {
    const selected = button.dataset.game === id;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  const tanksMode = id === 'tanks' || id === 'survival';
  const golfMode = id === 'golf';
  $('setupCanvasSlot').classList.toggle('is-hidden', tanksMode || golfMode);
  $('tanksSetupPreview').classList.toggle('is-hidden', !tanksMode);
  $('golfSetupPreview').classList.toggle('is-hidden', !golfMode);
  $('timebombSettings').classList.toggle('is-hidden', id !== 'timebomb');
  $('mapSetting').classList.toggle('is-hidden', id !== 'timebomb');
  $('tanksSettings').classList.toggle('is-hidden', !tanksMode);
  $('survivalSummary').classList.toggle('is-hidden', id !== 'survival');
  $('golfSummary').classList.toggle('is-hidden', !golfMode);
  $('tanksBotSetting').classList.toggle('is-hidden', id === 'survival');
  $('startButton').innerHTML = id === 'survival' ? 'PLAY SURVIVAL <span>↗</span>'
    : golfMode ? 'PLAY GOLF <span>↗</span>' : 'PLAY <span>↗</span>';
  if (tanksMode) drawTanksSetupPreview();
  if (golfMode) drawGolfPreview($('golfPreviewCanvas'));
  refreshMapSizeLabels();
  refreshSurvivalRecord();
  refreshGolfRecord();
}

function refreshMapSizeLabels() {
  const totalPlayers = Math.max(2, selectedTanksPlayerCount + (selectedGame === 'survival' ? 12 : selectedBotCount));
  $('tanksSizeOptions').querySelectorAll('[data-size]').forEach((button) => {
    const size = getMapDimensions(button.dataset.size, totalPlayers);
    button.querySelector('span').textContent = size.cols + ' × ' + size.rows;
  });
}

function refreshBotOptions() {
  selectedBotCount = Math.max(selectedTanksPlayerCount === 1 ? 1 : 0, selectedBotCount);
  $('tanksAddBots').textContent = selectedBotCount ? 'BOTS: ' + selectedBotCount : '+ ADD BOTS';
  $('tanksBotOptions').querySelectorAll('[data-bots]').forEach((button) => {
    const count = Number(button.dataset.bots);
    const unavailable = count === 0 && selectedTanksPlayerCount === 1;
    button.disabled = unavailable;
    const selected = count === selectedBotCount;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  refreshMapSizeLabels();
  drawTanksSetupPreview();
}

function refreshColorPickers() {
  $('tanksSettings').querySelectorAll('[data-player-color]').forEach((picker) => {
    const playerIndex = Number(picker.dataset.playerColor);
    if (!picker.dataset.optionsReady) {
      PALETTES.forEach((palette, colorIndex) => {
        const option = document.createElement('option');
        option.value = String(colorIndex);
        option.textContent = palette.name;
        picker.append(option);
      });
      picker.dataset.optionsReady = 'true';
      picker.addEventListener('change', () => {
        const colorIndex = Number(picker.value);
        const previousColor = selectedTankColors[playerIndex];
        const duplicatePlayer = selectedTankColors.findIndex((value, index) => index !== playerIndex && value === colorIndex);
        if (duplicatePlayer >= 0) {
          picker.value = String(previousColor);
          return;
        }
        selectedTankColors[playerIndex] = colorIndex;
        refreshColorPickers();
        drawTanksSetupPreview();
      });
    }
    picker.querySelectorAll('option').forEach((option) => {
      const colorIndex = Number(option.value);
      option.disabled = selectedTankColors.some((value, index) => index !== playerIndex && value === colorIndex);
    });
    picker.value = String(selectedTankColors[playerIndex]);
    const chip = picker.closest('.tanks-color-picker').querySelector('.tanks-color-chip');
    chip.style.setProperty('--tank-color', PALETTES[selectedTankColors[playerIndex]].base);
  });
}

function returnToSetup() {
  activeGame?.destroy?.();
  activeGame = null;
  activeMode = null;
  $('otherGameMount').replaceChildren();
  $('otherGameScreen').classList.add('is-hidden');
  $('gameScreen').classList.add('is-hidden');
  $('settingsScreen').classList.add('is-hidden');
  $('setupMain').classList.remove('is-hidden');
  $('setupScreen').classList.remove('is-hidden');
  refreshSurvivalRecord();
  refreshGolfRecord();
  window.airplane?.setFullscreen(false);
}

function startCurrent() {
  if (selectedGame === 'timebomb') return false;
  if (activeMode === selectedGame && activeGame) return true;
  activeGame?.destroy?.();
  activeMode = selectedGame;
  $('setupScreen').classList.add('is-hidden');
  $('gameScreen').classList.add('is-hidden');
  $('otherGameScreen').classList.remove('is-hidden');
  $('otherGameTitle').textContent = modeNames[selectedGame];
  $('otherGameMount').replaceChildren();
  window.airplane?.setFullscreen(true);
  activeGame = selectedGame === 'golf'
    ? startGolfGame($('otherGameMount'))
    : startTanksGame($('otherGameMount'), selectedTanksSize, selectedTanksPlayerCount, selectedControlIds,
      selectedGame === 'survival' ? selectedTanksPlayerCount : selectedBotCount, selectedTankColors,
      { mode: selectedGame });
  return true;
}

$('gameModeMenu').querySelectorAll('[data-game]').forEach((item) => item.addEventListener('click', () => selectGame(item.dataset.game)));
$('tanksSizeOptions').querySelectorAll('[data-size]').forEach((item) => item.addEventListener('click', () => {
  if (!MAP_SIZES[item.dataset.size]) return;
  selectedTanksSize = item.dataset.size;
  $('tanksSizeOptions').querySelectorAll('[data-size]').forEach((button) => {
    const selected = button.dataset.size === selectedTanksSize;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  drawTanksSetupPreview();
}));
$('tanksPlayerOptions').querySelectorAll('[data-count]').forEach((item) => item.addEventListener('click', () => {
  selectedTanksPlayerCount = Math.max(1, Math.min(3, Number(item.dataset.count) || 2));
  if (selectedTanksPlayerCount === 1 && selectedBotCount === 0) selectedBotCount = 1;
  $('tanksPlayerOptions').querySelectorAll('[data-count]').forEach((button) => {
    const selected = Number(button.dataset.count) === selectedTanksPlayerCount;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  document.querySelector('[data-third-player]').classList.toggle('is-hidden', selectedTanksPlayerCount < 3);
  const selects = Array.from($('tanksSettings').querySelectorAll('[data-player-control]'));
  const used = new Set();
  for (let index = 0; index < selectedTanksPlayerCount; index += 1) {
    if (used.has(selects[index].value)) {
      const available = defaultControlIds.find((id) => !used.has(id));
      selects[index].value = available;
    }
    selectedControlIds[index] = selects[index].value;
    used.add(selects[index].value);
  }
  refreshControlOptions();
  refreshBotOptions();
  refreshMapSizeLabels();
  drawTanksSetupPreview();
  refreshSurvivalRecord();
}));

$('tanksAddBots').addEventListener('click', () => {
  const options = $('tanksBotOptions');
  const opening = options.classList.contains('is-hidden');
  options.classList.toggle('is-hidden', !opening);
  $('tanksAddBots').setAttribute('aria-expanded', String(opening));
  if (opening && selectedBotCount === 0) {
    selectedBotCount = 1;
    refreshBotOptions();
  }
});
$('tanksBotOptions').querySelectorAll('[data-bots]').forEach((button) => button.addEventListener('click', () => {
  selectedBotCount = Math.max(0, Math.min(4, Number(button.dataset.bots) || 0));
  refreshBotOptions();
}));

function refreshControlOptions() {
  const selects = Array.from($('tanksSettings').querySelectorAll('[data-player-control]'));
  const activeValues = selects.slice(0, selectedTanksPlayerCount).map((select) => select.value);
  selects.forEach((select, index) => {
    Array.from(select.options).forEach((option) => {
      option.disabled = activeValues.includes(option.value) && option.value !== select.value;
    });
    select.closest('.tanks-control-row').classList.toggle('is-hidden', index >= selectedTanksPlayerCount);
  });
  $('tanksMouseHint').classList.toggle('is-hidden', !activeValues.includes('mouse'));
}

$('tanksSettings').querySelectorAll('[data-player-control]').forEach((select) => select.addEventListener('change', () => {
  const selects = Array.from($('tanksSettings').querySelectorAll('[data-player-control]'));
  const changedIndex = selects.indexOf(select);
  const previousControl = selectedControlIds[changedIndex];
  const duplicateIndex = selects.findIndex((other, index) => index !== changedIndex
    && index < selectedTanksPlayerCount && other.value === select.value);
  if (duplicateIndex >= 0) {
    selects[duplicateIndex].value = previousControl;
    selectedControlIds[duplicateIndex] = previousControl;
  }
  selectedControlIds[changedIndex] = select.value;
  refreshControlOptions();
}));
refreshControlOptions();
refreshColorPickers();
refreshMapSizeLabels();
refreshGolfRecord();
$('otherBack').addEventListener('click', returnToSetup);
$('otherRestart').addEventListener('click', () => activeGame?.restart?.());

function showSetupSettings(show) {
  $('setupScreen').classList.toggle('settings-open', show);
  $('setupMain').classList.toggle('is-hidden', show);
  $('settingsScreen').classList.toggle('is-hidden', !show);
}

$('settingsNav').addEventListener('click', async () => {
  showSetupSettings(true);
  const state = await window.airplane?.getUpdateState?.();
  if (state) renderUpdateState(state);
});
$('settingsBack').addEventListener('click', () => showSetupSettings(false));

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const units = ['B', 'KB', 'MB', 'GB'];
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / (1024 ** index)).toFixed(index > 1 ? 1 : 0)} ${units[index]}`;
}

function renderUpdateState(state = {}) {
  $('currentVersion').textContent = state.currentVersion || '—';
  const statusText = {
    waiting: 'Preparing update check',
    checking: 'Checking for updates',
    downloading: `Downloading ${state.version ? `version ${state.version}` : 'update'}`,
    ready: 'Update ready to install',
    installing: 'Restarting to install update',
    'up-to-date': 'You’re up to date',
    error: 'Could not check for updates',
    unsupported: 'Automatic updates are available in the Windows Setup app'
  };
  $('updateStatus').textContent = statusText[state.status] || 'Update status unavailable';
  const percent = Math.max(0, Math.min(100, Number(state.percent) || 0));
  const hasProgress = state.status === 'downloading' || state.status === 'ready';
  $('updateProgressWrap').classList.toggle('is-hidden', !hasProgress);
  $('updateProgressBar').style.width = `${state.status === 'ready' ? 100 : percent}%`;
  $('updateProgressBar').setAttribute('aria-valuenow', String(state.status === 'ready' ? 100 : Math.round(percent)));
  $('updatePercent').textContent = hasProgress ? `${Math.round(state.status === 'ready' ? 100 : percent)}%` : '';
  if (state.status === 'downloading') {
    const total = Number(state.total) || 0;
    const transferred = Number(state.transferred) || 0;
    const speed = Number(state.bytesPerSecond) || 0;
    $('updateProgressDetail').textContent = `${formatBytes(transferred)} of ${formatBytes(total)} · ${formatBytes(speed)}/s`;
  } else if (state.status === 'ready') {
    $('updateProgressDetail').textContent = `Version ${state.version || ''} is downloaded`;
  } else {
    $('updateProgressDetail').textContent = '';
  }
  const messages = {
    waiting: 'Airplane checks for stable updates automatically after launch.',
    checking: 'Checking GitHub for the latest stable version.',
    downloading: 'The update installs only when you choose Restart.',
    ready: `Version ${state.version || ''} is ready. Restart when you’re ready to install it.`,
    installing: 'Airplane is closing and will reopen with the new version.',
    'up-to-date': 'You have the latest stable version.',
    error: state.errorMessage || 'Try checking again in a moment.',
    unsupported: 'Install the Windows Setup app to receive updates. Portable and non-Windows builds cannot install updates automatically.'
  };
  $('updateMessage').textContent = messages[state.status] || 'Updates are available in the Windows Setup app.';
  const busy = ['checking', 'downloading', 'installing'].includes(state.status);
  $('updateAction').disabled = !state.supported || busy;
  $('updateAction').textContent = state.status === 'ready' ? 'Restart and install'
    : state.status === 'checking' ? 'Checking…'
      : state.status === 'downloading' ? 'Downloading…'
        : state.status === 'installing' ? 'Restarting…'
          : state.supported ? 'Check for updates' : 'Windows Setup required';
  $('updateAction').dataset.action = state.status === 'ready' ? 'install' : 'check';
}

$('updateAction').addEventListener('click', () => {
  if ($('updateAction').dataset.action === 'install') window.airplane?.restartAndInstall?.();
  else window.airplane?.checkForUpdates?.();
});
window.airplane?.onUpdateState?.(renderUpdateState);
window.airplane?.getUpdateState?.().then(renderUpdateState);
window.airplaneCollection = { startCurrent, returnToSetup, getSelectedGame: () => selectedGame };

selectGame('timebomb');

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && activeMode) {
    event.preventDefault();
    returnToSetup();
  }
});
