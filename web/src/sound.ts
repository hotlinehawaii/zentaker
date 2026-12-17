// The garden's sound, after the chosen mix (Klangprobe 6): soft singing bowls in a middle register
// that swell in rather than strike, a quiet drone beneath them, and the recorded rustle of leaves far below
// (about 27 dB under the bowls). Day and night each have their own tones and blend with the light.
// Everything runs offline: the bowls and the drone are synthesised, the recordings ship in the app (CC0, Freesound).

const db = (v: number) => Math.pow(10, v / 20)
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]

type Mood = {
  drone: [number, number][] // frequency, level in dBFS
  bowls: number[]
  every: [number, number] // seconds between bowls
  swell: number // seconds for the bowl to rise
  bowl: number // bowl level in dBFS
  lowpass: number
}
const DAY: Mood = {
  drone: [[146.8, -36], [220, -41], [293.7, -47]],
  bowls: [440, 587.3, 329.6, 493.9],
  every: [26, 34],
  swell: 2.5,
  bowl: -38,
  lowpass: 3200,
}
const NIGHT: Mood = {
  drone: [[110, -38], [164.8, -43], [220, -48]],
  bowls: [293.7, 220],
  every: [27, 33],
  swell: 3,
  bowl: -39,
  lowpass: 2400,
}
/** Singing bowl partials: inharmonic, the upper ones kept soft so nothing glitters. */
const PARTIALS: [number, number, number][] = [[1, 1, 1], [2.76, 0.3, 0.6], [5.4, 0.1, 0.38], [8.9, 0.03, 0.26]]
/**
 * What a world sounds like besides the bowls, by day and by night: one even bed of nature far beneath
 * them (leaves here, the sea or a lake elsewhere) and now and then a short recording. Worlds name their
 * layers (world.sound in scene/world.ts); this table says how each name sounds. Names not listed yet
 * leave the bowls alone, until their recordings have been heard and accepted.
 */
export type Layer = {
  /** Bowls and drone louder or softer in this world, in dB (0 when left out). */
  synth?: number
  /** Even loops under everything; start is where in the file the loop first begins, in seconds. */
  beds: { url: string; level: number; highpass: number; lowpass: number; start?: number; waves?: Waves }[] // level in dBFS
  events: { url: string; level: number; highpass: number; lowpass: number; fade: number }[]
  /** A wind chime, by day only (sound.ts, chimeLoop). */
  chimes?: Chimes
}

// ---- the wind chime ----

/** One kind of bar: its pitches with their places in the stereo field, partials [ratio, strength, T60 in s], level and filter. */
export type Bar = {
  pitches: number[]
  pans: number[]
  partials: [number, number, number][]
  /** Each partial a pair this far apart (times the ratio); 0 means a single oscillator. */
  detune: number
  /** Peak in dB of the loudest note, before panner and bus. */
  level: number
  lowpass: number
  /** Seconds the note swells in on an S-curve. */
  attack: number
}
/** A wind chime of wooden bars with now and then a muted metal tube above, struck by rare gusts. */
export type Chimes = {
  wood: Bar
  tube: Bar
  /** Seconds from one gust to the next. */
  every: [number, number]
  /** Weights for gusts of 1, 2, 3 and 4 notes. */
  notes: number[]
  /** Seconds between the notes of a gust. */
  gap: [number, number]
  /** Chance that a later note of a gust is a tube; one tube per gust at most, the first note is always wood. */
  tubeChance: number
}
export type Chime = { at: number; bar: "wood" | "tube"; pitch: number; pan: number; db: number }

/**
 * The forest's chime ("Windspiel AB"): wood in D pentatonic without D, A and B3, which the drone
 * holds or covers, and tubes on E5, F♯5 and B5, so that none falls on a bowl. The wood sits 6 dB under the bowls,
 * the tubes 12.
 */
