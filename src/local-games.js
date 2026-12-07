import { startTanksGame, drawTanksPreview, PALETTES } from './tanks-game.js';
import { startGolfGame, drawGolfPreview } from './golf-game.js';

const $ = (id) => document.getElementById(id);
const modeNames = { timebomb: 'TIMEBOMB', tanks: 'TANKS', golf: 'GOLF' };
let selectedGame = 'timebomb';
let selectedTanksMode = 'battle';
let selectedTanksPlayerCount = 2;
let selectedBotCount = 0;
let selectedTeamSize = 2;
const selectedTankColors = [0, 1, 2];
const defaultControlIds = ['wasd', 'arrows', 'mouse'];
const selectedControlIds = [...defaultControlIds];
let activeMode = null;
let activeGame = null;

function drawTanksSetupPreview() {
  const survival = selectedTanksMode === 'survival';
  const teamMode = selectedTanksMode === 'teams';
  const teamCount = selectedTeamSize === 2 ? 8 : 6;
  const previewBots = survival ? selectedTanksPlayerCount
    : teamMode ? teamCount * selectedTeamSize - selectedTanksPlayerCount
      : selectedBotCount;
  drawTanksPreview($('tanksPreviewCanvas'), 'tiny', selectedTanksPlayerCount,
    previewBots, selectedTankColors, { survival, teamMode, teamSize: selectedTeamSize, teamCount });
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
  const tanksMode = id === 'tanks';
  const golfMode = id === 'golf';
  $('setupCanvasSlot').classList.toggle('is-hidden', tanksMode || golfMode);
  $('tanksSetupPreview').classList.toggle('is-hidden', !tanksMode);
  $('golfSetupPreview').classList.toggle('is-hidden', !golfMode);
  $('timebombSettings').classList.toggle('is-hidden', id !== 'timebomb');
  $('mapSetting').classList.toggle('is-hidden', id !== 'timebomb');
  $('tanksSettings').classList.toggle('is-hidden', !tanksMode);
  $('survivalSummary').classList.toggle('is-hidden', !tanksMode || selectedTanksMode !== 'survival');
  $('teamsSetup').classList.toggle('is-hidden', !tanksMode || selectedTanksMode !== 'teams');
  $('golfSummary').classList.toggle('is-hidden', !golfMode);
  $('tanksBotSetting').classList.toggle('is-hidden', !tanksMode || selectedTanksMode !== 'battle');
  $('tanksIntro').classList.toggle('is-hidden', !tanksMode || selectedTanksMode !== 'battle');
  $('tanksPlayerSetting').querySelector('.setting-title').textContent = selectedTanksMode === 'teams' ? 'YOUR TEAM' : 'PLAYERS';
  $('startButton').innerHTML = tanksMode
    ? selectedTanksMode === 'survival' ? 'PLAY SURVIVAL <span>↗</span>'
      : selectedTanksMode === 'teams' ? `PLAY ${selectedTeamSize === 2 ? 'DUOS' : 'TRIOS'} <span>↗</span>`
        : 'PLAY <span>↗</span>'
    : golfMode ? 'PLAY GOLF <span>↗</span>' : 'PLAY <span>↗</span>';
  refreshPlayerOptions();
  refreshTeamFormat();
  if (tanksMode) refreshBotOptions();
  if (golfMode) drawGolfPreview($('golfPreviewCanvas'));
  refreshSurvivalRecord();
  refreshGolfRecord();
}

function refreshBotOptions() {
  const minimum = selectedTanksMode === 'battle' && selectedTanksPlayerCount === 1 ? 1 : 0;
  selectedBotCount = Math.max(minimum, Math.min(24, Math.trunc(Number(selectedBotCount) || 0)));
  $('tanksBotCount').min = String(minimum);
  $('tanksBotCount').value = String(selectedBotCount);
  drawTanksSetupPreview();
}

