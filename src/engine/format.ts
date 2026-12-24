export type Precision = 2 | 3 | 4

/** 仅在显示时舍入，保留末尾的零，消除舍入产生的负零。 */
export function formatNumber(value: number, digits: Precision = 2, scientific = false) {
  if (!Number.isFinite(value) || ![2, 3, 4].includes(digits) || typeof scientific !== 'boolean') return null
  const text = scientific ? value.toExponential(digits) : value.toFixed(digits)
  return Number(text) === 0 ? text.replace(/^-/, '') : text
}