export const CHIMES: Chimes = {
  wood: { pitches: [329.6, 370, 493.9], pans: [-0.2, 0.08, 0.3], partials: [[1, 1, 2.4], [2.32, 0.16, 0.9], [4.25, 0.04, 0.4]], detune: 0, level: -44, lowpass: 2400, attack: 0.25 },
  tube: { pitches: [659.3, 740, 987.8], pans: [-0.18, 0.06, 0.26], partials: [[1, 1, 9], [2.756, 0.1, 4], [5.404, 0.025, 2]], detune: 0.0007, level: -50, lowpass: 2600, attack: 0.25 },
  every: [20, 38],
  notes: [0.35, 0.35, 0.2, 0.1],
  gap: [0.35, 1.1],
  tubeChance: 0.35,
}

const between = (r: () => number, a: number, b: number) => a + (b - a) * r()

/** The notes of one gust: the middle of a gust is the strongest, its edges up to 5 dB softer; never the same bar twice in a row. */
export function gust(r: () => number, c: Chimes): Chime[] {
  const u = r()
  let n = c.notes.length, acc = 0
  for (let i = 0; i < c.notes.length; i++) { acc += c.notes[i]; if (u < acc) { n = i + 1; break } }
  const out: Chime[] = []
  let at = 0, tubed = false, last = ""
  for (let i = 0; i < n; i++) {
    const kind: Chime["bar"] = i > 0 && !tubed && r() < c.tubeChance ? "tube" : "wood"
    if (kind === "tube") tubed = true
    const bar = c[kind]
    let p = 0
    for (let k = 0; k < 8; k++) { p = Math.floor(r() * bar.pitches.length); if (`${kind}${p}` !== last) break }
    last = `${kind}${p}`
    const edge = n === 1 ? 0 : -5 * (1 - Math.sin((Math.PI * (i + 0.5)) / n))
    out.push({ at, bar: kind, pitch: bar.pitches[p], pan: bar.pans[p], db: bar.level + edge + between(r, -2.5, 0) })
    at += between(r, c.gap[0], c.gap[1])
  }
  return out
}

/** The swell of one chime partial: an S-curve from 0 to the peak. */
export function chimeCurve(peak: number, n = 32): Float32Array {
  const curve = new Float32Array(n)
  for (let i = 0; i < n; i++) { const x = i / (n - 1); curve[i] = peak * x * x * (3 - 2 * x) }
  return curve
}
const leaves = (level: number, lowpass: number) => ({ url: "sounds/wind.flac", level, highpass: 500, lowpass })
const brook = (level: number) => ({ url: "sounds/bach.flac", level, highpass: 200, lowpass: 3000 })
export const LAYERS: Record<string, Layer> = {
  // The forest with its clearing and brook (the first world): leaves and a far bird as in the moss garden,
  // and by day a wooden wind chime, now and then, in a rare gust.
  // The brook runs quietly underneath, day and night (Freesound 690075, peaks limited, soft above 3 kHz).
  wald: { beds: [leaves(-64, 5000), brook(-70)], events: [{ url: "sounds/vogel.mp3", level: -52, highpass: 1200, lowpass: 9000, fade: 1.5 }], chimes: CHIMES },
  "wald-nacht": { beds: [leaves(-67, 4000), brook(-73)], events: [{ url: "sounds/grillen.mp3", level: -54, highpass: 1500, lowpass: 6000, fade: 2 }] },
  // The moss garden (Klangprobe 6): leaves in the wind about 27 dB under the bowls, a far bird by day, crickets at night.
  blaetter: { beds: [leaves(-64, 5000)], events: [{ url: "sounds/vogel.mp3", level: -52, highpass: 1200, lowpass: 9000, fade: 1.5 }] },
  grillen: { beds: [leaves(-67, 4000)], events: [{ url: "sounds/grillen.mp3", level: -54, highpass: 1500, lowpass: 6000, fade: 2 }] },
  // The mountain: high wind, Freesound 321412 at 2:00 to 2:55.
  "wind-hoch": { beds: [{ url: "sounds/berg-wind.flac", level: -69, highpass: 400, lowpass: 2500 }], events: [] },
  "wind-nacht": { beds: [{ url: "sounds/berg-wind.flac", level: -72, highpass: 400, lowpass: 2000 }], events: [] },
  // The lake: water at the shore (840798, splashes limited), at night with a second, softer bed (412941). Bowls 5 dB down.
  see: { synth: -5, beds: [{ url: "sounds/see.flac", level: -63, highpass: 300, lowpass: 2500, start: 20 }], events: [] },
  "see-nacht": {
    synth: -5,
    beds: [{ url: "sounds/see.flac", level: -69, highpass: 300, lowpass: 2000, start: 60 }, { url: "sounds/see-nacht.flac", level: -69, highpass: 400, lowpass: 5000 }],
    events: [],
  },
  // The sea: surf (837248, first 68 s). Bowls 5 dB down.
  // The surf breathes in small waves (every 6 to 11 s) instead of running like a river.
  // A breath of wind over the water as well, far under the surf.
  meer: {
    synth: -5,
    beds: [
      { url: "sounds/meer.flac", level: -64, highpass: 100, lowpass: 1500, waves: { every: [6, 11], low: 0.32, rise: 2.4, fall: 4.5, foam: 1.7 } },
      { url: "sounds/berg-wind.flac", level: -75, highpass: 450, lowpass: 2800 },
    ],
    events: [],
  },
  "meer-nacht": {
    synth: -5,
    beds: [
      { url: "sounds/meer.flac", level: -67, highpass: 100, lowpass: 1000, waves: { every: [7, 12], low: 0.35, rise: 2.8, fall: 5, foam: 1.5 } },
      { url: "sounds/berg-wind.flac", level: -78, highpass: 450, lowpass: 2200 },
    ],
    events: [],
  },
}
type Bed = { source: AudioBufferSourceNode; gain: GainNode; level: number; alive: boolean }
/**
 * Small waves on an even recording: every few seconds the bed swells softly and falls back, and the foam on
 * the crest opens the highs a little. Never sudden: each wave rises over seconds on an S-curve.
 */
