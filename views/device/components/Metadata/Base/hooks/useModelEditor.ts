import { computed, inject, onActivated, onDeactivated, onUnmounted, provide, ref, toRaw, watch, type ComputedRef } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'
import { Modal } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import { cloneDeep, omit } from 'lodash-es'
import { EventEmitter, getToken, onlyMessage } from '@jetlinks-web/utils'
import { useAuthStore, useMenuStore } from '@jetlinks-web-core/store'
import { useInstanceStore } from '../../../../../../store/instance'
import { useProductStore } from '../../../../../../store/product'
import { saveDeviceVirtualProperty, saveMetric } from '../../../../../../api/instance'
import { saveProductVirtualProperty } from '../../../../../../api/product'
import { asyncUpdateMetadata, updateMetadata } from '../../metadata'
import { useMetadata, useOperateLimits } from './index'
import { useColumns, useSaveUnit } from '../columns'
import { sourceType } from '../utils'
import { isNoCommunity } from '@jetlinks-web-core/utils/utils'
import type { MetadataItem, MetadataType } from '../../../../Product/typings'
import type ThingModelEditor from '../../../../../../components/ThingModelEditor/index.vue'
import type { ThingModelContext, ThingModelSaveStatus } from '../../../../../../components/ThingModelEditor/types'
import type { DeviceMetricsRegistration } from '../components/Properties/usePropertyOtherSettings'

export interface ModelEditorProps {
  target: 'product' | 'device'
  type: MetadataType
  permission?: string | string[] | boolean
  readonly: boolean
}

function isFailedResponse(result?: { success?: boolean; status?: number }) {
  return !result || result.success === false || (!result.success && result.status !== 200)
}

/**
 * 编辑器维护草稿与保存锁。宿主设备与共享 Store 各自提供目标，校验和虚拟属性提交后均需重核。
 * 停用、卸载或切换目标使旧保存失效，离开守卫负责解绑页面和物模型事件。
 */
