import { computed, reactive, watch, type ComputedRef } from 'vue'
import { useI18n } from 'vue-i18n'
import type { IotDevice, IotDeviceTodo } from '../types'
interface RuleAdjustment {
  ruleId: string
  deviceId: string
  deviceName: string
  ruleName: string
  currentTrigger: string
  currentValue: number
  currentDuration: number
  unit: string
  suggestedValue: number
  suggestedDuration: number
  suggestionText: string
}
type RuleAdjustmentHint = Omit<
  RuleAdjustment,
  'deviceId' | 'deviceName' | 'ruleName' | 'currentTrigger' | 'ruleId' | 'suggestionText'
> & {
  suggestionKey: string
}
interface RuleFormState {
  value: number
  duration: number
}
/** 规则建议与用户草稿分离，接受建议与撤销均只修改当前待办的表单。 */
export function useIotTodoRuleAdjustments(
  relatedDevices: ComputedRef<IotDevice[]>,
  action: () => IotDeviceTodo['actionKind'] | undefined,
) {
  const { t: $t } = useI18n()
  const RULE_ADJUSTMENT_HINTS: Record<string, RuleAdjustmentHint> = {
    'r-mall-atrium-air': {
      currentValue: 1000,
      currentDuration: 20,
      unit: 'ppm',
      suggestedValue: 1200,
      suggestedDuration: 30,
      suggestionKey: 'IotDeviceDetail.todoHandler.ruleHint.mallAtriumAir',
    },
    'r-mall-parking-co': {
      currentValue: 30,
      currentDuration: 5,
      unit: 'ppm',
      suggestedValue: 35,
      suggestedDuration: 8,
      suggestionKey: 'IotDeviceDetail.todoHandler.ruleHint.mallParkingCo',
    },
    'r-chem-pressure': {
      currentValue: 0.85,
      currentDuration: 10,
      unit: 'MPa',
      suggestedValue: 0.9,
      suggestedDuration: 15,
      suggestionKey: 'IotDeviceDetail.todoHandler.ruleHint.chemicalPressure',
    },
    'r-care-garden-flow': {
      currentValue: 10,
      currentDuration: 20,
      unit: 'm³/h',
      suggestedValue: 12,
      suggestedDuration: 30,
      suggestionKey: 'IotDeviceDetail.todoHandler.ruleHint.careGardenFlow',
    },
  }
  const ruleAdjustments = computed<RuleAdjustment[]>(() => {
    if (action() !== 'adjust-rule') return []
    const out: RuleAdjustment[] = []
    for (const device of relatedDevices.value) {
      for (const rule of device.rules) {
        if (rule.status !== '建议调整') continue
        const hint = RULE_ADJUSTMENT_HINTS[rule.id]
        if (!hint) continue
        const { suggestionKey, ...adjustment } = hint
        out.push({
          ruleId: rule.id,
          deviceId: device.id,
          deviceName: device.name,
          ruleName: rule.name,
          currentTrigger: rule.trigger,
          ...adjustment,
          suggestionText: $t(suggestionKey),
        })
      }
    }
    return out
  })
  const ruleForms = reactive<Record<string, RuleFormState>>({})
  watch(
    ruleAdjustments,
    (list) => {
      for (const adj of list) {
        if (!ruleForms[adj.ruleId]) {
          ruleForms[adj.ruleId] = { value: adj.currentValue, duration: adj.currentDuration }
        }
      }
      /* 清理已不在的 rule */
      const keepIds = new Set(list.map((a) => a.ruleId))
      for (const key of Object.keys(ruleForms)) {
        if (!keepIds.has(key)) {
          delete ruleForms[key]
        }
      }
    },
    { immediate: true },
  )
  function applySuggestionToForm(adj: RuleAdjustment) {
    ruleForms[adj.ruleId] = {
      value: adj.suggestedValue,
      duration: adj.suggestedDuration,
    }
  }
  function resetForm(adj: RuleAdjustment) {
    ruleForms[adj.ruleId] = {
      value: adj.currentValue,
      duration: adj.currentDuration,
    }
  }
  function isFormDirty(adj: RuleAdjustment): boolean {
    const f = ruleForms[adj.ruleId]
    if (!f) return false
    return f.value !== adj.currentValue || f.duration !== adj.currentDuration
  }
  return { ruleAdjustments, ruleForms, applySuggestionToForm, resetForm, isFormDirty }
}
