import { startTanksGame, drawTanksPreview, PALETTES, maxLocalPlayersForTeams, requiredTeamBotCount } from './tanks-game.js';
import { createSoundManager } from './sound.js';

const $ = (id) => document.getElementById(id);
const modeNames = {
  battle: 'BATTLE',
  survival: 'SURVIVAL',
  hill: 'GLADIATOR',
  ctf: 'FLAG CAPTURE',
  soul: 'SOUL HUNTER',
  payload: 'PAYLOAD',
  practice: 'PRACTICE'
};
const practiceModeNames = { battle: 'BATTLE', survival: 'SURVIVAL', hill: 'GLADIATOR', ctf: 'FLAG CAPTURE', soul: 'SOUL HUNTER', payload: 'PAYLOAD', dodge: 'BULLET DODGE' };
const teamCount = 4;
let selectedTanksMode = 'battle';
let selectedPracticeMode = 'battle';
let survivalDifficulty = 'normal';
let practiceDodgeRate = 2;
let selectedTanksPlayerCount = 2;
let selectedBotCount = 0;
let battleTeamSize = 0;
let battleRoundsToWin = 8;
let objectiveTeamSize = 2;
let ctfTeamSize = 1;
let payloadTeamSize = 1;
let objectiveMatchDuration = 180;
let soulTeamSize = 0;
let botCountTouched = false;
const selectedTankColors = [0, 1, 2];
const defaultControlIds = ['wasd', 'arrows', 'mouse'];
const selectedControlIds = [...defaultControlIds];
let activeMode = null;
let activeGame = null;
let previewMapSeed = (Math.random() * 0xffffffff) >>> 0 || 1;
const PREFERENCES_KEY = 'tanks.setup.preferences.v1';
let storedPreferences = {};
try { storedPreferences = JSON.parse(localStorage.getItem(PREFERENCES_KEY) || '{}') || {}; }
catch { storedPreferences = {}; }
const validModes = new Set(Object.keys(modeNames));
if (validModes.has(storedPreferences.mode)) selectedTanksMode = storedPreferences.mode;
if (Object.hasOwn(practiceModeNames, storedPreferences.practiceMode)) selectedPracticeMode = storedPreferences.practiceMode;
if (storedPreferences.survivalDifficulty === 'hard') survivalDifficulty = 'hard';
practiceDodgeRate = Math.max(1, Math.min(12, Math.round(Number(storedPreferences.practiceDodgeRate) || 2)));
selectedTanksPlayerCount = Math.max(1, Math.min(3, Number(storedPreferences.players) || 2));
selectedBotCount = Math.max(0, Math.min(24, Number(storedPreferences.bots) || 0));
botCountTouched = Number.isFinite(Number(storedPreferences.bots));
battleTeamSize = [0, 2, 3].includes(Number(storedPreferences.battleTeamSize)) ? Number(storedPreferences.battleTeamSize) : 0;
battleRoundsToWin = Math.max(1, Math.min(20, Number(storedPreferences.battleRounds) || 8));
objectiveTeamSize = Number(storedPreferences.objectiveTeamSize) === 1 ? 1 : 2;
ctfTeamSize = [1, 2, 3, 4].includes(Number(storedPreferences.ctfTeamSize)) ? Number(storedPreferences.ctfTeamSize) : 1;
payloadTeamSize = [1, 2, 3, 4].includes(Number(storedPreferences.payloadTeamSize)) ? Number(storedPreferences.payloadTeamSize) : 1;
objectiveMatchDuration = Math.max(30, Math.min(300, Number(storedPreferences.objectiveDuration) || 180));
soulTeamSize = Number(storedPreferences.soulTeamSize) === 2 ? 2 : 0;
const savedBulletReloadSeconds = Number(storedPreferences.bulletReloadSeconds);
let bulletReloadCustomized = Boolean(storedPreferences.bulletReloadCustomized);
let bulletReloadSeconds = Math.max(.1, Math.min(5,
  Number.isFinite(savedBulletReloadSeconds) && savedBulletReloadSeconds > 0 ? savedBulletReloadSeconds : 2));
if (!bulletReloadCustomized && savedBulletReloadSeconds === 3) bulletReloadSeconds = 2;
let shotCooldownEnabled = storedPreferences.shotCooldownEnabled !== false;
let tankColoredBullets = Boolean(storedPreferences.tankColoredBullets);
let respawnDelaySeconds = Math.max(.5, Math.min(5, Number(storedPreferences.respawnDelaySeconds) || 2.2));
const savedSpawnProtectionSeconds = Number(storedPreferences.spawnProtectionSeconds);
let spawnProtectionSeconds = Math.max(0, Math.min(5,
  Number.isFinite(savedSpawnProtectionSeconds) ? savedSpawnProtectionSeconds : 1.1));
let tankSpeedPercent = Math.max(50, Math.min(150, Number(storedPreferences.tankSpeedPercent) || 100));
let flagCarrierSpeedPercent = Math.max(50, Math.min(100, Number(storedPreferences.flagCarrierSpeedPercent) || 85));
let speedBoostPercent = Math.max(100, Math.min(200, Number(storedPreferences.speedBoostPercent) || 125));
const storedPayloadSpeed = Number(storedPreferences.payloadSpeedPercent);
const payloadSpeedSettingVersion = Number(storedPreferences.payloadSpeedSettingVersion) || 0;
let payloadSpeedPercent = payloadSpeedSettingVersion >= 2
  ? Math.max(50, Math.min(150, Number.isFinite(storedPayloadSpeed) ? storedPayloadSpeed : 100))
  : Number.isFinite(storedPayloadSpeed)
    ? Math.max(50, Math.min(150, storedPayloadSpeed === 100 ? 100 : storedPayloadSpeed - 50))
    : 100;
let soulWeightPercent = Math.max(0, Math.min(15,
  Number.isFinite(Number(storedPreferences.soulWeightPercent)) ? Number(storedPreferences.soulWeightPercent) : 5));
