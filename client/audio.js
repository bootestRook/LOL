import { castTime, starCutInterval } from '../shared/data.js'

// A small mono sample bank, synthesized once per instrument. Playback, panning,
// envelopes and the room impulse run on the audio thread, never in the render loop.
const rate = 24000
const tau = Math.PI * 2
const { sin, exp, min, max } = Math
const clamp = (n) => min(1, max(0, n))
const random = () => Math.random() * 2 - 1

// D5 for melody, D3 for bowed strings. Each pluck starts slightly sharp, with
// the more inharmonic upper partials decaying faster than the body of the note.
const samples = {
  silk: [
    3.8,
    (t) => {
      const p = tau * 146.83 * t + 0.09 * sin(t * 29)
      return (
        (sin(p) + 0.54 * sin(p * 1.006) + 0.33 * sin(2 * p) + 0.15 * sin(p * 3.007)) *
        0.45 *
        min(1, t * 2.5) *
        clamp((3.8 - t) * 0.95)
      )
    },
  ],
  zither: [
    1.6,
    (t, air) => {
      const p = tau * 587.33 * t - 1.6 * exp(-t * 45)
      return (
        0.52 * sin(p) * exp(-3.1 * t) +
        0.23 * sin(2.002 * p) * exp(-5 * t) +
        0.19 * sin(3.01 * p) * exp(-9 * t) +
        0.12 * sin(5.04 * p) * exp(-18 * t) +
        air * 0.3 * exp(-110 * t)
      )
    },
  ],
  flute: [
    1.48,
    (t, air) => {
      const p = tau * 587.33 * t + 4 * exp(-38 * t) + 0.47 * min(1, t * 3) * sin(34 * t)
      return (
        (sin(p) * 0.59 + sin(p * 2) * 0.11 + sin(p * 3) * 0.08 + air * 0.12) *
        min(1, 10 * t) *
        clamp((1.48 - t) * 1.7) *
        (0.94 + 0.06 * sin(34 * t))
      )
    },
  ],
  chime: [
    1.18,
    (t) => {
      const p = tau * 587.33 * t
      return (
        0.6 * sin(p) * exp(-4 * t) + 0.19 * sin(2.73 * p) * exp(-9 * t) + 0.17 * sin(4.81 * p) * exp(-14 * t)
      )
    },
  ],
  // A low, slightly detuned bronze strike under the announcer's voice.
  bell: [
    2.1,
    (t, air) => {
      const p = tau * 146.83 * t
      return (
        (0.38 * sin(p) + 0.33 * sin(p * 1.009)) * exp(-2.35 * t) +
        0.28 * sin(p * 2.006) * exp(-3.3 * t) +
        0.18 * sin(p * 3.01) * exp(-4.5 * t) +
        (0.16 * sin(p * 5.36) + 0.09 * sin(p * 8.92)) * exp(-8 * t) +
        air * 0.34 * exp(-55 * t)
      )
    },
  ],
  drum: [
    0.58,
    (t, air) =>
      0.75 * sin(365 * t - 11 * exp(-t * 39)) * exp(-9 * t) +
      0.32 * sin(728 * t) * exp(-21 * t) +
      air * 0.48 * exp(-47 * t),
  ],
  wood: [0.13, (t, air) => (sin(4950 * t) * 0.54 + sin(7700 * t) * 0.29 + air * 0.44) * exp(-49 * t)],
  // A taut thread rings briefly as the wooden frame takes the strain.
  thread: [
    0.39,
    (t, air) => {
      const p = tau * 293.66 * t - 3.1 * exp(-t * 56)
      return (0.52 * sin(p) + 0.21 * sin(2.01 * p)) * exp(-10 * t) +
        (0.27 * sin(4.08 * p) + 0.18 * sin(6.19 * p) + air * 0.55) * exp(-37 * t)
    },
  ],
  rush: [
    0.34,
    (t, air, low) =>
      (air * 0.58 + low * 1.2 + 0.13 * sin(2690 * t - 2530 * t * t)) *
      min(1, t * 13) *
      exp(-max(0, t - 0.085) * 18),
  ],
  // A crisp snap as the paper unfolds, then a softer flutter under tension.
  paper: [
    0.26,
    (t, air, low) => {
      const fold = exp(-54 * t) + 0.56 * exp(-38 * Math.abs(t - 0.055))
      return (air + low * 0.6) * fold + 0.18 * sin(tau * (720 * t - 930 * t * t)) * exp(-22 * t)
    },
  ],
  // A short rising bubble and the slower wash behind it share the same
  // pitch controls as the instruments, so each wave can answer the last.
  drop: [
    0.16,
    (t, air) => (0.65 * sin(tau * (440 * t + 4900 * t * t)) + air * 0.22) * exp(-28 * t),
  ],
  surf: [
    0.6,
    (t, air, low) => {
      const swell = min(1, t * 20) * exp(-max(0, t - 0.06) * 7)
      const foam = 0.79 + 0.16 * sin(66 * t) + 0.05 * sin(131 * t)
      return (low * 1.6 + air * (0.28 + 0.5 * exp(-15 * t))) * swell * foam
    },
  ],
  bow: [
    0.26,
    (t, air) => (sin(3030 * t + 13 * exp(-17 * t)) * 0.46 + 0.2 * sin(6020 * t) + air * 0.65) * exp(-19 * t),
  ],
  blade: [
    0.54,
    (t, air) =>
      (sin(6870 * t) * 0.26 + sin(11850 * t) * 0.17 + sin(17470 * t) * 0.14) * exp(-8 * t) +
      (air * 0.8 + sin(1080 * t) * 0.25) * exp(-32 * t),
  ],
  // A thin crystalline attack with a trailing pair of slightly detuned partials.
  prism: [
    0.66,
    (t, air, low) => {
      const p = tau * 587.33 * t + 2.6 * exp(-70 * t)
      return (0.46 * sin(p) + 0.23 * sin(2.01 * p) + 0.17 * sin(2.04 * p)) * exp(-7 * t) +
        (air * 0.47 + 0.22 * sin(5.71 * p)) * exp(-36 * t) +
        (air * 0.45 + low) * min(1, t * 25) * exp(-14 * t)
    },
  ],
  hit: [
    0.22,
    (t, air, low) =>
      sin(882 * t - 8 * exp(-60 * t)) * 0.63 * exp(-24 * t) + (air * 0.69 + low) * exp(-36 * t),
  ],
  // A tight palm slap above a short descending thump. The normal damage
  // cue still supplies the victim's side of the impact.
  thump: [
    0.18,
    (t, air, low) => {
      const p = tau * (82 * t + 2.45 * (1 - exp(-68 * t)))
      return 0.76 * sin(p) * exp(-22 * t) + 0.26 * sin(1.87 * p) * exp(-42 * t) +
        (air * 0.65 + low * 1.25) * exp(-83 * t)
    },
  ],
  // A dry snap followed by the thin whistle of the departing star.
  flare: [
    0.21,
    (t, air, low) => {
      const snap = tau * (174 * t - 6.2 * exp(-108 * t))
      const tail = tau * (1047 * t - 1870 * t * t)
      return (0.67 * sin(snap) + 0.95 * air + 0.94 * low) * exp(-36 * t) +
        (0.16 * sin(tail) + 0.38 * air) * min(1, 32 * t) * exp(-17 * t)
    },
  ],
  // Inharmonic partials give the lamp rim a short bronze ring.
  brass: [
    0.36,
    (t, air) => {
      const p = tau * 440 * t
      return 0.52 * sin(p) * exp(-14 * t) + 0.32 * sin(p * 2.67) * exp(-19 * t) +
        (0.21 * sin(p * 5.08) + 0.55 * air) * exp(-49 * t)
    },
  ],
  wick: [
    0.44,
    (t, air, low) => {
      const crackle = (0.5 + 0.5 * sin(195 * t + 3 * sin(53 * t))) ** 4
      return ((0.27 + 0.68 * crackle) * air + 0.94 * low) * exp(-7 * t)
    },
  ],
  // The pressure wave peaks just behind the crack and clears before the next hop.
  cinder: [
    0.48,
    (t, air, low) => {
      const p = tau * (67 * t - 5.6 * exp(-35 * t))
      return (1.1 * air + 0.21 * sin(3.4 * p)) * exp(-20 * t) +
        (0.51 * sin(p) + 2.3 * low) * min(1, t * 70) * exp(-8 * t)
    },
  ],
  crash: [
    1.2,
    (t, air, low) =>
      (0.5 * sin(311 * t - 24 * exp(-19 * t)) + low * 1.3) * exp(-3.8 * t) + air * 0.65 * exp(-11 * t),
  ],
  bloom: [
    0.74,
    (t, air) => {
      const p = tau * (400 * t + 420 * t * t)
      return (sin(p) * 0.45 + 0.19 * sin(p * 2) + air * 0.2) * min(1, t * 12) * exp(-6 * t)
    },
  ],
  roar: [
    0.75,
    (t, air, low) => {
      const p = tau * (116 * t - 35 * t * t) + 0.75 * sin(83 * t) + 0.25 * sin(216 * t)
      const growl = 0.5 * sin(p) + 0.22 * sin(2.03 * p) + 0.13 * sin(4.1 * p) + low + 0.12 * air
      return growl * min(1, t * 22) * exp(-3.4 * t)
    },
  ],
  leaves: [
    3.6,
    (t, air, low) =>
      (1.3 * low + 0.08 * air) * (0.82 + 0.12 * sin(t * 4.3) + 0.06 * sin(t * 17)) * sin(t * Math.PI / 3.6),
  ],
  thrush: [
    0.36,
    (t) => {
      const p = tau * (1520 * t + 2140 * t * t - 4800 * t ** 3)
      return (0.7 * sin(p) + 0.09 * sin(2 * p)) * sin(t * Math.PI / 0.36) ** 2
    },
  ],
}

