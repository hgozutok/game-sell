'use client'

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import {
  applyThemeToDocument,
  DEFAULT_THEME,
  THEME_MODE_COOKIE,
  type ResolvedThemeMode,
  type ThemeSettings,
} from '@/lib/theme'

interface ThemeContextValue {
  resolvedMode: ResolvedThemeMode
  toggleMode: () => void
  setModeOverride: (mode: ResolvedThemeMode | null) => void
}

const ThemeContext = createContext<ThemeContextValue>({
  resolvedMode: 'dark',
  toggleMode: () => {},
  setModeOverride: () => {},
})

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365

function readSavedUserMode(): ResolvedThemeMode | null {
  if (typeof window === 'undefined') return null
  try {
    const ls = window.localStorage.getItem(THEME_MODE_COOKIE)
    if (ls === 'light' || ls === 'dark') return ls
  } catch {
    // localStorage erisilemezse cookie'ye bak
  }
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${THEME_MODE_COOKIE}=(light|dark)`))
  return match ? (match[1] as ResolvedThemeMode) : null
}

function persistUserMode(mode: ResolvedThemeMode | null) {
  if (typeof document === 'undefined') return
  if (mode) {
    document.cookie = `${THEME_MODE_COOKIE}=${mode}; path=/; max-age=${ONE_YEAR_SECONDS}; samesite=lax`
    try {
      window.localStorage.setItem(THEME_MODE_COOKIE, mode)
    } catch {
      /* yoksay */
    }
  } else {
    document.cookie = `${THEME_MODE_COOKIE}=; path=/; max-age=0; samesite=lax`
    try {
      window.localStorage.removeItem(THEME_MODE_COOKIE)
    } catch {
      /* yoksay */
    }
  }
}

export function ThemeProvider({
  initialTheme = DEFAULT_THEME,
  initialUserMode = null,
  children,
}: {
  initialTheme?: ThemeSettings
  initialUserMode?: ResolvedThemeMode | null
  children: ReactNode
}) {
  const [userOverride, setUserOverride] = useState<ResolvedThemeMode | null>(initialUserMode)
  const [resolvedMode, setResolvedMode] = useState<ResolvedThemeMode>(() =>
    initialUserMode || (initialTheme.mode === 'light' ? 'light' : 'dark')
  )

  useEffect(() => {
    const saved = readSavedUserMode()
    const effectiveOverride = saved ?? initialUserMode
    if (effectiveOverride !== userOverride) {
      setUserOverride(effectiveOverride)
    }
    const mode = applyThemeToDocument(initialTheme, undefined, effectiveOverride)
    setResolvedMode(mode)

    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(prefers-color-scheme: light)')
    const onChange = (e: MediaQueryListEvent) => {
      const currentSaved = readSavedUserMode()
      const nextMode = applyThemeToDocument(initialTheme, e.matches, currentSaved)
      setResolvedMode(nextMode)
    }
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTheme])

  const setModeOverride = useCallback(
    (mode: ResolvedThemeMode | null) => {
      setUserOverride(mode)
      persistUserMode(mode)
      const next = applyThemeToDocument(initialTheme, undefined, mode)
      setResolvedMode(next)
    },
    [initialTheme]
  )

  const toggleMode = useCallback(() => {
    const next: ResolvedThemeMode = resolvedMode === 'dark' ? 'light' : 'dark'
    setModeOverride(next)
  }, [resolvedMode, setModeOverride])

  return (
    <ThemeContext.Provider value={{ resolvedMode, toggleMode, setModeOverride }}>
      {children}
    </ThemeContext.Provider>
  )
}

export function useThemeMode() {
  return useContext(ThemeContext)
}