if (Array.isArray(storedPreferences.colors)) storedPreferences.colors.slice(0, 3).forEach((value, index) => {
  selectedTankColors[index] = Math.max(0, Math.min(PALETTES.length - 1, Number(value) || 0));
});
if (Array.isArray(storedPreferences.controls)) storedPreferences.controls.slice(0, 3).forEach((value, index) => {
  if (['wasd', 'arrows', 'mouse'].includes(value)) selectedControlIds[index] = value;
});
for (let index = 0; index < selectedTanksPlayerCount; index += 1) {
  if (selectedControlIds.slice(0, index).includes(selectedControlIds[index])) {
    selectedControlIds[index] = defaultControlIds.find((value) => !selectedControlIds.slice(0, index).includes(value));
  }
}
normalizeHumanColors();
const soundManager = createSoundManager({
  volume: storedPreferences.soundVolume === undefined ? .7 : Number(storedPreferences.soundVolume),
  muted: Boolean(storedPreferences.soundMuted)
});

function savePreferences() {
  try {
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify({
      mode: selectedTanksMode, practiceMode: selectedPracticeMode, survivalDifficulty, practiceDodgeRate,
      players: selectedTanksPlayerCount, bots: selectedBotCount,
      battleTeamSize, battleRounds: battleRoundsToWin,
      objectiveTeamSize, ctfTeamSize, payloadTeamSize, objectiveDuration: objectiveMatchDuration, soulTeamSize, colors: selectedTankColors,
      controls: selectedControlIds, bulletReloadSeconds, bulletReloadCustomized, shotCooldownEnabled, tankColoredBullets,
      respawnDelaySeconds, spawnProtectionSeconds, tankSpeedPercent, flagCarrierSpeedPercent, speedBoostPercent, payloadSpeedPercent,
      payloadSpeedSettingVersion: 2, soulWeightPercent,
      soundVolume: soundManager.volume, soundMuted: soundManager.muted
    }));
  } catch { /* Keep settings usable when local storage is disabled. */ }
}

function updateSoundButtons() {
  const muted = soundManager.muted || soundManager.volume === 0;
  [$('soundSetup'), $('otherMute')].forEach((button) => {
    if (!button) return;
    const shortcut = button.id === 'otherMute' ? ' (M)' : '';
    button.textContent = muted ? '♪' : '♫';
    button.classList.toggle('muted', muted);
    button.setAttribute('aria-pressed', String(muted));
    button.setAttribute('aria-label', `${muted ? 'Turn sound on' : 'Mute sound'}${shortcut}`);
    button.title = `${muted ? 'Turn sound on' : 'Mute sound'}${shortcut}`;
    if (button.id === 'otherMute') button.setAttribute('aria-keyshortcuts', 'M');
  });
  $('soundSettingsToggle').textContent = muted ? 'SOUND OFF' : 'SOUND ON';
  $('soundSettingsToggle').setAttribute('aria-pressed', String(muted));
}

function toggleSound() {
  const muted = soundManager.muted || soundManager.volume === 0;
  if (muted && soundManager.volume === 0) {
    soundManager.setVolume(.45);
    $('soundVolume').value = '45';
    $('soundVolumeValue').textContent = '45%';
  }
  soundManager.setMuted(!muted);
  updateSoundButtons();
  savePreferences();
}

function setupGameMode() {
  return selectedTanksMode === 'practice' ? selectedPracticeMode === 'dodge' ? 'battle' : selectedPracticeMode : selectedTanksMode;
}

function isObjectiveMode() {
  return setupGameMode() === 'hill' || setupGameMode() === 'ctf';
}

function isTimedMode() {
  return isObjectiveMode() || setupGameMode() === 'soul';
}

function currentTeamCount() {
  const mode = setupGameMode();
  if (mode === 'ctf' || mode === 'payload') return 2;
  return teamCount;
}

function currentTeamSize() {
  const mode = setupGameMode();
  if (mode === 'battle') return battleTeamSize;
  if (mode === 'ctf') return ctfTeamSize;
  if (mode === 'payload') return payloadTeamSize;
  if (isObjectiveMode()) return objectiveTeamSize;
  if (mode === 'soul') return soulTeamSize;
  return 0;
}

function usesTeams() {
  return currentTeamSize() > 0;
}

function formatDuration(seconds) {
  const minutes = Math.floor(seconds / 60);
  const remainder = String(seconds % 60).padStart(2, '0');
  return `${minutes}:${remainder}`;
}

function maxHumanPlayers() {
  const mode = setupGameMode();
  if (mode === 'survival') return 3;
  if (mode === 'ctf') return maxLocalPlayersForTeams(2, ctfTeamSize);
  if (mode === 'payload') return maxLocalPlayersForTeams(2, payloadTeamSize);
  if (mode === 'soul' && currentTeamSize() === 2) return 2;
  const size = currentTeamSize();
  if (!size || size === 1) return 3;
  return size;
}

function botLimits() {
  if (selectedTanksMode === 'practice') return { min: 0, max: 0 };
  const mode = setupGameMode();
  const size = currentTeamSize();
  if (mode === 'survival') return { min: 0, max: 0 };
  if (mode === 'ctf' || mode === 'payload') {
    const size = mode === 'ctf' ? ctfTeamSize : payloadTeamSize;
    const required = requiredTeamBotCount(2, size, selectedTanksPlayerCount);
    return { min: required, max: required };
  }
  if (!size) return { min: selectedTanksPlayerCount === 1 ? 1 : 0, max: 24 };
  const max = Math.min(24, currentTeamCount() * size - selectedTanksPlayerCount);
  const min = Math.max(0, size + 1 - selectedTanksPlayerCount);
  return { min: Math.min(min, max), max };
}

