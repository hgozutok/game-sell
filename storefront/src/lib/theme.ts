export type ThemeMode = 'auto' | 'dark' | 'light'
export type ResolvedThemeMode = 'dark' | 'light'

export const THEME_MODE_COOKIE = 'HUPI_THEME_MODE'

export interface ThemePalette {
  primaryColor: string
  secondaryColor: string
  bgColor: string
  surfaceColor: string
  cardColor: string
  headerBgColor: string
  textColor: string
}

export interface ThemeSettings extends ThemePalette {
  preset: string
  mode: ThemeMode
}

export interface ThemePreset {
  id: string
  name: string
  description: string
  dark: ThemePalette
  light: ThemePalette
}

export const DARK_SURFACE_DEFAULTS = {
  bgColor: '#0a0b0d',
  surfaceColor: '#15171c',
  cardColor: '#1a1d24',
  headerBgColor: '#15171c',
  textColor: '#f3f4f6',
}

export const LIGHT_SURFACE_DEFAULTS = {
  bgColor: '#f8fafc',
  surfaceColor: '#ffffff',
  cardColor: '#f1f5f9',
  headerBgColor: '#ffffff',
  textColor: '#0f172a',
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'gaming-dark',
    name: 'Gaming Turuncu',
    description: 'Varsayılan turuncu vurgulu koyu ve açık tema',
    dark: {
      primaryColor: '#ff6b35',
      secondaryColor: '#f7931e',
      ...DARK_SURFACE_DEFAULTS,
    },
    light: {
      primaryColor: '#ea580c',
      secondaryColor: '#f97316',
      bgColor: '#fffaf5',
      surfaceColor: '#ffffff',
      cardColor: '#fff1e6',
      headerBgColor: '#ffffff',
      textColor: '#1c1917',
    },
  },
  {
    id: 'midnight-blue',
    name: 'Gece Mavisi',
    description: 'Lacivert / buz mavisi zemin ve elektrik mavisi vurgular',
    dark: {
      primaryColor: '#3b82f6',
      secondaryColor: '#06b6d4',
      bgColor: '#070b14',
      surfaceColor: '#0f172a',
      cardColor: '#1e293b',
      headerBgColor: '#0f172a',
      textColor: '#f8fafc',
    },
    light: {
      primaryColor: '#2563eb',
      secondaryColor: '#0891b2',
      bgColor: '#f0f7ff',
      surfaceColor: '#ffffff',
      cardColor: '#e0f2fe',
      headerBgColor: '#ffffff',
      textColor: '#0c1e3a',
    },
  },
  {
    id: 'emerald-cyber',
    name: 'Siber Zümrüt',
    description: 'Zümrüt yeşili vurgularla koyu ve ferah açık tema',
    dark: {
      primaryColor: '#10b981',
      secondaryColor: '#34d399',
      bgColor: '#07110e',
      surfaceColor: '#0d1b16',
      cardColor: '#142620',
      headerBgColor: '#0d1b16',
      textColor: '#ecfdf5',
    },
    light: {
      primaryColor: '#059669',
      secondaryColor: '#10b981',
      bgColor: '#f0fdf4',
      surfaceColor: '#ffffff',
      cardColor: '#dcfce7',
      headerBgColor: '#ffffff',
      textColor: '#064e3b',
    },
  },
  {
    id: 'forest-neon',
    name: 'Orman & Neon Yeşil',
    description: 'Orman yeşili zemin ve canlı lime vurgular',
    dark: {
      primaryColor: '#22c55e',
      secondaryColor: '#84cc16',
      bgColor: '#06100a',
      surfaceColor: '#0c1d13',
      cardColor: '#132a1c',
      headerBgColor: '#0c1d13',
      textColor: '#f0fdf4',
    },
    light: {
      primaryColor: '#16a34a',
      secondaryColor: '#65a30d',
      bgColor: '#f4fce3',
      surfaceColor: '#ffffff',
      cardColor: '#e9fac8',
      headerBgColor: '#ffffff',
      textColor: '#14532d',
    },
  },
  {
    id: 'olive-tactical',
    name: 'Taktik Yeşil',
    description: 'Askeri/FPS temalı zeytin yeşili tonları',
    dark: {
      primaryColor: '#65a30d',
      secondaryColor: '#a3e635',
      bgColor: '#0b0e0a',
      surfaceColor: '#141912',
      cardColor: '#1c2319',
      headerBgColor: '#141912',
      textColor: '#f7fee7',
    },
    light: {
      primaryColor: '#4d7c0f',
      secondaryColor: '#65a30d',
      bgColor: '#f7fee7',
      surfaceColor: '#ffffff',
      cardColor: '#ecfccb',
      headerBgColor: '#ffffff',
      textColor: '#1a2e05',
    },
  },
  {
    id: 'royal-purple',
    name: 'Kraliyet Moru',
    description: 'Mor ve pembe geçişli koyu ve lavanta açık tema',
    dark: {
      primaryColor: '#8b5cf6',
      secondaryColor: '#ec4899',
      bgColor: '#0b0714',
      surfaceColor: '#150f24',
      cardColor: '#1f1733',
      headerBgColor: '#150f24',
      textColor: '#f5f3ff',
    },
    light: {
      primaryColor: '#7c3aed',
      secondaryColor: '#db2777',
      bgColor: '#faf5ff',
      surfaceColor: '#ffffff',
      cardColor: '#f3e8ff',
      headerBgColor: '#ffffff',
      textColor: '#2e1065',
    },
  },
]

