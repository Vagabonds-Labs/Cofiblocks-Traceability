'use client'

import { useTranslations } from 'next-intl'

/** Questions and answers for cooperative, union and project staff. */
const QUESTIONS = [
  'what',
  'role',
  'role_missing',
  'delivery',
  'stages',
  'approve',
  'cost',
  'documents',
  'farmers',
  'contact',
] as const

export default function HelpPage() {
  const t = useTranslations('help')

  return (
    <main className="app-page app-container max-w-3xl py-10 sm:py-14">
      <h1 className="text-3xl font-bold tracking-tight text-[#2d432e] sm:text-4xl">
        {t('title')}
      </h1>
      <p className="mt-3 text-sm leading-relaxed text-[#68756a]">
        {t('subtitle')}
      </p>
      <div className="mt-8 space-y-3">
        {QUESTIONS.map((key) => (
          <details
            key={key}
            className="group rounded-2xl border border-[#e0e5d9] bg-[#fffefb] px-5 py-4"
          >
            <summary className="cursor-pointer list-none font-semibold text-[#2d432e] [&::-webkit-details-marker]:hidden">
              <span className="mr-2 inline-block text-[#8a9b78] transition-transform group-open:rotate-90">
                ›
              </span>
              {t(`q_${key}`)}
            </summary>
            <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-[#4e5d48]">
              {t(`a_${key}`)}
            </p>
          </details>
        ))}
      </div>
    </main>
  )
}
