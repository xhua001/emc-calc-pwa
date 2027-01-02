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

/** AR EMC Immunity Testing Standards Overview，按 PRD 指定版次整理，具体要求以适用标准和试验计划为准。
 * https://www.arworld.us/Resources/Amplifier-resources/EMC-Immunity-Testing-Standards-Overview
 */
export interface ReferenceText { readonly zh: string; readonly en: string }

function bilingual(zh: string, en: string): ReferenceText {
  return { zh, en }
}

export const IMMUNITY_INDUSTRIES = {
  automotive: bilingual('汽车', 'Automotive'),
  commercial: bilingual('商业', 'Commercial'),
  military: bilingual('军标', 'Military'),
  aviation: bilingual('航空', 'Aviation'),
} as const

export type ImmunityIndustry = keyof typeof IMMUNITY_INDUSTRIES

export interface ImmunityStandard {
  readonly standard: string
  readonly industry: ImmunityIndustry
  readonly industryLabel: ReferenceText
  readonly scope: ReferenceText
  readonly frequency: ReferenceText
  readonly level: ReferenceText
  readonly modulation: ReferenceText
  readonly calibration: ReferenceText
}

export interface RadiatedImmunityStandard extends ImmunityStandard {
  readonly distance: ReferenceText
}

function industry(key: ImmunityIndustry) {
  return { industry: key, industryLabel: IMMUNITY_INDUSTRIES[key] }
}

const commercialProducts = bilingual('商用产品', 'Commercial products')
const militaryEquipment = bilingual('军用部件与分系统', 'Military parts and subsystems')
const aviationEquipment = bilingual('民航设备（D/E/F/G 版）', 'Civil aircraft equipment (revisions D/E/F/G)')
const automotiveComponents = bilingual('汽车零部件', 'Vehicle components')
const substitution = bilingual('替代法', 'Substitution')
const limitedSubstitution = bilingual('替代法，辅以二次限幅', 'Substitution with a secondary limit')
const typicalAm = bilingual('典型 AM 1 kHz，调制度 80%', 'Typical AM at 1 kHz, 80% depth')
const pulsed50 = bilingual('PM 1 kHz，占空比 50%', 'PM at 1 kHz, 50% duty')
const automotiveLevel = bilingual('用户指定，建议 25–100 V/m', 'User selection, suggested range 25–100 V/m')
const automotiveModulation = bilingual('按频段选择 CW、AM（1 kHz，80%）或 PM，峰值保持',
  'CW, AM (1 kHz, 80%) or PM by band, constant peak')
const minimum1m = bilingual('至少 1 m', 'At least 1 m')
const userDefined = bilingual('用户指定', 'User specified')

