import { computed } from 'vue'
import type { PropertyValueRecord } from './usePropertyValueDisplay'
export function usePropertyValueDetail(props: { value: PropertyValueRecord }) {
  return { fileValue: computed(() => typeof props.value.formatValue === 'string' ? props.value.formatValue : ''),
    viewerValue: computed(() => props.value.formatValue === null ? 'null' : ['string', 'number', 'boolean', 'object', 'undefined'].includes(typeof props.value.formatValue) ? props.value.formatValue as string | number | boolean | object | undefined : String(props.value.formatValue)) }
}
