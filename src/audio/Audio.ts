/** Procedural audio: no external audio files required. */
class AudioKit {
  private ctx?: AudioContext;
  private master?: GainNode;
  music = 0.35;
  sfx = 0.6;
  muted = false;

  setMuted(value: boolean): void {
    this.muted = value;
    if (this.master) this.master.gain.value = value ? 0 : 0.5;
  }

  init(): void {
    if (this.ctx) { void this.ctx.resume(); return; }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);

    // soft ambient pad + filtered noise wind
    const pad = this.ctx.createOscillator();
    pad.type = 'sine';
    pad.frequency.value = 110;
    const padGain = this.ctx.createGain();
    padGain.gain.value = 0.025 * this.music;
    pad.connect(padGain).connect(this.master);
    pad.start();

    const noise = this.ctx.createBufferSource();
    const buf = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noise.buffer = buf;
    noise.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    const ng = this.ctx.createGain();
    ng.gain.value = 0.03 * this.music;
    noise.connect(filter).connect(ng).connect(this.master);
    noise.start();
  }

  play(name: 'ui' | 'run' | 'success' | 'error' | 'step'): void {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const gain = this.ctx.createGain();
    gain.connect(this.master);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(this.sfx * (name === 'success' ? 0.22 : 0.12), t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + (name === 'success' ? 0.5 : 0.16));
    const osc = this.ctx.createOscillator();
    osc.type = name === 'error' ? 'sawtooth' : 'sine';
    const freq = { ui: 660, run: 420, success: 880, error: 180, step: 520 }[name];
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(name === 'error' ? 90 : freq * 1.5, t + 0.15);
    osc.connect(gain);
    osc.start(t);
    osc.stop(t + 0.55);
  }
}

export const audio = new AudioKit();
