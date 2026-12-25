import { ArrowLeftRight, RadioTower, Antenna, Activity, Waves, Cable, Magnet, CircleDot,
  AudioWaveform, Box, Waypoints, Ruler, ChartSpline, type LucideIcon } from 'lucide-react'

interface Tool {
  badge?: string
  title: string
  subtitle: string
  icon: LucideIcon
  keywords: string
  formula: string
  context: string
  pitfall: string
}

export const tools = {
  'power-simulation': {
    title: 'ISO 11452-2 功放仿真', subtitle: '多频点天线/1m·3m·10m/H·V', icon: ChartSpline, badge: '仿真',
    keywords: '11452 schwarzbeck 仿真 功放 水平 垂直 csv 1m 3m 10m 喇叭 双锥 对数周期 ALSE 抗扰度 校准 AF 增益 H/V PEP Excel 三段',
    formula: 'G(dBi) = 20 log₁₀ f(MHz) − AF(dB/m) − 29.7905\nP天线 = (Ed)² / [30 × 10^(G/10) × max(F, 0.1)²]\n自由空间 F = 1，双径模型按极化叠加直射与反射场。\nPCW = P天线 × 10^[(线损 + 附加插损 + 失配损耗)/10]\n80% AM 的 PEP = 3.24 × PCW，GSM PM 峰值保持时 PEP = PCW。\n推荐功放 = PEP × 10^(线性余量/10)',
    context: 'ISO 11452-2 ALSE，50 Ω 系统。按频点估算前向功率，H/V 可分别导入校准值。1 m 为默认布置，3 m 和 10 m 用于对比。≤800 MHz 采用 1 kHz、80% AM，以上采用 GSM PM（577/4600 μs）。',
    pitfall: '内置曲线与功率仅供初选。1 m 下约 47.7 MHz 以下处于近场，正式试验须按替代法实测标定。AM 的 5.11 dB 只计一次。功放按含余量的推荐值校核，天线按端口 CW 和 PEP 校核。缺少额定值时无法判定。上电前核对对应序列号证书、巴伦限制与实际驻波。',
  },
  'basic-units': {
    title: 'EMC 基础单位换算', subtitle: '功率 · 电压 · 电流 · dB', icon: ArrowLeftRight,
    keywords: '107 106.99 108.75 dBm dBW dBV dBμV dBμA mW mA 增益 衰减 阻抗 线性 比值',
    formula: 'P = U²/Z = I²Z\nU(dBμV) = P(dBm) + 90 + 10 log₁₀ Z\n功率比用 10 log₁₀，幅度比用 20 log₁₀。各级增益按 dB 相加。',
    context: '接收机与信号源采用电阻性负载和有效值。比较幅度比时保持阻抗一致。',
    pitfall: '加 107 dB 仅是 50 Ω 下的近似值。75 Ω 时约加 108.75 dB。衰减级填负数。',
  },
  'immunity-modulation': {
    title: '抗扰度场强与调制', subtitle: 'CW · AM · PM · 功放', icon: RadioTower,
    keywords: '功率 80% 50% FM FSK PSK PAPR PRF 占空比 5.11 3.24 PEP 61000-4-3 RS103',
    formula: 'E = √(30 P天线 G线性) / d\nP天线 = PCW × 10^(−线损/10)\nAM 峰值 = PCW (1 + m)²，平均值 = PCW (1 + m²/2)\nPM 占空比 D = τ/T = τ × PRF，平均值 = 峰值 × D。',
    context: 'IEC 61000-4-3、ISO 11452-2、RS103。按自由空间远场估算，实际布置需做场均匀性校准。自定义 PAPR 以平均功率为基准。',
    pitfall: '80% AM 峰值功率为 CW 的 3.24 倍，增量为 5.11 dB。包络电压和功率的 dB 增量相同，不能重复累加。',
  },
  antenna: {
    title: '天线参数换算', subtitle: 'AF · 增益 · EIRP', icon: Antenna,
    keywords: '天线系数 指标 场强 接收机 dBi dBd ERP Ae 有效面积 104.77',
    formula: 'AF = 20 log₁₀ f(MHz) − G(dBi) − 29.79\nG(dBi) = G(dBd) + 2.15，Ae = G线性 λ²/(4π)\nE = 接收读数 + AF + 线损 − 前放增益\nE(dBμV/m) ≈ EIRP(dBm) + 104.77 − 20 log₁₀ d(m)',
    context: 'AF 换算适用 50 Ω 系统。EIRP 比 ERP 高 2.15 dB，传播估算采用自由空间远场。',
    pitfall: '3 m 处场强约为 EIRP 加 95.23 dB。测量时使用对应频点的天线校准系数。',
  },
  vswr: {
    title: 'VSWR 驻波比', subtitle: '反射系数 · 回波损耗', icon: Activity,
    keywords: 'RL ML Γ 失配 前向 反向 透射 净功率',
    formula: '|Γ| = (VSWR − 1)/(VSWR + 1)\nRL = −20 log₁₀ |Γ|，ML = −10 log₁₀(1 − |Γ|²)\n|Γ|² = Pr/Pf，P净 = Pf − Pr',
    context: '单端口无源负载，正反向功率应在相同参考面测量。',
    pitfall: '理想匹配时回波损耗无有限值。全反射时驻波比及失配损耗无有限值。功率相减须先转为瓦。',
  },
  wavelength: {
    title: '频率与波长', subtitle: '介质 · 特征尺寸 · 远场', icon: Waves,
    keywords: 'εr λ 100MHz GHz 近场 PTFE FR4 FR-4 Rogers 介电常数 口径',
    formula: 'vp = c/√εr，λ = vp/f\n近场分界参考 λ/(2π)\n弗劳恩霍夫距离 R = 2D²/λ',
    context: '非磁性均匀介质。λ/2 与 λ/4 可估算谐振长度，λ/10 与 λ/20 用于初估缝隙及接地间距。',
    pitfall: '实际 PCB 应使用有效介电常数。大口径天线还需核对口径 D 对远场距离的影响。',
  },
  'rf-selection': {
    title: '射频接头与同轴线', subtitle: '接头选型 · 电缆插损', icon: Cable,
    keywords: 'RF 电缆选型 BNC TNC N型 SMA 3.5mm 2.92mm K型 2.4mm DIN MCX MMCX RG58 RG142 RG214 RG316 LMR Sucoflex S21',
    formula: '参考衰减 α = a√f + bf\n插损 = 每米衰减 × 线长',
    context: '按 25 °C 典型匹配曲线估算。各系列使用原表频率及长度单位，在型号上限内换算。',
    pitfall: '接头参考功率仅对应所列频点。机械兼容仍需核对公差和阻抗，校准以实测 S21 为准。',
  },
  'em-field': {
    title: '电场与磁场', subtitle: 'E · H · B · 功率密度', icon: Magnet,
    keywords: '51.5 51.52 377 376.73 近场 远场 磁感应强度 Oe 高斯 dBpT dBμA/m 磁通 通量',
    formula: 'B = μ₀H，1 T = 10⁴ G\ndBpT ≈ dBμA/m + 1.98\nE = 376.73 H，S = EH\ndBμV/m ≈ dBμA/m + 51.52',
    context: '磁场单位按自由空间磁导率换算。E、H 与 S 的关系仅适用于远场平面波。',
    pitfall: '距离小于 λ/(2π) 时不能按 377 Ω 推断实际场强。未填测试位置时无法判断近场。',
  },
  'bci-probe': {
    title: 'BCI 注入探头', subtitle: '夹具校准 · 前向功率', icon: CircleDot,
    keywords: 'ISO 11452-4 33014.4 CS114 大电流 端口 等级 AM PM',
    formula: 'I = U端口/50 = √(P端口/50)\nI(dBμA) ≈ P端口(dBm) + 73.01\n前向功率(dBm) = 端口功率(dBm) + 探头插损 + 线损',
    context: 'ISO 11452-4、GB/T 33014.4。等级为快捷示例，以项目试验计划为准。',
    pitfall: '夹具两端各接 50 Ω，单端口读数按 50 Ω 换算。核对探头插损定义，避免重复计入线损。',
  },
  'current-probe': {
    title: '电流探头', subtitle: '传输阻抗 · 线束电流', icon: AudioWaveform,
    keywords: 'dBΩ dBm dBμV μA 接收机 ZT CE101 CE102 CISPR 25',
    formula: 'ZT(dBΩ) = 20 log₁₀(ZT/1 Ω)\nI(dBμA) = U接收(dBμV) − ZT(dBΩ) + 线损 − 前放增益',
    context: 'CISPR 25 电流探头法或 BCI 闭环监测。功率读数按 50 Ω 接收端换算。',
    pitfall: '使用对应频率的传输阻抗。若接收机已应用修正，勿重复补偿。',
  },
  'tem-gtem': {
    title: 'TEM / GTEM 小室', subtitle: '芯板高度 · 场强 · 功率', icon: Box,
    keywords: 'EUT 61000-4-20 11452-3 AM 修正',
    formula: 'E = K √(P输入 Z₀)/h\nPCW = (E h/K)² × 10^(线损/10)/Z₀\n建议 EUT 高度 ≤ h/3',
    context: 'IEC 61000-4-20、ISO 11452-3。h 为芯板到参考平面的距离，K 为场强修正系数。',
    pitfall: '高度建议仅供布置初选。还需核对工作频段和实测均匀区。',
  },
  'long-wire': {
    title: '长线法与带状线', subtitle: '场地确认 · 电长度', icon: Waypoints,
    keywords: 'ISO 11452-5 CISPR 25 ALSE 6 dB stripline 平行板 90Ω',
    formula: '带状线 E = √(P输入 Z₀)/d\nΔE = E实测 − E参考，|ΔE| ≤ 6 dB 为单点合格\nθ = 360° × L/λg',
    context: 'ISO 11452-5 带状线与 CISPR 25 长线法分别使用。L 小于 λg/20 为电短线，大于 λg/10 为长线，其间含边界为过渡区。',
    pitfall: '系统损耗仅用于信号源与端接换算。单点判定不能代替全频段场地确认，长线需考虑阻抗匹配。',
  },
  'distance-limit': {
    title: '3m 与 10m 限值', subtitle: '距离外推 · 标准对照', icon: Ruler,
    keywords: '3m法 10m法 1m 30m 10.46 20 40 dB/dec CISPR 32 FCC 9254.1 辐射发射',
    formula: 'L₂ = L₁ + N log₁₀(d₁/d₂)\n按 20 dB/dec 从 10 m 换至 3 m，增加约 10.46 dB。',
    context: '远场通常取 20 dB/dec。低频磁场需按适用条款确认 40 dB/dec。简化 10 dB 仅限 3 m 与 10 m。',
    pitfall: '数学外推仅用于预测试评估，正式认证判定须以目标标准规定的实际测试距离限值为准。',
  },
} satisfies Record<string, Tool>

export type ToolId = keyof typeof tools
export const toolIds = Object.keys(tools) as ToolId[]
export const isTool = (id: unknown): id is ToolId => typeof id === 'string' && Object.hasOwn(tools, id)
export const normalize = (s: string) => s.toLowerCase().replace(/[µμ]/g, 'u').replace(/\s/g, '')
