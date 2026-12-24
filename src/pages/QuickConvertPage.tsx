import { RecordPanel, type RecordResult } from '../components/CalculatorShell'
import { Ratios, Units } from './calculators/BasicUnits'
import { DistancePanel } from './calculators/DistanceLimit'

export function QuickConvertPage({ record }: { record: RecordResult }) {
  return <div className="quick">
    <RecordPanel title="常用换算" record={record}>
      <Units compact/>
      <Ratios/>
      <DistancePanel compact/>
    </RecordPanel>
  </div>
}