function synth(ctx, [duration, wave]) {
  const buffer = ctx.createBuffer(1, rate * duration, rate)
  const data = buffer.getChannelData(0)
  let mid = 0,
    low = 0
  for (let i = 0; i < data.length; i++) {
    mid += (random() - mid) * 0.62
    low += (mid - low) * 0.082
    data[i] = wave(i / rate, mid - low, low) * min(1, i / 46, (data.length - i) / 240)
  }
  return buffer
}

function makeMixer(ctx) {
  const out = ctx.createDynamicsCompressor()
  out.threshold.value = -10
  out.knee.value = 8
  out.ratio.value = 8
  out.attack.value = 0.004
  out.release.value = 0.23
  // Leave room after compressor makeup gain for simultaneous burst effects.
  const master = ctx.createGain()
  master.gain.value = 0.63
  out.connect(master).connect(ctx.destination)

  const impulse = ctx.createBuffer(2, ctx.sampleRate * 1.32, ctx.sampleRate)
  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel)
    let s = 0
    for (let i = Math.round(ctx.sampleRate * 0.024); i < data.length; i++) {
      s += (random() - s) * 0.41
      data[i] = s * exp((-5.2 * i) / ctx.sampleRate)
    }
  }
  const room = ctx.createConvolver()
  room.buffer = impulse
  room.connect(out)

  function bus(wet) {
    const fader = ctx.createGain()
    const send = ctx.createGain()
    send.gain.value = wet
    fader.connect(out)
    fader.connect(send).connect(room)
    return fader
  }
  return { sfx: bus(0.16), music: bus(0.38) }
}

