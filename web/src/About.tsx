// "About Zentaker": who made it, and everything in it that others made, with the notices
// their licences ask to travel with the app. The licence texts stay in their original wording (English);
// only what surrounds them speaks the chosen language. On iPhone and iPad this is the only place they can be read.
import notices from "../../THIRD_PARTY_NOTICES.txt?raw"
import grove from "../../THIRD_PARTY_LICENSE_MF_Consulting.txt?raw"
import kaku from "../../THIRD_PARTY_LICENSE_Zen_Kaku_Gothic_New_OFL.txt?raw"
import shippori from "../../THIRD_PARTY_LICENSE_Shippori_Mincho_OFL.txt?raw"
import sounds from "../../THIRD_PARTY_SOUNDS.txt?raw"
import { useState } from "react"
import { lang, t, type Lang } from "./i18n.ts"
import { Panel } from "./Panel.tsx"
import "./about.css"

/** With whom it was built, in the third line (a word play: "(Kl)aus", KI with a small l, and the name Klaus). Change it here only, and in mac/Info.plist and mac/lproj. */
const WITH = "(Kl)aus"

// The maker's own lines: his part, the inspiration, and with whom it was built. Grove is credited in the list below. The same words stand in mac/Info.plist and mac/lproj (About panel).

type Role = "scene" | "three" | "react" | "vite" | "sharpen" | "random" | "noise" | "fonts" | "sounds"
type Text = {
  heading: string
  /** The button that turns the window to the parts by others and their licences, and the way back. */
  thanks: string
  back: string
  version: string
  /** Who made it: concept and design, and with whom it was built. */
  made: [string, string, string]
  intro: string
  role: Record<Role, string>
  full: string
}

