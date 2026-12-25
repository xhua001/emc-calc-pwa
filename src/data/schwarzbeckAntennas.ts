import { antennaParameters } from '../engine/antenna'

export interface SchwarzbeckAntennaPreset {
  id: string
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

export const SCHWARZBECK_ANTENNAS: readonly SchwarzbeckAntennaPreset[] = [
  {
    id: 'vhbc-9133', model: 'VHBC 9133', bandGroup: '20-200MHz',
    type: '高功率宽带双锥天线', minMHz: 20, maxMHz: 200, maxPowerW: 300,
    typicalNote: ANTENNA_REFERENCE_NOTE + '低频垂直极化为主，注意 1 m 近场。',
    points: curve([20, -21], [25, -17], [30, -13.8], [35, -11], [40, -8.7], [45, -6.8],
      [50, -5.2], [60, -3], [70, -1.3], [80, 0], [90, 1], [100, 1.6], [120, 1.8],
      [140, 1.7], [160, 1.5], [180, 1.6], [200, 1.4]),
  },
  {
    id: 'bba-9106', model: 'BBA 9106 + 锥形振子', bandGroup: '20-200MHz',
    type: '宽带巴伦双锥天线', minMHz: 20, maxMHz: 300, maxPowerW: 300,
    typicalNote: ANTENNA_REFERENCE_NOTE + '增益受巴伦及振子组合影响。',
    points: curve([20, -22], [25, -18], [30, -15], [40, -10], [50, -6.5], [60, -3.5],
      [70, -1.6], [80, -0.3], [100, 1.4], [120, 1.7], [150, 1.6], [180, 1.2],
      [200, 0.9], [225, 0], [250, -1.2], [275, -3], [300, -5.5]),
  },
  {
    id: 'vulp-9118e', model: 'VULP 9118 E High Power', bandGroup: '80-1000MHz',
    type: '大功率对数周期发射天线', minMHz: 75, maxMHz: 1500, maxPowerW: 1000,
    typicalNote: ANTENNA_REFERENCE_NOTE + '200 MHz 起建议对比 H/V。',
    points: curve([75, 3], [80, 4.2], [100, 5.8], [125, 6.2], [150, 6.6], [175, 6.3],
      [200, 6.8], [250, 7], [300, 6.6], [350, 7.1], [400, 6.8], [450, 6.5], [500, 7],
      [550, 7.2], [600, 6.8], [650, 6.6], [700, 6.9], [750, 7.1], [800, 6.7],
      [810, 6.6], [850, 6.5], [900, 6.9], [950, 6.7], [1000, 6.4], [1250, 6], [1500, 5.2]),
  },
  {
    id: 'vulb-9168', model: 'VULB 9168 / 9163 Trilog', bandGroup: '80-1000MHz',
    type: '混合双锥对数周期天线', minMHz: 30, maxMHz: 1000, maxPowerW: 300,
    typicalNote: ANTENNA_REFERENCE_NOTE + '300 W 仅为 PRD 场景值，VULB 9168 厂家标称上限为 10 W，切勿据此预设上电。',
    points: curve([30, -15], [40, -10], [50, -6], [60, -3.2], [80, -0.6], [100, 1.5],
      [125, 2.1], [150, 3.4], [180, 5.6], [200, 6], [250, 6.6], [300, 6.1], [400, 7.1],
      [500, 6.4], [600, 6.8], [700, 6.1], [800, 6.6], [900, 6.2], [1000, 5.8]),
  },
  {
    id: 'stlp-9129', model: 'STLP 9129 Stacked', bandGroup: '80-1000MHz',
    type: '堆叠式高增益对数周期天线', minMHz: 70, maxMHz: 1000, maxPowerW: 1000,
    typicalNote: ANTENNA_REFERENCE_NOTE + '用于高场强估算，需逐频核对连续功率。',
    points: curve([70, 6.3], [80, 7.2], [100, 8.5], [125, 9], [150, 8.6], [180, 9.1],
      [200, 9.4], [250, 8.8], [300, 9.2], [400, 9.6], [500, 9], [600, 8.7],
      [700, 9.3], [800, 8.8], [900, 9.1], [1000, 8.6]),
  },
  {
    id: 'bbha-9120e', model: 'BBHA 9120 E', bandGroup: '1-8GHz',
    type: '宽带双脊喇叭天线', minMHz: 500, maxMHz: 8000, maxPowerW: 400,
    typicalNote: ANTENNA_REFERENCE_NOTE + '标称至 6 GHz，可用至 8 GHz。6–8 GHz 增益为扩展估算，需按频率核对耐受功率。',
    points: curve([500, 6], [600, 7.4], [700, 8.1], [800, 9], [900, 9.6], [1000, 10.5],
      [1200, 10.9], [1500, 12.1], [1700, 13], [2000, 13.2], [2250, 13.8], [2500, 13.5],
      [2750, 14], [3000, 14.1], [3500, 13.8], [4000, 15.7], [4500, 16.8], [4800, 15.9],
      [5000, 17], [5500, 17.7], [6000, 18.5], [6500, 17.2], [7000, 16], [7500, 14.9], [8000, 14]),
  },
  {
    id: 'bbha-9120d', model: 'BBHA 9120 D', bandGroup: '1-8GHz',
    type: '经典双脊喇叭天线', minMHz: 1000, maxMHz: 18000, maxPowerW: 300,
    typicalNote: ANTENNA_REFERENCE_NOTE + '保留 8 GHz 以上参考段。',
    points: curve([1000, 6], [1250, 7.6], [1500, 8.9], [2000, 10.1], [2500, 11.2],
      [3000, 11.7], [4000, 12.8], [5000, 13.6], [6000, 14.3], [7000, 14.1], [8000, 14.9],
      [9000, 15.7], [10000, 16.1], [12000, 16.9], [14000, 17.5], [16000, 16], [18000, 14]),
  },
  {
    id: 'bbha-9120j', model: 'BBHA 9120 J', bandGroup: '1-8GHz',
    type: '高功率双脊喇叭天线', minMHz: 800, maxMHz: 6200, maxPowerW: 500,
    typicalNote: ANTENNA_REFERENCE_NOTE + '1 m 估算需结合实际相位中心与场强标定。',
    points: curve([800, 8.3], [900, 9.8], [1000, 11], [1200, 12.4], [1500, 13.4],
      [1800, 14.2], [2000, 14], [2500, 15.5], [3000, 16.2], [3500, 16], [4000, 17.1],
      [4500, 17.9], [5000, 18.2], [5500, 18.9], [6000, 19.6], [6200, 19.2]),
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