type Waves = { every: [number, number]; low: number; rise: number; fall: number; foam: number }

export class Sound {
  /** 0 by day, 1 at night; read every few seconds so the sound follows the light. */
  night: () => number = () => 0
  private names = { day: "blaetter", night: "grillen" }
  private ctx: AudioContext | null = null
  private out: GainNode | null = null
  /** Nature bypasses the compressor (which lifts quiet signals), so its level stays where the recipe puts it. */
  private outNature: GainNode | null = null
  private buses: { day: GainNode; night: GainNode } | null = null
  private beds: { day: Bed[]; night: Bed[] } = { day: [], night: [] }
  private clips: Record<string, AudioBuffer | null> = {}
  private timers: ReturnType<typeof setTimeout>[] = []
  private playing = false
  /** Seated in the zen mode: the world's nature about 3 dB louder, the drone softer (see seat()). */
  private seated = false
  private drones: GainNode[] = []

  on() {
    if (!this.ctx) this.build()
    const c = this.ctx!
    void c.resume()
    this.playing = true
    this.out!.gain.cancelScheduledValues(c.currentTime)
    this.out!.gain.setTargetAtTime(1, c.currentTime, 1.5)
    this.outNature!.gain.cancelScheduledValues(c.currentTime)
    this.outNature!.gain.setTargetAtTime(this.natureLevel(), c.currentTime, 1.5)
    for (const d of this.drones) d.gain.setTargetAtTime(this.droneLevel(), c.currentTime, 1.5)
    this.follow()
    this.schedule()
  }
  off() {
    this.playing = false
    for (const t of this.timers) clearTimeout(t)
    this.timers = []
    if (this.ctx) {
      this.out!.gain.setTargetAtTime(0, this.ctx.currentTime, 0.6)
      this.outNature!.gain.setTargetAtTime(0, this.ctx.currentTime, 0.6)
    }
  }
  close() {
    this.off()
    void this.ctx?.close()
  }

  /** A bowl when a session begins. */
  begin() { this.bowl(this.mood().bowls[0], this.mood().bowl + 3, 1.8) }
  /** Three bowls, one after another, when a tree is planted. */
  planted() { [293.7, 440, 587.3].forEach((f, i) => this.bowl(f, -36 - i * 2, 2.2, i * 1.4)) }
  /** Watering: one small, high bowl. */
  drops() { this.bowl(659.3, -42, 0.8) }
  /** The end of a zen sitting: one quiet bowl, brighter and shorter than a planted tree. */
  zenEnd() { this.bowl(784, -41, 1.1, 0, 12) }

