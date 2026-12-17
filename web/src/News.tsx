// "Neuigkeiten": the changelog inside the app, from the same source as the website's changelog page.
// Newest first; dates are written in the chosen language, the texts come in all six.
import log from "./changelog.json"
import { lang, t, type Lang } from "./i18n.ts"
import { Panel } from "./Panel.tsx"
import "./about.css"

type PerLang = Partial<Record<Lang, string>>
type Release = {
  version?: string | null
  title?: PerLang
  /** ISO days: the release, or the end of a span that starts at `from`. */
  date: string
  from?: string
  platform?: string
  items?: Partial<Record<Lang, string[]>>
  text?: PerLang
}

const RELEASES = (log as unknown as { releases: Release[] }).releases

/** A text in the chosen language, or the German one when a language is still missing. */
const pick = <T,>(by: Partial<Record<Lang, T>> | undefined, l: Lang): T | undefined => by?.[l] ?? by?.de

const day = (iso: string) => new Date(`${iso}T12:00:00`)
function when(r: Release, l: Lang): string {
  const f = new Intl.DateTimeFormat(l, { day: "numeric", month: "long", year: "numeric" })
  return r.from ? f.formatRange(day(r.from), day(r.date)) : f.format(day(r.date))
}

export function NewsPanel({ onClose }: { onClose: () => void }) {
  const l = lang()
  const w = t()
  return (
    <Panel label={w.news} onClose={onClose} wide>
      <div className="about thanks news" lang={l}>
        <h3>{w.news}</h3>
        <div className="scroll" tabIndex={0} role="region" aria-label={w.news}>
          {RELEASES.map((r) => {
            const items = pick(r.items, l)
            const text = pick(r.text, l)
            return (
              <section key={r.version ?? r.date}>
                <h4>{r.version ? `${w.version} ${r.version}` : pick(r.title, l)}</h4>
                <p className="news-when"><time dateTime={r.date}>{when(r, l)}</time>{r.platform ? ` · ${r.platform}` : ""}</p>
                {items && <ul>{items.map((x) => <li key={x}>{x}</li>)}</ul>}
                {text && <p>{text}</p>}
              </section>
            )
          })}
        </div>
        <div className="panel-do">
          <button type="button" className="main" data-first onClick={onClose}>{w.close}</button>
        </div>
      </div>
    </Panel>
  )
}
