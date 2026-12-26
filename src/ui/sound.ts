// Short synthesized cues use a shared output so simultaneous notes stay audible.
const cues = {
  discovery: [
    [659, 659, 0.13, 0],
    [880, 1047, 0.2, 0.09],
  ],
  rare: [
    [659, 659, 0.15, 0],
    [880, 880, 0.15, 0.09],
    [1175, 1568, 0.27, 0.18],
  ],
  automation: [
    [392, 392, 0.15, 0],
    [523, 523, 0.17, 0.09],
    [784, 784, 0.25, 0.19],
  ],

  ui: [[440, 330, 0.09, 0]],
  plant: [[210, 120, 0.09, 0]],
  water: [
    [870, 480, 0.1, 0],
    [1140, 630, 0.1, 0.045],
  ],
  harvest: [[660, 930, 0.13, 0]],
  hit: [[150, 65, 0.065, 0]],
  shot: [[265, 520, 0.085, 0]],
  heal: [
    [523, 660, 0.15, 0],
    [784, 960, 0.14, 0.07],
  ],
  fall: [[240, 95, 0.15, 0]],
  kill: [
    [205, 70, 0.13, 0],
    [390, 155, 0.11, 0.035],
  ],
  coin: [
    [1047, 1568, 0.12, 0],
    [1319, 1976, 0.17, 0.05],
  ],
  victory: [
    [523, 523, 0.19, 0],
    [659, 659, 0.19, 0.08],
    [784, 1047, 0.27, 0.16],
  ],
  material: [[510, 310, 0.09, 0]],
  soul: [[650, 1220, 0.21, 0]],
  build: [
    [170, 120, 0.09, 0],
    [270, 200, 0.12, 0.075],
  ],
  research: [
    [392, 494, 0.14, 0],
    [587, 784, 0.22, 0.07],
  ],
} as const;

type Cue = keyof typeof cues;
const cooldowns: Partial<Record<Cue, number>> = {
  hit: 0.11,
  shot: 0.12,
  heal: 0.23,
  fall: 0.18,
  kill: 0.12,
  coin: 0.13,
  victory: 0.35,
};
const lastPlayed = new Map<Cue, number>();
let output: { audio: AudioContext; master: GainNode } | undefined;
let quietUntil = 0;

const soundKey = "sprout-legion.sound";
let enabled = true;
try {
  enabled = localStorage.getItem(soundKey) !== "off";
} catch {
  // Audio is still available in sessions without storage access.
}

export function soundEnabled() {
  return enabled;
}

export async function toggleSound() {
  enabled = !enabled;
  try {
    localStorage.setItem(soundKey, enabled ? "on" : "off");
  } catch {
    // Keep the session's selection.
  }
  if (enabled) {
    await activateSound();
  } else if (output) {
    const { audio } = output;
    output = undefined;
    await audio.close().catch(() => {});
  }
}

export async function activateSound() {
  if (!enabled || output) return;
  if (typeof AudioContext === "undefined") return;
  const audio = new AudioContext();
  const master = audio.createGain();
  const compressor = audio.createDynamicsCompressor();
  master.gain.value = 0.58;
  master.connect(compressor).connect(audio.destination);
  lastPlayed.clear();
  quietUntil = 0;
  output = { audio, master };
  try {
    await audio.resume();
    if (output?.audio === audio) playSound("ui");
  } catch {
    if (output?.audio === audio) output = undefined;
    await audio.close().catch(() => {});
  }
}

export function playSound(cue: Cue, delay = 0, pitch = 1) {
  if (!output || output.audio.state !== "running" || document.hidden) return;
  const { audio, master } = output;
  const now = audio.currentTime;
  const impact = cue === "hit" || cue === "shot" || cue === "heal";
  if (impact && now < quietUntil) return;
  if (now - (lastPlayed.get(cue) ?? -Infinity) < (cooldowns[cue] ?? 0)) return;
  lastPlayed.set(cue, now);
  // Reward and defeat cues have room to read even if other units keep attacking.
  if (cue === "victory" || cue === "kill")
    quietUntil = now + (cue === "victory" ? 0.35 : 0.12);
  for (const [from, to, length, offset] of cues[cue]) {
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    const start = now + delay + offset;
    tone.type =
      cue === "hit" || cue === "kill" || cue === "build" ? "triangle" : "sine";
    tone.frequency.setValueAtTime(from * pitch, start);
    tone.frequency.exponentialRampToValueAtTime(to * pitch, start + length);
    volume.gain.setValueAtTime(0.001, start);
    volume.gain.linearRampToValueAtTime(impact ? 0.072 : 0.13, start + 0.012);
    volume.gain.exponentialRampToValueAtTime(0.001, start + length);
    tone.connect(volume).connect(master);
    tone.onended = () => {
      tone.disconnect();
      volume.disconnect();
    };
    tone.start(start);
    tone.stop(start + length + 0.005);
  }
}
