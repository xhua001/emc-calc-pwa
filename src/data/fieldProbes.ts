export interface FieldProbeSpec {
  id: string
  brand: string
  model: string
  minMHz: number
  maxMHz: number
  usableMaxMHz?: number
  minVPerM: number
  maxVPerM: number
  accuracyNoteZh: string
  accuracyNoteEn: string
  fiberLengthM?: number
}

export const FIELD_PROBES: readonly FieldProbeSpec[] = [
  {
    id: 'raditeq-rss2010h', brand: 'Raditeq', model: 'RSS2010H-SET',
    minMHz: 20, maxMHz: 10000, usableMaxMHz: 12000, minVPerM: 0.5, maxVPerM: 750, fiberLengthM: 20,
    accuracyNoteZh: '激光供电三轴探头，频响 ±1 dB，各向同性误差小于 ±0.25 dB。按报价量程和标称频段校核。',
    accuracyNoteEn: 'Laser-powered triaxial probe, ±1 dB response, isotropy within ±0.25 dB. Checks use quoted range and nominal bandwidth.',
  },
  {
    id: 'ets-hi6005', brand: 'ETS-Lindgren', model: 'HI-6005',
    minMHz: 0.1, maxMHz: 6000, minVPerM: 0.5, maxVPerM: 800,
    accuracyNoteZh: '宽带各向同性场强探头', accuracyNoteEn: 'Broadband isotropic field probe',
  },
  {
    id: 'ar-fl7006', brand: 'AR', model: 'FL7006',
    minMHz: 0.1, maxMHz: 6000, minVPerM: 2, maxVPerM: 1000,
    accuracyNoteZh: '高场强激光供电探头', accuracyNoteEn: 'Laser-powered high-field probe',
  },
  {
    id: 'narda-ep601', brand: 'Narda', model: 'EP-601',
    minMHz: 0.01, maxMHz: 9250, minVPerM: 0.5, maxVPerM: 500,
    accuracyNoteZh: '超宽带微型光纤探头', accuracyNoteEn: 'Miniature ultra-wideband fiber-optic probe',
  },
]
