import { temGtem } from '../../engine'
import { FormulaField, Panel, Results, useImpedance, useInput, useSettings } from '../../components/FormulaField'
import { FieldDrive, useDrive } from './Drive'

export function TemGtem() {
  const drive = useDrive()
  const height = useInput(0.6)
  const k = useInput(1)
  const z = useImpedance(useSettings().impedance)
  return <>
    <Panel title="小室参数">
      {z.control}
      <div className="grid"><FormulaField label="芯板高度 h" unit="m" {...height}/><FormulaField label="修正系数 K" {...k}/></div>
    </Panel>
    <FieldDrive drive={drive} calculate={(u, v, options) => temGtem(u, v, {
      ...options, heightM: height.value, impedanceOhm: z.ohms, correctionK: k.value,
    })} detail={r => <Results highlight rows={[['芯板电压', r.voltageV, 'V'], ['建议 EUT 高度 ≤ h/3', r.maxEutHeightM, 'm']]}/>}/>
  </>
}
