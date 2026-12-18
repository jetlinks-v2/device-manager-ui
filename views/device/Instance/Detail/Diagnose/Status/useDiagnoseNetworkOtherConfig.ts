import type { DiagnosticResponse, DiagnosticAdviceData } from './diagnostic.types'
import { unref } from 'vue'
import { gatewayList } from './util'
import { queryProtocolDetail } from '../../../../../../api/instance'
import { VNode } from 'vue'
import type { DiagnosticContext } from './useDiagnosticState'
/** 单独运行diagnoseNetworkOtherConfig领域检查，沿用现有状态和诊断动作契约。 */
export function useDiagnoseNetworkOtherConfig(context: DiagnosticContext) {
  const { props, emit, status, device, gateway, diagnoseVisible, diagnoseData, configuration, list, jumpAccessConfig } =
    context
  const diagnoseNetworkOtherConfig = async () => {
    const session = context.session()

    if (unref(device).state?.value != 'online') {
      const item: VNode[] = []
      let info: NonNullable<DiagnosticAdviceData['info']> = {
        id: unref(device).id,
      }
      item.push(context.presentations.renderOfflineAdvice({}))
      if (props.providerType === 'network') {
        item.push(context.presentations.renderNetworkAddresses({ gateway }))
        if (
          unref(device)?.protocol &&
          unref(device)?.accessProvider &&
          gatewayList.includes(unref(device).accessProvider as string)
        ) {
          const response: DiagnosticResponse<{ routes?: unknown[] }> = await queryProtocolDetail(
            unref(device).protocol,
            'MQTT',
          )
          if (!context.isCurrent(session)) return

          if (response.status === 200) {
            if ((response.result?.routes || []).length > 0) {
              const openAccessConfiguration = () => {
                jumpAccessConfig()
              }
              item.push(context.presentations.renderConfiguredProtocolRoutes({ openAccessConfiguration, device }))
            } else {
              item.push(context.presentations.renderMissingProtocolRoutes({ device }))
            }
          }
        }
        info = {
          ...info,
          address: unref(gateway)?.channelInfo?.addresses || [],
          config: configuration.device || [],
        }
      } else if (props.providerType === 'child-device') {
        if (unref(device)?.accessProvider === 'gb28181-2016') {
          const address = unref(gateway)?.channelInfo?.addresses?.[0]
          if (address) {
            item.push(context.presentations.renderParentMediaAddress({ address }))
            info = {
              ...info,
              address: [address],
            }
          }
        }
      } else if (props.providerType === 'media') {
        if (unref(device)?.accessProvider === 'gb28181-2016') {
          const address = unref(gateway)?.channelInfo?.addresses?.[0]
          if (address) {
            item.push(context.presentations.renderMediaAddress({ address }))
            info = {
              ...info,
              address: [address],
            }
          }
        }
      } else if (props.providerType === 'cloud') {
        item.push(context.presentations.renderCloudConfigurationAdvice({}))
        item.push(context.presentations.renderCloudRegistrationAdvice({}))
      } else if (props.providerType === 'channel') {
      }
      info = {
        ...info,
        configValue: unref(device)?.configuration || {},
      }
      diagnoseData.value = {
        list: [...item],
        info,
      }
      diagnoseVisible.value = true
    } else {
      emit('stateChange', 'success')
    }
  }
  return diagnoseNetworkOtherConfig
}
