let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  try {
    if (typeof window === 'undefined') return null;
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    if (!audioCtx) audioCtx = new AC();
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  } catch {
    return null;
  }
}

function playTone(
  freq: number,
  endFreq: number,
  duration: number,
  type: OscillatorType = 'triangle',
  volume = 0.08,
  delay = 0
) {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== freq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
  }
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(volume, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export type SoundKind =
  | 'tap'
  | 'step'
  | 'flip'
  | 'hit'
  | 'magic'
  | 'portal'
  | 'slide'
  | 'pickup'
  | 'dice'
  | 'death'
  | 'victory';

export function playSound(kind: SoundKind, enabled: boolean) {
  if (!enabled) return;
  switch (kind) {
    case 'tap':
      playTone(420, 360, 0.06, 'sine', 0.05);
      break;
    case 'step':
      playTone(210, 140, 0.09, 'triangle', 0.08);
      break;
    case 'flip':
      playTone(280, 540, 0.12, 'triangle', 0.07);
      playTone(540, 680, 0.09, 'sine', 0.05, 0.07);
      break;
    case 'hit':
      playTone(170, 55, 0.16, 'sawtooth', 0.09);
      break;
    case 'magic':
      playTone(520, 920, 0.22, 'sine', 0.07);
      playTone(760, 440, 0.18, 'triangle', 0.05, 0.06);
      break;
    case 'portal':
      playTone(300, 880, 0.25, 'sine', 0.07);
      playTone(880, 320, 0.2, 'sine', 0.06, 0.12);
      break;
    case 'slide':
      playTone(620, 980, 0.18, 'sine', 0.05);
      break;
    case 'pickup':
      playTone(523, 659, 0.1, 'triangle', 0.08);
      playTone(659, 784, 0.14, 'triangle', 0.07, 0.08);
      break;
    case 'dice':
      playTone(340, 260, 0.06, 'square', 0.04, 0);
      playTone(420, 300, 0.06, 'square', 0.04, 0.07);
      playTone(500, 380, 0.08, 'triangle', 0.06, 0.14);
      break;
    case 'death':
      playTone(260, 90, 0.34, 'sawtooth', 0.07);
      break;
    case 'victory':
      playTone(523, 523, 0.14, 'triangle', 0.09, 0);
      playTone(659, 659, 0.14, 'triangle', 0.09, 0.13);
      playTone(784, 784, 0.16, 'triangle', 0.09, 0.26);
      playTone(1046, 1046, 0.38, 'triangle', 0.1, 0.4);
      break;
  }
}
