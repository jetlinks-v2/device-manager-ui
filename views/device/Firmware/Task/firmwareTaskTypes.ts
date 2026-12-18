import type { ConditionFilterTerm } from '@jetlinks-web-core/components/ConditionFilter'
export type FirmwareTaskState = 'canceled' | 'success' | 'failed' | 'processing' | 'waiting'
export interface FirmwareTaskRecord extends Partial<Record<FirmwareTaskState, number>> {
  id?: string; name?: string; description?: string; mode?: { value: string; text?: string }; state?: { value: string; text?: string }
  createTime?: number | string; deviceId?: string[]; terms?: ConditionFilterTerm[]; total?: number; view?: boolean
  responseTimeoutSeconds?: number | string; timeoutSeconds?: number | string
}
export interface FirmwareTaskHistory { id: string; deviceId?: string; deviceName?: string; productName?: string; version?: string; state?: { value: string; text?: string }; completeTime?: number | string; responseTimeoutSeconds?: number | string; timeoutSeconds?: number | string }
export interface FirmwareDeviceChoice { id: string; name?: string; state?: { value: string; text?: string }; registryTime?: number | string; version?: string }
export interface FirmwareTaskDraft { name: string; mode?: string; responseTimeoutSeconds?: number | string; timeoutSeconds?: number | string; releaseType: 'all' | 'part'; terms?: ConditionFilterTerm[]; description: string }
export type FirmwareQuery = { terms?: ConditionFilterTerm[]; [key: string]: unknown }
