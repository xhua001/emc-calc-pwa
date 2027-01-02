import { antennaParameters } from '../engine/antenna'

export interface SchwarzbeckAntennaPreset {
  id: string
  brand: string
  geometryType: 'biconical' | 'hpba' | 'efg' | 'log-periodic' | 'horn'
  connector?: string
  referencePointZh?: string
  referencePointEn?: string
  model: string
  bandGroup: '20-200MHz' | '80-1000MHz' | '1-8GHz'
  type: string
  minMHz: number
  maxMHz: number
  maxPowerW: number
  typicalNote: string
  points: { freqMHz: number; afH: number; afV?: number; vswr?: number }[]
}

export const ISO_SEVERITY_PRESETS = [25, 50, 75, 100, 200] as const
export const ISO_GSM_PULSE = { widthS: 577e-6, periodS: 4600e-6 } as const
export const ANTENNA_REFERENCE_NOTE = '内置为典型参考曲线，H/V 共用增益。频段及功率为仿真假设，正式实验室评估请导入对应序列号校准证书 CSV 并核对厂家功率限制。'

// V1 的 50 Ω 换算常数取两位小数，模块 13 按 PRD §3.3 保留四位。
export const AF_OFFSET_CORRECTION_DB = 29.7905 - 29.79

// [MHz, dBi] 工程估算锚点，保留低频失配、对数周期起伏及喇叭增益随频率上升的趋势。
// 不假定有独立极化校准或实测 VSWR，避免重复计入失配。
function curve(...samples: [number, number][]) {
  return samples.map(([freqMHz, gain]) => ({
    freqMHz, afH: antennaParameters('dBi', gain, freqMHz)!.afDbPerM - AF_OFFSET_CORRECTION_DB,
  }))
}

function geometry(geometryType: SchwarzbeckAntennaPreset['geometryType'], brand = 'Schwarzbeck') {
  const [referencePointZh, referencePointEn] = {
    biconical: ['巴伦馈电点中心，对准线束纵向段中心', 'Balun feed center, aligned with the harness center'],
    hpba: ['中心馈电点，对准线束或 DUT 参考点', 'Feed point center, aligned with the harness or DUT reference'],
    efg: ['平行传输线有效辐射区基准面，按近场耦合实测标定', 'Active field region between conductors. Calibrate near-field coupling in situ.'],
    'log-periodic': ['前端最短振子尖端参考面，低频相位中心会偏移', 'Front tip of shortest element. Allow for low-frequency phase center shift.'],
    horn: ['喇叭口面中心，1 GHz 及以上对准 DUT 中心', 'Aperture plane center, aligned with the DUT center at ≥ 1 GHz'],
  }[geometryType]
  return { brand, geometryType, referencePointZh, referencePointEn }
}

