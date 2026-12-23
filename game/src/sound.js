// Every sound is synthesised with Web Audio — no audio files to load. The
// engine is a sawtooth whose pitch follows the player's speed, the music is
// a lazy sunset bass-and-arp loop, and the effects are short envelopes:
// countdown beeps, pickup chime, boost whoosh, the one-spin thud, fanfare.

export function createSound() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineGain = null;
  let muted = false;
  let musicTimer = null;
  let beat = 0;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 70;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 640;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(filter).connect(engineGain).connect(master);
    engineOsc.start();
    return true;
  }

  function tone(freq, seconds, { type = 'sine', gain = 0.16, slide = 0, delay = 0 } = {}) {
    if (!ensure()) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + seconds);
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + seconds);
    osc.connect(g).connect(master);
    osc.start(t0);
    osc.stop(t0 + seconds + 0.02);
  }

  function noise(seconds, { gain = 0.12, freq = 900, delay = 0 } = {}) {
    if (!ensure()) return;
    const t0 = ctx.currentTime + delay;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + seconds);
    src.connect(filter).connect(g).connect(master);
    src.start(t0);
  }

  const BASS = [110, 110, 130.8, 98, 110, 110, 164.8, 146.8];
  const ARP = [440, 523.3, 659.3, 523.3, 587.3, 739.99, 880, 659.3];

  return {
    unlock() { ensure(); },
    get muted() { return muted; },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    /** Engine pitch and loudness follow the player's kart. */
    engine(speedRatio, racing) {
      if (!ctx || !engineOsc) return;
      const target = racing ? 0.028 + Math.abs(speedRatio) * 0.05 : 0;
      engineGain.gain.setTargetAtTime(target, ctx.currentTime, 0.08);
      engineOsc.frequency.setTargetAtTime(65 + Math.abs(speedRatio) * 185, ctx.currentTime, 0.06);
    },
    startMusic() {
      if (!ensure() || musicTimer) return;
      musicTimer = setInterval(() => {
        if (muted) return;
        const step = beat++ % 8;
        tone(BASS[step], 0.34, { type: 'triangle', gain: 0.075 });
        if (step % 2 === 0) tone(ARP[step], 0.22, { type: 'square', gain: 0.022 });
      }, 300);
    },
    stopMusic() {
      if (musicTimer) clearInterval(musicTimer);
      musicTimer = null;
    },
    count(n) { tone(n === 0 ? 880 : 440, n === 0 ? 0.5 : 0.18, { type: 'square', gain: 0.12 }); },
    pickup() { tone(740, 0.12, { gain: 0.13 }); tone(1108, 0.2, { gain: 0.13, delay: 0.08 }); },
    boost() { noise(0.5, { gain: 0.16, freq: 1400 }); tone(300, 0.45, { type: 'sawtooth', gain: 0.05, slide: 500 }); },
    miniTurbo(tier) { tone(tier === 2 ? 980 : 760, 0.28, { type: 'square', gain: 0.09, slide: 420 }); },
    driftTier(tier) { tone(tier === 2 ? 1244 : 932, 0.14, { gain: 0.08 }); },
    drop() { tone(520, 0.16, { slide: -260, gain: 0.09 }); },
    shell() { noise(0.3, { gain: 0.08, freq: 2200 }); },
    star() { [659, 784, 988, 1319].forEach((f, i) => tone(f, 0.22, { gain: 0.1, delay: i * 0.09 })); },
    spin() { tone(320, 0.55, { type: 'square', gain: 0.11, slide: -230 }); noise(0.35, { gain: 0.1, freq: 500 }); },
    bump() { noise(0.12, { gain: 0.09, freq: 380 }); },
    lap(final) {
      tone(659, 0.16, { gain: 0.12 });
      tone(final ? 1319 : 988, 0.3, { gain: 0.12, delay: 0.13 });
    },
    finish() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.42, { gain: 0.13, delay: i * 0.14 })); },
    click() { tone(660, 0.07, { gain: 0.08 }); },
  };
}
