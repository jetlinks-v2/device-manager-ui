export type DiagnosticSnapshot = {
  kind: 'alarm' | 'metric'
  deviceId: string
  deviceName?: string
  productId?: string
  title: string
  detail?: string
  recordId?: string
  value?: string
  time?: number
  typeHint?: string
}
type Translate = (key: string, params?: Record<string, string>) => string

export function diagnosticQuestion(snapshot: DiagnosticSnapshot, t: Translate): string {
  if (snapshot.kind === 'alarm') return t('DeviceDiagnostics.alarmQuestion', { title: snapshot.title })
  return snapshot.value
    ? t('DeviceDiagnostics.metricValueQuestion', { title: snapshot.title, value: snapshot.value })
    : t('DeviceDiagnostics.metricQuestion', { title: snapshot.title })
}