const TEXT: Record<Lang, Text> = {
  de: {
    heading: "Über Zentaker",
    thanks: "Danksagungen und Lizenzen",
    back: "Zurück",
    version: "Version",
    made: ["Ausgearbeitet von Julian Jankowski", "Inspiriert von Matthias Frank", `Entwickelt mit viel ❤️ und ${WITH}`],
    intro: "Zentaker enthält Bestandteile anderer Urheber. Ihre Lizenzen erlauben die Weitergabe und verlangen, dass die folgenden Hinweise beiliegen. Die Lizenztexte stehen im englischen Original.",
    role: { scene: "Idee des Wegs der Tage und Teile des Programmcodes (Szene, Baumwachstum, Licht, Aufgaben- und Timerlogik)", three: "3D-Darstellung", react: "Oberfläche", vite: "Hilfsskript im Bau", sharpen: "Nachschärfen beim Hochrechnen", random: "Zufallszahlen", noise: "Rauschen in der Szene", fonts: "Schriften", sounds: "Klänge" },
    full: "Lizenztexte",
  },
  en: {
    heading: "About Zentaker",
    thanks: "Acknowledgements and licences",
    back: "Back",
    version: "Version",
    made: ["Crafted by Julian Jankowski", "Inspired by Matthias Frank", `Made with lots of ❤️ and ${WITH}`],
    intro: "Zentaker contains parts made by others. Their licences allow it to be shared and ask that the following notices come with it. The licence texts are given in their original English.",
    role: { scene: "Idea of the path of days and parts of the program code (scene, tree growth, light, task and timer logic)", three: "3D rendering", react: "Interface", vite: "Helper script in the build", sharpen: "Sharpening when upscaling", random: "Random numbers", noise: "Noise in the scene", fonts: "Typefaces", sounds: "Sounds" },
    full: "Licence texts",
  },
  fr: {
    heading: "À propos de Zentaker",
    thanks: "Remerciements et licences",
    back: "Retour",
    version: "Version",
    made: ["Réalisé par Julian Jankowski", "Inspiré par Matthias Frank", `Développé avec beaucoup de ❤️ et ${WITH}`],
    intro: "Zentaker contient des éléments créés par d’autres. Leurs licences en permettent la diffusion et demandent que les mentions suivantes l’accompagnent. Les textes des licences figurent dans leur version originale anglaise.",
    role: { scene: "Idée du chemin des jours et parties du code (scène, croissance des arbres, lumière, logique des tâches et du minuteur)", three: "Rendu 3D", react: "Interface", vite: "Script d’aide dans la compilation", sharpen: "Netteté lors de l’agrandissement", random: "Nombres aléatoires", noise: "Bruit dans la scène", fonts: "Polices", sounds: "Sons" },
    full: "Textes des licences",
  },
  es: {
    heading: "Acerca de Zentaker",
    thanks: "Agradecimientos y licencias",
    back: "Atrás",
    version: "Versión",
    made: ["Elaborado por Julian Jankowski", "Inspirado por Matthias Frank", `Desarrollado con mucho ❤️ y ${WITH}`],
    intro: "Zentaker contiene componentes creados por otros. Sus licencias permiten distribuirlo y piden que lo acompañen los siguientes avisos. Los textos de las licencias están en su inglés original.",
    role: { scene: "Idea del camino de los días y partes del código (escena, crecimiento de los árboles, luz, lógica de tareas y temporizador)", three: "Representación 3D", react: "Interfaz", vite: "Script auxiliar de la compilación", sharpen: "Nitidez al ampliar", random: "Números aleatorios", noise: "Ruido en la escena", fonts: "Tipografías", sounds: "Sonidos" },
    full: "Textos de las licencias",
  },
  it: {
    heading: "Informazioni su Zentaker",
    thanks: "Ringraziamenti e licenze",
    back: "Indietro",
    version: "Versione",
    made: ["Realizzato da Julian Jankowski", "Ispirato da Matthias Frank", `Sviluppato con tanto ❤️ e ${WITH}`],
    intro: "Zentaker contiene parti create da altri. Le loro licenze ne consentono la distribuzione e chiedono che le note seguenti lo accompagnino. I testi delle licenze sono nell’originale inglese.",
    role: { scene: "Idea del sentiero dei giorni e parti del codice (scena, crescita degli alberi, luce, logica di attività e timer)", three: "Grafica 3D", react: "Interfaccia", vite: "Script di supporto nella build", sharpen: "Nitidezza durante l’ingrandimento", random: "Numeri casuali", noise: "Rumore nella scena", fonts: "Caratteri", sounds: "Suoni" },
    full: "Testi delle licenze",
  },
  ja: {
    heading: "Zentaker について",
    thanks: "謝辞とライセンス",
    back: "戻る",
    version: "バージョン",
    made: ["制作：Julian Jankowski", "着想：Matthias Frank", `たくさんの ❤️ と ${WITH} で開発`],
    intro: "Zentaker には他の作者によるコンポーネントが含まれています。それらのライセンスは再配布を認めており、以下の表示を同梱することを求めています。ライセンス本文は英語の原文のまま掲載しています。",
    role: { scene: "「日々の道」のアイデアとプログラムコードの一部（シーン、木の成長、光、タスクとタイマーの処理）", three: "3D 描画", react: "インターフェース", vite: "ビルドの補助スクリプト", sharpen: "拡大時のシャープ化", random: "乱数", noise: "シーンのノイズ", fonts: "書体", sounds: "サウンド" },
    full: "ライセンス本文",
  },
}

/** Everything in the app that someone else made: name and maker, what it does here, its licence. */
const PARTS: { name: string; by: string; role: Role; licence: string }[] = [
  { name: "Grove", by: "MF Consulting", role: "scene", licence: "MIT" },
  { name: "three.js", by: "three.js authors", role: "three", licence: "MIT" },
  { name: "React, React DOM, scheduler", by: "Meta Platforms, Inc. and affiliates", role: "react", licence: "MIT" },
  { name: "Vite", by: "VoidZero Inc. and Vite contributors", role: "vite", licence: "MIT" },
  { name: "FidelityFX Super Resolution 1 (RCAS)", by: "Advanced Micro Devices, Inc.", role: "sharpen", licence: "MIT" },
  { name: "lowbias32", by: "Chris Wellons", role: "noise", licence: "Unlicense" },
  { name: "Mulberry32", by: "Tommy Ettinger", role: "random", licence: "CC0 1.0 (public domain)" },
  { name: "Zen Kaku Gothic New, Shippori Mincho", by: "The Zen Project Authors, The Shippori Mincho Project Authors", role: "fonts", licence: "SIL OFL 1.1" },
  { name: "Freesound", by: "Nox_Sound, richwise, Defelozedd94, dwightsabeast, kvgarlic, i_luv_soundz, bdgdoherty", role: "sounds", licence: "CC0 1.0" },
]

