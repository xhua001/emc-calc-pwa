# EMC 便捷电磁计算工具箱（DEKRA 风格）

面向 EMC 测试工程师、硬件/射频研发人员及暗室校准人员的**离线优先、便携高精度**电磁兼容公式换算与单位计算工具（Web App / PWA / Windows 单文件 EXE / Android APK）。

## 核心功能模块（14 大模块 · V3.0）

13. **ISO 11452-2 功放功率仿真（V3.0 升级）**：按 ISO 11452-2 ALSE 标准布置（默认 `1m` 距离、`h_t=h_r=1m`，兼容 `3m / 10m` 同图对比），内置 13 款汽车抗扰度天线（第一段含 `TDK EFG-02`、`TDK HPBA-2510`、`Schwarzbeck BBAE 9179 + VHBD 9134-4`、`6130 + VHBD 9134-4`、`VHBC 9133`、`BBA 9106`；第二段含 `STLP 9128 Esp-7/16`、`VULP 9118 E`、`VULB 9168`、`STLP 9129`；第三段含 `BBHA 9120 E/D/J`）及每根天线的矢量参考点示意图；支持 Excel（`.xlsx`/`.xls`）/ CSV / LIMS JSON 设备清单智能导入与勾选装配、可选场强探头校核（默认 `Raditeq RSS2010H-SET`）、纯 SVG 交互式频响曲线、双语 CSV 与 LIMS JSON 导出。
14. **Radar Pulse 雷达脉冲校准仿真（V3.0 新增）**：内置 L-Band（`1.2–1.4 GHz`）/ S-Band（`2.7–3.1 GHz`）/ L+S 联合 OEM 雷达预设及 6 款高功率雷达专用天线（首推 `Schwarzbeck BBHA 9120 K (7/16)`、`9120 J/JE/DP`、L/S 波段标准增益波导喇叭 `SGH WR-650/WR-284`），提供直接脉冲峰值校准与低电平 CW 外推对比、$50\,\Omega$ 瞬时峰值击穿电压、时域脉宽包络图 + 频域峰值功率曲线及四重安全告警。
- **V3.0 全平台升级**：支持 **中 / EN 双语实时切换**、**Windows 横版宽屏桌面工作台（`1320×840` + 左侧栏 + 仿真左右双栏）**、移动端竖屏自适应，以及 DEKRA LIMS `?embed=lims` 嵌入式对接协议。

1. **EMC 基础单位换算**：$50\,\Omega / 75\,\Omega$ 及自定义阻抗下，功率（W/mW/μW/dBm/dBW）↔ 电压（V/mV/μV/dBV/dBmV/dBμV）↔ 电流（A/mA/μA/dBA/dBμA）全量双向联动；dB 线性比值与多级增益累加。
2. **抗扰度场强 & 调制功率换算**：自由空间远场场强与功放 CW 功率互算；CW / AM（80%/50%/100%/自定义，PEP $+5.11\,\text{dB}$ / Avg $+1.21\,\text{dB}$）/ PM 脉冲调制（占空比/脉宽/PRF，峰值保持与平均保持）/ FM / 自定义 PAPR 换算与功放最小 $P_{1\text{dB}}$ 选型建议。
3. **天线参数指标换算**：天线系数 AF ↔ 增益（dBi/dBd）、接收机读数 → 场强、EIRP ↔ ERP ↔ 自由空间距离场强（$+104.77\,\text{dB}$）、有效面积 $A_e$。
4. **VSWR 驻波比换算**：VSWR、反射系数 $|\Gamma|$、回波损耗 RL、失配损耗 ML、反射/透射功率占比双向互推，支持前向/反向功率反算。
5. **频率与波长换算**：支持相对介电常数 $\varepsilon_r$，自动输出 $\lambda/2$、$\lambda/4$、$\lambda/10$、$\lambda/20$、近远场分界 $\lambda/(2\pi)$ 及口径远场距离 $2D^2/\lambda$。
6. **射频接头与同轴电缆选型**：常见 10 类射频接头速查筛选与常见同轴电缆插损估算。
7. **电场与磁场换算**：磁场 $H$（A/m、dBμA/m、Oe）↔ 磁感应强度 $B$（T、μT、pT、dBpT、Gauss）全量互转；远场 $E \leftrightarrow H \leftrightarrow S$ 互算（$376.73\,\Omega$ / $51.52\,\text{dB}$），内置近场防误用警示。
8. **BCI 注入探头计算**：$50\,\Omega$ 校准夹具电流与端口电压/功率互算、探头插损与调制前向功率估算、ISO 11452-4 等级 I–IV 快捷填入。
9. **电流探头计算**：传输阻抗 $\Omega \leftrightarrow \text{dB}\Omega$ 与接收机读数换算线束实际干扰电流。
10. **TEM / GTEM 小室计算**：芯板高度 $h$、输入功率与中心测试区场强双向互算，自动给出最大建议 EUT 高度 $h/3$。
11. **长线法与带状线换算**：ISO 11452-5 带状线（$50\,\Omega/90\,\Omega$）、CISPR 25 长线法 $\pm 6\,\text{dB}$ 场地确认判据、长线电长度判别。
12. **3m 法与 10m 法限值换算**：支持 $20\,\text{dB/dec}$（$10.46\,\text{dB}$）、$40\,\text{dB/dec}$、简化 $10\,\text{dB}$ 及自定义斜率外推，内置 CISPR 32 Class A/B 3m/10m 限值对照表。

## 特色体验

- **DEKRA 传统配色 + 暗室深色模式**：主色 `#008143`（Pantone 348 C），一键切换暗室低眩光深色主题。
- **100% 离线可用**：纯本地双精度计算引擎，零网络依赖，适用于屏蔽室与电波暗室环境。
- **即开即用单文件安装包**：见 [releases/](releases/) 目录下的 Windows 单文件 `.exe` 与 Android `.apk`。

## 开发与构建

```bash
npm install
npm test            # 运行 89 项公式单元测试
npm run dev         # 启动本地开发服务
npm run build       # TypeScript 校验与生产构建
npm run build:win-exe  # 打包 Windows 单文件 EXE 至 releases/
npm run android:sync   # 同步前端产物到 Capacitor Android 工程
```
