/**
 * Every noise the board makes, synthesised.
 *
 * No files: the server stays one process serving one bundle, and nothing has to
 * download before the first roll makes a sound. Muted by default, because a
 * browser tab that starts making noise on its own is a browser tab you close.
 */

export type SoundName = 'dice' | 'hop' | 'gain' | 'loss' | 'build' | 'jail' | 'card';

const KEY = 'piazza:sound';

export function storedMuted(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'on';
  } catch {
    return true;
  }
}

export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private _muted = storedMuted();
  private noise: AudioBuffer | null = null;

  get muted(): boolean { return this._muted; }

  setMuted(m: boolean): void {
    this._muted = m;
    try { localStorage.setItem(KEY, m ? 'off' : 'on'); } catch { /* private window */ }
    if (!m) this.resume();
    if (this.master) this.master.gain.value = m ? 0 : 0.5;
  }

  /**
   * Browsers refuse to start an audio context outside a gesture, so this is
   * called from the first pointer or key event as well as from `setMuted`.
   */
  resume(): void {
    const ctx = this.context();
    if (ctx && ctx.state === 'suspended') void ctx.resume();
  }

  private context(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctor = window.AudioContext
      ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      this.ctx = new Ctor();
    } catch {
      return null;
    }
    this.master = this.ctx.createGain();
    this.master.gain.value = this._muted ? 0 : 0.5;
    this.master.connect(this.ctx.destination);

    // One second of white noise, reused by every rattle, clank and swish.
    const buf = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noise = buf;
    return this.ctx;
  }

  play(name: SoundName): void {
    if (this._muted) return;
    const ctx = this.context();
    if (!ctx || !this.master || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    switch (name) {
      case 'dice':
        // Three knocks, as a pair of dice actually sounds leaving a hand.
        for (let i = 0; i < 3; i++) this.burst(t + i * 0.045, 0.055, 2200, 3.2, 0.5);
        this.burst(t + 0.34, 0.09, 1500, 2.2, 0.42);
        break;
      case 'hop':
        this.tone(t, 'sine', 150 * (0.94 + Math.random() * 0.12), 0.07, 0.3);
        break;
      case 'gain':
        this.tone(t, 'sine', 660, 0.1, 0.28);
        this.tone(t + 0.08, 'sine', 990, 0.16, 0.26);
        break;
      case 'loss':
        this.tone(t, 'sine', 420, 0.11, 0.26);
        this.tone(t + 0.09, 'sine', 280, 0.2, 0.24);
        break;
      case 'build':
        this.tone(t, 'triangle', 900, 0.05, 0.3);
        this.tone(t + 0.03, 'triangle', 1320, 0.05, 0.2);
        break;
      case 'jail':
        this.burst(t, 0.45, 1100, 14, 0.4);
        this.tone(t, 'square', 180, 0.3, 0.1);
        break;
      case 'card':
        this.sweep(t, 0.2, 6000, 800, 0.28);
        break;
    }
  }

  /** Filtered noise: a knock, a rattle or a clank depending on Q and length. */
  private burst(at: number, len: number, freq: number, q: number, gain: number) {
    const ctx = this.ctx!;
    if (!this.noise) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = freq;
    bp.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    src.connect(bp).connect(g).connect(this.master!);
    src.start(at);
    src.stop(at + len + 0.02);
  }

  /** Noise swept down through a lowpass: paper. */
  private sweep(at: number, len: number, from: number, to: number, gain: number) {
    const ctx = this.ctx!;
    if (!this.noise) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(from, at);
    lp.frequency.exponentialRampToValueAtTime(to, at + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    src.connect(lp).connect(g).connect(this.master!);
    src.start(at);
    src.stop(at + len + 0.02);
  }

  private tone(at: number, type: OscillatorType, freq: number, len: number, gain: number) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    osc.connect(g).connect(this.master!);
    osc.start(at);
    osc.stop(at + len + 0.02);
  }

  dispose(): void {
    void this.ctx?.close();
    this.ctx = null;
    this.master = null;
    this.noise = null;
  }
}

/** One context for the page. A second would be a second hardware voice. */
export const sound = new Sound();
