import { onMounted, ref, watch } from 'vue'
import dayjs, { type Dayjs } from 'dayjs'
export type HistoryTimeRange = [Dayjs, Dayjs] | undefined
export function usePropertyHistoryTime(props: { modelValue?: HistoryTimeRange }, emit: (event: 'update:modelValue', value: HistoryTimeRange) => void) {
  const radioValue = ref('today'), dateValue = ref<HistoryTimeRange>()
  const getTime = (type: string): HistoryTimeRange => { const end = dayjs(); return [type === 'today' ? end.startOf('day') : type === 'week' ? end.subtract(6, 'days') : end.subtract(30, 'days'), end] }
  const onRangeChange = (value: [string, string] | [Dayjs, Dayjs]) => { emit('update:modelValue', [dayjs(value[0]), dayjs(value[1])]); radioValue.value = '' }
  const onRadioChange = (event: { target: { value?: unknown } }) => { const value = String(event.target.value || 'today'); radioValue.value = value; emit('update:modelValue', getTime(value)) }
  onMounted(() => { emit('update:modelValue', getTime('today')) })
  watch(() => props.modelValue, value => { dateValue.value = value }, { immediate: true, deep: true })
  return { radioValue, dateValue, onRangeChange, onRadioChange }
}
