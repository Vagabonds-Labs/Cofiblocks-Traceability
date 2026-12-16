'use client'

import { useTranslations } from 'next-intl'

/**
 * Terms of use and privacy policy. The texts are being drafted and reviewed
 * (CofiBlocks and WHH): until then the page says so. Put each document in
 * `legal.<doc>.body` of every locale file.
 */
export function LegalPage({ doc }: { doc: 'terms' | 'privacy' }) {
  const t = useTranslations('legal')
  const body = t.has(`${doc}.body`) ? t(`${doc}.body`) : null

  return (
    <main className="app-page app-container max-w-3xl py-10 sm:py-14">
      <h1 className="text-3xl font-bold tracking-tight text-[#2d432e] sm:text-4xl">
        {t(`${doc}.title`)}
      </h1>
      <div className="mt-6 whitespace-pre-line text-sm leading-relaxed text-[#4e5d48]">
        {body ?? t('pending')}
      </div>
    </main>
  )
}