// Each bar has a bass, a harmony and a lead phrase in half-beats.
// Semitone offsets are from D in the D / E / F♯ / A / B pentatonic scale.
const score = [
  [0, 7, [0, , 4, 7, 9, , 7]],
  [-3, 4, [4, , 2, , 0, , , -3]],
  [-5, 2, [-5, , 0, 2, 4, , 7]],
  [0, 7, [2, , 0, , , , ,]],
  [-3, 4, [9, , 12, , 14, 12, 9]],
  [-8, 0, [7, , 4, , 2, 4, ,]],
  [-5, 2, [2, , 7, 9, 4, , 2]],
  [0, 7, [0, , , , , , -3, -5]],
]

// Entries are [instrument, pitch, gain, delay seconds, stereo spread, travels to aim point].
const cues = {
  click: [
    ['wood', 3, 0.22],
    ['zither', 7, 0.09],
  ],
  select: [
    ['rush', 3, 0.13],
    ['zither', -5, 0.29],
    ['zither', 2, 0.2, 0.08],
    ['chime', 7, 0.13, 0.14],
  ],
  ready: [
    ['chime', 4, 0.2],
    ['chime', 9, 0.21, 0.105],
  ],
  start: [
    ['drum', 0, 0.58],
    ['rush', -9, 0.25],
    ['zither', -12, 0.4],
    ['zither', -5, 0.3, 0.11],
    ['drum', 3, 0.4, 0.25],
    ['chime', 0, 0.23, 0.27],
  ],
  signal: [
    ['chime', 7, 0.34],
    ['chime', 12, 0.31, 0.15],
  ],
  buy: [
    ['blade', 10, 0.11],
    ['chime', 12, 0.17],
    ['chime', 16, 0.2, 0.08],
  ],
  sell: [
    ['wood', 7, 0.2],
    ['chime', 9, 0.14, 0.045],
    ['chime', 4, 0.13, 0.1],
  ],
  error: [
    ['wood', -12, 0.33],
    ['wood', -16, 0.29, 0.095],
  ],
  level: [
    ['bloom', 2, 0.18],
    ['zither', 4, 0.25],
    ['zither', 7, 0.22, 0.08],
    ['chime', 12, 0.26, 0.16],
  ],
  learn: [
    ['zither', 2, 0.22],
    ['chime', 7, 0.17, 0.074],
  ],
  ultimate: [
    ['drum', 2, 0.28],
    ['zither', -5, 0.28],
    ['zither', 0, 0.22, 0.085],
    ['chime', 4, 0.2, 0.175],
    ['chime', 12, 0.26, 0.28],
  ],
  kill: [
    ['hit', -7, 0.45],
    ['rush', 4, 0.22, 0, -0.36],
    ['blade', -5, 0.29, 0.05, 0.36],
    ['bell', 0, 0.36, 0.055],
    ['chime', 7, 0.17, 0.16],
  ],
  death: [
    ['crash', -5, 0.42],
    ['bell', -5, 0.34, 0.055],
    ['zither', -3, 0.22, 0.08],
    ['zither', -10, 0.26, 0.27],
    ['silk', -3, 0.09],
  ],
  tower: [
    ['crash', -3, 0.4],
    ['blade', -12, 0.24, 0.07],
    ['hit', -11, 0.32, 0.24],
  ],
  win: [
    ['drum', -1, 0.55],
    ['silk', 0, 0.26],
    ['silk', 7, 0.16],
    ['zither', -5, 0.43],
    ['zither', 0, 0.4, 0.18],
    ['zither', 4, 0.37, 0.33],
    ['zither', 7, 0.35, 0.52],
    ['drum', 1, 0.42, 0.86],
    ['flute', 0, 0.24, 0.85],
    ['chime', 12, 0.27, 0.86],
    ['zither', 4, 0.25, 1.23],
    ['chime', 7, 0.19, 1.5],
  ],
  lose: [
    ['crash', -6, 0.44],
    ['silk', -3, 0.19],
    ['silk', 4, 0.12],
    ['zither', 4, 0.35, 0.14],
    ['zither', 2, 0.36, 0.48],
    ['flute', -3, 0.17, 0.94],
    ['zither', -15, 0.34, 0.95],
  ],
}

const basics = [
  [
    ['rush', 3, 0.29],
    ['blade', -3, 0.16, 0.07],
  ],
  [
    ['bow', 2, 0.37],
    ['rush', 6, 0.2],
  ],
  [
    ['chime', 9, 0.13],
    ['rush', 6, 0.17],
    ['bloom', 6, 0.1],
  ],
  [
    ['rush', -6, 0.29],
    ['drum', 5, 0.3, 0.045],
  ],
  [
    ['zither', 7, 0.2],
    ['rush', 7, 0.15],
    ['wood', 8, 0.14],
  ],
  [
    ['rush', -2, 0.28],
    ['blade', 1, 0.21, 0.04],
  ],
  [
    ['thump', 0, 0.44],
    ['rush', 11, 0.12],
  ],
  [
    ['rush', 5, 0.26],
    ['blade', -5, 0.18, 0.04],
  ],
  [
    ['paper', -3, 0.32],
    ['bow', 5, 0.19, 0.03],
  ],
  [['thread', 7, 0.25], ['rush', 10, 0.13]],
]