/** The texts exactly as they ship in the app bundle. */
const FILES: [string, string][] = [
  ["Grove (MF Consulting), MIT", grove],
  ["three.js, React, scheduler, Vite, AMD FSR 1", notices],
  ["Zen Kaku Gothic New, SIL OFL 1.1", kaku],
  ["Shippori Mincho, SIL OFL 1.1", shippori],
  ["Freesound, CC0 1.0", sounds],
]

/**
 * Licence files are wrapped at about 80 characters; on the narrow sheet that leaves ragged lines. Lines inside a paragraph
 * are joined, so the words flow; separators, list items and blank lines stay where they are. The wording is untouched.
 */
const flow = (text: string) =>
  text.trim().split("\n").reduce((out, line, i, all) => {
    const prev = all[i - 1] ?? ""
    const keep = !prev.trim() || !line.trim() || /^[-=*]{3,}/.test(prev) || /^[-=*]{3,}/.test(line) || /^\s*[-*•]\s/.test(line) || /^\s*\d+\)/.test(line)
    return i === 0 ? line : out + (keep ? "\n" : " ") + line.trim()
  }, "")

/** The version as the app bundle gives it; the Mac side hands it over at start. */
const version = () => (window as unknown as { __zenVersion?: string }).__zenVersion

/**
 * "About Zentaker" as its own small window, as every Mac app has one: icon, name, version and who made it.
 * "Acknowledgements and licences" turns the same window to everything others made, with the licence texts.
 */
export function AboutPanel({ onClose }: { onClose: () => void }) {
  const w = TEXT[lang()]
  const [thanks, setThanks] = useState(false)
  const [back, setBack] = useState(false)
  const v = version()
  return (
    <Panel label={thanks ? w.thanks : w.heading} onClose={onClose} wide={thanks}>
      {thanks ? (
        <div className="about thanks" lang={lang()}>
          <h3>{w.thanks}</h3>
          <div className="scroll" tabIndex={0} role="region" aria-label={w.thanks} data-first>
            <p className="intro">{w.intro}</p>
            <ul className="parts">
              {PARTS.map((p) => (
                <li key={p.name}>
                  <span>{p.name}</span>
                  <small>{w.role[p.role]} · {p.by} · {p.licence}</small>
                </li>
              ))}
            </ul>
            <h4>{w.full}</h4>
            {FILES.map(([title, text]) => (
              <details key={title}>
                <summary>{title}</summary>
                <pre lang="en" tabIndex={0} role="region" aria-label={title}>{flow(text)}</pre>
              </details>
            ))}
          </div>
          <div className="panel-do between">
            <button type="button" className="second" onClick={() => { setBack(true); setThanks(false) }}>{w.back}</button>
            <button type="button" className="main" onClick={onClose}>{t().close}</button>
          </div>
        </div>
      ) : (
        <div className="about front" lang={lang()}>
          <img className="app-icon" src="app-icon.png" alt="" width={84} height={84} />
          <h3>Zentaker</h3>
          {v && <p className="version">{w.version} {v}</p>}
          <p className="maker">{w.made[0].replace("Julian Jankowski", "Julian\u00a0Jankowski")}</p>
          <p className="with">{w.made[1]}</p>
          <p className="with">{w.made[2]}</p>
          <div className="panel-do">
            <button type="button" className="second" data-first={back || undefined} onClick={() => setThanks(true)}>{w.thanks}</button>
            <button type="button" className="main" data-first={!back || undefined} onClick={onClose}>{t().close}</button>
          </div>
        </div>
      )}
    </Panel>
  )
}