  /**
   * Sitting down in the zen mode, or standing up: by the brook, the lake and the sea one hears mostly the water,
   * so the world's nature comes up about 3 dB and the drone steps back; over a few seconds, both ways.
   * Follows the sound switch: nothing starts by itself.
   */
  seat(on: boolean) {
    if (on === this.seated) return
    this.seated = on
    const c = this.ctx
    if (!c || !this.playing) return
    this.outNature!.gain.setTargetAtTime(this.natureLevel(), c.currentTime, 2.5)
    for (const d of this.drones) d.gain.setTargetAtTime(this.droneLevel(), c.currentTime, 2.5)
  }
  private natureLevel() { return this.seated ? 1.41 : 1 }
  private droneLevel() { return this.seated ? 0.55 : 1 }

  private mood() { return this.night() > 0.5 ? NIGHT : DAY }

  private build() {
    const c = (this.ctx = new AudioContext())
    const out = (this.out = c.createGain())
    out.gain.value = 0
    const comp = c.createDynamicsCompressor()
    comp.threshold.value = -30
    comp.ratio.value = 3
    comp.attack.value = 0.08
    comp.release.value = 0.6
    out.connect(comp).connect(c.destination)
    const nat = (this.outNature = c.createGain())
    nat.gain.value = 0
    nat.connect(c.destination)
    // Space: not a hall, the air of an open place. Bowls and nature send a little into a long, soft,
    // darkening tail, so the surroundings feel wide instead of close to the ear.
    const room = c.createConvolver()
    room.buffer = openAir(c, 2.6)
    const wet = c.createGain()
    wet.gain.value = 1
    room.connect(wet).connect(c.destination)
    const fromSynth = c.createGain(), fromNature = c.createGain()
    fromSynth.gain.value = 0.2
    fromNature.gain.value = 0.16
    out.connect(fromSynth).connect(room)
    nat.connect(fromNature).connect(room)
    const bus = (m: Mood) => {
      const g = c.createGain(), lp = c.createBiquadFilter()
      lp.type = "lowpass"
      lp.frequency.value = m.lowpass
      lp.Q.value = 0.5
      g.gain.value = 0
      g.connect(lp).connect(out)
      // The drone has its own gain under the bus, so sitting in the zen mode can soften it without the bowls.
      const drone = c.createGain()
      drone.gain.value = this.droneLevel()
      drone.connect(g)
      this.drones.push(drone)
      // The drone: each tone two sines a hair apart, one left and one right, so it beats slowly.
      for (const [f, level] of m.drone) {
        const tone = c.createGain()
        tone.gain.value = 0
        tone.connect(drone)
        for (const [detune, side] of [[-0.12, -0.6], [0.12, 0.6]]) {
          const o = c.createOscillator(), p = c.createStereoPanner()
          o.frequency.value = f + detune
          p.pan.value = side
          o.connect(p).connect(tone)
          o.start()
        }
        // Fade in over 12 s, then let the tone wander between half and full strength.
        tone.gain.setTargetAtTime(db(level) * 0.75, c.currentTime, 4)
        const wander = () => {
          if (this.ctx !== c) return
          tone.gain.setTargetAtTime(db(level) * (0.5 + Math.random() * 0.5), c.currentTime, 4)
          setTimeout(wander, (12 + Math.random() * 12) * 1000)
        }
        setTimeout(wander, 12000)
      }
      return g
    }
    this.buses = { day: bus(DAY), night: bus(NIGHT) }
    void this.loadBeds()
  }

