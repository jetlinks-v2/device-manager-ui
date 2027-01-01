import i18n from '@jetlinks-web-core/locales'
import type { AiClientToolCall } from '@jetlinks-web-core/layout/components/AiChat/clientTools'
import { formatDeviceInstant } from '../deviceStateFields'

export const receiptText = (key: string, ...args: (string | number)[]) =>
  i18n.global.t(`DeviceFunctionGuidance.receipt.${key}`, args)

/** Only the authorized browser displays this line. Never pass raw records, addresses or identifiers. */
export const reportDeviceCheck = (
  call: AiClientToolCall | undefined,
  queriedAt: string | number,
  describe: () => string,
) => {
  if (!call?.reportProgress || call.signal?.aborted) return
  try {
    const at = typeof queriedAt === 'string' ? queriedAt : formatDeviceInstant(queriedAt, call.environment?.timeZone)
    call.reportProgress({
      version: 'client-tool-progress/v1', stepId: 'receipt', status: 'completed', completed: 1, total: 1,
      label: [describe(), receiptText('at', at)].join(' · '),
    })
  } catch {
    // A missing display capability must not turn a successful read into a failed tool call.
  }
}

export const reportDeviceSnapshot = (
  call: AiClientToolCall | undefined,
  queriedAt: string | number,
  rows: Record<string, unknown>[],
) => reportDeviceCheck(call, queriedAt, () => {
  const points = rows.filter(row => row.value != null && row.value !== '')
  if (!points.length) return receiptText('noSnapshot')
  const at = Number(points[0].timestamp)
  return points.length === 1 && Number.isFinite(at) && at > 0 && Number.isFinite(new Date(at).getTime())
    ? receiptText('sampleAt', formatDeviceInstant(at, call?.environment?.timeZone))
    : receiptText('snapshots', points.length)
})
