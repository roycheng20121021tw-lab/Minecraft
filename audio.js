/**
 * Web Audio API 簡約清脆音效合成器。
 */
export class SoundEffects {
  constructor() {
    this.ctx = null;
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx?.state === "suspended") {
      this.ctx.resume();
    }
    return this.ctx;
  }

  playTone(freqStart, freqEnd, duration, type = "sine", gainVal = 0.12) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);

    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration);
  }

  playPlace() {
    this.playTone(320, 460, 0.08, "triangle", 0.14);
  }

  playBreak() {
    this.playTone(210, 95, 0.1, "square", 0.08);
  }

  playJump() {
    this.playTone(180, 320, 0.11, "sine", 0.08);
  }
}