function selectTanksMode(mode) {
  selectedTanksMode = ['survival', 'teams'].includes(mode) ? mode : 'battle';
  $('tanksModeOptions').querySelectorAll('[data-tanks-mode]').forEach((button) => {
    const selected = button.dataset.tanksMode === selectedTanksMode;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  $('tanksIntro').classList.toggle('is-hidden', selectedTanksMode !== 'battle');
  $('survivalSummary').classList.toggle('is-hidden', selectedTanksMode !== 'survival');
  $('teamsSetup').classList.toggle('is-hidden', selectedTanksMode !== 'teams');
  $('tanksBotSetting').classList.toggle('is-hidden', selectedTanksMode !== 'battle');
  $('tanksPlayerSetting').querySelector('.setting-title').textContent = selectedTanksMode === 'teams' ? 'YOUR TEAM' : 'PLAYERS';
  $('startButton').innerHTML = selectedTanksMode === 'survival' ? 'PLAY SURVIVAL <span>↗</span>'
    : selectedTanksMode === 'teams' ? `PLAY ${selectedTeamSize === 2 ? 'DUOS' : 'TRIOS'} <span>↗</span>`
      : 'PLAY <span>↗</span>';
  refreshPlayerOptions();
  refreshTeamFormat();
  refreshBotOptions();
  refreshColorPickers();
  refreshSurvivalRecord();
  drawTanksSetupPreview();
}

function refreshPlayerOptions() {
  const maxPlayers = selectedTanksMode === 'teams' ? selectedTeamSize : 3;
  selectedTanksPlayerCount = Math.min(selectedTanksPlayerCount, maxPlayers);
  $('tanksPlayerOptions').querySelectorAll('[data-count]').forEach((button) => {
    const count = Number(button.dataset.count);
    const selected = count === selectedTanksPlayerCount;
    button.disabled = count > maxPlayers;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  document.querySelector('[data-third-player]').classList.toggle('is-hidden', selectedTanksPlayerCount < 3);
  refreshControlOptions();
}

function refreshTeamFormat() {
  $('teamFormatOptions').querySelectorAll('[data-team-size]').forEach((button) => {
    const selected = Number(button.dataset.teamSize) === selectedTeamSize;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  $('teamModeHint').textContent = selectedTeamSize === 2
    ? '8 teams of 2. Bots fill open teammate spots.'
    : '6 teams of 3. Bots fill open teammate spots.';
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
        const duplicatePlayer = selectedTanksMode === 'teams' ? -1
          : selectedTankColors.findIndex((value, index) => index !== playerIndex && value === colorIndex);
        if (duplicatePlayer >= 0) {
          picker.value = String(previousColor);
          return;
        }
        selectedTankColors[playerIndex] = colorIndex;
        if (selectedTanksMode === 'teams' && playerIndex === 0) {
          const used = new Set([colorIndex]);
          for (let index = 1; index < selectedTankColors.length; index += 1) {
            if (used.has(selectedTankColors[index])) {
              const available = PALETTES.findIndex((_, candidate) => !used.has(candidate));
              selectedTankColors[index] = Math.max(0, available);
            }
            used.add(selectedTankColors[index]);
          }
        }
        refreshColorPickers();
        drawTanksSetupPreview();
      });
    }
    picker.querySelectorAll('option').forEach((option) => {
      const colorIndex = Number(option.value);
      option.disabled = selectedTanksMode !== 'teams'
        && selectedTankColors.some((value, index) => index !== playerIndex && value === colorIndex);
    });
    picker.disabled = selectedTanksMode === 'teams' && playerIndex > 0;
    const shownColor = selectedTanksMode === 'teams' ? selectedTankColors[0] : selectedTankColors[playerIndex];
    picker.value = String(shownColor);
    const chip = picker.closest('.tanks-color-picker').querySelector('.tanks-color-chip');
    chip.style.setProperty('--tank-color', PALETTES[shownColor].base);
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
  if (selectedGame === 'tanks' && selectedTanksMode === 'battle') refreshBotOptions();
  const requestedMode = selectedGame === 'tanks'
    ? `tanks-${selectedTanksMode}${selectedTanksMode === 'teams' ? `-${selectedTeamSize}` : ''}`
    : selectedGame;
  if (activeMode === requestedMode && activeGame) return true;
  activeGame?.destroy?.();
  activeMode = requestedMode;
  $('setupScreen').classList.add('is-hidden');
  $('gameScreen').classList.add('is-hidden');
  $('otherGameScreen').classList.remove('is-hidden');
  $('otherGameTitle').textContent = selectedGame === 'tanks'
    ? selectedTanksMode === 'survival' ? 'SURVIVAL'
      : selectedTanksMode === 'teams' ? selectedTeamSize === 2 ? 'DUOS' : 'TRIOS'
        : 'TANKS'
    : modeNames[selectedGame];
  $('otherGameMount').replaceChildren();
  window.airplane?.setFullscreen(true);
  activeGame = selectedGame === 'golf'
    ? startGolfGame($('otherGameMount'))
    : startTanksGame($('otherGameMount'), 'tiny', selectedTanksPlayerCount, selectedControlIds,
      selectedTanksMode === 'survival' ? selectedTanksPlayerCount : selectedTanksMode === 'teams' ? 0 : selectedBotCount, selectedTankColors,
      { mode: selectedTanksMode, teamSize: selectedTeamSize });
  return true;
}

$('gameModeMenu').querySelectorAll('[data-game]').forEach((item) => item.addEventListener('click', () => selectGame(item.dataset.game)));
$('tanksModeOptions').querySelectorAll('[data-tanks-mode]').forEach((button) => button.addEventListener('click', () => selectTanksMode(button.dataset.tanksMode)));
$('teamFormatOptions').querySelectorAll('[data-team-size]').forEach((button) => button.addEventListener('click', () => {
  selectedTeamSize = Number(button.dataset.teamSize) === 3 ? 3 : 2;
  refreshTeamFormat();
  refreshPlayerOptions();
  refreshColorPickers();
  $('startButton').innerHTML = `PLAY ${selectedTeamSize === 2 ? 'DUOS' : 'TRIOS'} <span>↗</span>`;
  drawTanksSetupPreview();
}));
$('tanksPlayerOptions').querySelectorAll('[data-count]').forEach((item) => item.addEventListener('click', () => {
  const maxPlayers = selectedTanksMode === 'teams' ? selectedTeamSize : 3;
  selectedTanksPlayerCount = Math.max(1, Math.min(maxPlayers, Number(item.dataset.count) || 2));
  refreshPlayerOptions();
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
  drawTanksSetupPreview();
  refreshSurvivalRecord();
}));

$('tanksBotCount').addEventListener('input', () => {
  const input = $('tanksBotCount');
  if (!input.value) return;
  const minimum = selectedTanksPlayerCount === 1 ? 1 : 0;
  const parsed = Number(input.value);
  if (!Number.isFinite(parsed)) return;
  selectedBotCount = Math.max(minimum, Math.min(24, Math.trunc(parsed)));
  drawTanksSetupPreview();
});
$('tanksBotCount').addEventListener('change', refreshBotOptions);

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