function defaultBotCount() {
  if (selectedTanksMode === 'practice') return 0;
  const mode = setupGameMode();
  if (mode === 'survival') return 0;
  if (mode === 'ctf' || mode === 'payload') {
    const size = mode === 'ctf' ? ctfTeamSize : payloadTeamSize;
    return requiredTeamBotCount(2, size, selectedTanksPlayerCount);
  }
  const size = currentTeamSize();
  if (!size) return selectedTanksPlayerCount === 1 ? 1 : 0;
  return Math.min(24, currentTeamCount() * size - selectedTanksPlayerCount);
}

function drawTanksSetupPreview() {
  const mode = setupGameMode();
  const teamSize = currentTeamSize();
  const survival = mode === 'survival';
  drawTanksPreview($('tanksPreviewCanvas'), 'tiny', selectedTanksPlayerCount,
    selectedTanksMode === 'practice' ? 0 : survival ? Math.max(2, selectedTanksPlayerCount) : selectedBotCount, selectedTankColors,
    { mode, survival, objectiveMode: mode === 'hill' || mode === 'ctf' || mode === 'payload',
      payloadMode: mode === 'payload', soulMode: mode === 'soul',
      teamMode: teamSize > 0, teamSize: teamSize || 1, teamCount: currentTeamCount(), mapSeed: previewMapSeed,
      practice: selectedTanksMode === 'practice' });
  $('previewModeLabel').textContent = selectedTanksMode === 'practice'
    ? `PRACTICE · ${practiceModeNames[selectedPracticeMode]}` : modeNames[mode];
}

const SURVIVAL_RECORDS_KEY = 'airplane.tanks.survival.highscores.v1';
function readSurvivalRecords() {
  try { return JSON.parse(localStorage.getItem(SURVIVAL_RECORDS_KEY) || '{}'); }
  catch { return {}; }
}

function refreshSurvivalRecord() {
  const recordNode = $('survivalRecord');
  const record = readSurvivalRecords()[String(selectedTanksPlayerCount)] || { wave: 0, kills: 0 };
  const wave = Math.max(0, Number(record.wave) || 0);
  const kills = Math.max(0, Number(record.kills) || 0);
  recordNode.innerHTML = `<span class="survival-record-icon" aria-hidden="true">♛</span><span class="survival-record-copy"><small>PERSONAL BEST</small><strong>WAVE ${wave}</strong><span>${kills} TANK${kills === 1 ? '' : 'S'} DEFEATED</span></span>`;
  recordNode.classList.toggle('is-hidden', selectedTanksMode !== 'survival');
}

function modeCopy() {
  const mode = setupGameMode();
  if (selectedTanksMode === 'practice') return {
    eyebrow: `PRACTICE · ${practiceModeNames[selectedPracticeMode]}`,
    description: selectedPracticeMode === 'dodge'
      ? 'Dodge incoming fire. Adjust the shot rate to set the pace.'
      : 'Free play. Grant power-ups and add stationary targets anytime.'
  };
  if (mode === 'survival') return {
    eyebrow: 'SURVIVAL',
    description: survivalDifficulty === 'hard'
      ? 'Hard waves bring twice the bots, each with a random power-up.'
      : 'Keep your team alive and set a new high score.'
  };
  if (mode === 'hill') return {
    eyebrow: 'GLADIATOR',
    description: 'Earn 5 points each second your team controls the hill. Takedowns are worth 5.'
  };
  if (mode === 'ctf') return {
    eyebrow: 'FLAG CAPTURE',
    description: 'Steal the other team’s flag and return it to yours.'
  };
  if (mode === 'soul') return {
    eyebrow: soulTeamSize === 2 ? 'SOUL HUNTER · DUOS' : 'SOUL HUNTER · FREE FOR ALL',
    description: 'Bank carried souls at your flag. A kill steals carried souls and adds one.'
  };
  if (mode === 'payload') return {
    eyebrow: `PAYLOAD · ${['', 'SOLO', 'DUOS', 'TRIOS', 'SQUAD'][payloadTeamSize]}`,
    description: 'Escort the crown along the winding route. The larger team in the ring moves it.'
  };
  if (mode === 'battle' && battleTeamSize === 2) return {
    eyebrow: 'BATTLE · DUOS',
    description: 'Four teams of two. Last team standing earns the point.'
  };
  if (mode === 'battle' && battleTeamSize === 3) return {
    eyebrow: 'BATTLE · TRIOS',
    description: 'Four teams of three. Last team standing earns the point.'
  };
  return {
    eyebrow: 'BATTLE',
    description: 'Play free-for-all with friends and bots.'
  };
}