  /** Blend day and night with the light, gently. */
  private follow() {
    if (!this.playing || !this.ctx || !this.buses) return
    const c = this.ctx, n = Math.min(1, Math.max(0, this.night()))
    const synth = (name: string) => db(LAYERS[name]?.synth ?? 0)
    this.buses.day.gain.setTargetAtTime(Math.cos(n * Math.PI / 2) * synth(this.names.day), c.currentTime, 6)
    this.buses.night.gain.setTargetAtTime(Math.sin(n * Math.PI / 2) * synth(this.names.night), c.currentTime, 6)
    for (const [beds, k] of [[this.beds.day, Math.cos(n * Math.PI / 2)], [this.beds.night, Math.sin(n * Math.PI / 2)]] as const)
      for (const bed of beds) bed.gain.gain.setTargetAtTime(bed.level * k, c.currentTime, 6)
    this.timers.push(setTimeout(() => this.follow(), 5000))
  }

  /** Bowls about every half minute; once in a while one of the world's short recordings for the hour. */
  private schedule() {
    const next = () => {
      if (!this.playing) return
      const m = this.mood()
      this.bowl(pick(m.bowls), m.bowl, m.swell)
      this.timers.push(setTimeout(next, (m.every[0] + Math.random() * (m.every[1] - m.every[0])) * 1000))
    }
    this.timers.push(setTimeout(next, 6000))
    const nature = () => {
      if (!this.playing) return
      const these = LAYERS[this.night() > 0.5 ? this.names.night : this.names.day]?.events ?? []
      if (these.length) { const e = pick(these); this.clip(e.url, e.level, e.highpass, e.lowpass, e.fade) }
      this.timers.push(setTimeout(nature, (80 + Math.random() * 20) * 1000))
    }
    this.timers.push(setTimeout(nature, 40000 + Math.random() * 20000))
    this.timers.push(setTimeout(() => this.chimeLoop(), between(Math.random, 12, 24) * 1000))
  }

  /** A gust now and then, only in a world with a wind chime and only by day; it rides the day bus and so fades with the light. */
  private chimeLoop() {
    if (!this.playing) return
    const c = LAYERS[this.names.day]?.chimes
    if (c && this.night() <= 0.5) for (const note of gust(Math.random, c)) this.chime(note, c[note.bar])
    const every = (c ?? CHIMES).every
    this.timers.push(setTimeout(() => this.chimeLoop(), between(Math.random, every[0], every[1]) * 1000))
  }

  /** One bar of the chime: its partials swell in over the attack and ring out with their T60, through its own lowpass. */
  private chime(note: Chime, bar: Bar) {
    const c = this.ctx
    if (!c || !this.buses || !this.playing) return
    const at = c.currentTime + 0.05 + note.at
    const lp = c.createBiquadFilter()
    lp.type = "lowpass"
    lp.frequency.value = bar.lowpass
    lp.Q.value = 0
    const pan = c.createStereoPanner()
    pan.pan.value = note.pan
    lp.connect(pan).connect(this.buses.day)
    const pair = bar.detune > 0
    for (const [ratio, strength, t60] of bar.partials) {
      const g = c.createGain()
      g.gain.value = 0
      // A pair sums to twice one oscillator, as in bowl().
      g.gain.setValueCurveAtTime(chimeCurve(db(note.db) * strength * (pair ? 0.5 : 1)), at, bar.attack)
      g.gain.setTargetAtTime(0, at + bar.attack, t60 / 6.9)
      g.connect(lp)
      for (const side of pair ? [-1, 1] : [0]) {
        const o = c.createOscillator()
        o.frequency.value = note.pitch * ratio * (1 + side * bar.detune * ratio)
        o.connect(g)
        o.start(at)
        o.stop(at + bar.attack + t60 * 1.6)
      }
    }
  }

  /** A singing bowl that swells in over an S-curve and dies away slowly; never struck. */
  private bowl(f: number, level: number, swell: number, delay = 0, life = 24) {
    const c = this.ctx, out = this.buses && (this.night() > 0.5 ? this.buses.night : this.buses.day)
    if (!c || !out || !this.playing) return
    const t = c.currentTime + 0.05 + delay
    const rise = new Float32Array(32).map((_, i) => { const x = i / 31; return x * x * (3 - 2 * x) })
    const pan = c.createStereoPanner()
    pan.pan.value = Math.random() * 0.6 - 0.3
    pan.connect(out)
    for (const [ratio, strength, length] of PARTIALS) {
      for (const detune of [-1, 1]) {
        const o = c.createOscillator(), g = c.createGain()
        o.frequency.value = f * ratio * (1 + detune * 0.0012 * ratio)
        const peak = db(level) * strength * 0.5
        g.gain.value = 0
        g.gain.setValueCurveAtTime(rise.map((v) => v * peak), t, swell)
        g.gain.setTargetAtTime(0, t + swell, (life * length) / 5)
        o.connect(g).connect(pan)
        o.start(t)
        o.stop(t + swell + life * length + 1)
      }
    }
  }

