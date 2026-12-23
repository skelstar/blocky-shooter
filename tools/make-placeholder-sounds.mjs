// Writes placeholder sound files and sounds/manifest.json, using the same recipes as the built-in
// synth in index.html. Run from the repo root:  node tools/make-placeholder-sounds.mjs
// It overwrites files with these names, so once you drop in real sounds, don't run it again
// (or run it into another folder: node tools/make-placeholder-sounds.mjs some/other/dir).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2] ?? 'sounds', RATE = 44100;

// name: [wave, start Hz, end Hz, seconds, volume]. The same numbers as the synth in index.html.
const RECIPES = {
  shoot: ['square', 880, 190, .1, .035], hit: ['triangle', 1300, 900, .07, .12], boom: ['sawtooth', 320, 40, .35, .11],
  jump: ['sine', 260, 520, .13, .09], pad: ['sine', 220, 1250, .45, .14], heal: ['sine', 520, 780, .12, .06],
  land: ['triangle', 150, 60, .1, .12], click: ['sine', 620, 880, .07, .07], tick: ['square', 1500, 1400, .04, .03],
  toss: ['sine', 300, 140, .18, .09]
};
// Sounds with several variations: each plays at random. [file suffix, pitch multiplier]
const VARIANTS = { shoot: [['1', 1], ['2', .94], ['3', 1.07]], hit: [['1', 1], ['2', .9]] };
// Random pitch wobble on every play, as a fraction (.04 = up to 4% either way)
const PITCH = { shoot: .04, hit: .05, land: .06, jump: .04 };

const wave = {
  sine: (p) => Math.sin(p * 2 * Math.PI),
  square: (p) => (p % 1 < .5 ? 1 : -1),
  sawtooth: (p) => 2 * (p % 1) - 1,
  triangle: (p) => 4 * Math.abs((p % 1) - .5) - 1
};

/** One sound: a pitch that slides exponentially from f0 to f1 while the volume dies away exponentially. */
function render([type, f0, f1, len, vol], pitch = 1) {
  const n = Math.round(len * RATE), out = new Int16Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / n, f = f0 * pitch * Math.pow(f1 / f0, t), amp = vol * Math.pow(.0001 / vol, t);
    phase += f / RATE;
    out[i] = Math.round(wave[type](phase) * amp * 32767);
  }
  return out;
}

/** 16-bit mono PCM WAV file. */
function wav(samples) {
  const data = Buffer.alloc(44 + samples.length * 2);
  data.write('RIFF', 0); data.writeUInt32LE(36 + samples.length * 2, 4); data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22);
  data.writeUInt32LE(RATE, 24); data.writeUInt32LE(RATE * 2, 28); data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34);
  data.write('data', 36); data.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((s, i) => data.writeInt16LE(s, 44 + i * 2));
  return data;
}

mkdirSync(OUT, { recursive: true });
const manifest = {};
for (const [name, recipe] of Object.entries(RECIPES)) {
  const files = [];
  for (const [suffix, pitch] of VARIANTS[name] ?? [['', 1]]) {
    const file = suffix ? `${name}_${suffix}.wav` : `${name}.wav`;
    writeFileSync(join(OUT, file), wav(render(recipe, pitch)));
    files.push(file);
  }
  manifest[name] = { files, volume: 1, pitch: PITCH[name] ?? 0 };
}
writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`Wrote ${Object.keys(manifest).length} sounds to ${OUT}/`);