function refreshModeCopy() {
  const copy = modeCopy();
  const mode = setupGameMode();
  $('modeEyebrow').textContent = copy.eyebrow;
  $('modeDescription').textContent = copy.description;
  $('practiceModeOptions').classList.toggle('is-hidden', selectedTanksMode !== 'practice');
  $('practiceModeOptions').querySelectorAll('[data-practice-mode]').forEach((button) => {
    const selected = button.dataset.practiceMode === selectedPracticeMode;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  $('practiceDodgeSetting').classList.toggle('is-hidden', selectedTanksMode !== 'practice' || selectedPracticeMode !== 'dodge');
  $('practiceDodgeRate').value = String(practiceDodgeRate);
  $('practiceDodgeRateValue').textContent = String(practiceDodgeRate);
  $('survivalDifficultySetting').classList.toggle('is-hidden', mode !== 'survival' || selectedTanksMode === 'practice');
  $('survivalDifficultySetting').querySelectorAll('[data-survival-difficulty]').forEach((button) => {
    const selected = button.dataset.survivalDifficulty === survivalDifficulty;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  $('survivalDifficultyHint').textContent = survivalDifficulty === 'hard'
    ? 'Twice the bots each wave. Every bot gets a random power-up.' : 'Face harder waves each round.';
  $('playerSettingLabel').textContent = usesTeams() && currentTeamSize() > 1 ? 'YOUR TEAM' : 'LOCAL PLAYERS';
  $('formatLabel').textContent = mode === 'battle' ? 'BATTLE FORMAT'
    : mode === 'soul' ? 'FORMAT' : 'TEAM FORMAT';
  $('teamModeHint').textContent = currentTeamSize() === 0
    ? 'Free-for-all. Add up to 24 bots.'
    : mode === 'soul' && currentTeamSize() === 2
      ? `${currentTeamCount()} teams of 2 · Bots fill open slots.`
    : mode === 'ctf'
      ? `Two teams of ${currentTeamSize()} · Bots fill the open slots.`
    : mode === 'payload'
      ? `Two teams of ${payloadTeamSize} · Bots fill open slots.`
    : isObjectiveMode()
      ? `${currentTeamCount()} ${currentTeamSize() === 1 ? 'solo teams' : `teams of ${currentTeamSize()}`} · Bots fill open slots.`
      : `${currentTeamCount()} teams of ${currentTeamSize()} · Bots fill open slots.`;
  const target = battleRoundsToWin;
  $('battleRoundsToWin').value = String(target);
  $('battleRoundsValue').textContent = `${target} ${target === 1 ? 'WIN' : 'WINS'}`;
  $('startButton').innerHTML = selectedTanksMode === 'practice'
    ? 'START PRACTICE <span>↗</span>'
    : mode === 'battle' ? 'PLAY BATTLE <span>↗</span>'
      : mode === 'survival' ? 'PLAY SURVIVAL <span>↗</span>'
        : mode === 'hill' ? 'PLAY GLADIATOR <span>↗</span>'
          : mode === 'ctf' ? 'PLAY FLAG CAPTURE <span>↗</span>'
            : mode === 'payload' ? 'PLAY PAYLOAD <span>↗</span>' : 'PLAY SOUL HUNTER <span>↗</span>';
  $('otherGameTitle').textContent = selectedTanksMode === 'practice'
    ? `PRACTICE · ${practiceModeNames[selectedPracticeMode]}` : modeNames[mode];
}

function refreshFormatOptions() {
  const mode = setupGameMode();
  const practice = selectedTanksMode === 'practice';
  const battle = mode === 'battle';
  $('modeFormatSetting').classList.toggle('is-hidden', practice || mode === 'survival');
  $('battleRoundsSetting').classList.toggle('is-hidden', practice || !battle);
  $('objectiveTimerSetting').classList.toggle('is-hidden', practice || !isTimedMode());
  $('objectiveMatchDuration').value = String(objectiveMatchDuration);
  $('objectiveDurationValue').textContent = formatDuration(objectiveMatchDuration);
  $('teamFormatOptions').querySelectorAll('[data-team-size]').forEach((button) => {
    const size = Number(button.dataset.teamSize);
    const visible = battle ? [0, 2, 3].includes(size)
      : mode === 'soul' ? [0, 2].includes(size)
      : mode === 'ctf' || mode === 'payload' ? [1, 2, 3, 4].includes(size)
          : [1, 2].includes(size);
    button.classList.toggle('is-hidden', !visible);
    button.textContent = battle ? size === 0 ? 'FREE FOR ALL' : size === 2 ? 'DUOS' : 'TRIOS'
      : mode === 'soul' ? size === 0 ? 'FREE FOR ALL' : 'DUOS'
        : mode === 'ctf' || mode === 'payload' ? ['','SOLO · 1V1','DUOS · 2V2','TRIOS · 3V3','SQUAD · 4V4'][size]
          : size === 1 ? 'SOLO' : 'DUOS';
    const selected = size === currentTeamSize();
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
}

function setDefaultBotCount() {
  if (!botCountTouched) selectedBotCount = defaultBotCount();
}

function refreshBotOptions() {
  if (selectedTanksMode === 'practice') selectedBotCount = 0;
  const mode = setupGameMode();
  const { min, max } = botLimits();
  selectedBotCount = Math.max(min, Math.min(max, Math.trunc(Number(selectedBotCount) || 0)));
  $('tanksBotCount').min = String(min);
  $('tanksBotCount').max = String(max);
  $('tanksBotCount').value = String(selectedBotCount);
  $('tanksBotCount').readOnly = mode === 'ctf' || mode === 'payload';
  $('tanksBotCount').labels[0].textContent = mode === 'ctf' || mode === 'payload' ? 'AUTO' : 'COUNT';
  $('tanksBotSetting').classList.toggle('is-hidden', selectedTanksMode === 'practice' || mode === 'survival');
  drawTanksSetupPreview();
  refreshModeCopy();
}

function refreshPlayerOptions() {
  const max = maxHumanPlayers();
  selectedTanksPlayerCount = Math.max(1, Math.min(selectedTanksPlayerCount, max));
  $('tanksPlayerOptions').querySelectorAll('[data-count]').forEach((button) => {
    const count = Number(button.dataset.count);
    const selected = count === selectedTanksPlayerCount;
    button.disabled = count > max;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  document.querySelector('[data-third-player]').classList.toggle('is-hidden', selectedTanksPlayerCount < 3);
  refreshControlOptions();
}

function teamIndexForPlayer(playerIndex) {
  const size = currentTeamSize();
  if (!size) return playerIndex;
  return Math.floor(playerIndex / size);
}

function humansShareTeam(playerA, playerB) {
  return usesTeams() && teamIndexForPlayer(playerA) === teamIndexForPlayer(playerB);
}

function normalizeHumanColors() {
  const used = new Set();
  const teamColors = new Map();
  for (let player = 0; player < selectedTanksPlayerCount; player += 1) {
    const team = usesTeams() ? teamIndexForPlayer(player) : player;
    if (teamColors.has(team)) {
      selectedTankColors[player] = teamColors.get(team);
      continue;
    }
    let color = Math.max(0, Math.min(PALETTES.length - 1, Number(selectedTankColors[player]) || 0));
    if (used.has(color)) color = PALETTES.findIndex((_, index) => !used.has(index));
    if (color < 0) color = player % PALETTES.length;
    selectedTankColors[player] = color;
    teamColors.set(team, color);
    used.add(color);
  }
}

function refreshColorPickers() {
  normalizeHumanColors();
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
        const duplicatePlayer = selectedTankColors.findIndex((value, index) => index !== playerIndex
          && index < selectedTanksPlayerCount && value === colorIndex && !humansShareTeam(index, playerIndex));
        if (duplicatePlayer >= 0) {
          picker.value = String(previousColor);
          return;
        }
        selectedTankColors[playerIndex] = colorIndex;
        if (usesTeams()) {
          const teamIndex = teamIndexForPlayer(playerIndex);
          if (teamIndex === 0) {
            for (let index = 1; index < selectedTanksPlayerCount; index += 1) {
              if (humansShareTeam(index, playerIndex)) selectedTankColors[index] = colorIndex;
            }
          }
        }
        refreshColorPickers();
        drawTanksSetupPreview();
      });
    }
    picker.querySelectorAll('option').forEach((option) => {
      const colorIndex = Number(option.value);
      option.disabled = selectedTankColors.some((value, index) => index !== playerIndex
        && index < selectedTanksPlayerCount && value === colorIndex && !humansShareTeam(index, playerIndex));
    });
    const firstTeammate = usesTeams() && teamIndexForPlayer(playerIndex) === 0 && playerIndex > 0;
    picker.disabled = firstTeammate;
    const shownColor = firstTeammate ? selectedTankColors[0] : selectedTankColors[playerIndex];
    picker.value = String(shownColor);
    picker.closest('.tanks-color-picker').querySelector('.tanks-color-chip')
      .style.setProperty('--tank-color', PALETTES[shownColor].base);
  });
}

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

function refreshSetup() {
  $('setupScreen').dataset.game = selectedTanksMode;
  $('gameModeMenu').querySelectorAll('[data-game]').forEach((button) => {
    const selected = button.dataset.game === selectedTanksMode;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  refreshFormatOptions();
  refreshPlayerOptions();
  refreshBotOptions();
  refreshColorPickers();
  refreshSurvivalRecord();
}

function selectMode(mode) {
  if (!modeNames[mode]) return;
  if (mode === 'practice' && selectedTanksMode !== 'practice') {
    selectedPracticeMode = selectedTanksMode;
    selectedTanksPlayerCount = 1;
    selectedBotCount = 0;
    botCountTouched = true;
  }
  selectedTanksMode = mode;
  if (mode === 'practice') selectedBotCount = 0;
  botCountTouched = false;
  setDefaultBotCount();
  refreshSetup();
  $('tanksSettings').querySelector('.setup-fields').scrollTop = 0;
  const selectedTab = $('gameModeMenu').querySelector(`[data-game="${mode}"]`);
  if (selectedTab && $('gameModeMenu').scrollWidth > $('gameModeMenu').clientWidth) {
    selectedTab.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'nearest', inline: 'nearest' });
  }
}

function selectPracticeMode(mode) {
  if (!Object.hasOwn(practiceModeNames, mode)) return;
  selectedPracticeMode = mode;
  selectedBotCount = 0;
  botCountTouched = false;
  refreshSetup();
  $('tanksSettings').querySelector('.setup-fields').scrollTop = 0;
}

function changeTeamFormat(size) {
  const mode = setupGameMode();
  if (mode === 'battle') battleTeamSize = [0, 2, 3].includes(size) ? size : 0;
  else if (mode === 'soul') soulTeamSize = size === 2 ? 2 : 0;
  else if (mode === 'ctf') ctfTeamSize = [1, 2, 3, 4].includes(size) ? size : 1;
  else if (mode === 'payload') payloadTeamSize = [1, 2, 3, 4].includes(size) ? size : 1;
  else if (isObjectiveMode()) objectiveTeamSize = size === 1 ? 1 : 2;
  botCountTouched = false;
  selectedTanksPlayerCount = Math.min(selectedTanksPlayerCount, maxHumanPlayers());
  setDefaultBotCount();
  refreshSetup();
}

function returnToSetup() {
  activeGame?.destroy?.();
  activeGame = null;
  activeMode = null;
  $('otherGameMount').replaceChildren();
  $('otherGameScreen').classList.add('is-hidden');
  $('setupScreen').classList.remove('is-hidden');
  $('setupMain').classList.remove('is-hidden');
  $('settingsScreen').classList.add('is-hidden');
  $('otherPause').textContent = 'PAUSE';
  $('otherPause').removeAttribute('disabled');
  $('otherPause').hidden = false;
  $('otherPause').setAttribute('aria-pressed', 'false');
  $('otherPause').setAttribute('aria-label', 'Pause match (P)');
  $('otherPause').title = 'Pause match (P)';
  $('otherRestart').removeAttribute('disabled');
  $('otherRestart').hidden = false;
  window.tanks?.setFullscreen(false);
  previewMapSeed = (Math.random() * 0xffffffff) >>> 0 || 1;
  drawTanksSetupPreview();
  $('startButton').focus();
}

function startCurrent() {
  refreshBotOptions();
  soundManager.unlock();
  const practice = selectedTanksMode === 'practice';
  const mode = setupGameMode();
  const practiceDodge = practice && selectedPracticeMode === 'dodge';
  const teamSize = currentTeamSize();
  const requestedMode = `${selectedTanksMode}-${mode}-${teamSize || 'ffa'}-${survivalDifficulty}-${practiceDodgeRate}`;
  if (activeMode === requestedMode && activeGame) return true;
  activeGame?.destroy?.();
  activeMode = requestedMode;
  $('otherPause').removeAttribute('disabled');
  $('otherPause').hidden = false;
  $('otherRestart').removeAttribute('disabled');
  $('otherRestart').hidden = false;
  $('setupScreen').classList.add('is-hidden');
  $('settingsScreen').classList.add('is-hidden');
  $('otherGameScreen').classList.remove('is-hidden');
  $('otherGameTitle').textContent = practice
    ? `PRACTICE · ${practiceModeNames[selectedPracticeMode]}` : modeNames[mode];
  $('otherGameMount').replaceChildren();
  // Native fullscreen can complete after its initial blur, especially on macOS.
  // Keep that transition from being mistaken for the player leaving the match.
  const fullscreenTransitionUntil = Date.now() + 2600;
  activeGame = startTanksGame($('otherGameMount'), 'tiny', selectedTanksPlayerCount,
    selectedControlIds, selectedBotCount, selectedTankColors,
    { mode, practice, practiceDodge, practiceDodgeRate, survivalHardMode: survivalDifficulty === 'hard',
      teamSize, teamCount: currentTeamCount(), matchDurationSeconds: objectiveMatchDuration,
      targetWins: battleRoundsToWin,
      mapSeed: previewMapSeed,
      reloadSeconds: bulletReloadSeconds, shotCooldownEnabled, tankColoredBullets,
      respawnDelaySeconds, spawnProtectionSeconds,
      tankSpeedPercent, flagCarrierSpeedPercent, speedBoostPercent, payloadSpeedPercent, soulWeightPercent,
      fullscreenTransitionBlurDelay: () => Math.max(0, fullscreenTransitionUntil - Date.now()),
      playSound: (kind) => soundManager.play(kind),
      onPauseState: (paused) => {
        $('otherPause').textContent = paused ? 'RESUME' : 'PAUSE';
        $('otherPause').setAttribute('aria-pressed', String(paused));
        $('otherPause').setAttribute('aria-label', paused ? 'Resume match (P)' : 'Pause match (P)');
        $('otherPause').title = paused ? 'Resume match (P)' : 'Pause match (P)';
        if (!paused && document.hasFocus()) $('otherPause').focus();
      }, onMenu: returnToSetup });
  window.tanks?.setFullscreen(true);
  $('otherPause').textContent = 'PAUSE';
  $('otherPause').setAttribute('aria-pressed', 'false');
  $('otherPause').setAttribute('aria-label', 'Pause match (P)');
  $('otherPause').title = 'Pause match (P)';
  return true;
}

$('gameModeMenu').querySelectorAll('[data-game]').forEach((button) => {
  button.addEventListener('click', () => selectMode(button.dataset.game));
});
$('practiceModeOptions').querySelectorAll('[data-practice-mode]').forEach((button) => {
  button.addEventListener('click', () => selectPracticeMode(button.dataset.practiceMode));
});
$('survivalDifficultySetting').querySelectorAll('[data-survival-difficulty]').forEach((button) => {
  button.addEventListener('click', () => {
    survivalDifficulty = button.dataset.survivalDifficulty === 'hard' ? 'hard' : 'normal';
    savePreferences();
    refreshSetup();
  });
});
$('practiceDodgeRate').addEventListener('input', () => {
  practiceDodgeRate = Math.max(1, Math.min(12, Number($('practiceDodgeRate').value) || 2));
  $('practiceDodgeRateValue').textContent = String(practiceDodgeRate);
  savePreferences();
  drawTanksSetupPreview();
});
$('teamFormatOptions').querySelectorAll('[data-team-size]').forEach((button) => {
  button.addEventListener('click', () => changeTeamFormat(Number(button.dataset.teamSize)));
});
$('tanksPlayerOptions').querySelectorAll('[data-count]').forEach((button) => {
  button.addEventListener('click', () => {
    selectedTanksPlayerCount = Math.max(1, Math.min(maxHumanPlayers(), Number(button.dataset.count) || 1));
    setDefaultBotCount();
    refreshSetup();
    const controls = Array.from($('tanksSettings').querySelectorAll('[data-player-control]'));
    const used = new Set();
    for (let index = 0; index < selectedTanksPlayerCount; index += 1) {
      if (used.has(controls[index].value)) {
        controls[index].value = defaultControlIds.find((control) => !used.has(control));
      }
      selectedControlIds[index] = controls[index].value;
      used.add(controls[index].value);
    }
    if (usesTeams() && currentTeamSize() > 1) {
      for (let index = 1; index < selectedTanksPlayerCount; index += 1) {
        if (humansShareTeam(0, index)) selectedTankColors[index] = selectedTankColors[0];
      }
    }
    refreshColorPickers();
    refreshBotOptions();
  });
});

$('tanksBotCount').addEventListener('input', () => {
  const input = $('tanksBotCount');
  if (!input.value) return;
  const parsed = Number(input.value);
  if (!Number.isFinite(parsed)) return;
  const { min, max } = botLimits();
  selectedBotCount = Math.max(min, Math.min(max, Math.trunc(parsed)));
  botCountTouched = true;
  drawTanksSetupPreview();
  refreshModeCopy();
});
$('tanksBotCount').addEventListener('change', refreshBotOptions);

$('objectiveMatchDuration').addEventListener('input', (event) => {
  objectiveMatchDuration = Math.max(30, Math.min(300, Number(event.currentTarget.value) || 180));
  $('objectiveDurationValue').textContent = formatDuration(objectiveMatchDuration);
});

$('battleRoundsToWin').addEventListener('input', (event) => {
  const target = Math.max(1, Math.min(20, Number(event.currentTarget.value) || 8));
  battleRoundsToWin = target;
  $('battleRoundsValue').textContent = `${target} ${target === 1 ? 'WIN' : 'WINS'}`;
});

$('tanksSettings').querySelectorAll('[data-player-control]').forEach((select) => select.addEventListener('change', () => {
  const selects = Array.from($('tanksSettings').querySelectorAll('[data-player-control]'));
  const changedIndex = selects.indexOf(select);
  const previous = selectedControlIds[changedIndex];
  const duplicateIndex = selects.findIndex((other, index) => index !== changedIndex
    && index < selectedTanksPlayerCount && other.value === select.value);
  if (duplicateIndex >= 0) {
    selects[duplicateIndex].value = previous;
    selectedControlIds[duplicateIndex] = previous;
  }
  selectedControlIds[changedIndex] = select.value;
  refreshControlOptions();
}));
$('startButton').addEventListener('click', startCurrent);
$('otherBack').addEventListener('click', returnToSetup);
$('otherRestart').addEventListener('click', () => activeGame?.restart?.());
$('otherPause').addEventListener('click', () => activeGame?.togglePause?.());
$('soundSetup').addEventListener('click', toggleSound);
$('otherMute').addEventListener('click', toggleSound);
$('soundSettingsToggle').addEventListener('click', toggleSound);
$('soundVolume').addEventListener('input', (event) => {
  const volume = Math.max(0, Math.min(1, Number(event.currentTarget.value) / 100));
  soundManager.setVolume(volume);
  $('soundVolumeValue').textContent = `${Math.round(volume * 100)}%`;
  updateSoundButtons();
});
$('reloadTime').addEventListener('input', (event) => {
  bulletReloadCustomized = true;
  bulletReloadSeconds = Math.max(.1, Math.min(5, Number(event.currentTarget.value) || 2));
  $('reloadTimeValue').textContent = `${bulletReloadSeconds.toFixed(1)}s`;
});
$('shotCooldownToggle').addEventListener('click', (event) => {
  shotCooldownEnabled = !shotCooldownEnabled;
  const toggle = event.currentTarget;
  toggle.setAttribute('aria-checked', String(shotCooldownEnabled));
});
$('tankColoredBulletsToggle').addEventListener('click', (event) => {
  tankColoredBullets = !tankColoredBullets;
  event.currentTarget.setAttribute('aria-checked', String(tankColoredBullets));
});
$('respawnDelay').addEventListener('input', (event) => {
  respawnDelaySeconds = Math.max(.5, Math.min(5, Number(event.currentTarget.value) || 2.2));
  $('respawnDelayValue').textContent = `${respawnDelaySeconds.toFixed(1)}s`;
});
$('spawnProtection').addEventListener('input', (event) => {
  spawnProtectionSeconds = Math.max(0, Math.min(5, Number(event.currentTarget.value) || 0));
  $('spawnProtectionValue').textContent = `${spawnProtectionSeconds.toFixed(1)}s`;
});
$('tankSpeed').addEventListener('input', (event) => {
  tankSpeedPercent = Math.max(50, Math.min(150, Number(event.currentTarget.value) || 100));
  $('tankSpeedValue').textContent = `${tankSpeedPercent}%`;
});
$('flagCarrierSpeed').addEventListener('input', (event) => {
  flagCarrierSpeedPercent = Math.max(50, Math.min(100, Number(event.currentTarget.value) || 50));
  $('flagCarrierSpeedValue').textContent = `${flagCarrierSpeedPercent}%`;
});
$('speedBoostStrength').addEventListener('input', (event) => {
  speedBoostPercent = Math.max(100, Math.min(200, Number(event.currentTarget.value) || 100));
  $('speedBoostStrengthValue').textContent = `${speedBoostPercent}%`;
});
$('payloadSpeed').addEventListener('input', (event) => {
  payloadSpeedPercent = Math.max(50, Math.min(150, Number(event.currentTarget.value) || 100));
  $('payloadSpeedValue').textContent = `${payloadSpeedPercent}%`;
});
$('soulWeight').addEventListener('input', (event) => {
  soulWeightPercent = Math.max(0, Math.min(15, Number(event.currentTarget.value) || 0));
  $('soulWeightValue').textContent = `${soulWeightPercent}% / soul`;
});
$('resetGameplaySettings').addEventListener('click', () => {
  bulletReloadSeconds = 2;
  bulletReloadCustomized = false;
  shotCooldownEnabled = true;
  tankColoredBullets = false;
  respawnDelaySeconds = 2.2;
  spawnProtectionSeconds = 1.1;
  tankSpeedPercent = 100;
  flagCarrierSpeedPercent = 85;
  speedBoostPercent = 125;
  payloadSpeedPercent = 100;
  soulWeightPercent = 5;
  $('reloadTime').value = String(bulletReloadSeconds);
  $('reloadTimeValue').textContent = `${bulletReloadSeconds.toFixed(1)}s`;
  $('shotCooldownToggle').setAttribute('aria-checked', 'true');
  $('tankColoredBulletsToggle').setAttribute('aria-checked', 'false');
  $('respawnDelay').value = String(respawnDelaySeconds);
  $('respawnDelayValue').textContent = `${respawnDelaySeconds.toFixed(1)}s`;
  $('spawnProtection').value = String(spawnProtectionSeconds);
  $('spawnProtectionValue').textContent = `${spawnProtectionSeconds.toFixed(1)}s`;
  $('tankSpeed').value = String(tankSpeedPercent);
  $('tankSpeedValue').textContent = `${tankSpeedPercent}%`;
  $('flagCarrierSpeed').value = String(flagCarrierSpeedPercent);
  $('flagCarrierSpeedValue').textContent = `${flagCarrierSpeedPercent}%`;
  $('speedBoostStrength').value = String(speedBoostPercent);
  $('speedBoostStrengthValue').textContent = `${speedBoostPercent}%`;
  $('payloadSpeed').value = String(payloadSpeedPercent);
  $('payloadSpeedValue').textContent = `${payloadSpeedPercent}%`;
  $('soulWeight').value = String(soulWeightPercent);
  $('soulWeightValue').textContent = `${soulWeightPercent}% / soul`;
  savePreferences();
});
document.addEventListener('input', savePreferences);
document.addEventListener('change', savePreferences);
document.addEventListener('click', (event) => {
  if (event.target instanceof Element
    && event.target.closest('#setupScreen button, #settingsScreen button')) savePreferences();
});

function showSetupSettings(show) {
  $('setupScreen').classList.toggle('settings-open', show);
  $('setupMain').classList.toggle('is-hidden', show);
  $('settingsScreen').classList.toggle('is-hidden', !show);
  const focusTarget = show ? $('settingsBack') : $('settingsNav');
  const restoreFocus = (attemptsLeft = 5) => {
    if (!focusTarget.isConnected) return;
    const visible = getComputedStyle(focusTarget).visibility !== 'hidden'
      && !focusTarget.closest('.is-hidden');
    if (visible) {
      focusTarget.focus({ preventScroll: true });
    } else if (attemptsLeft > 0) {
      window.setTimeout(() => restoreFocus(attemptsLeft - 1), 16);
    }
  };
  window.setTimeout(() => restoreFocus(), 0);
}
$('settingsNav').addEventListener('click', async () => {
  showSetupSettings(true);
  const state = await window.tanks?.getUpdateState?.();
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
    waiting: 'Preparing update check', checking: 'Checking for updates',
    downloading: `Downloading ${state.version ? `version ${state.version}` : 'update'}`,
    ready: 'Update ready to install', installing: 'Restarting to install update',
    'up-to-date': 'You’re up to date', error: 'Could not check for updates',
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
    $('updateProgressDetail').textContent = `${formatBytes(Number(state.transferred) || 0)} of ${formatBytes(Number(state.total) || 0)} · ${formatBytes(Number(state.bytesPerSecond) || 0)}/s`;
  } else if (state.status === 'ready') {
    $('updateProgressDetail').textContent = `Version ${state.version || ''} is downloaded`;
  } else $('updateProgressDetail').textContent = '';
  const messages = {
    waiting: 'Tanks checks for stable updates automatically after launch.',
    checking: 'Checking GitHub for the latest stable version.',
    downloading: 'The update installs only when you choose Restart.',
    ready: `Version ${state.version || ''} is ready. Restart when you’re ready to install it.`,
    installing: 'Tanks is closing and will reopen with the new version.',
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
  if ($('updateAction').dataset.action === 'install') window.tanks?.restartAndInstall?.();
  else window.tanks?.checkForUpdates?.();
});
window.tanks?.onUpdateState?.(renderUpdateState);
window.tanks?.getUpdateState?.().then(renderUpdateState);
window.tanksCollection = {
  startCurrent, returnToSetup, getSelectedGame: () => selectedTanksMode === 'practice' ? 'practice' : selectedTanksMode,
  getRuntimeSnapshot: () => activeGame?.getRuntimeSnapshot?.() || null
};

$('battleRoundsToWin').value = String(battleRoundsToWin);
$('objectiveMatchDuration').value = String(objectiveMatchDuration);
$('soundVolume').value = String(Math.round(soundManager.volume * 100));
$('soundVolumeValue').textContent = `${Math.round(soundManager.volume * 100)}%`;
$('reloadTime').value = String(bulletReloadSeconds);
$('reloadTimeValue').textContent = `${bulletReloadSeconds.toFixed(1)}s`;
$('shotCooldownToggle').setAttribute('aria-checked', String(shotCooldownEnabled));
$('tankColoredBulletsToggle').setAttribute('aria-checked', String(tankColoredBullets));
$('respawnDelay').value = String(respawnDelaySeconds);
$('respawnDelayValue').textContent = `${respawnDelaySeconds.toFixed(1)}s`;
$('spawnProtection').value = String(spawnProtectionSeconds);
$('spawnProtectionValue').textContent = `${spawnProtectionSeconds.toFixed(1)}s`;
$('tankSpeed').value = String(tankSpeedPercent);
$('tankSpeedValue').textContent = `${tankSpeedPercent}%`;
$('flagCarrierSpeed').value = String(flagCarrierSpeedPercent);
$('flagCarrierSpeedValue').textContent = `${flagCarrierSpeedPercent}%`;
$('speedBoostStrength').value = String(speedBoostPercent);
$('speedBoostStrengthValue').textContent = `${speedBoostPercent}%`;
$('payloadSpeed').value = String(payloadSpeedPercent);
$('payloadSpeedValue').textContent = `${payloadSpeedPercent}%`;
$('soulWeight').value = String(soulWeightPercent);
$('soulWeightValue').textContent = `${soulWeightPercent}% / soul`;
Array.from($('tanksSettings').querySelectorAll('[data-player-control]')).forEach((select, index) => {
  select.value = selectedControlIds[index];
});
refreshSetup();
updateSoundButtons();
window.addEventListener('keydown', (event) => {
  const target = event.target instanceof Element ? event.target : null;
  const editable = target?.closest('input, select, textarea, [contenteditable="true"], [role="slider"]');
  const interactive = target?.closest('button, a, input, select, textarea, [contenteditable="true"], [role="button"], [role="slider"]');
  if (activeMode && !editable && !event.repeat) {
    const shortcut = event.key.toLowerCase();
    if (shortcut === 'p') {
      event.preventDefault();
      activeGame?.togglePause?.();
      return;
    }
    if (shortcut === 'm') {
      event.preventDefault();
      toggleSound();
      return;
    }
  }
  if (event.key === 'Escape' && !activeMode && !$('settingsScreen').classList.contains('is-hidden')) {
    event.preventDefault();
    showSetupSettings(false);
  } else if (event.key === 'Escape' && activeMode && !editable) {
    event.preventDefault();
    activeGame?.togglePause?.();
  } else if (event.key === 'Enter' && !activeMode && !$('setupScreen').classList.contains('is-hidden')
    && !$('settingsScreen').classList.contains('is-hidden')) {
    return;
  } else if (event.key === 'Enter' && !activeMode && !$('setupScreen').classList.contains('is-hidden') && !interactive) {
    event.preventDefault();
    startCurrent();
  }
});
