import { computed, inject, onDeactivated, onScopeDispose, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { SubscriptionLike } from 'rxjs'
import { wsClient } from '@jetlinks-web/core'
import { onlyMessage } from '@jetlinks-web-core/utils/comm'
import { useRuleEditorStore } from '../../../store/ruleEditor'
import { useTableWrapper } from '../../Metadata/context'
import { FULL_SCREEN } from '../../Metadata/consts'
import type { MetadataItem } from '@jetlinks-web-core/components/Metadata/types'
export interface RuleDebugDefinition { script?: string; type?: string; windowType?: string; aggType?: string; window?: { span?: number; every?: number }; [key: string]: unknown }
export interface DebugInputRow { id?: string; current?: string | number | boolean; last?: string | number | boolean }
export interface DebugInputChange { index: number; field: keyof DebugInputRow; value?: string | number | boolean }
export interface RuleDebugProps { virtualRule?: RuleDebugDefinition; id?: string; propertiesOptions?: MetadataItem[] }
const definedValue = (value: unknown) => value !== undefined && value !== null && value !== ''

/** 规则调试持有唯一运行会话，计时器、主订阅和再次执行订阅一起释放。 */
export function useRuleDebug(props: RuleDebugProps, emit: (event: 'success', success: boolean) => void) {
  const { t } = useI18n(), store = useRuleEditorStore()
  const tableWrapper = useTableWrapper(), fullScreen = inject<Ref<boolean>>(FULL_SCREEN, ref(false))
  const metadata = inject<Ref<MetadataItem[]>>('metadataSource', ref([])), tags = inject<Ref<MetadataItem[]>>('_tagsDataSource', ref([]))
  const property = ref<DebugInputRow[]>([]), tag = ref<DebugInputRow[]>([]), headerType = ref('property'), isBeginning = ref(true), error = ref(''), time = ref(0)
  const virtualId = `${Date.now()}-virtual-id`
  let primary: SubscriptionLike | undefined, repeated: SubscriptionLike | undefined, timer: ReturnType<typeof setInterval> | undefined, generation = 0
  const stopAction = () => { generation++; primary?.unsubscribe(); repeated?.unsubscribe(); primary = undefined; repeated = undefined; if (timer) clearInterval(timer); timer = undefined; isBeginning.value = true }
  const clearAction = () => store.set('log', [])
  const getPopupContainer = (node: HTMLElement) => fullScreen?.value ? tableWrapper.value || node : node.ownerDocument.body
  const column = (key: string, suffix: number) => ({ key, dataIndex: key, title: t(`Debug.index.853800-${suffix}`), ...(key === 'action' ? { width: 50 } : {}) })
  const options = computed(() => (props.propertiesOptions || []).map(item => ({ label: item.name, value: item.id })))
  const tagOptions = computed(() => tags.value.map(item => ({ label: item.name, value: item.id })))
  const inputModel = computed(() => ({ rows: headerType.value === 'property' ? property.value : tag.value,
    columns: headerType.value === 'property' ? [column('id', 10), column('current', 11), column('last', 12), column('action', 13)] : [column('id', 10), column('current', 11), column('action', 13)],
    options: headerType.value === 'property' ? options.value : tagOptions.value,
    scrollHeight: headerType.value === 'property' ? 180 : 200,
    searchName: t(headerType.value === 'property' ? 'Operator.index.745665-8' : 'Product.index.660348-8') }))
  const addInput = () => inputModel.value.rows.push({})
  const removeInput = (index: number) => { inputModel.value.rows.splice(index, 1) }
  const changeInput = ({ index, field, value }: DebugInputChange) => {
    const row = inputModel.value.rows[index]
    if (!row) return
    if (field === 'id') row.id = value === undefined ? undefined : String(value)
    else row[field] = value
  }
  const properties = () => property.value.map(item => ({ ...item, type: metadata.value.find(field => field.id === item.id)?.valueType?.type }))
  const record = (content: string) => store.state.log.push({ time: Date.now(), content, _time: time.value })
  const runScript = (repeat = false) => {
    const version = generation
    const stream = wsClient.getWebSocket(`virtual-property-debug-${props.id}-${Date.now()}`, '/virtual-property-debug', {
      virtualId, property: props.id, virtualRule: { ...props.virtualRule }, properties: properties(),
      ...(!repeat ? { tags: Object.fromEntries(tag.value.filter(item => item.id).map(item => [item.id, item.current])) } : {}),
    })
    const subscription = stream.subscribe((message: { type: string; payload?: unknown }) => {
      if (version !== generation || repeat) return
      record(JSON.stringify(message.payload) ?? '')
      emit('success', false)
      if (props.virtualRule?.type !== 'window') stopAction()
    }, (reason: Error) => {
      if (version !== generation) return
      error.value = reason?.message || t('ThingModelEditor.saveFailed'); stopAction()
    }, () => {
      if (version !== generation || repeat) return
      record(t('Debug.index.853800-15')); stopAction()
    })
    if (repeat) repeated = subscription
    else primary = subscription
  }
  const beginAction = () => {
    if (!property.value.length || property.value.some(item => !item.id || !(definedValue(item.current) || definedValue(item.last)))) {
      onlyMessage(t('Debug.index.853800-18'), 'warning'); return
    }
    if (!props.virtualRule?.script) { onlyMessage(t('Debug.index.853800-14'), 'warning'); return }
    stopAction(); error.value = ''; isBeginning.value = false; time.value = 0
    timer = setInterval(() => { time.value++ }, 1000)
    try { runScript() } catch (reason) { error.value = reason instanceof Error ? reason.message : t('ThingModelEditor.saveFailed'); stopAction() }
  }
  const runScriptAgain = () => { if (isBeginning.value) return; repeated?.unsubscribe(); try { runScript(true) } catch { stopAction() } }
  const runningState = (index: number, elapsed: number) => props.virtualRule?.windowType === 'time' ? t('Debug.index.853800-16', [elapsed]) : props.virtualRule?.windowType === 'num' ? t('Debug.index.853800-17', [index]) : false
  watch(() => [props.id, props.virtualRule?.script], stopAction)
  onDeactivated(stopAction)
  onScopeDispose(() => { stopAction(); clearAction() })
  return { $t: t, property, tag, headerType, isBeginning, error, logs: computed(() => store.state.log), inputModel,
    getPopupContainer, addInput, removeInput, changeInput, beginAction, stopAction, clearAction, runScriptAgain, runningState }
}