// V2 公开的八款配置保留原顺序和功率。V3 选型使用下方 ISO_11452_2_ANTENNAS。
export const SCHWARZBECK_ANTENNAS: readonly SchwarzbeckAntennaPreset[] = [
  {
    ...geometry('biconical'),
    id: 'vhbc-9133', model: 'VHBC 9133', bandGroup: '20-200MHz',
    type: '高功率宽带双锥天线', minMHz: 20, maxMHz: 200, maxPowerW: 300,
    typicalNote: ANTENNA_REFERENCE_NOTE + '低频垂直极化为主，注意 1 m 近场。',
    points: curve([20, -21], [25, -17], [30, -13.8], [35, -11], [40, -8.7], [45, -6.8],
      [50, -5.2], [60, -3], [70, -1.3], [80, 0], [90, 1], [100, 1.6], [120, 1.8],
      [140, 1.7], [160, 1.5], [180, 1.6], [200, 1.4]),
  },
  {
    ...geometry('biconical'),
    id: 'bba-9106', model: 'BBA 9106 + 锥形振子', bandGroup: '20-200MHz',
    type: '宽带巴伦双锥天线', minMHz: 20, maxMHz: 300, maxPowerW: 300,
    typicalNote: ANTENNA_REFERENCE_NOTE + '增益受巴伦及振子组合影响。',
    points: curve([20, -22], [25, -18], [30, -15], [40, -10], [50, -6.5], [60, -3.5],
      [70, -1.6], [80, -0.3], [100, 1.4], [120, 1.7], [150, 1.6], [180, 1.2],
      [200, 0.9], [225, 0], [250, -1.2], [275, -3], [300, -5.5]),
  },
  {
    ...geometry('log-periodic'),
    id: 'vulp-9118e', model: 'VULP 9118 E High Power', bandGroup: '80-1000MHz',
    type: '大功率对数周期发射天线', minMHz: 75, maxMHz: 1500, maxPowerW: 1000,
    typicalNote: ANTENNA_REFERENCE_NOTE + '200 MHz 起建议对比 H/V。',
    points: curve([75, 3], [80, 4.2], [100, 5.8], [125, 6.2], [150, 6.6], [175, 6.3],
      [200, 6.8], [250, 7], [300, 6.6], [350, 7.1], [400, 6.8], [450, 6.5], [500, 7],
      [550, 7.2], [600, 6.8], [650, 6.6], [700, 6.9], [750, 7.1], [800, 6.7],
      [810, 6.6], [850, 6.5], [900, 6.9], [950, 6.7], [1000, 6.4], [1250, 6], [1500, 5.2]),
  },
  {
    ...geometry('log-periodic'),
    id: 'vulb-9168', model: 'VULB 9168 / 9163 Trilog', bandGroup: '80-1000MHz',
    type: '混合双锥对数周期天线', minMHz: 30, maxMHz: 1000, maxPowerW: 300,
    typicalNote: ANTENNA_REFERENCE_NOTE + '300 W 仅为 PRD 场景值，VULB 9168 厂家标称上限为 10 W，切勿据此预设上电。',
    points: curve([30, -15], [40, -10], [50, -6], [60, -3.2], [80, -0.6], [100, 1.5],
      [125, 2.1], [150, 3.4], [180, 5.6], [200, 6], [250, 6.6], [300, 6.1], [400, 7.1],
      [500, 6.4], [600, 6.8], [700, 6.1], [800, 6.6], [900, 6.2], [1000, 5.8]),
  },
  {
    ...geometry('log-periodic'),
    id: 'stlp-9129', model: 'STLP 9129 Stacked', bandGroup: '80-1000MHz',
    type: '堆叠式高增益对数周期天线', minMHz: 70, maxMHz: 1000, maxPowerW: 1000,
    typicalNote: ANTENNA_REFERENCE_NOTE + '用于高场强估算，需逐频核对连续功率。',
    points: curve([70, 6.3], [80, 7.2], [100, 8.5], [125, 9], [150, 8.6], [180, 9.1],
      [200, 9.4], [250, 8.8], [300, 9.2], [400, 9.6], [500, 9], [600, 8.7],
      [700, 9.3], [800, 8.8], [900, 9.1], [1000, 8.6]),
  },
  {
    ...geometry('horn'),
    id: 'bbha-9120e', model: 'BBHA 9120 E', bandGroup: '1-8GHz',
    type: '宽带双脊喇叭天线', minMHz: 500, maxMHz: 8000, maxPowerW: 400,
    typicalNote: ANTENNA_REFERENCE_NOTE + '增益按 6–12.5 dBi 工程估算。标称至 6 GHz，6–8 GHz 为扩展估算，需按频率核对耐受功率。',
    points: curve([500, 6], [600, 6.7], [700, 7.1], [800, 7.6], [900, 7.9], [1000, 8.3],
      [1200, 8.5], [1500, 9.2], [1700, 9.6], [2000, 9.7], [2250, 10.1], [2500, 9.9],
      [2750, 10.2], [3000, 10.2], [3500, 10.1], [4000, 11], [4500, 11.6], [4800, 11.1],
      [5000, 11.7], [5500, 12.1], [6000, 12.5], [6500, 11.8], [7000, 11.2], [7500, 10.6], [8000, 10.2]),
  },
  {
    ...geometry('horn'),
    id: 'bbha-9120d', model: 'BBHA 9120 D', bandGroup: '1-8GHz',
    type: '经典双脊喇叭天线', minMHz: 1000, maxMHz: 18000, maxPowerW: 300,
    typicalNote: ANTENNA_REFERENCE_NOTE + '保留 8 GHz 以上参考段。',
    points: curve([1000, 6], [1250, 7.6], [1500, 8.9], [2000, 10.1], [2500, 11.2],
      [3000, 11.7], [4000, 12.8], [5000, 13.6], [6000, 14.3], [7000, 14.1], [8000, 14.9],
      [9000, 15.7], [10000, 16.1], [12000, 16.9], [14000, 17.5], [16000, 16], [18000, 14]),
  },
  {
    ...geometry('horn'),
    id: 'bbha-9120j', model: 'BBHA 9120 J', bandGroup: '1-8GHz',
    type: '高功率双脊喇叭天线', minMHz: 800, maxMHz: 6200, maxPowerW: 500,
    typicalNote: ANTENNA_REFERENCE_NOTE + '增益按 7–14 dBi 工程估算。1 m 估算需结合实际相位中心与场强标定。',
    points: curve([800, 7], [900, 7.9], [1000, 8.7], [1200, 9.5], [1500, 10.2],
      [1800, 10.7], [2000, 10.5], [2500, 11.5], [3000, 11.9], [3500, 11.8], [4000, 12.5],
      [4500, 12.9], [5000, 13.1], [5500, 13.6], [6000, 14], [6200, 13.8]),
  },
]