export const RADIATED_IMMUNITY_STANDARDS: readonly RadiatedImmunityStandard[] = [
  {
    standard: 'IEC 61000-4-3 Ed 4.0', ...industry('commercial'), scope: commercialProducts,
    frequency: bilingual('> 80 MHz，上限由产品族委员会确定', '> 80 MHz, upper bound set by the product family committee'),
    level: bilingual('1–30 V/m', '1–30 V/m'), modulation: typicalAm,
    calibration: bilingual('替代法（1× 目标场强 CW 标定均匀域，1.8× CW 校核功放线性度）',
      'Substitution (CW UFA calibration at 1× target; PA linearity check at 1.8× / 80% AM peak)'),
    distance: bilingual('至少 1 m，推荐 3 m', 'Minimum 1 m, preferably 3 m'),
  },
  {
    standard: 'MIL-STD-461 E/F/G RS103', ...industry('military'), scope: militaryEquipment,
    frequency: bilingual('必测 30 MHz–18 GHz，可选扩展至 10 kHz–40 GHz',
      'Required 30 MHz–18 GHz, optional coverage 10 kHz–40 GHz'),
    level: bilingual('5–200 V/m，按应用选择', '5–200 V/m by application'), modulation: pulsed50,
    calibration: bilingual('闭环控制', 'Closed-loop control'), distance: minimum1m,
  },
  {
    standard: 'MIL-STD-464C', ...industry('military'),
    scope: bilingual('军事系统外部射频电磁环境', 'External RF environment of military systems'),
    frequency: bilingual('10 kHz–50 GHz', '10 kHz–50 GHz'),
    level: bilingual('1–27 000 V/m，按应用和频率选择', '1–27,000 V/m by application and frequency'),
    modulation: bilingual('CW、PM', 'CW, PM'), calibration: userDefined, distance: userDefined,
  },
  {
    standard: 'RTCA/DO-160 Sec 20.5', ...industry('aviation'), scope: aviationEquipment,
    frequency: bilingual('100 MHz–18 GHz', '100 MHz–18 GHz'),
    level: bilingual('按类别和频率选择，CW 1–490 V/m，PM 150–7200 V/m',
      'By category and frequency, CW 1–490 V/m, PM 150–7200 V/m'),
    modulation: bilingual('CW、PM', 'CW, PM'),
    calibration: bilingual('电波暗室替代法', 'Substitution in an anechoic chamber'), distance: minimum1m,
  },
  {
    standard: 'ISO 11451-2:2015', ...industry('automotive'), scope: bilingual('整车', 'Complete vehicles'),
    frequency: bilingual('10 kHz–18 GHz', '10 kHz–18 GHz'), level: automotiveLevel, modulation: automotiveModulation,
    calibration: bilingual('替代法，20/30 MHz–2 GHz 用四探头，其他频段用单探头',
      'Substitution with four probes at 20/30 MHz–2 GHz and one probe in other bands'),
    distance: bilingual('距参考点水平距离 ≥ 2 m，天线任何部分距车身 ≥ 0.5 m',
      'Horizontal separation ≥ 2 m from reference point, antenna clearance ≥ 0.5 m from vehicle'),
  },
  {
    standard: 'ISO 11452-2:2019', ...industry('automotive'), scope: automotiveComponents,
    frequency: bilingual('80 MHz–18 GHz', '80 MHz–18 GHz'), level: automotiveLevel, modulation: automotiveModulation,
    calibration: substitution, distance: bilingual('1 m', '1 m'),
  },
]

const cs114Level = bilingual('按适用限值曲线选择等级', 'Select the applicable limit curve')

export const CONDUCTED_IMMUNITY_STANDARDS: readonly ImmunityStandard[] = [
  {
    standard: 'IEC 61000-4-6:2013', ...industry('commercial'), scope: commercialProducts,
    frequency: bilingual('150 kHz–80 MHz，可扩展至 230 MHz', '150 kHz–80 MHz, extensible to 230 MHz'),
    level: bilingual('1–10 V 或特殊等级', '1–10 V or a specified special level'),
    modulation: typicalAm, calibration: limitedSubstitution,
  },
  {
    standard: 'MIL-STD-461D CS114', ...industry('military'), scope: militaryEquipment,
    frequency: bilingual('主要 10 kHz–200 MHz，可选 200–400 MHz', 'Main band 10 kHz–200 MHz, optional 200–400 MHz'),
    level: cs114Level, modulation: pulsed50, calibration: limitedSubstitution,
  },
  {
    standard: 'MIL-STD-461E/F/G CS114', ...industry('military'), scope: militaryEquipment,
    frequency: bilingual('主要 10 kHz–200 MHz，部分应用 4 kHz–1 MHz',
      'Main band 10 kHz–200 MHz, 4 kHz–1 MHz for selected applications'),
    level: cs114Level, modulation: pulsed50, calibration: limitedSubstitution,
  },
  {
    standard: 'RTCA/DO-160 Sec 20.4', ...industry('aviation'), scope: aviationEquipment,
    frequency: bilingual('10 kHz–400 MHz', '10 kHz–400 MHz'),
    level: bilingual('按曲线选择，最高 300 mA', 'Curve dependent, up to 300 mA'),
    modulation: bilingual('CW、PM（1 kHz，占空比 50%）', 'CW and PM (1 kHz, 50% duty)'), calibration: substitution,
  },
  {
    standard: 'ISO 11452-4:2011', ...industry('automotive'), scope: automotiveComponents,
    frequency: bilingual('BCI 1–400 MHz，TWC 400 MHz–3 GHz', 'BCI 1–400 MHz, TWC 400 MHz–3 GHz'),
    level: bilingual('用户按频率和等级类别指定，典型 60–200 mA',
      'User selection by frequency and category, typically 60–200 mA'),
    modulation: bilingual('CW、AM（1 kHz，80%）、PM，峰值保持', 'CW, AM (1 kHz, 80%) and PM with peak conservation'),
    calibration: bilingual('CW 标定，BCI 用替代法或闭环法，TWC 用替代法，可加二次限幅',
      'CW calibration, BCI by substitution or closed loop, TWC by substitution, optional secondary limit'),
  },
]