export function useModelEditor(props: ModelEditorProps) {
  const { t } = useI18n()
  const target = inject<'device' | 'product'>('_metadataType', props.target)
  const expectedDeviceId = inject<ComputedRef<string | undefined>>('_metadataExpectedDeviceId', computed(() => undefined))
  const device = useInstanceStore(),
    product = useProductStore(),
    auth = useAuthStore()
  const { data: metadata, noEdit, productNoEdit } = useMetadata(target, props.type)
  const { data: tags } = useMetadata(target, 'tags')
  const { hasOperate } = useOperateLimits(target)
  const dataSource = ref<MetadataItem[]>([]),
    editor = ref<InstanceType<typeof ThingModelEditor>>()
  const loading = ref(false),
    saveError = ref(''),
    saveStatus = ref<ThingModelSaveStatus>('idle')
  const deviceMetricsHandlers = new Set<DeviceMetricsRegistration>()
  let savedMetadata = ''
  let validating = false
  const lifecycle = { active: true, disposed: false }
  const detail = computed(() => (target === 'device' ? device.current : product.current))
  const scope = computed(() => `${target}:${detail.value?.id || ''}:${props.type}`)
  const authorized = computed(
    () =>
      !props.readonly &&
      (typeof props.permission === 'boolean'
        ? props.permission
        : !!props.permission && auth.hasPermission(props.permission))
  )
  const context = computed<ThingModelContext>(() => ({
    unitOptions:unitOptions.value,
    sourceOptions:sourceType.filter(item=>isNoCommunity || item.value!=='rule'),
    target,
    kind: props.type,
    scope: scope.value,
    readonly: !authorized.value,
    canAdd: authorized.value && !hasOperate('add', props.type),
    canEditExisting: authorized.value && !hasOperate('update', props.type),
    immutableIds: metadata.value.map((item) => item.id).filter((id): id is string => !!id),
    inheritedActionLabel: target === 'device' ? t('ThingModelEditor.goToProduct') : undefined,
    onInheritedAction: target === 'device' ? () => jumpProduct() : undefined,
  }))
  const { columns } = useColumns(dataSource, props.type, target, noEdit, productNoEdit)
  const {unitOptions}=useSaveUnit()
  provide('_tagsDataSource', tags)
  provide('metadataSource', dataSource)
  watch(
    metadata,
    (value) => {
      if (savedMetadata && detail.value.metadata === savedMetadata) return
      savedMetadata = ''
      dataSource.value = cloneDeep(value || []).map((item) => ({
        ...item,
        expands: item.expands || {},
        ...(props.type === 'functions' ? { output: item.output || {} } : {}),
      }))
    },
    { immediate: true }
  )
  watch(scope, () => {
    saveError.value = ''
    saveStatus.value = 'idle'
    deviceMetricsHandlers.clear()
  })

  function registerDeviceMetrics(entry: DeviceMetricsRegistration) {
    deviceMetricsHandlers.add(entry)
    return () => { deviceMetricsHandlers.delete(entry) }
  }

  function markEdited() {
    if (saveStatus.value === 'saved') saveStatus.value = 'idle'
  }

  function dismissSaveError() {
    saveError.value = ''
    if (saveStatus.value === 'error') saveStatus.value = 'idle'
  }

  function discardAll() {
    if (loading.value) return
    editor.value?.discard()
    saveError.value = ''
    saveStatus.value = 'idle'
  }

  function confirmDiscard() {
    if (loading.value || !dirty.value) return
    const count = editor.value?.dirtyCount || 1
    Modal.confirm({
      title: t('ThingModelEditor.discardConfirmTitle'),
      content: t('ThingModelEditor.discardConfirmBody', { count }),
      okText: t('ThingModelEditor.discardConfirmOk'),
      cancelText: t('Save.index.912481-1'),
      okButtonProps: { danger: true },
      onOk: () => discardAll(),
    })
  }

  async function save(next?: () => void) {
    if (!authorized.value || loading.value || validating || !lifecycle.active || lifecycle.disposed) return false
    const saveScope = scope.value,
      snapshot = cloneDeep(detail.value),
      productId = target === 'device' ? device.current.productId : ''
    const validTarget = () => lifecycle.active && !lifecycle.disposed && saveScope === scope.value &&
      (target !== 'device' || !expectedDeviceId.value || snapshot.id === expectedDeviceId.value)
    if (!validTarget()) return false
    validating = true
    let items: MetadataItem[] | false | undefined
    try { items = await editor.value?.validate() }
    finally { validating = false }
    if (!items || !validTarget()) return false
    const savedDraft = cloneDeep(dataSource.value)
    const rules: Record<string, unknown>[] = []
    const rows = items.map((item) => {
      if (item.expands?.virtualRule) {
        const { triggerProperties, ...rule } = item.expands.virtualRule
        rules.push({ triggerProperties, rule, type: rule.type, propertyId: item.id })
      }
      return { ...item, expands: omit(item.expands, ['virtualRule', 'isProduct']) }
    })
    const pendingDeviceMetrics: Array<{ handler: DeviceMetricsRegistration; propertyId: string; metrics: unknown[] }> = []
    if (target === 'device' && props.type === 'properties') {
      for (const handler of deviceMetricsHandlers) {
        if (!handler.isDirty()) continue
        const rawRecord = toRaw(handler.record) as MetadataItem
        if (rawRecord?.expands?.isProduct) continue
        const matched = items.find((item) => item.id && item.id === rawRecord.id)
        if (!matched?.id) continue
        pendingDeviceMetrics.push({
          handler,
          propertyId: matched.id,
          metrics: cloneDeep(matched.expands?.metrics ?? handler.getMetrics()),
        })
      }
    }
    const candidate = updateMetadata(props.type, rows, snapshot)
    loading.value = true
    saveStatus.value = 'saving'
    saveError.value = ''
    try {
      if (rules.length) {
        const result =
          target === 'device'
            ? await saveDeviceVirtualProperty(productId, snapshot.id, rules)
            : await saveProductVirtualProperty(snapshot.id, rules)
        if (isFailedResponse(result)) throw new Error((result as { message?: string })?.message || t('ThingModelEditor.saveFailed'))
      }
      if (!validTarget()) return false
      const result = await asyncUpdateMetadata(target, candidate)
      if (isFailedResponse(result)) throw new Error((result as { message?: string })?.message || t('ThingModelEditor.saveFailed'))
      if (!validTarget()) return false
      for (const entry of pendingDeviceMetrics) {
        const metricResult = await saveMetric(snapshot.id, entry.propertyId, entry.metrics as any)
        if (isFailedResponse(metricResult)) throw new Error((metricResult as { message?: string })?.message || t('ThingModelEditor.settingsApplyFailed'))
        if (!validTarget()) return false
      }
      for (const entry of pendingDeviceMetrics) entry.handler.onCommitted(entry.metrics)
      editor.value?.accept(savedDraft)
      savedMetadata = candidate.metadata
      if (target === 'device') device.setCurrent({ ...device.current, metadata: candidate.metadata })
      else product.setCurrent({ ...product.current, metadata: candidate.metadata })
      saveStatus.value = 'saved'
      onlyMessage(t('Base.Base.640395-17'))
      EventEmitter.emit('MetadataChanged', { type: target, id: snapshot.id })
      next?.()
      return true
    } catch (error) {
      if (validTarget()) {
        saveStatus.value = 'error'
        saveError.value = error instanceof Error ? error.message : t('ThingModelEditor.saveFailed')
      }
      return false
    } finally {
      if (!lifecycle.disposed) loading.value = false
    }
  }
  const dirty = computed(() => !!editor.value?.dirty)
  bindEditorGuards({ dirty, authorized, save, t, lifecycle })
  function importMetadata(value: MetadataItem[]) {
    if (editor.value) editor.value.replace(value)
    else dataSource.value = cloneDeep(value)
    markEdited()
  }
  function jumpProduct() {
    useMenuStore().jumpPage('device/Product/Detail', { params: { id: device.current.productId, tab: 'Device' } })
  }
  return {
    dataSource, editor, loading, saveError, saveStatus, dirty, context, columns, authorized,
    save, discardAll, confirmDiscard, dismissSaveError, markEdited, registerDeviceMetrics, importMetadata, jumpProduct,
  }
}

