import { startTanksGame, drawTanksPreview, getMapDimensions, MAP_SIZES, PALETTES } from './tanks-game.js';

const $ = (id) => document.getElementById(id);
const modeNames = { timebomb: 'TIMEBOMB', tanks: 'TANKS' };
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
  drawTanksPreview($('tanksPreviewCanvas'), selectedTanksSize, selectedTanksPlayerCount, selectedBotCount, selectedTankColors);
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
  $('setupCanvasSlot').classList.toggle('is-hidden', id !== 'timebomb');
  $('tanksSetupPreview').classList.toggle('is-hidden', id !== 'tanks');
  $('timebombSettings').classList.toggle('is-hidden', id !== 'timebomb');
  $('mapSetting').classList.toggle('is-hidden', id !== 'timebomb');
  $('tanksSettings').classList.toggle('is-hidden', id !== 'tanks');
  if (id === 'tanks') drawTanksSetupPreview();
}

function refreshMapSizeLabels() {
  const totalPlayers = Math.max(2, selectedTanksPlayerCount + selectedBotCount);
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
  $('setupScreen').classList.remove('is-hidden');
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
  activeGame = startTanksGame($('otherGameMount'), selectedTanksSize, selectedTanksPlayerCount, selectedControlIds, selectedBotCount, selectedTankColors);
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
$('otherBack').addEventListener('click', returnToSetup);
$('otherRestart').addEventListener('click', () => activeGame?.restart?.());
window.airplaneCollection = { startCurrent, returnToSetup, getSelectedGame: () => selectedGame };

selectGame('timebomb');

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && activeMode) {
    event.preventDefault();
    returnToSetup();
  }
});