  private async load(name: string, url: string) {
    try {
      const data = await (await fetch(url)).arrayBuffer()
      this.clips[name] = await this.ctx!.decodeAudioData(data)
    } catch {
      this.clips[name] = null // no recording bundled: the bowls carry on alone
    }
  }

  /** A world brings its own nature; the old beds fade out while the new ones fade in. */
  setWorld(names: { day: string; night: string }) {
    if (names.day === this.names.day && names.night === this.names.night) return
    this.names = { ...names }
    if (this.ctx) void this.loadBeds()
  }

  /** The beds of nature: one even loop each for day and night, far beneath the bowls, faded in over 12 s. */
  private async loadBeds() {
    const c = this.ctx
    if (!c || !this.outNature) return
    for (const old of [...this.beds.day, ...this.beds.night]) {
      old.gain.gain.cancelScheduledValues(c.currentTime)
      old.gain.gain.setTargetAtTime(0, c.currentTime, 1.5)
      old.source.stop(c.currentTime + 8)
      old.alive = false
    }
    this.beds = { day: [], night: [] }
    const names = this.names
    for (const when of ["day", "night"] as const) {
      const layer = LAYERS[names[when]]
      for (const e of layer?.events ?? []) if (!(e.url in this.clips)) void this.load(e.url, e.url)
      for (const spec of layer?.beds ?? []) {
        if (!(spec.url in this.clips)) await this.load(spec.url, spec.url)
        const b = this.clips[spec.url]
        if (!b || this.names !== names) continue
        const s = c.createBufferSource(), hp = c.createBiquadFilter(), lp = c.createBiquadFilter(), g = c.createGain()
        s.buffer = b
        s.loop = true
        hp.type = "highpass"
        hp.frequency.value = spec.highpass
        lp.type = "lowpass"
        lp.frequency.value = spec.lowpass
        g.gain.value = 0
        const swell = c.createGain()
        s.connect(hp).connect(lp).connect(swell).connect(g).connect(this.outNature)
        s.start(0, (spec.start ?? 0) % b.duration)
        // The recipe's level is what is heard, after the filters, so it is measured through them.
        const bed = { source: s, gain: g, level: db(spec.level) / (await heard(b, spec.highpass, spec.lowpass)), alive: true }
        this.beds[when].push(bed)
        const n = Math.min(1, Math.max(0, this.night()))
        g.gain.setTargetAtTime(bed.level * (when === "day" ? Math.cos(n * Math.PI / 2) : Math.sin(n * Math.PI / 2)), c.currentTime, 2)
        if (spec.waves) this.waves(bed, swell, lp, spec.lowpass, spec.waves)
      }
    }
  }

  /** One wave after another while the bed lives: a soft S-curve up, a longer fall, a little foam on top. */
  private waves(bed: Bed, swell: GainNode, lp: BiquadFilterNode, lowpass: number, w: Waves) {
    const c = this.ctx
    if (!c) return
    // The mean of a wave is below its crest; lift the whole bed so the recipe's level still holds on average.
    const span = w.rise + w.fall, period = Math.max(span + 0.3, (w.every[0] + w.every[1]) / 2)
    const mean = (span * (w.low + 0.875) / 2 + (period - span) * w.low) / period
    const s = (x: number) => x * x * (3 - 2 * x)
    swell.gain.value = w.low / mean
    const next = () => {
      if (!bed.alive || this.ctx !== c) return
      const t = c.currentTime + 0.05, crest = 0.75 + Math.random() * 0.25
      const up = new Float32Array(24).map((_, i) => (w.low + (crest - w.low) * s(i / 23)) / mean)
      const down = new Float32Array(32).map((_, i) => (crest - (crest - w.low) * s(i / 31)) / mean)
      swell.gain.setValueCurveAtTime(up, t, w.rise)
      swell.gain.setValueCurveAtTime(down, t + w.rise + 0.01, w.fall)
      lp.frequency.setValueCurveAtTime(new Float32Array(24).map((_, i) => lowpass * (1 + (w.foam - 1) * crest * s(i / 23))), t, w.rise)
      lp.frequency.setValueCurveAtTime(new Float32Array(32).map((_, i) => lowpass * (1 + (w.foam - 1) * crest * (1 - s(i / 31)))), t + w.rise + 0.01, w.fall)
      // A wave always finishes before the next begins, so no curve is ever cut off.
      setTimeout(next, Math.max(w.rise + w.fall + 0.3, w.every[0] + Math.random() * (w.every[1] - w.every[0])) * 1000)
    }
    next()
  }