export const DEFAULT_THEME: ThemeSettings = {
  preset: 'gaming-dark',
  mode: 'auto',
  ...THEME_PRESETS[0].dark,
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/

export function normalizeHexColor(value: unknown, fallback: string): string {
  const s = String(value || '').trim()
  return HEX_COLOR_RE.test(s) ? s.toLowerCase() : fallback
}

export function normalizeTheme(raw: any): ThemeSettings {
  const mode: ThemeMode =
    raw?.mode === 'light' ? 'light' : raw?.mode === 'dark' ? 'dark' : 'auto'
  // Eski light-only preset isimlerini yeni cift modlu presetlere esle
  let preset = typeof raw?.preset === 'string' && raw.preset.trim() ? raw.preset.trim() : DEFAULT_THEME.preset
  if (preset === 'clean-light') preset = 'gaming-dark'
  if (preset === 'mint-light') preset = 'emerald-cyber'

  return {
    preset,
    mode,
    primaryColor: normalizeHexColor(raw?.primaryColor, DEFAULT_THEME.primaryColor),
    secondaryColor: normalizeHexColor(raw?.secondaryColor, DEFAULT_THEME.secondaryColor),
    bgColor: normalizeHexColor(raw?.bgColor, DEFAULT_THEME.bgColor),
    surfaceColor: normalizeHexColor(raw?.surfaceColor, DEFAULT_THEME.surfaceColor),
    cardColor: normalizeHexColor(raw?.cardColor, DEFAULT_THEME.cardColor),
    headerBgColor: normalizeHexColor(
      raw?.headerBgColor,
      normalizeHexColor(raw?.surfaceColor, DEFAULT_THEME.headerBgColor)
    ),
    textColor: normalizeHexColor(raw?.textColor, mode === 'light' ? '#0f172a' : DEFAULT_THEME.textColor),
  }
}

export function findThemePreset(presetId: string): ThemePreset | undefined {
  return THEME_PRESETS.find((p) => p.id === presetId)
}

function isLightHex(hex: string): boolean {
  const clean = hex.replace('#', '')
  if (clean.length !== 6) return false
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  return luminance > 0.55
}

/**
 * Admin panelden gelen tema/renk ayarini ve kullanicinin koyu/acik tercihini
 * birlestirerek her tema paketi icin uygun koyu veya acik paleti cozer.
 */
export function resolveEffectiveTheme(
  adminTheme: ThemeSettings,
  systemPrefersLight: boolean,
  userModeOverride?: ResolvedThemeMode | null
): ThemeSettings & { resolvedMode: ResolvedThemeMode } {
  const resolvedMode: ResolvedThemeMode =
    userModeOverride === 'light' || userModeOverride === 'dark'
      ? userModeOverride
      : adminTheme.mode === 'light'
        ? 'light'
        : adminTheme.mode === 'dark'
          ? 'dark'
          : systemPrefersLight
            ? 'light'
            : 'dark'

  const preset = findThemePreset(adminTheme.preset)
  if (preset) {
    const palette = resolvedMode === 'light' ? preset.light : preset.dark
    return {
      ...adminTheme,
      ...palette,
      resolvedMode,
    }
  }

  // Ozel (custom) tema seciliyse: adminin primary/secondary renklerini koru,
  // arka plan/yuzey renklerini secilen moda gore uyarla.
  const bgIsLight = isLightHex(adminTheme.bgColor)
  if (resolvedMode === 'light' && !bgIsLight) {
    return {
      ...adminTheme,
      ...LIGHT_SURFACE_DEFAULTS,
      resolvedMode,
    }
  }
  if (resolvedMode === 'dark' && bgIsLight) {
    return {
      ...adminTheme,
      ...DARK_SURFACE_DEFAULTS,
      resolvedMode,
    }
  }

  return {
    ...adminTheme,
    resolvedMode,
  }
}

export function themeToCssVars(
  theme: ThemeSettings,
  systemPrefersLight = false,
  userModeOverride?: ResolvedThemeMode | null
): Record<string, string> {
  const effective = resolveEffectiveTheme(theme, systemPrefersLight, userModeOverride)
  const border = effective.resolvedMode === 'light' ? '#e2e8f0' : '#1f2937'
  const muted = effective.resolvedMode === 'light' ? '#475569' : '#9ca3af'
  return {
    '--theme-bg': effective.bgColor,
    '--theme-surface': effective.surfaceColor,
    '--theme-card': effective.cardColor,
    '--theme-header-bg': effective.headerBgColor,
    '--theme-primary': effective.primaryColor,
    '--theme-secondary': effective.secondaryColor,
    '--theme-text': effective.textColor,
    '--theme-muted': muted,
    '--theme-border': border,
  }
}

export function applyThemeToDocument(
  theme: ThemeSettings,
  systemPrefersLight?: boolean,
  userModeOverride?: ResolvedThemeMode | null
): ResolvedThemeMode {
  if (typeof document === 'undefined') return 'dark'
  const prefersLight =
    typeof systemPrefersLight === 'boolean'
      ? systemPrefersLight
      : typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-color-scheme: light)').matches

  const effective = resolveEffectiveTheme(theme, prefersLight, userModeOverride)
  const root = document.documentElement
  root.setAttribute('data-theme-mode', effective.resolvedMode)
  const vars = themeToCssVars(theme, prefersLight, userModeOverride)
  for (const [key, value] of Object.entries(vars)) {
    root.style.setProperty(key, value)
  }
  return effective.resolvedMode
}
