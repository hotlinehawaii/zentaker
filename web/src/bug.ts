// "Fehler melden": a prepared mail in the mail app, to the Zentaker support address.
// It carries the version, the macOS version and the language, never tasks or other content,
// and nothing is sent until the person presses Send.
import { lang, t } from "./i18n.ts"

export const BUG_ADDRESS = "zentaker@hotlinehawaii.com"

export function bugMailUrl(): string {
  const w = t()
  const g = window as unknown as { __zenVersion?: string; __zenSystem?: string }
  const facts = [`Zentaker ${g.__zenVersion || "?"}`, g.__zenSystem ? `macOS ${g.__zenSystem.replace(/^Version /, "")}` : null, lang()].filter(Boolean).join(" · ")
  const body = `${w.bugMail.body}---\n${facts}\n`
  return `mailto:${BUG_ADDRESS}?subject=${encodeURIComponent(w.bugMail.subject)}&body=${encodeURIComponent(body)}`
}

/** Opens the mail; the Mac side hands mailto links to the mail app. */
export function reportBug() {
  const a = document.createElement("a")
  a.href = bugMailUrl()
  a.click()
}
