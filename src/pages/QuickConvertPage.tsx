import { useI18n } from '../i18n'
import { RecordPanel, type RecordResult } from '../components/CalculatorShell'
import { Ratios, Units } from './calculators/BasicUnits'
import { DistancePanel } from './calculators/DistanceLimit'

export function QuickConvertPage({ record }: { record: RecordResult }) {
  const { t } = useI18n()
  return <div className="quick">
    <RecordPanel title={t('常用换算', 'Quick convert')} record={record}>
      <Units compact/>
      <Ratios/>
      <DistancePanel compact/>
    </RecordPanel>
  </div>
}
