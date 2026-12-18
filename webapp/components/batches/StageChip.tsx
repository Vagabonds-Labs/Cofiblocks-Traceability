import { useTranslations } from 'next-intl'

import type { BatchStage } from '@/types/traceability'

/** Colors go from warm (just delivered) to green (sold). */
const STAGE_STYLES: Record<BatchStage, string> = {
  DELIVERED: 'bg-[#fff1d4] text-[#7a4f12]',
  RECEIVED: 'bg-[#e0eefa] text-[#164e63]',
  WASHING: 'bg-[#e3f2f4] text-[#155e63]',
  DRYING: 'bg-[#fbeee0] text-[#7c3d12]',
  IN_TRANSPORT_TO_UNION: 'bg-[#e6ecf7] text-[#1e3a6e]',
  SOLD: 'bg-[#dcefe5] text-[#14532d]',
}

export function StageChip({ stage }: { stage: BatchStage }) {
  const t = useTranslations('stages')
  return <span className={`chip whitespace-nowrap ${STAGE_STYLES[stage]}`}>{t(stage)}</span>
}