// Summoner cues follow the equipped spell even when D and F are exchanged.
const summoners = {
  flash: [
    ['rush', 12, 0.42],
    ['wood', 8, 0.27],
    ['blade', 10, 0.16, 0.043, 0, true],
    ['chime', 12, 0.15, 0.05, 0, true],
  ],
  heal: [
    ['bloom', -7, 0.24],
    ['zither', 0, 0.24],
    ['chime', 7, 0.22, 0.105],
    ['chime', 12, 0.16, 0.255],
  ],
  barrier: [['drum', -2, 0.34], ['chime', 4, 0.22, 0.06]],
  ghost: [['rush', 0, 0.3], ['rush', 7, 0.23, 0.15]],
  ignite: [['crash', 5, 0.31, 0, 0, true], ['rush', -2, 0.25, 0.08, 0, true]],
  exhaust: [['bloom', -12, 0.35], ['wood', -7, 0.22, 0.08, 0, true]],
  smite: [['blade', -3, 0.34, 0, 0, true], ['crash', -3, 0.31, 0.06, 0, true]],
  cleanse: [['chime', 5, 0.25], ['chime', 14, 0.2, 0.08]],
}

const skills = [
  [
    [
      ['rush', 1, 0.45],
      ['blade', 2, 0.31, 0.065],
    ],
    [
      ['rush', -4, 0.41, 0, -0.5],
      ['rush', 0, 0.41, 0.07, 0.5],
      ['blade', -7, 0.27, 0.11],
    ],
    [
      ['blade', -2, 0.4],
      ['rush', -9, 0.48],
      ['crash', 4, 0.47, 0.28],
      ['blade', 4, 0.25, 0.3],
    ],
    [
      ['rush', 2, 0.37, 0.04],
      ['blade', -2, 0.23, 0.15, 0, true],
      ['rush', -3, 0.38, 0.51],
      ['blade', 4, 0.21, 0.65],
    ],
  ],
  [
    [
      ['bow', -4, 0.47],
      ['rush', -3, 0.46],
      ['blade', 9, 0.17, 0.08],
    ],
    [
      ['rush', 4, 0.41],
      ['crash', 12, 0.35, 0.14],
    ],
    [
      ['bow', -5, 0.45],
      ...[0, 1, 2, 3].flatMap((i) => [
        ['rush', i, 0.32, 0.24 + 0.5 * i, (i % 2) - 0.5, true],
        ['hit', 4 - i, 0.35, 0.35 + 0.5 * i, 0, true],
      ]),
    ],
    [
      ['bow', 8, 0.28],
      ['wood', 5, 0.18, 0.12, 0, true],
      ['rush', 4, 0.28, 0.57, 0, true],
      ['crash', 8, 0.4, 0.7, 0, true],
      ['hit', 2, 0.22, 0.7, 0, true],
    ],
  ],
  [
    [
      ['chime', 7, 0.21],
      ['bloom', 7, 0.21],
      ['blade', 8, 0.29, 0.35, 0, true],
      ['hit', -6, 0.28, 0.35, 0, true],
    ],
    [
      ['rush', 5, 0.32],
      ['chime', 2, 0.25],
      ['blade', 5, 0.2, 0.1],
    ],
    [
      ['bloom', -9, 0.31],
      ['chime', 12, 0.26],
      ['chime', 7, 0.23, 0.21],
      ['chime', 4, 0.25, 0.42],
      ['rush', -9, 0.41, 0.83, 0, true],
      ['crash', 0, 0.49, 1.05, 0, true],
      ['blade', 4, 0.38, 1.05, 0, true],
    ],
    [
      ['chime', 0, 0.24],
      ['rush', 6, 0.27, 0.08],
      ['blade', 11, 0.25, 0.2, -0.32],
      ['blade', 5, 0.21, 0.23, 0.32],
      ['chime', 12, 0.13, 0.3],
    ],
  ],
  [
    [
      ['rush', -6, 0.38],
      ['hit', -9, 0.49, 0.1],
      ['blade', -10, 0.22, 0.11],
    ],
    [
      ['drum', 3, 0.43],
      ['chime', -12, 0.26],
      ['blade', -12, 0.23, 0.08],
    ],
    [
      ['rush', -8, 0.4],
      ['crash', -4, 0.56, 0.2, 0, true],
      ['hit', -8, 0.54, 0.2, 0, true],
      ['drum', -2, 0.38, 0.31, 0, true],
    ],
    [
      ['drum', -3, 0.38],
      ['roar', 0, 0.42],
      ['rush', -12, 0.2, 0.045],
    ],
  ],
  [
    [
      ['rush', 0, 0.28],
      ['wood', -6, 0.3],
      ['wood', 1, 0.19, 0.065],
      ['bloom', 4, 0.17, 0.1],
    ],
    [
      ['bloom', 0, 0.23],
      ['zither', 4, 0.27],
      ['chime', 9, 0.21, 0.12],
    ],
    [
      ['rush', -4, 0.3],
      ['bloom', -2, 0.24],
      ['zither', -5, 0.27],
      ['zither', 0, 0.23, 0.12],
      ['chime', 4, 0.25, 0.23],
      ['chime', 7, 0.22, 0.41],
      ['chime', 12, 0.18, 0.62],
    ],
    [
      ['rush', -2, 0.24],
      ['zither', 2, 0.2, 0.03],
      ['zither', 7, 0.18, 0.1, 0, true],
      ['flute', 9, 0.1, 0.115, 0, true],
    ],
  ],
  // 烛霄 — only the windup plays here for Q. The release can still be cancelled.
  [
    [
      ['brass', -8, 0.11],
      ['rush', 5, 0.19, 0.064],
    ],
    [
      ['wood', -9, 0.25, 0, 0, true],
      ['brass', -3, 0.23, 0.018, 0, true],
    ],
    [
      ['bell', 4, 0.31],
      ['rush', -5, 0.24],
      ['chime', 4, 0.22, 0.08],
      ['chime', 9, 0.17, 0.17],
    ],
    [
      ['drop', -5, 0.14],
      ['rush', 2, 0.16, 0.11],
      ['prism', 2, 0.23, castTime(5, 3)],
    ],
  ],
  // 沧律 — Q, E, R, W. Play the windups here, impacts on the server's tideHit.
  [
    [
      ['zither', -5, 0.18],
      ['drop', 2, 0.18, 0.09],
      ['surf', 3, 0.46, 0.2],
    ],
    [['rush', -5, 0.23]],
    [
      ['rush', -7, 0.46],
      ['zither', -12, 0.26, 0.08],
    ],
    [
      ['surf', 7, 0.35],
      ['drop', 0, 0.19],
      ['chime', -5, 0.2, 0.08, 0, true],
    ],
  ],
  // 夜衡 — each stroke of the ultimate lands on a note of the rising scale.
  [
    [
      ['rush', 5, 0.43],
      ['blade', 0, 0.23, 0.04, 0, true],
      ['prism', 7, 0.18, 0.07, 0, true],
    ],
    [
      ['prism', 4, 0.2],
      ['prism', 12, 0.16, 0.07],
    ],
    [
      ...[-5, 0, 2, 4, 7].map((pitch, i) => [
        'prism', pitch, 0.31, i * starCutInterval, i % 2 ? -0.28 : 0.28, true,
      ]),
      ['drum', -2, 0.44, 4 * starCutInterval],
      ['blade', -7, 0.34, 4 * starCutInterval, 0, true],
    ],
    [
      ['rush', -3, 0.39, 0, -0.34],
      ['rush', 1, 0.32, 0.12, 0.34],
      ['bell', 7, 0.23, 0.03],
      ['prism', 0, 0.2, 0.11],
    ],
  ],
  // 绫鸢 — a falling pluck travels with the swap, whether triggered by E or R.
  [
    [
      ['rush', 4, 0.38],
      ['paper', 2, 0.36, 0.045, 0, true],
      ['zither', 7, 0.17, 0.06, 0, true],
    ],
    [
      ['zither', 9, 0.2],
      ['paper', 5, 0.36],
      ['zither', 0, 0.25, 0.07, 0, true],
    ],
    [
      ['rush', -5, 0.42],
      ['drum', 2, 0.38, 0.055, 0, true],
      ['zither', -5, 0.26, 0.06, 0, true],
      ['zither', 2, 0.23, 0.13, 0, true],
      ['chime', 9, 0.2, 0.2, 0, true],
    ],
    [
      ['paper', -7, 0.31, 0, -0.32],
      ['rush', 2, 0.32],
      ['paper', 4, 0.27, 0.1, 0.32],
    ],
  ],
  // 绛离 — the master plucks the strings, the puppet answers in wood.
  [
    [['thread', 0, 0.36], ['rush', 3, 0.27], ['wood', -8, 0.35, 0.075, 0, true]],
    [['thread', 9, 0.29, 0, -0.33], ['thread', 2, 0.29, 0.028, 0.33], ['blade', 4, 0.2, 0.03, 0, true]],
    [['rush', -4, 0.36], ['chime', 7, 0.19], ['wood', -4, 0.29, castTime(9, 2), 0, true], ['thread', 12, 0.34, castTime(9, 2), 0, true]],
    [['thread', -5, 0.29], ...[-3, 0, 4, 7].map((pitch, i) =>
      ['paper', pitch, 0.23, 0.075 + i * 0.025, (i - 1.5) * 0.26])],
  ],
]

