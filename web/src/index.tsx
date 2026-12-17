import { createRoot } from "react-dom/client"
import { App } from "./App.tsx"
import { Calm } from "./Calm.tsx"
import { boot } from "./data.ts"
import "./index.css"

boot()
createRoot(document.getElementById("root")!).render(<Calm><App /></Calm>)