  /** A short recording with soft edges, at a fixed place left or right. */
  private clip(name: string, level: number, highpass: number, lowpass: number, fade: number) {
    const c = this.ctx, b = this.clips[name]
    if (!c || !b || !this.out) return
    const s = c.createBufferSource(), hp = c.createBiquadFilter(), lp = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner()
    s.buffer = b
    hp.type = "highpass"
    hp.frequency.value = highpass
    lp.type = "lowpass"
    lp.frequency.value = lowpass
    p.pan.value = Math.random() < 0.5 ? -0.5 : 0.5
    const t = c.currentTime + 0.05, peak = db(level) / rms(b)
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(peak, t + fade)
    g.gain.setValueAtTime(peak, t + b.duration - fade)
    g.gain.linearRampToValueAtTime(0, t + b.duration)
    s.connect(hp).connect(lp).connect(g).connect(p).connect(this.outNature!)
    s.start(t)
  }
}

/**
 * The impulse response of open air: a few faint early reflections, then a diffuse tail that dies away over
 * `seconds` and loses its highs as it goes. Each ear gets its own noise, so the space is wide.
 */
function openAir(c: BaseAudioContext, seconds: number): AudioBuffer {
  const rate = c.sampleRate, n = Math.floor(rate * seconds)
  const b = c.createBuffer(2, n, rate)
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch)
    let seed = 1234 + ch * 777
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1
    let low = 0
    for (let i = 0; i < n; i++) {
      const t = i / rate
      const tail = Math.exp(-6.9 * t / seconds) * Math.min(1, t / 0.04) // -60 dB at the end, a soft onset
      const k = 0.5 * Math.exp(-t * 2.2) + 0.04 // ever darker: a one-pole lowpass that closes with time
      low += (rnd() - low) * k
      d[i] = low * tail
    }
    for (const [at, g] of [[0.023, 0.5], [0.041, 0.32], [0.067, 0.22], [0.093, 0.14]] as const) d[Math.floor((at + ch * 0.004) * rate)] += g * (ch ? 0.8 : 1)
  }
  return b
}

/** The loudness of a recording as it comes out of a high- and a lowpass, from its first 40 s. */
async function heard(b: AudioBuffer, highpass: number, lowpass: number): Promise<number> {
  const length = Math.min(b.length, b.sampleRate * 40)
  const off = new OfflineAudioContext(b.numberOfChannels, length, b.sampleRate)
  const s = off.createBufferSource(), hp = off.createBiquadFilter(), lp = off.createBiquadFilter()
  s.buffer = b
  hp.type = "highpass"
  hp.frequency.value = highpass
  lp.type = "lowpass"
  lp.frequency.value = lowpass
  s.connect(hp).connect(lp).connect(off.destination)
  s.start()
  return rms(await off.startRendering())
}

function rms(b: AudioBuffer): number {
  let sum = 0, n = 0
  for (let ch = 0; ch < b.numberOfChannels; ch++) {
    const d = b.getChannelData(ch)
    for (let i = 0; i < d.length; i += 4) (sum += d[i] * d[i]), n++
  }
  return Math.max(1e-5, Math.sqrt(sum / Math.max(1, n)))
}