const puppetSkills = [
  [['wood', -8, 0.28], ['rush', 9, 0.29], ['thread', 7, 0.37, 0.07, 0, true]],
  [['wood', -10, 0.36], ['thread', -5, 0.31, 0.03], ['rush', 2, 0.24]],
  [['wood', 0, 0.28], ['rush', 2, 0.31], ['thump', 5, 0.35, 0.06, 0, true]],
  [['thread', 4, 0.35], ['thread', -5, 0.33, 0.055, 0, true], ['wood', -3, 0.28, 0.075, 0, true]],
]
const pullPuppet = [['rush', 5, 0.21], ['wood', -6, 0.3, 0.075, 0, true]]
const pullOwner = [['thread', -5, 0.32, 0, 0, true], ['thread', 7, 0.34, 0.07]]
const releaseOwner = [['wood', -3, 0.27], ['thread', 12, 0.23, 0.05]]

function puppetCue(e) {
  if (e.pull) return pullPuppet
  if (e.binding && e.skill === 3) return pullOwner
  if (e.binding && e.skill === 2) return releaseOwner
  return puppetSkills[e.skill]
}

const recasts = {
  6: {
    0: [['rush', 0, 0.43], ['surf', 7, 0.32], ['drop', -10, 0.2, 0.065, 0, true]],
    1: [['surf', -6, 0.39], ['drop', 4, 0.19], ['drop', -3, 0.2, 0.095]],
    3: [['bloom', -5, 0.24], ['drop', 0, 0.17], ['drop', 7, 0.15, 0.11]],
  },
  7: {
    0: [['rush', 10, 0.34], ['prism', 7, 0.18], ['prism', -5, 0.24, 0.08, 0, true]],
  },
  8: {
    2: skills[8][1],
  },
  9: {
    1: [['rush', -5, 0.32]],
  },
}
const tideHits = {
  0: [['drop', 7, 0.23], ['chime', 7, 0.18, 0.035]],
  1: [['drum', 4, 0.48], ['surf', -4, 0.46], ['drop', -5, 0.17, 0.06]],
  2: [['hit', -6, 0.47], ['drum', 1, 0.43], ['surf', -9, 0.57], ['bell', 7, 0.19, 0.05]],
}
const tideLanding = [
  ['thump', -3, 0.36],
  ['surf', 14, 0.44],
  ['drop', -2, 0.15, 0.024],
  ['drop', 6, 0.11, 0.054],
]

