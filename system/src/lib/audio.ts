// Web Audio API Sensory Feedback Engine (§3.3)
// Provides distinct, pleasant POS chimes without requiring external audio assets.

class PosAudioEngine {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private beep(freq: number, durationMs: number, type: OscillatorType = 'sine', volume = 0.12, delayMs = 0) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delayMs / 1000;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durationMs / 1000);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationMs / 1000 + 0.01);
  }

  /** Crisp single high chime for valid scan */
  playScan() {
    this.beep(1320, 80, 'sine', 0.14);
  }

  /** Subtle double-tick chime for quantity increment */
  playIncrement() {
    this.beep(1046, 50, 'triangle', 0.11, 0);
    this.beep(1318, 60, 'triangle', 0.11, 65);
  }

  /** Pleasant upbeat chime when auto-promo triggers */
  playPromo() {
    this.beep(880, 80, 'sine', 0.12, 0);
    this.beep(1174, 80, 'sine', 0.12, 80);
    this.beep(1568, 140, 'sine', 0.13, 160);
  }

  /** Distinct low buzz for error, unknown barcode, expired block, or negative stock warning */
  playWarning() {
    this.beep(260, 140, 'sawtooth', 0.1, 0);
    this.beep(220, 180, 'sawtooth', 0.1, 150);
  }

  /** Crisp success melody for sale completion / cash drawer kick */
  playSaleComplete() {
    this.beep(660, 70, 'sine', 0.12, 0);
    this.beep(880, 70, 'sine', 0.12, 75);
    this.beep(1320, 160, 'sine', 0.14, 150);
  }

  /** Mechanical drawer-kick sound effect for hardware test */
  playDrawerKick() {
    this.beep(180, 45, 'square', 0.14, 0);
    this.beep(980, 110, 'sine', 0.11, 55);
  }
}

export const posAudio = new PosAudioEngine();
