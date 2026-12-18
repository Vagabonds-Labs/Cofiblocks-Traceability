export function formatDisplayName(walletAddress?: string | null, userName?: string | null): string {
  if (userName) {
    return userName.length > 14 ? `${userName.substring(0, 14)}…` : userName
  }
  if (walletAddress) {
    // StrKey addresses are long and unprefixed: show the ends.
    return `${walletAddress.substring(0, 4)}…${walletAddress.slice(-4)}`
  }
  return ''
}

export const formatDate = (dateString: string, locale = 'en') =>
  new Date(dateString).toLocaleDateString(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })

/**
 * Reads a weight typed in kg. Accepts a decimal comma and a trailing "kg"
 * ("40 kg", "12,5kg"), since the field already shows the unit and people type
 * it anyway. Returns NaN if it is not a number.
 */
export const parseKg = (text: string) => Number(text.trim().replace(/\s*kg$/i, '').replace(',', '.'))