const dekraJ = { ...SCHWARZBECK_ANTENNAS.find(a => a.id === 'bbha-9120j')!, maxPowerW: 400 }

export const ISO_11452_2_ANTENNAS: readonly SchwarzbeckAntennaPreset[] = [
  ...SCHWARZBECK_ANTENNAS.map(a => a.id === dekraJ.id ? dekraJ : a),
  {
    ...geometry('efg', 'TDK'),
    id: 'tdk-efg-02', model: 'EFG-02', bandGroup: '20-200MHz',
    type: '传输线型高场强电场发生器', minMHz: 0.01, maxMHz: 100, maxPowerW: 3500,
    typicalNote: ANTENNA_REFERENCE_NOTE + '近场传输线耦合，等效增益只用于演示。请按 DUT 位置和厂家系数实测标定，勿用远场公式确定上电功率。',
    // 用 1 m、3500 W、500 V/m 的场景构造等效系数，非实测辐射增益。
    points: curve(...[0.01, 0.1, 1, 5, 10, 20, 30, 50, 80, 100].map(
      (f): [number, number] => [f, 10 * Math.log10(500 ** 2 / (30 * 3500))])),
  },
  {
    ...geometry('hpba', 'TDK'),
    id: 'tdk-hpba-2510', model: 'HPBA-2510', bandGroup: '20-200MHz',
    type: '高功率宽带抗扰度天线', minMHz: 25, maxMHz: 100, maxPowerW: 3500,
    typicalNote: ANTENNA_REFERENCE_NOTE + '200 V/m 级宽带应用，平均 VSWR 约 2.5:1，最大 5.8:1。',
    points: curve([25, -4], [30, -3], [40, -1.5], [50, 0], [60, 1], [80, 2], [100, 2.5]),
  },
  {
    ...geometry('biconical'),
    id: 'bbae-9179-9134-4', model: 'BBAE 9179 + VHBD 9134-4', bandGroup: '20-200MHz',
    type: '折叠式汽车抗扰度振子 + 4:1 大功率巴伦', minMHz: 20, maxMHz: 200, maxPowerW: 1000,
    typicalNote: ANTENNA_REFERENCE_NOTE + '148×57×36 cm，针对 1 m 距离优化。',
    points: curve([20, -17], [30, -10], [50, -4], [80, 1], [95, 1.8], [120, 1.5], [150, 2], [200, 1.8]),
  },
  {
    ...geometry('biconical'),
    id: 'bbae-6130-9134-4', model: '6130 (TRI 0630) + VHBD 9134-4', bandGroup: '20-200MHz',
    type: '经典大功率双锥振子 + 4:1 巴伦', minMHz: 20, maxMHz: 200, maxPowerW: 1000,
    typicalNote: ANTENNA_REFERENCE_NOTE + '核对 6130 振子与 VHBD 9134-4 巴伦组合。',
    points: curve([20, -20], [30, -13], [50, -5], [80, 0], [100, 1.3], [150, 1.7], [200, 1.2]),
  },
  {
    ...geometry('log-periodic'), connector: '7/16 DIN',
    id: 'stlp-9128-esp', model: 'STLP 9128 Esp-7/16', bandGroup: '80-1000MHz',
    type: '堆叠式高增益对数周期天线', minMHz: 70, maxMHz: 3000, maxPowerW: 1000,
    typicalNote: ANTENNA_REFERENCE_NOTE + '典型增益 5–11 dBi，报价 1000 W，7/16 DIN 连续最高可达 2000 W。',
    points: curve([70, 5], [80, 6], [100, 7], [150, 8], [200, 9], [400, 9.5], [800, 10],
      [1000, 10.2], [1500, 11], [2000, 10.5], [2500, 10], [3000, 9]),
  },
]

