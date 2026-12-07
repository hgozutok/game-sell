export type ThemeMode = 'dark' | 'light'

export interface ThemeSettings {
  preset: string
  mode: ThemeMode
  primaryColor: string
  secondaryColor: string
  bgColor: string
  surfaceColor: string
  cardColor: string
  headerBgColor: string
  textColor: string
}

export interface ThemePreset {
  id: string
  name: string
  description: string
  theme: ThemeSettings
}

export const DEFAULT_THEME: ThemeSettings = {
  preset: 'gaming-dark',
  mode: 'dark',
  primaryColor: '#ff6b35',
  secondaryColor: '#f7931e',
  bgColor: '#0a0b0d',
  surfaceColor: '#15171c',
  cardColor: '#1a1d24',
  headerBgColor: '#15171c',
  textColor: '#f3f4f6',
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'gaming-dark',
    name: 'Gaming Turuncu',
    description: 'Varsayılan koyu oyun mağazası teması',
    theme: { ...DEFAULT_THEME },
  },
  {
    id: 'midnight-blue',
    name: 'Gece Mavisi',
    description: 'Derin lacivert ve elektrik mavisi vurgular',
    theme: {
      preset: 'midnight-blue',
      mode: 'dark',
      primaryColor: '#3b82f6',
      secondaryColor: '#06b6d4',
      bgColor: '#070b14',
      surfaceColor: '#0f172a',
      cardColor: '#1e293b',
      headerBgColor: '#0f172a',
      textColor: '#f8fafc',
    },
  },
  {
    id: 'emerald-cyber',
    name: 'Siber Zümrüt',
    description: 'Koyu karbon zemin ve neon yeşil vurgular',
    theme: {
      preset: 'emerald-cyber',
      mode: 'dark',
      primaryColor: '#10b981',
      secondaryColor: '#34d399',
      bgColor: '#07110e',
      surfaceColor: '#0d1b16',
      cardColor: '#142620',
      headerBgColor: '#0d1b16',
      textColor: '#ecfdf5',
    },
  },
  {
    id: 'forest-neon',
    name: 'Orman & Neon Yeşil',
    description: 'Derin orman yeşili zemin ve canlı lime vurgular',
    theme: {
      preset: 'forest-neon',
      mode: 'dark',
      primaryColor: '#22c55e',
      secondaryColor: '#84cc16',
      bgColor: '#06100a',
      surfaceColor: '#0c1d13',
      cardColor: '#132a1c',
      headerBgColor: '#0c1d13',
      textColor: '#f0fdf4',
    },
  },
  {
    id: 'olive-tactical',
    name: 'Taktik Yeşil',
    description: 'Askeri/FPS temalı koyu zeytin yeşili tonları',
    theme: {
      preset: 'olive-tactical',
      mode: 'dark',
      primaryColor: '#65a30d',
      secondaryColor: '#a3e635',
      bgColor: '#0b0e0a',
      surfaceColor: '#141912',
      cardColor: '#1c2319',
      headerBgColor: '#141912',
      textColor: '#f7fee7',
    },
  },
  {
    id: 'mint-light',
    name: 'Ferah Nane (Açık)',
    description: 'Açık nane yeşili zeminli aydınlık tema',
    theme: {
      preset: 'mint-light',
      mode: 'light',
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
    id: 'royal-purple',
    name: 'Kraliyet Moru',
    description: 'Mor ve pembe neon geçişli modern tema',
    theme: {
      preset: 'royal-purple',
      mode: 'dark',
      primaryColor: '#8b5cf6',
      secondaryColor: '#ec4899',
      bgColor: '#0b0714',
      surfaceColor: '#150f24',
      cardColor: '#1f1733',
      headerBgColor: '#150f24',
      textColor: '#f5f3ff',
    },
  },
  {
    id: 'clean-light',
    name: 'Aydınlık Tema',
    description: 'Temiz ve ferah açık zeminli mağaza teması',
    theme: {
      preset: 'clean-light',
      mode: 'light',
      primaryColor: '#ff6b35',
      secondaryColor: '#f7931e',
      bgColor: '#f8fafc',
      surfaceColor: '#ffffff',
      cardColor: '#f1f5f9',
      headerBgColor: '#ffffff',
      textColor: '#0f172a',
    },
  },
]

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/

export function normalizeHexColor(value: unknown, fallback: string): string {
  const s = String(value || '').trim()
  return HEX_COLOR_RE.test(s) ? s.toLowerCase() : fallback
}

export function normalizeTheme(raw: any): ThemeSettings {
  const mode: ThemeMode = raw?.mode === 'light' ? 'light' : 'dark'
  return {
    preset: typeof raw?.preset === 'string' && raw.preset.trim() ? raw.preset.trim() : DEFAULT_THEME.preset,
    mode,
    primaryColor: normalizeHexColor(raw?.primaryColor, DEFAULT_THEME.primaryColor),
    secondaryColor: normalizeHexColor(raw?.secondaryColor, DEFAULT_THEME.secondaryColor),
    bgColor: normalizeHexColor(raw?.bgColor, DEFAULT_THEME.bgColor),
    surfaceColor: normalizeHexColor(raw?.surfaceColor, DEFAULT_THEME.surfaceColor),
    cardColor: normalizeHexColor(raw?.cardColor, DEFAULT_THEME.cardColor),
    headerBgColor: normalizeHexColor(raw?.headerBgColor, normalizeHexColor(raw?.surfaceColor, DEFAULT_THEME.headerBgColor)),
    textColor: normalizeHexColor(raw?.textColor, mode === 'light' ? '#0f172a' : DEFAULT_THEME.textColor),
  }
}

export function themeToCssVars(theme: ThemeSettings): Record<string, string> {
  const border = theme.mode === 'light' ? '#e2e8f0' : '#1f2937'
  const muted = theme.mode === 'light' ? '#475569' : '#9ca3af'
  return {
    '--theme-bg': theme.bgColor,
    '--theme-surface': theme.surfaceColor,
    '--theme-card': theme.cardColor,
    '--theme-header-bg': theme.headerBgColor,
    '--theme-primary': theme.primaryColor,
    '--theme-secondary': theme.secondaryColor,
    '--theme-text': theme.textColor,
    '--theme-muted': muted,
    '--theme-border': border,
  }
}

export function applyThemeToDocument(theme: ThemeSettings): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.setAttribute('data-theme-mode', theme.mode)
  const vars = themeToCssVars(theme)
  for (const [key, value] of Object.entries(vars)) {
    root.style.setProperty(key, value)
  }
}
