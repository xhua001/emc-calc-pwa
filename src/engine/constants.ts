export const SPEED_OF_LIGHT = 299_792_458
export const FREE_SPACE_IMPEDANCE = 376.730313668
export const MU_0 = 4 * Math.PI * 1e-7
export const EIRP_FIELD_OFFSET_DB = 10 * Math.log10(30e9)
export const DIPOLE_OFFSET_DB = 2.15
export const DEFAULT_IMPEDANCE = 50
export const DEFAULT_MARGIN_DB = 3

// 同时校验输入与派生量，防止有限的极端输入在指数、缩放后溢出或下溢至零。
export function finite(...values: number[]) {
  return values.every(Number.isFinite)
}

export function positive(...values: number[]) {
  return values.every(v => Number.isFinite(v) && v > 0)
}

export function nonNegative(...values: number[]) {
  return values.every(v => Number.isFinite(v) && v >= 0)
}
