'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { adminApi } from '@/lib/admin-api'
import {
  applyThemeToDocument,
  DEFAULT_THEME,
  findThemePreset,
  normalizeTheme,
  resolveEffectiveTheme,
  THEME_PRESETS,
  type ThemeMode,
  type ThemeSettings,
} from '@/lib/theme'

const COLOR_FIELDS: Array<{
  key: keyof Pick<
    ThemeSettings,
    | 'primaryColor'
    | 'secondaryColor'
    | 'bgColor'
    | 'surfaceColor'
    | 'headerBgColor'
    | 'cardColor'
    | 'textColor'
  >
  label: string
}> = [
  { key: 'primaryColor', label: 'Ana Renk (Vurgu / Buton)' },
  { key: 'secondaryColor', label: 'İkincil Renk (Gradyan)' },
  { key: 'bgColor', label: 'Sayfa Arka Planı' },
  { key: 'surfaceColor', label: 'Yüzey / Panel Rengi' },
  { key: 'headerBgColor', label: 'Header Arka Planı' },
  { key: 'cardColor', label: 'Kart Arka Planı' },
  { key: 'textColor', label: 'Metin Rengi' },
]

export default function ThemeSettingsCard() {
  const router = useRouter()
  const [theme, setTheme] = useState<ThemeSettings>(DEFAULT_THEME)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const load = async () => {
      try {
        const res = await adminApi.get('/admin/settings', { params: { category: 'theme' } })
        const list: Array<{ key: string; value: any }> = res.data?.settings || []
        const map: Record<string, any> = {}
        list.forEach((item) => {
          map[item.key] = item.value
        })

        setTheme(
          normalizeTheme({
            preset: map['theme.preset'],
            mode: map['theme.mode'],
            primaryColor: map['theme.primaryColor'],
            secondaryColor: map['theme.secondaryColor'],
            bgColor: map['theme.bgColor'],
            surfaceColor: map['theme.surfaceColor'],
            cardColor: map['theme.cardColor'],
            headerBgColor: map['theme.header.bgColor'],
            textColor: map['theme.textColor'],
          })
        )
      } catch {
        // Varsayilan tema kullanilir
      } finally {
        setLoading(false)
      }
    }
    void load()
  }, [])

  const selectPreset = (presetId: string) => {
    const found = findThemePreset(presetId)
    if (!found) return
    setTheme((prev) => {
      const palette = prev.mode === 'light' ? found.light : found.dark
      return {
        preset: found.id,
        mode: prev.mode,
        ...palette,
      }
    })
  }

  const updateColor = (
    key: keyof ThemeSettings,
    value: string
  ) => {
    setTheme((prev) => ({
      ...prev,
      preset: 'custom',
      [key]: value,
    }))
  }

  const handleReset = () => {
    setTheme({ ...DEFAULT_THEME })
  }

  const handleSave = async () => {
    const normalized = normalizeTheme(theme)
    setSaving(true)
    try {
      await adminApi.post('/admin/settings/batch', {
        settings: [
          { key: 'theme.preset', value: normalized.preset, category: 'theme' },
          { key: 'theme.mode', value: normalized.mode, category: 'theme' },
          { key: 'theme.primaryColor', value: normalized.primaryColor, category: 'theme' },
          { key: 'theme.secondaryColor', value: normalized.secondaryColor, category: 'theme' },
          { key: 'theme.bgColor', value: normalized.bgColor, category: 'theme' },
          { key: 'theme.surfaceColor', value: normalized.surfaceColor, category: 'theme' },
          { key: 'theme.cardColor', value: normalized.cardColor, category: 'theme' },
          { key: 'theme.header.bgColor', value: normalized.headerBgColor, category: 'theme' },
          { key: 'theme.textColor', value: normalized.textColor, category: 'theme' },
        ],
      })
      setTheme(normalized)
      applyThemeToDocument(normalized)
      router.refresh()
      toast.success('Tema ve renk ayarları kaydedildi')
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Tema ayarları kaydedilemedi')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="gaming-card p-6">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h2 className="text-xl font-bold text-white">🎨 Tema ve Renk Ayarları</h2>
          <p className="text-sm text-gray-400 mt-1">
            Hazır tema paketlerinden birini seçin veya mağaza renklerini özelleştirin.
          </p>
        </div>
        <button
          type="button"
          onClick={handleReset}
          className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#1a1d24] border border-gray-700 text-gray-300 hover:border-[#ff6b35] transition"
        >
          Varsayılana Sıfırla
        </button>
      </div>

      {loading ? (
        <div className="text-sm text-gray-400 py-4">Tema ayarları yükleniyor...</div>
      ) : (
        <div className="space-y-6">
          {/* Hazır Tema Paketleri */}
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-3">
              Hazır Tema Paketleri
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {THEME_PRESETS.map((preset) => {
                const active = theme.preset === preset.id
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => selectPreset(preset.id)}
                    className={`text-left p-4 rounded-xl border transition ${
                      active
                        ? 'border-[#ff6b35] bg-[#ff6b35]/10'
                        : 'border-gray-700 bg-[#1a1d24] hover:border-gray-500'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-bold text-white text-sm">{preset.name}</span>
                      <div className="flex items-center gap-1">
                        <span
                          title="Koyu Zemin"
                          className="w-4 h-4 rounded-full border border-white/20"
                          style={{ backgroundColor: preset.dark.bgColor }}
                        />
                        <span
                          title="Açık Zemin"
                          className="w-4 h-4 rounded-full border border-gray-400/50"
                          style={{ backgroundColor: preset.light.bgColor }}
                        />
                        <span
                          title="Ana Renk"
                          className="w-4 h-4 rounded-full border border-white/20"
                          style={{ backgroundColor: preset.dark.primaryColor }}
                        />
                        <span
                          title="İkincil Renk"
                          className="w-4 h-4 rounded-full border border-white/20"
                          style={{ backgroundColor: preset.dark.secondaryColor }}
                        />
                      </div>
                    </div>
                    <p className="text-xs text-gray-400">{preset.description}</p>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Mod Seçimi */}
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">
              Tema Modu
            </label>
            <div className="inline-flex flex-wrap rounded-lg bg-[#1a1d24] border border-gray-700 p-1 gap-1">
              {(
                [
                  { id: 'auto', label: '🔄 Otomatik (Kullanıcı Cihazına Göre)' },
                  { id: 'dark', label: '🌙 Her Zaman Koyu' },
                  { id: 'light', label: '☀️ Her Zaman Açık' },
                ] as Array<{ id: ThemeMode; label: string }>
              ).map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() =>
                    setTheme((prev) => ({
                      ...prev,
                      mode: id,
                    }))
                  }
                  className={`px-4 py-2 rounded-md text-sm font-semibold transition ${
                    theme.mode === id
                      ? 'bg-[#ff6b35] text-white'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="text-xs text-gray-400 mt-2">
              Otomatik modda ziyaretçinin tarayıcı/sistem koyu-açık teması algılanır; seçtiğiniz ana ve ikincil renk düzeni korunur.
            </p>
          </div>

          {/* Özel Renk Seçiciler */}
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-3">
              Renk Özelleştirme
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {COLOR_FIELDS.map(({ key, label }) => {
                const value = theme[key]
                return (
                  <div
                    key={key}
                    className="p-3 rounded-lg bg-[#1a1d24] border border-gray-700"
                  >
                    <label className="block text-xs font-medium text-gray-400 mb-2">
                      {label}
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : '#000000'}
                        onChange={(e) => updateColor(key, e.target.value)}
                        className="w-10 h-9 rounded cursor-pointer bg-transparent border border-gray-600"
                      />
                      <input
                        type="text"
                        value={value}
                        onChange={(e) => updateColor(key, e.target.value)}
                        placeholder="#ff6b35"
                        className="flex-1 px-3 py-1.5 bg-[#15171c] border border-gray-700 text-white text-sm font-mono rounded focus:border-[#ff6b35] focus:outline-none"
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Canlı Mini Önizleme (Koyu & Açık) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {([
              { label: 'Koyu Tema Önizleme', preferLight: false },
              { label: 'Açık Tema Önizleme', preferLight: true },
            ] as const).map(({ label, preferLight }) => {
              const preview = resolveEffectiveTheme(
                { ...theme, mode: preferLight ? 'light' : 'dark' },
                preferLight
              )
              return (
                <div
                  key={label}
                  className="rounded-xl p-5 border"
                  style={{
                    backgroundColor: preview.bgColor,
                    borderColor: preview.resolvedMode === 'light' ? '#cbd5e1' : '#374151',
                    color: preview.textColor,
                  }}
                >
                  <div className="text-xs uppercase tracking-wider opacity-70 mb-3">
                    {label}
                  </div>
                  <div
                    className="rounded-lg p-4 flex flex-wrap items-center justify-between gap-4 border"
                    style={{
                      backgroundColor: preview.cardColor,
                      borderColor: preview.resolvedMode === 'light' ? '#cbd5e1' : '#374151',
                    }}
                  >
                    <div>
                      <div className="font-bold text-base" style={{ color: preview.textColor }}>
                        Örnek Oyun Anahtarı
                      </div>
                      <div className="text-xs mt-1" style={{ color: preview.primaryColor }}>
                        Steam • Anında Teslimat
                      </div>
                    </div>
                    <button
                      type="button"
                      className="px-4 py-2 rounded-md text-xs font-bold text-white"
                      style={{
                        backgroundImage: `linear-gradient(to right, ${preview.primaryColor}, ${preview.secondaryColor})`,
                      }}
                    >
                      Sepete Ekle
                    </button>
                  </div>
                </div>
              )
            })}
          </div>

          {/* Kaydet */}
          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="px-6 py-3 bg-gradient-to-r from-[#ff6b35] to-[#f7931e] text-white rounded-lg font-bold hover:shadow-lg transition disabled:opacity-50"
            >
              {saving ? 'Kaydediliyor...' : '🎨 Temayı Kaydet ve Uygula'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
