let context = null;

/** Browsers only allow sound after a click or a key, so call this from one. */
export function allowSound() {
  context ??= new AudioContext();
  if (context.state === 'suspended') context.resume();
}

/** Adds one fading tone for each [frequency, loudness, seconds]. */
function strike(tones, delay = 0) {
  if (context?.state !== 'running') return;
  const start = context.currentTime + delay;
  for (const [frequency, loudness, seconds] of tones) {
    const tone = context.createOscillator();
    const volume = context.createGain();
    tone.frequency.value = frequency;
    volume.gain.setValueAtTime(0, start);
    volume.gain.linearRampToValueAtTime(loudness, start + 0.008);
    volume.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    tone.connect(volume).connect(context.destination);
    tone.start(start);
    tone.stop(start + seconds);
  }
}

export function playBell() {
  for (const delay of [0, 0.22])
    strike(
      [
        [2093, 0.1, 1.1],
        [4186, 0.04, 0.6],
        [5600, 0.02, 0.35],
      ],
      delay
    );
}

export function playGong() {
  strike([
    [98, 0.2, 4],
    [147, 0.12, 3.4],
    [233, 0.09, 2.8],
    [311, 0.06, 2.2],
    [466, 0.04, 1.6],
    [698, 0.02, 0.9],
  ]);
}

/** Two high yips from a small dog. */
export function playBark() {
  if (context?.state !== 'running') return;
  for (const delay of [0, 0.24]) {
    const start = context.currentTime + delay;
    const voice = context.createOscillator();
    const volume = context.createGain();
    voice.type = 'triangle';
    voice.frequency.setValueAtTime(620, start);
    voice.frequency.exponentialRampToValueAtTime(1050, start + 0.04);
    voice.frequency.exponentialRampToValueAtTime(420, start + 0.13);
    volume.gain.setValueAtTime(0.0001, start);
    volume.gain.exponentialRampToValueAtTime(0.22, start + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.15);
    voice.connect(volume).connect(context.destination);
    voice.start(start);
    voice.stop(start + 0.16);
  }
}
