import type { DiagnosticResponse, DiagnosticGateway } from './diagnostic.types'
import { unref } from 'vue'
import type { ListProps } from './util'
import { modifyArrayList } from './util'
import { startNetwork, queryDeviceAccessDetail } from '../../../../../../api/instance'
import { onlyMessage } from '@jetlinks-web-core/utils/comm'
import i18n from '@jetlinks-web-core/locales'
import type { DiagnosticContext } from './useDiagnosticState'
/** 单独运行diagnoseNetwork领域检查，沿用现有状态和诊断动作契约。 */
export function useDiagnoseNetwork(context: DiagnosticContext) {
  const { time, status, device, gateway, list } = context
  const diagnoseNetwork = async () => {
    const session = context.session()

    if (unref(device).state?.value === 'online') {
      await (async () => {
        if (!(await context.wait(time))) return
        list.value = modifyArrayList(unref(list), {
          key: 'network',
          name: i18n.global.t('Status.index.565893-0'),
          desc: i18n.global.t('Status.index.565893-1'),
          status: 'success',
          text: i18n.global.t('Status.index.565893-2'),
          info: null,
        })
        return {}
      })()
    } else {
      const _device = unref(device)
      if (_device.accessId) {
        const response: DiagnosticResponse<DiagnosticGateway> = await queryDeviceAccessDetail(_device.id)
        if (!context.isCurrent(session)) return

        if (response.status === 200) {
          gateway.value = response.result
          const address = response.result?.channelInfo?.addresses || []
          const _label = address.some((i: { health?: number }) => i.health === -1)
          const __label = address.every((i: { health?: number }) => i.health === 1)
          const health = _label ? -1 : __label ? 1 : 0
          let _item: ListProps | undefined = undefined
          if (health === 1) {
            _item = {
              key: 'network',
              name: i18n.global.t('Status.index.565893-0'),
              desc: i18n.global.t('Status.index.565893-1'),
              status: 'success',
              text: i18n.global.t('Status.index.565893-2'),
              info: null,
            }
          } else {
            const startChannel = async () => {
              const _response = await startNetwork(unref(gateway)?.channelId || '')
              if (!context.isCurrent(session)) return

              if (_response.success) {
                onlyMessage(i18n.global.t('Status.index.565893-6'))
                list.value = modifyArrayList(list.value, {
                  key: 'network',
                  name: i18n.global.t('Status.index.565893-0'),
                  desc: i18n.global.t('Status.index.565893-1'),
                  status: 'success',
                  text: i18n.global.t('Status.index.565893-2'),
                  info: null,
                })
              }
              return _response
            }
            _item = {
              key: 'network',
              name: i18n.global.t('Status.index.565893-0'),
              desc: i18n.global.t('Status.index.565893-1'),
              status: 'error',
              text: i18n.global.t('Status.index.565893-3'),
              info:
                health === -1
                  ? context.presentations.renderUnhealthyNetwork({ startChannel })
                  : context.presentations.renderUnavailableNetwork({}),
            }
          }
          await (async () => {
            if (!(await context.wait(time))) return
            if (_item) {
              list.value = modifyArrayList(list.value, _item)
            }
            return {}
          })()
        } else {
          onlyMessage(i18n.global.t('Status.index.565893-10'), 'error')
        }
      } else {
        onlyMessage(i18n.global.t('Status.index.565893-11'), 'error')
      }
    }
  }
  return diagnoseNetwork
}