/** PRD 指定的 20 个词头，符号区分大小写。 */
export const SI_PREFIXES = [
  { symbol: 'Y', name: 'yotta', zh: '尧', exponent: 24 },
  { symbol: 'Z', name: 'zetta', zh: '泽', exponent: 21 },
  { symbol: 'E', name: 'exa', zh: '艾', exponent: 18 },
  { symbol: 'P', name: 'peta', zh: '拍', exponent: 15 },
  { symbol: 'T', name: 'tera', zh: '太', exponent: 12 },
  { symbol: 'G', name: 'giga', zh: '吉', exponent: 9 },
  { symbol: 'M', name: 'mega', zh: '兆', exponent: 6 },
  { symbol: 'k', name: 'kilo', zh: '千', exponent: 3 },
  { symbol: 'h', name: 'hecto', zh: '百', exponent: 2 },
  { symbol: 'da', name: 'deca', zh: '十', exponent: 1 },
  { symbol: 'd', name: 'deci', zh: '分', exponent: -1 },
  { symbol: 'c', name: 'centi', zh: '厘', exponent: -2 },
  { symbol: 'm', name: 'milli', zh: '毫', exponent: -3 },
  { symbol: 'μ', name: 'micro', zh: '微', exponent: -6 },
  { symbol: 'n', name: 'nano', zh: '纳', exponent: -9 },
  { symbol: 'p', name: 'pico', zh: '皮', exponent: -12 },
  { symbol: 'f', name: 'femto', zh: '飞', exponent: -15 },
  { symbol: 'a', name: 'atto', zh: '阿', exponent: -18 },
  { symbol: 'z', name: 'zepto', zh: '仄', exponent: -21 },
  { symbol: 'y', name: 'yocto', zh: '幺', exponent: -24 },
] as const

// 基准分别为 m、m²、kg、Pa、W、°C。hp 为英制机械马力（550 ft·lbf/s）。
const poundForceN = 0.45359237 * 9.80665
export const ENGINEERING_UNIT_CONVERSIONS = {
  length: { label: bilingual('长度', 'Length'), units: { in: 0.0254, ft: 0.3048, yd: 0.9144, m: 1 } },
  area: { label: bilingual('面积', 'Area'), units: { in2: 0.0254 ** 2, ft2: 0.3048 ** 2, m2: 1 } },
  mass: { label: bilingual('质量', 'Mass'), units: { lb: 0.45359237, kg: 1 } },
  pressure: { label: bilingual('压力', 'Pressure'), units: { psi: poundForceN / 0.0254 ** 2, Pa: 1, kPa: 1000 } },
  power: { label: bilingual('功率', 'Power'), units: { hp: 550 * 0.3048 * poundForceN, W: 1 } },
  temperature: { label: bilingual('温度', 'Temperature'), units: { F: 5 / 9, C: 1 }, freezingPointF: 32 },
} as const

export type EngineeringCategory = keyof typeof ENGINEERING_UNIT_CONVERSIONS
export type EngineeringUnit = {
  [K in EngineeringCategory]: keyof (typeof ENGINEERING_UNIT_CONVERSIONS)[K]['units']
}[EngineeringCategory]

export function convertEngineeringUnit(
  category: EngineeringCategory, from: EngineeringUnit, to: EngineeringUnit, value: number,
) {
  if (typeof category !== 'string' || typeof from !== 'string' || typeof to !== 'string') return null
  if (!Number.isFinite(value) || !Object.hasOwn(ENGINEERING_UNIT_CONVERSIONS, category)) return null
  const units: Readonly<Record<string, number>> = ENGINEERING_UNIT_CONVERSIONS[category].units
  if (!Object.hasOwn(units, from) || !Object.hasOwn(units, to)) return null
  if (from === to) return value
  if (category === 'temperature') {
    const { freezingPointF } = ENGINEERING_UNIT_CONVERSIONS.temperature
    const result = from === 'F' ? (value - freezingPointF) * units.F : value / units.F + freezingPointF
    return Number.isFinite(result) ? result : null
  }
  const result = value * (units[from] / units[to])
  if (value !== 0 && result === 0) return null
  return Number.isFinite(result) ? result : null
}
