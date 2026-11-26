export function createAudioEngine() {
  let ctx = null;
  let noiseBuffer = null;
  let masterGain = null;
  let sfxVolume = 0.65;

  const ensureContext = () => {
    if (ctx) {
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      return ctx;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      ctx = new AudioCtx();
      masterGain = ctx.createGain();
      masterGain.gain.value = sfxVolume;
      masterGain.connect(ctx.destination);

      const sampleRate = ctx.sampleRate;
      const length = sampleRate * 2;
      noiseBuffer = ctx.createBuffer(1, length, sampleRate);
      const data = noiseBuffer.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + white * 0.099046;
        b1 = 0.963 * b1 + white * 0.2965164;
        b2 = 0.57 * b2 + white * 1.0526913;
        data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.14;
      }
      return ctx;
    } catch {
      return null;
    }
  };

  const setVolume = (vol) => {
    sfxVolume = Math.max(0, Math.min(1, vol));
    if (masterGain && ctx) {
      masterGain.gain.setTargetAtTime(sfxVolume, ctx.currentTime, 0.04);
    }
  };

  const createPanner = (audioCtx, pan = 0) => {
    if (typeof audioCtx.createStereoPanner === "function") {
      const panner = audioCtx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, pan));
      panner.connect(masterGain);
      return panner;
    }
    return masterGain;
  };

  const playClick = (on = true) => {
    const audioCtx = ensureContext();
    if (!audioCtx) return;
    const t = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(on ? 1450 : 980, t);
    osc.frequency.exponentialRampToValueAtTime(on ? 540 : 320, t + 0.045);
    gain.gain.setValueAtTime(0.22, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.055);
  };

  const playFootstep = (isTunnel = false, crouch = false) => {
    const audioCtx = ensureContext();
    if (!audioCtx || !noiseBuffer) return;
    const t = audioCtx.currentTime;
    const src = audioCtx.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = audioCtx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = isTunnel ? 290 + Math.random() * 90 : 175 + Math.random() * 60;
    filter.Q.value = isTunnel ? 2.4 : 1.4;
    const gain = audioCtx.createGain();
    const peak = (crouch ? 0.055 : 0.11) * (isTunnel ? 1.25 : 1);
    gain.gain.setValueAtTime(peak, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + (isTunnel ? 0.14 : 0.09));
    src.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    src.start(t, Math.random() * 0.8, 0.16);
  };

  const playInteract = (kind = "switch") => {
    const audioCtx = ensureContext();
    if (!audioCtx) return;
    const t = audioCtx.currentTime;

    if (kind === "hatch") {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(128, t);
      osc.frequency.exponentialRampToValueAtTime(52, t + 0.42);
      gain.gain.setValueAtTime(0.24, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.46);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(t);
      osc.stop(t + 0.48);
      return;
    }

    if (kind === "valve" && noiseBuffer) {
      const src = audioCtx.createBufferSource();
      src.buffer = noiseBuffer;
      const filter = audioCtx.createBiquadFilter();
      filter.type = "highpass";
      filter.frequency.value = 1400;
      const gain = audioCtx.createGain();
      gain.gain.setValueAtTime(0.24, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(masterGain);
      src.start(t, 0, 0.58);
      return;
    }

    if (kind === "broadcast") {
      [220, 330, 440, 660].forEach((freq, idx) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, t + idx * 0.09);
        gain.gain.setValueAtTime(0.16, t + idx * 0.09);
        gain.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.09 + 0.55);
        osc.connect(gain);
        gain.connect(masterGain);
        osc.start(t + idx * 0.09);
        osc.stop(t + idx * 0.09 + 0.6);
      });
      return;
    }

    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "square";
    osc.frequency.setValueAtTime(240, t);
    osc.frequency.exponentialRampToValueAtTime(420, t + 0.08);
    gain.gain.setValueAtTime(0.18, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.18);
  };

  const playPing = () => {
    const audioCtx = ensureContext();
    if (!audioCtx) return;
    const t = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, t);
    osc.frequency.setValueAtTime(1174, t + 0.08);
    gain.gain.setValueAtTime(0.14, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.3);
  };

  const playShadowTrigger = (event) => {
    const audioCtx = ensureContext();
    if (!audioCtx || !noiseBuffer) return;
    const t = audioCtx.currentTime;
    const dest = createPanner(audioCtx, event.pan || 0);
    const intensity = event.intensity ?? 0.7;

    if (event.soundType === "pipe_knock") {
      [0, 0.19, 0.42].forEach((offset, idx) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(310 - idx * 32, t + offset);
        osc.frequency.exponentialRampToValueAtTime(88, t + offset + 0.22);
        gain.gain.setValueAtTime(0.28 * intensity, t + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.25);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(t + offset);
        osc.stop(t + offset + 0.28);
      });
      return;
    }

    if (event.soundType === "radio_burst") {
      const src = audioCtx.createBufferSource();
      src.buffer = noiseBuffer;
      const filter = audioCtx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(1950, t);
      filter.frequency.linearRampToValueAtTime(820, t + 0.48);
      filter.Q.value = 3.5;
      const gain = audioCtx.createGain();
      gain.gain.setValueAtTime(0.26 * intensity, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      src.start(t, 0.1, 0.6);
      return;
    }

    if (event.soundType === "scrape") {
      const osc = audioCtx.createOscillator();
      const filter = audioCtx.createBiquadFilter();
      const gain = audioCtx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(145, t);
      osc.frequency.linearRampToValueAtTime(215, t + 0.45);
      osc.frequency.linearRampToValueAtTime(98, t + 0.85);
      filter.type = "bandpass";
      filter.frequency.value = 720;
      filter.Q.value = 6;
      gain.gain.setValueAtTime(0.01, t);
      gain.gain.linearRampToValueAtTime(0.22 * intensity, t + 0.18);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      osc.start(t);
      osc.stop(t + 0.95);
      return;
    }

    // Default / whisper / shadow_breach
    const src = audioCtx.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = audioCtx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(event.soundType === "shadow_breach" ? 1150 : 780, t);
    filter.frequency.exponentialRampToValueAtTime(340, t + 0.95);
    filter.Q.value = 4.2;

    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.01, t);
    gain.gain.linearRampToValueAtTime(0.32 * intensity, t + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 1.05);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(t, 0.2, 1.1);

    if (event.soundType === "shadow_breach") {
      const sub = audioCtx.createOscillator();
      const subGain = audioCtx.createGain();
      sub.type = "sine";
      sub.frequency.setValueAtTime(96, t);
      sub.frequency.exponentialRampToValueAtTime(36, t + 0.72);
      subGain.gain.setValueAtTime(0.35 * intensity, t);
      subGain.gain.exponentialRampToValueAtTime(0.001, t + 0.78);
      sub.connect(subGain);
      subGain.connect(dest);
      sub.start(t);
      sub.stop(t + 0.8);
    }
  };

  return {
    unlock: ensureContext,
    setVolume,
    playClick,
    playFootstep,
    playInteract,
    playPing,
    playShadowTrigger,
  };
}
