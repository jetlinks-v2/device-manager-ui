import type {
  DiagnosticGateway,
  DiagnosticParent,
  ManualInspectionData,
  DiagnosticAdviceData,
  DiagnosticProtocolDefinition,
} from './diagnostic.types'
import type { ProductItem } from '../../../../Product/typings'
import type { DiagnosticPresentations } from './diagnosticPresentations'
import { onScopeDispose, onDeactivated, onActivated, ref, reactive, unref } from 'vue'
import { modifyArrayList, type ListProps } from './util'
import i18n from '@jetlinks-web-core/locales'
import { useInstanceStore } from '../../../../../../store/instance'
import { useMenuStore } from '@jetlinks-web-core/store/menu'
import type { DiagnosticProps, DiagnosticEmit } from './diagnostic.types'
/** 诊断结果、弹窗及当前实体由一个状态所有者持有。 */
export function useDiagnosticState(
  props: Readonly<DiagnosticProps>,
  emit: DiagnosticEmit,
  presentations: DiagnosticPresentations,
) {
  let generation = 0,
    disposed = false,
    active = true
  const waiting = new Map<ReturnType<typeof setTimeout>, (ready: boolean) => void>()
  function cancel() {
    generation++
    for (const [timer, resolve] of waiting) {
      clearTimeout(timer)
      resolve(false)
    }
    waiting.clear()
  }
  function wait(ms: number) {
    return new Promise<boolean>((resolve) => {
      if (disposed || !active) {
        resolve(false)
        return
      }
      const timer = setTimeout(() => {
        waiting.delete(timer)
        resolve(true)
      }, ms)
      waiting.set(timer, resolve)
    })
  }
  function session() {
    return generation
  }
  function isCurrent(value: number) {
    return !disposed && active && value === generation
  }
  onDeactivated(() => {
    active = false
    cancel()
  })
  onActivated(() => {
    active = true
  })
  onScopeDispose(() => {
    disposed = true
    cancel()
  })
  const instanceStore = useInstanceStore()
  const time = 500
  const status = ref<'loading' | 'finish'>('loading')
  const error = ref('')
  const device = ref(instanceStore.current)
  const gateway = ref<DiagnosticGateway>({})
  const parent = ref<DiagnosticParent>({})
  const product = ref<Partial<ProductItem>>({})
  const artificialVisible = ref<boolean>(false)
  const artificialData = ref<ManualInspectionData>()
  const diagnoseVisible = ref<boolean>(false)
  const diagnoseData = ref<DiagnosticAdviceData>()
  const bindParentVisible = ref<boolean>(false)
  const menuStory = useMenuStore()
  const configuration = reactive<{
    product: DiagnosticProtocolDefinition[]
    device: DiagnosticProtocolDefinition[]
  }>({
    product: [],
    device: [],
  })
  const list = ref<ListProps[]>([])
  const manualInspection = (params: ManualInspectionData) => {
    artificialVisible.value = true
    artificialData.value = params
  }
  const acceptManualInspection = (params: ManualInspectionData) => {
    list.value = modifyArrayList(list.value, {
      key: params.key,
      name: params.name,
      desc: params.desc,
      status: 'success',
      text: i18n.global.t('Status.index.565893-2'),
      info: null,
    })
    artificialVisible.value = false
  }
  const jumpAccessConfig = () => {
    menuStory.jumpPage('device/Product/Detail', {
      params: {
        id: unref(device).productId,
        tab: 'Device',
      },
    })
  }
  const jumpDeviceConfig = () => {
    instanceStore.tabActiveKey = 'Info'
  }
  return {
    props,
    emit,
    presentations,
    wait,
    cancel,
    session,
    isCurrent,
    instanceStore,
    time,
    status,
    error,
    device,
    gateway,
    parent,
    product,
    artificialVisible,
    artificialData,
    diagnoseVisible,
    diagnoseData,
    bindParentVisible,
    menuStory,
    configuration,
    list,
    manualInspection,
    acceptManualInspection,
    jumpAccessConfig,
    jumpDeviceConfig,
  }
}
export type DiagnosticContext = ReturnType<typeof useDiagnosticState>
