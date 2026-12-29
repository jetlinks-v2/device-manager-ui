import type { DiagnosticPresentations } from './diagnosticPresentations'
import { watch, unref, onActivated } from 'vue'
import { networkInitList, childInitList, cloudInitList, mediaInitList } from './util'
import { uniq, map } from 'lodash-es'
import { onlyMessage } from '@jetlinks-web-core/utils/comm'
import i18n from '@jetlinks-web-core/locales'
import { useDiagnosticState } from './useDiagnosticState'
import type { DiagnosticProps, DiagnosticEmit } from './diagnostic.types'
import { useDiagnoseNetwork } from './useDiagnoseNetwork'
import { useDiagnoseGateway } from './useDiagnoseGateway'
import { useDiagnoseParentDevice } from './useDiagnoseParentDevice'
import { useDiagnoseProduct } from './useDiagnoseProduct'
import { useDiagnoseDevice } from './useDiagnoseDevice'
import { useDiagnoseProductAuthConfig } from './useDiagnoseProductAuthConfig'
import { useDiagnoseDeviceAuthConfig } from './useDiagnoseDeviceAuthConfig'
import { useDiagnoseOnenet } from './useDiagnoseOnenet'
import { useDiagnoseCTWing } from './useDiagnoseCTWing'
import { useDiagnoseNetworkOtherConfig } from './useDiagnoseNetworkOtherConfig'
/** 按接入方式串行协调独立检查，页面只消费诊断状态。 */
export function useDiagnosticWorkspace(
  props: Readonly<DiagnosticProps>,
  emit: DiagnosticEmit,
  presentations: DiagnosticPresentations,
) {
  const context = useDiagnosticState(props, emit, presentations)
  const { instanceStore, status, error, device, list } = context
  const diagnoseNetwork = useDiagnoseNetwork(context)
  const diagnoseGateway = useDiagnoseGateway(context)
  const diagnoseParentDevice = useDiagnoseParentDevice(context)
  const diagnoseProduct = useDiagnoseProduct(context)
  const diagnoseDevice = useDiagnoseDevice(context)
  const diagnoseProductAuthConfig = useDiagnoseProductAuthConfig(context)
  const diagnoseDeviceAuthConfig = useDiagnoseDeviceAuthConfig(context)
  const diagnoseOnenet = useDiagnoseOnenet(context)
  const diagnoseCTWing = useDiagnoseCTWing(context)
  const diagnoseNetworkOtherConfig = useDiagnoseNetworkOtherConfig(context)
  let runningSession = -1
  const handleSearch = async () => {
    context.cancel()
    const currentSession = (runningSession = context.session())
    error.value = ''
    try {
      emit('percentChange', 0)
      emit('countChange', 0)
      emit('stateChange', 'loading')
      status.value = 'loading'
      const { providerType } = props
      let arr: (() => Promise<unknown>)[] = []
      if (providerType === 'network') {
        list.value = [...networkInitList]
        arr = [
          diagnoseNetwork,
          diagnoseGateway,
          diagnoseProduct,
          diagnoseDevice,
          diagnoseProductAuthConfig,
          diagnoseDeviceAuthConfig,
        ]
      } else if (providerType === 'child-device') {
        list.value = [...childInitList]
        arr = [
          diagnoseGateway,
          diagnoseParentDevice,
          diagnoseProduct,
          diagnoseDevice,
          diagnoseProductAuthConfig,
          diagnoseDeviceAuthConfig,
        ]
      } else if (providerType === 'media') {
        list.value = [...mediaInitList]
        arr = [diagnoseGateway, diagnoseProduct, diagnoseDevice]
      } else if (providerType === 'cloud') {
        list.value = [...cloudInitList]
        arr = [diagnoseGateway, diagnoseProduct, diagnoseDevice, diagnoseCTWing, diagnoseOnenet]
      } else if (providerType === 'channel') {
        throw new Error(i18n.global.t('Status.index.565893-65'))
      }
      if (arr.length > 0) {
        for (let i = 0; i < arr.length; i++) {
          await arr[i]()
          if (!context.isCurrent(currentSession)) return
          emit('percentChange')
        }
        emit('percentChange', 100)
        status.value = 'finish'
      } else status.value = 'finish'
    } catch (reason) {
      if (context.isCurrent(currentSession)) {
        error.value = reason instanceof Error ? reason.message : i18n.global.t('Status.index.565893-3')
        list.value = list.value.map((item) =>
          item.status === 'loading' ? { ...item, status: 'error', text: error.value } : item,
        )
        status.value = 'finish'
        emit('stateChange', 'error')
        onlyMessage(error.value, 'error')
      }
    }
  }
  watch(
    () => [props.providerType, instanceStore.current.id],
    ([providerType]) => {
      if (providerType) {
        device.value = instanceStore.current
        handleSearch()
      }
    },
    { deep: true, immediate: true },
  )
  watch(
    () => [list, status],
    () => {
      if (error.value) {
        emit('stateChange', 'error')
      } else if (status.value === 'finish') {
        const _list = uniq(map(unref(list), 'status'))
        if (unref(device).state?.value !== 'online') {
          emit('stateChange', 'error')
          if (_list[0] === 'success' && _list.length === 1) {
            diagnoseNetworkOtherConfig()
          }
        } else {
          emit('stateChange', 'success')
        }
      } else if (status.value === 'loading') {
        const arr = map(unref(list), 'status').filter((i) => i !== 'loading')
        emit('countChange', arr.length)
      }
    },
    { deep: true, immediate: true },
  )
  onActivated(() => {
    if (!context.isCurrent(runningSession)) void handleSearch()
  })
  return { ...context, handleSearch }
}