export class Sound {
  constructor(voiceLines = {}) {
    this.voiceLines = voiceLines
    this.mode = 'home'
    this.sfx = 0.8
    this.music = 0.45
    this.buffers = {}
    this.voices = new Set()
    this.last = new Map()
  }

  unlock() {
    if (!window.AudioContext) return
    if (!this.ctx) {
      this.ctx = new AudioContext({ latencyHint: 'interactive' })
      this.mix = makeMixer(this.ctx)
      this.setVolume(this.sfx, this.music)
      this.resetScore()
      for (const [key, url] of Object.entries(this.voiceLines)) {
        fetch(url)
          .then((r) => r.arrayBuffer())
          .then((bytes) => this.ctx.decodeAudioData(bytes))
          .then((clip) => (this.buffers['call-' + key] = clip))
          .catch((err) => console.warn('播报加载失败', key, err))
      }
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          clearInterval(this.timer)
          this.timer = null
          this.stopVoices(true)
          this.ctx.suspend().catch(() => {})
        } else {
          this.unlock()
        }
      })
    }
    if (document.hidden) return
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {})
    if (!this.timer) this.timer = setInterval(() => this.schedule(), 90)
  }

  setVolume(sfx, music) {
    this.sfx = clamp(sfx)
    this.music = clamp(music)
    if (!this.ctx) return
    const now = this.ctx.currentTime
    this.mix.sfx.gain.setTargetAtTime(this.sfx, now, 0.016)
    this.mix.music.gain.setTargetAtTime(this.music, now, 0.016)
  }

  screen(mode) {
    const wasMenu = this.mode === 'home' || this.mode === 'room'
    const isMenu = mode === 'home' || mode === 'room'
    if (this.mode === mode) return
    this.mode = mode
    if (!this.ctx || (wasMenu && isMenu)) return
    this.stopVoices()
    this.resetScore()
    if (mode === 'win' || mode === 'lose') this.play(mode)
  }

  stopVoices(immediate = false) {
    const now = this.ctx.currentTime
    for (const { src, gain } of this.voices) {
      if (!immediate) gain.setTargetAtTime(0, now, 0.034)
      src.stop(immediate ? now : now + 0.18)
    }
    this.voices.clear()
  }

  resetScore() {
    this.step = 0
    this.next = this.ctx.currentTime + 0.05
    this.nextBird = this.next + 6 + random() * 2
    this.combatUntil = 0
  }

  // A short lookahead keeps note timing independent of the render frame rate.
  schedule() {
    if (!this.music || this.ctx.state !== 'running' || this.mode === 'win' || this.mode === 'lose') return
    const now = this.ctx.currentTime
    const game = this.mode === 'game'
    this.next = max(now, this.next)
    while (this.next < now + 0.32) {
      const beat = this.step % 8,
        bar = Math.floor(this.step / 8)
      const [bass, high, line] = score[bar % 8]
      const combat = this.next < this.combatUntil
      const note = (name, pitch, vol, pan) =>
        this.voice(name, pitch, vol * (combat ? 0.68 : 1), this.next, pan, 'music')
      const flute = bar % 16 >= 8
      if (beat === 0) {
        note('silk', bass, game ? 0.15 : 0.19, -0.2)
        if (!game) note('silk', high, 0.105, 0.37)
        else if (!combat) note('leaves', random() * 3, 0.115, bar % 2 ? 0.6 : -0.6)
      }
      // Forest calls only in gaps between fights, offset from the musical pulse.
      if (game && !combat && this.next >= this.nextBird) {
        const pan = random() * 0.78
        const pitch = random() * 2
        note('thrush', pitch, 0.038, pan)
        this.voice('thrush', pitch - 3, 0.024, this.next + 0.43, pan, 'music')
        this.nextBird = this.next + 16 + random() * 5
      }
      if (beat % 4 === 0 || (game && beat % 2 === 0)) {
        note('zither', (beat % 4 ? high : bass) - 12, beat % 4 ? 0.081 : 0.135, -0.29)
      }
      if (line[beat] != null && (!game || bar % 4 < 2)) {
        if (flute && beat % 2 === 0) note('flute', line[beat], game ? 0.08 : 0.125, 0.2)
        else note('zither', line[beat], game ? 0.12 : 0.19, 0.21)
      }
      if (game && (combat || bar % 8 < 4)) {
        if (beat === 0 || beat === 5) note('drum', beat ? 4 : 0, beat ? 0.135 : 0.23, -0.08)
        if (beat === 3 || (beat === 7 && bar % 2)) note('wood', -6, 0.075, 0.33)
      }
      this.step++
      this.next += 30 / (game ? 108 : 74)
    }
  }

  voice(name, pitch, gain, at, pan, bus = 'sfx') {
    if (this.voices.size >= 48 && !name.startsWith('call-')) return
    const ctx = this.ctx
    const buffer = (this.buffers[name] ??= synth(ctx, samples[name]))
    const src = ctx.createBufferSource()
    src.buffer = buffer
    src.playbackRate.value = 2 ** (pitch / 12)
    const amp = ctx.createGain()
    amp.gain.value = gain
    src.connect(amp)
    if (pan) {
      const stereo = ctx.createStereoPanner()
      stereo.pan.value = min(1, max(-1, pan))
      amp.connect(stereo).connect(this.mix[bus])
    } else {
      amp.connect(this.mix[bus])
    }
    const voice = { src, gain: amp.gain }
    this.voices.add(voice)
    src.onended = () => this.voices.delete(voice)
    src.start(at)
  }

  gate(key, seconds) {
    const now = this.ctx.currentTime
    if (now < this.last.get(key)) return false
    this.last.set(key, now + seconds)
    return true
  }

  cue(layers, volume = 1, pan = 0, pitch = 0, targetPan = pan) {
    const now = this.ctx.currentTime
    for (const [name, semitones, level, delay = 0, spread = 0, atTarget] of layers) {
      this.voice(name, semitones + pitch, level * volume, now + delay, (atTarget ? targetPan : pan) + spread)
    }
  }

  play(id) {
    if (!this.ctx || !this.sfx || document.hidden || !cues[id]) return
    if (this.gate(id, id === 'win' || id === 'lose' ? 2 : 0.09)) this.cue(cues[id])
  }

  announce(key, friendly, chain) {
    const line = 'call-' + key
    const clip = this.buffers[line]
    const pitch = -0.8, delay = 0.14
    if (this.ctx && this.sfx && !document.hidden && this.mode === 'game') {
      const now = this.ctx.currentTime
      const remote = key === 'ally' || key === 'foe'
      const rank = key === 'ace' ? 4 : chain
      const lift = rank >= 2 ? [0, 0, 2, 4, 7, 12][rank] : 0
      this.cue(friendly ? cues.kill : cues.death, remote ? 0.52 : 0.84, 0, friendly ? lift : -lift / 2)
      if (clip) this.voice(line, pitch, remote ? 0.98 : 1.22, now + delay, 0)

      // Layer progressively higher notes on a multi-kill. Leave space for the first syllable.
      const notes = friendly ? [-5, 0, 4, 7, 12] : [0, -3, -5, -8, -12]
      const count = rank > 1 ? rank : key === 'first' || key === 'legendary' ? 3 : 0
      for (let i = 0; i < count; i++) {
        this.voice('zither', notes[i], 0.25, now + 0.38 + i * 0.11, i % 2 ? 0.32 : -0.32)
      }
      if (count >= 3) {
        this.voice('drum', -4, 0.48, now, 0)
        this.voice('chime', notes[count - 1], 0.26, now + 0.38 + count * 0.11, 0)
      }
      if (key === 'penta') {
        this.voice('crash', -2, 0.27, now + 0.91, 0)
        this.voice('bell', friendly ? 7 : -5, 0.45, now + 0.93, 0)
        this.voice('flute', friendly ? 0 : -5, 0.18, now + 0.95, 0)
      }
    }
    // Leave a short breath before the next line. Include the pitch-adjusted playback time.
    return clip ? (delay + clip.duration / 2 ** (pitch / 12) + 0.12) * 1000 : 0
  }

  event(e, me, units) {
    if (!this.ctx || !this.sfx || document.hidden || !me || this.mode !== 'game') return
    // A recalled or broken puppet is already gone from this snapshot.
    const mine = e.src === me.id || e.owner === me.id || (me.puppetId != null && e.src === me.puppetId)
    const onMe = e.target === me.id || (me.puppetId != null && e.target === me.puppetId)
    const friendly = e.team === me.team

    // The banner owns kill sounds so a burst of deaths never stacks voice lines.
    if (e.kind === 'kill') return
    if (e.kind === 'tower' || e.kind === 'boss') {
      if (this.gate('objective', 0.35)) this.cue(cues.tower, 0.73, 0, friendly ? 2 : -2)
      return
    }
    if (e.kind === 'buy' || e.kind === 'sell') {
      if (mine) this.play(e.kind)
      return
    }
    if (e.kind === 'spawn' || e.kind === 'recall') {
      if (mine && this.gate('return', 0.5))
        this.cue([
          ['bloom', -5, 0.25],
          ['chime', 0, 0.22, 0.17],
          ['chime', 7, 0.19, 0.32],
        ])
      return
    }

    // Reserve headroom for local attacks, incoming hits and announcements.
    // Both teams play north-up, so positive world X always pans right.
    const distant = !mine && !onMe
    if (distant && this.voices.size >= 22) return
    const listener = me.puppetId == null ? me : units.find(u => u.id === me.puppetId)
    const dx = e.x - listener.x
    const proximity = clamp(1 - Math.hypot(dx, e.y - listener.y) / 21)
    if (distant && !proximity) return
    const pan = min(0.8, max(-0.8, dx / 13))
    const vol = distant ? proximity * 0.48 : mine ? 1 : 0.8
    const now = this.ctx.currentTime
    if ((mine || onMe) && (e.kind === 'damage' || e.kind === 'cast')) this.combatUntil = now + 3

    switch (e.kind) {
      case 'shot':
        this.voice('flare', 0, vol * 0.45, now, pan)
        this.voice('rush', 11, vol * 0.19, now, pan)
        break
      case 'lampHit':
        if (e.hp) this.voice('brass', e.hp === 1 ? 9 : 4, vol * 0.26, now, pan)
        else {
          this.voice('blade', 8, vol * 0.23, now, pan)
          this.voice('wick', 7, vol * 0.23, now, pan)
          this.voice('wood', -12, vol * 0.19, now + 0.044, pan)
        }
        break
      case 'burst':
        // Parallel branches share a pulse. Each successive link rings higher.
        if (this.gate(mine ? 'myBurst' : 'otherBurst', 0.09)) {
          const step = min(3, e.hop)
          this.voice('cinder', -step, vol * 0.54, now, pan)
          this.voice('brass', 3 + 2 * step, vol * 0.18, now + 0.048, pan)
          this.voice('wick', -4 + step, vol * 0.33, now + 0.035, pan)
        }
        break
      case 'sun':
        this.voice('cinder', -4, vol * 0.41, now, pan)
        this.voice('crash', -6, vol * 0.32, now + 0.022, pan)
        break
      case 'rain':
        if (this.gate(mine ? 'myRain' : 'otherRain', 0.45)) {
          for (let i = 0; i < 3; i++) {
            const at = now + i * 0.25
            if (i) this.voice('rush', 7 - i * 3, vol * 0.17, at - 0.14, pan)
            this.voice('cinder', 9 - i * 3, vol * (i === 2 ? 0.29 : 0.22), at, pan)
          }
        }
        break
      case 'burn':
        this.voice('wick', -3, vol * 0.43, now, pan)
        break
      case 'tideHit':
        this.cue(e.skill === 0 && e.second ? tideLanding : tideHits[e.skill], vol, pan)
        break
      case 'weave':
        if (this.gate('weave' + e.src, 0.1)) this.voice('chime', 12, vol * 0.18, now, pan)
        break
      case 'kiteShard':
        // The remaining swallows can all take flight on the same frame.
        if (this.gate('kiteShard' + e.src, 0.09)) {
          this.voice('rush', 12, vol * 0.21, now, pan)
          this.voice('paper', 12, vol * 0.12, now + 0.055, (e.tx - listener.x) / 13)
        }
        break
      case 'mask':
        this.voice('thread', 4, vol * 0.26, now, pan)
        this.voice('prism', 9, vol * 0.29, now + 0.07, pan)
        break
      case 'knot':
        this.voice('thread', [0, 4, 7][e.beat], vol * 0.33, now, pan)
        break
      case 'breakPuppet':
        this.voice('wood', -12, vol * 0.44, now, pan)
        this.voice('blade', 12, vol * 0.31, now + 0.025, pan)
        this.voice('thread', -10, vol * 0.42, now + 0.075, pan)
        break
      case 'cast': {
        if (distant && !this.gate('otherCast', 0.085)) return
        if ((e.spell === 'heal' && !distant) || (mine && e.type === 5 && e.skill === 3)) this.gate('heal', 0.62)
        const targetPan = min(0.8, max(-0.8, ((e.tx ?? e.x) - listener.x) / 13))
        const cue = e.spell ? summoners[e.spell] : e.second ? recasts[e.type][e.skill] :
          e.type === 9 && e.puppet ? puppetCue(e) : skills[e.type][e.skill]
        this.cue(cue, vol, pan, 0, targetPan)
        break
      }
      case 'attack': {
        if (onMe && (this.voices.size >= 32 || !this.gate('incoming', 0.085))) return
        const source = units.find((unit) => unit.id === e.src)
        if (source?.kind === 'hero') {
          if (distant && !this.gate('otherAttack', 0.09)) return
          if (e.type === 9 && !e.flight) this.voice('wood', -6 + random(), vol * 0.32, now, pan)
          else this.cue(basics[e.type], vol, pan, random() * 0.85)
          if (e.empowered) this.voice('prism', -5, vol * 0.29, now, pan)
        } else if (source?.kind === 'tower' || source?.kind === 'core') {
          this.cue(
            [
              ['drum', 5, 0.38],
              ['bloom', -7, 0.24],
            ],
            vol,
            pan,
          )
        } else if (this.gate('creepAttack', 0.17)) {
          const melee = e.type === 'melee' || e.type === 'super'
          this.voice(melee ? 'rush' : 'bow', -3 + random() * 3, vol * 0.18, now, pan)
        }
        break
      }
      case 'damage': {
        if (e.type === 5 && e.skill === 0) {
          this.voice('thump', -2, vol * (e.value > 200 ? 0.41 : 0.34), now, pan)
          this.voice('wick', 7, vol * 0.31, now, pan)
          break
        }
        if (e.type === 5 && e.skill === -1) {
          if (!distant && this.gate('ember', 0.2)) this.voice('wick', 12 + random() * 2, vol * 0.085, now, pan)
          break
        }
        if (!this.gate(onMe ? 'hurt' : mine ? 'dealt' : 'hit', distant ? 0.11 : 0.063)) return
        const heavy = e.value > 200
        const area = e.type === 5 && (e.skill === 1 || e.skill === 2)
        this.voice('hit', (onMe ? -5 : 1) + random() * 2, vol * (area && !onMe ? 0.15 : heavy ? 0.38 : 0.25), now, pan)
        if (onMe && heavy) this.voice('drum', -1, 0.31, now, 0)
        break
      }
      case 'heal': {
        if (onMe && e.value > 50 && this.gate('heal', 0.62)) this.voice('chime', 4, 0.12, now, 0)
        break
      }
      case 'death': {
        if (mine && (e.targetKind === 'minion' || e.targetKind === 'monster') && this.gate('lastHit', 0.18)) {
          this.voice('wood', 7, 0.19, now, pan)
          this.voice('chime', 16, 0.083, now + 0.036, pan)
        }
      }
    }
  }
}
