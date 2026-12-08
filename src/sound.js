export function createSoundManager(initial = {}) {
  let muted = Boolean(initial.muted);
  let volume = Math.max(0, Math.min(1, Number(initial.volume) || 0));
  let context = null;
  let master = null;

  function ensureContext() {
    if (muted || volume <= 0) return null;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;
    if (!context) {
      context = new AudioContextClass();
      master = context.createGain();
      master.gain.value = volume * .3;
      master.connect(context.destination);
    }
    if (context.state === 'suspended') context.resume().catch(() => {});
    return context;
  }

  function play(kind) {
    const audio = ensureContext();
    if (!audio || !master) return;
    const presets = {
      shot: [220, 110, .055, 'square', .24],
      hit: [115, 52, .19, 'triangle', .33],
      power: [520, 880, .16, 'sine', .25],
      score: [392, 784, .32, 'triangle', .24],
      pause: [330, 260, .12, 'sine', .18]
    };
    const [from, to, duration, shape, level] = presets[kind] || presets.shot;
    const now = audio.currentTime;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = shape;
    oscillator.frequency.setValueAtTime(from, now);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, to), now + duration);
    gain.gain.setValueAtTime(level, now);
    gain.gain.exponentialRampToValueAtTime(.001, now + duration);
    oscillator.connect(gain);
    gain.connect(master);
    oscillator.start(now);
    oscillator.stop(now + duration + .01);
  }

  return {
    play,
    unlock: () => { ensureContext(); },
    setMuted(value) { muted = Boolean(value); },
    setVolume(value) {
      volume = Math.max(0, Math.min(1, Number(value) || 0));
      if (master && context) master.gain.setTargetAtTime(volume * .3, context.currentTime, .025);
    },
    get muted() { return muted; },
    get volume() { return volume; }
  };
}
