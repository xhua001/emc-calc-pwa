export const CONNECTOR_WARNING = '参考功率对应所列频点，仅供初选。请按实际型号、阻抗、频率、温度、驻波和线缆组件核对额定功率。'
export const CABLE_WARNING = '仅供参考，校准以实测 S21 为准'

export interface Connector {
  readonly name: string
  readonly impedances: readonly number[]
  readonly maxGHz: number
  readonly cwW: number
  readonly powerAtGHz: number
  readonly coupling: string
  readonly application: string
  readonly compatibility: string
}

// 典型系列参数，阻抗列表表示可选版本，频率及功率为代表型号的示例。
// AMETEK AR Guide to RF Coaxial Connectors and Cables, Connector Specifications.
// MCX/MMCX 的功率取自 iPrece RF Connector Power Handling 的 1 GHz 列。
const precisionNote = 'SMA、3.5 mm 与 2.92 mm 可机械互配，连接前检查针深与公差，频段取较低者。'
export const CONNECTORS: readonly Connector[] = [
  { name: 'BNC', impedances: [50, 75], maxGHz: 4, cwW: 70, powerAtGHz: 4,
    coupling: '卡口', application: '示波器、低频信号', compatibility: '核对 50 Ω 与 75 Ω 版本，避免阻抗失配。' },
  { name: 'TNC', impedances: [50, 75], maxGHz: 18, cwW: 250, powerAtGHz: 18,
    coupling: '螺纹', application: '振动环境、高频款天线馈线', compatibility: '区分普通与反极性接口，不与 BNC 直接连接。' },
  { name: 'N型', impedances: [50, 75], maxGHz: 11, cwW: 150, powerAtGHz: 11,
    coupling: '螺纹', application: '暗室天线、功率计', compatibility: '50 Ω 和 75 Ω 中心针尺寸不同，禁止强插。' },
  { name: 'SMA', impedances: [50], maxGHz: 26.5, cwW: 70, powerAtGHz: 26.5,
    coupling: '螺纹', application: '精密型微波测试、射频板', compatibility: precisionNote },
  { name: '3.5mm', impedances: [50], maxGHz: 34, cwW: 45, powerAtGHz: 34,
    coupling: '螺纹', application: '扩频型矢量网络分析仪端口', compatibility: precisionNote },
  { name: '2.92mm（K型）', impedances: [50], maxGHz: 40, cwW: 20, powerAtGHz: 40,
    coupling: '螺纹', application: '毫米波测量', compatibility: precisionNote },
  { name: '2.4mm', impedances: [50], maxGHz: 50, cwW: 15, powerAtGHz: 50,
    coupling: '螺纹', application: '高频校准、毫米波测量', compatibility: '与 SMA、3.5 mm、2.92 mm 连接需转接器。' },
  { name: '7/16 DIN', impedances: [50], maxGHz: 7.5, cwW: 820, powerAtGHz: 7.5,
    coupling: '螺纹', application: '大功率功放、低互调馈线', compatibility: '不能直接连接 N 型，注意紧固力矩。' },
  { name: 'MCX', impedances: [50, 75], maxGHz: 6, cwW: 95, powerAtGHz: 1,
    coupling: '快插', application: '小型仪表、板端测试', compatibility: '与 MMCX 尺寸不同，不可互插。' },
  { name: 'MMCX', impedances: [50], maxGHz: 6, cwW: 63, powerAtGHz: 1,
    coupling: '快插', application: '微型无线模块', compatibility: '不可与 MCX 互插，避免侧向拉力。' },
]

// 25 °C 典型匹配损耗 a√f + bf。保留原表单位，避免系数预先舍入。
// HUBER+SUHNER 各型号规格书第 2 页，Times Microwave Systems LMR 规格书 Attenuation。
export const CABLES = [
  { name: 'RG58', model: 'RG_58_C/U-62', maxGHz: 1, a: 0.3455, b: 0.2373, units: 'GHz/m' },
  { name: 'RG142', model: 'RG_142_B/U', maxGHz: 6, a: 0.3956, b: 0.0645, units: 'GHz/m' },
  { name: 'RG214', model: 'RG_214_/U', maxGHz: 6, a: 0.202, b: 0.063, units: 'GHz/m' },
  { name: 'RG316', model: 'RG_316_/U', maxGHz: 3, a: 0.7727, b: 0.0972, units: 'GHz/m' },
  { name: 'LMR-195', model: 'LMR-195', maxGHz: 8, a: 0.356859, b: 0.000470, units: 'MHz/100ft' },
  { name: 'LMR-240', model: 'LMR-240', maxGHz: 8, a: 0.242080, b: 0.000330, units: 'MHz/100ft' },
  { name: 'LMR-400', model: 'LMR-400', maxGHz: 8, a: 0.122290, b: 0.000260, units: 'MHz/100ft' },
  { name: 'Sucoflex', model: 'SUCOFLEX 104', maxGHz: 26.5, a: 0.2291, b: 0.0071, units: 'GHz/m' },
] as const

export type CableName = typeof CABLES[number]['name']
