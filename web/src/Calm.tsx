// The last net: if drawing the page fails, a quiet page says so instead of a blank window.
// The data is untouched by such a failure; reloading usually brings the garden back.
import { Component, type ErrorInfo, type ReactNode } from "react"
import { t } from "./i18n.ts"

export class Calm extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error(error, info.componentStack)
  }

  render() {
    if (!this.state.failed) return this.props.children
    const w = t()
    return (
      <main className="grove" data-ink="light">
        <section className="words" role="alert">
          <h1>{w.crashed[0]}</h1>
          <p className="soft">{w.crashed[1]}</p>
          <div className="do" style={{ marginTop: "1em" }}><button type="button" className="main" onClick={() => location.reload()}>{w.reload}</button></div>
        </section>
      </main>
    )
  }
}
