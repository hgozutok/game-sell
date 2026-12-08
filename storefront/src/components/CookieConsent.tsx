'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useT } from '@/components/useT'

const COOKIE_NAME = 'cookie_consent'
const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365

export default function CookieConsent() {
  const t = useT()
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    try {
      const hasConsent = document.cookie
        .split(';')
        .some((c) => c.trim().startsWith(`${COOKIE_NAME}=`))
      if (!hasConsent) {
        setVisible(true)
      }
    } catch {
      // Cerez okunamazsa sessizce gosterme
    }
  }, [])

  const saveConsent = (analytics: boolean) => {
    const value = encodeURIComponent(
      JSON.stringify({ necessary: true, analytics, updatedAt: new Date().toISOString() })
    )
    document.cookie = `${COOKIE_NAME}=${value}; path=/; max-age=${ONE_YEAR_SECONDS}; samesite=lax`
    setVisible(false)
    window.dispatchEvent(new CustomEvent('cookie-consent-updated', { detail: { analytics } }))
  }

  if (!visible) return null

  return (
    <div
      role="dialog"
      aria-label={t('cookie.policyLink')}
      className="fixed bottom-4 start-4 z-40 max-w-sm w-[calc(100vw-2rem)] bg-[#15171c] border border-gray-700 rounded-xl p-4 shadow-2xl"
    >
      <p className="text-xs text-gray-300 leading-relaxed mb-3">
        🍪 {t('cookie.message')}{' '}
        <Link
          href="/cookies"
          className="text-[#ff6b35] underline hover:opacity-80 font-medium"
        >
          {t('cookie.policyLink')}
        </Link>
      </p>
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => saveConsent(false)}
          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#1a1d24] border border-gray-700 text-gray-300 hover:border-[#ff6b35] transition"
        >
          {t('cookie.essentialOnly')}
        </button>
        <button
          type="button"
          onClick={() => saveConsent(true)}
          className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-[#ff6b35] text-white hover:brightness-110 transition"
        >
          {t('cookie.acceptAll')}
        </button>
      </div>
    </div>
  )
}