// 页面离开与缓存生命周期共用同一组监听，停用后旧确认框也不能向已经交接的设备写入。
function bindEditorGuards({ dirty, authorized, save, t, lifecycle }: {
  dirty: ComputedRef<boolean>
  authorized: ComputedRef<boolean>
  save: (next?: () => void) => Promise<boolean>
  t: (key: string) => string
  lifecycle: { active: boolean; disposed: boolean }
}) {
  function beforeLeave(next?: () => void) {
    if (!dirty.value || !authorized.value || !getToken()) {
      next?.()
      return
    }
    const dialog = Modal.confirm({
      content: t('Base.Base.640395-18'),
      okText: t('Base.Base.640395-6'),
      cancelText: t('Base.Base.640395-19'),
      closable: true,
      onOk: async () => {
        if (!(await save(next))) return Promise.reject(new Error(t('ThingModelEditor.saveFailed')))
      },
      onCancel: (event?: { triggerCancel?: boolean }) => {
        // Ant Design passes a close callback to one-argument handlers; close before navigating.
        dialog.destroy()
        if (!event?.triggerCancel) next?.()
      },
    })
  }
  function beforeUnload(event: BeforeUnloadEvent) {
    if (dirty.value) {
      event.preventDefault()
      event.returnValue = ''
    }
  }
  let listening = false
  function listen() {
    if (listening) return
    listening = true
    window.addEventListener('beforeunload', beforeUnload)
    EventEmitter.subscribe(['MetadataTabs'], beforeLeave)
  }
  function stopListening() {
    listening = false
    window.removeEventListener('beforeunload', beforeUnload)
    EventEmitter.unSubscribe(['MetadataTabs'], beforeLeave)
  }
  listen()
  onActivated(() => { lifecycle.active = true; listen() })
  onDeactivated(() => { lifecycle.active = false; stopListening() })
  onBeforeRouteUpdate((_to, _from, next) => beforeLeave(next))
  onBeforeRouteLeave((_to, _from, next) => beforeLeave(next))
  onUnmounted(() => {
    lifecycle.disposed = true
    lifecycle.active = false
    stopListening()
  })
}
