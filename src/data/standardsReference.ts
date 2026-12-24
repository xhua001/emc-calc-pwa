// PRD 预填示例，具体试验等级与频段按项目试验计划确认。
export const BCI_LEVELS = [
  { level: 'I', mA: 60 }, { level: 'II', mA: 100 },
  { level: 'III', mA: 150 }, { level: 'IV', mA: 200 },
] as const

export const DISTANCE_WARNING = '数学外推仅用于预测试评估，正式认证判定须以目标标准规定的实际测试距离限值为准'

// CISPR 32:2015、GB/T 9254.1—2021 表 A.2、A.4，条款 A2.1/A2.2、A4.1/A4.2。
// 不适用于全电波暗室 FAR。3 m 测量需另核对标准对 EUT 尺寸等适用条件的限制。
export const EMISSION_REFERENCE = {
  standards: ['CISPR 32:2015', 'GB/T 9254.1—2021'],
  site: '开阔场或半电波暗室（OATS/SAC）',
  detector: '准峰值，120 kHz',
  unit: 'dBμV/m',
  note: '230 MHz 取较低限值。使用 3 m 限值前须核对设备尺寸等适用条件。',
  warning: DISTANCE_WARNING,
  limits: [
    { class: 'A', lowMHz: 30, highMHz: 230, at3m: 50, at10m: 40 },
    { class: 'A', lowMHz: 230, highMHz: 1000, at3m: 57, at10m: 47 },
    { class: 'B', lowMHz: 30, highMHz: 230, at3m: 40, at10m: 30 },
    { class: 'B', lowMHz: 230, highMHz: 1000, at3m: 47, at10m: 37 },
  ],
} as const