export const RADAR_PULSE_ANTENNAS: readonly SchwarzbeckAntennaPreset[] = [
  {
    ...geometry('horn'), connector: '7/16 DIN',
    id: 'bbha-9120k', model: 'BBHA 9120 K (7/16)', bandGroup: '1-8GHz',
    type: '高增益雷达喇叭', minMHz: 400, maxMHz: 1600, maxPowerW: 1700,
    typicalNote: ANTENNA_REFERENCE_NOTE + 'L-Band 1.2–1.4 GHz 600 V/m 首选。N 型 1000 W，7/16 为 1700 W @ 1 GHz、1400 W @ 1.5 GHz。',
    points: curve([400, 11], [600, 12.5], [800, 14], [1000, 16], [1200, 17], [1300, 18], [1400, 19], [1600, 20]),
  },
  dekraJ,
  {
    ...geometry('horn'),
    id: 'bbha-9120je', model: 'BBHA 9120 JE', bandGroup: '1-8GHz',
    type: '宽带雷达喇叭', minMHz: 800, maxMHz: 8500, maxPowerW: 400,
    typicalNote: ANTENNA_REFERENCE_NOTE + '覆盖 L/S/C 及部分 X 波段。',
    points: curve([800, 7], [1200, 9], [1400, 10], [2700, 12], [3100, 12.5], [6000, 14], [8500, 15]),
  },
  {
    ...geometry('horn'),
    id: 'bbha-9120dp', model: 'BBHA 9120 DP', bandGroup: '1-8GHz',
    type: '高功率宽带喇叭', minMHz: 1000, maxMHz: 18000, maxPowerW: 400,
    typicalNote: ANTENNA_REFERENCE_NOTE + '覆盖 L/S/C/X 波段。',
    points: curve([1000, 6], [1400, 8], [3000, 11], [6000, 14], [9000, 15], [12000, 17], [18000, 18]),
  },
  {
    ...geometry('horn', 'SGH'), connector: 'WR-650',
    id: 'sgh-wr650', model: 'SGH WR-650 (L-Band)', bandGroup: '1-8GHz',
    type: '标准增益波导喇叭', minMHz: 1120, maxMHz: 1700, maxPowerW: 2500,
    typicalNote: ANTENNA_REFERENCE_NOTE + 'L-Band 脉冲峰值参考，连续热额定值需另核。',
    points: curve([1120, 15], [1200, 15.4], [1300, 16], [1400, 16.4], [1700, 17]),
  },
  {
    ...geometry('horn', 'SGH'), connector: 'WR-284',
    id: 'sgh-wr284', model: 'SGH WR-284 (S-Band)', bandGroup: '1-8GHz',
    type: '标准增益波导喇叭', minMHz: 2600, maxMHz: 3950, maxPowerW: 2500,
    typicalNote: ANTENNA_REFERENCE_NOTE + 'S-Band 脉冲峰值参考，连续热额定值需另核。',
    points: curve([2600, 15], [2700, 15.4], [2900, 16], [3100, 16.5], [3950, 18]),
  },
]

function segment(id: string, minMHz: number, maxMHz: number) {
  return { antenna: SCHWARZBECK_ANTENNAS.find(a => a.id === id)!, minMHz, maxMHz }
}

export const ISO_11452_2_DEFAULT_KIT = [
  segment('vhbc-9133', 20, 200),
  segment('vulp-9118e', 200, 1000),
  segment('bbha-9120e', 1000, 8000),
] as const
