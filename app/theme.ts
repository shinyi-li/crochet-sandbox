import { useEffect, useState } from "react"
import { THEME_STORAGE_KEY } from "./themeBoot"

// Day is the sunny sage room; night is the same room with the desk lamp on.
export type Theme = "day" | "night"

// The page colors follow the data-theme attribute on <html> through CSS, so
// this state only feeds what CSS can't reach (the 3D lights, aria labels).
// It starts at "day" on the server and catches up on mount.
export function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>("day")

  useEffect(() => {
    if (document.documentElement.dataset.theme === "night") setTheme("night")
  }, [])

  function toggle() {
    const next: Theme = theme === "day" ? "night" : "day"
    document.documentElement.dataset.theme = next
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next)
    } catch {
      // Private browsing can refuse storage; the switch still works this visit.
    }
    setTheme(next)
  }

  return [theme, toggle]
}
