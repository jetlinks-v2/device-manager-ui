import { unref } from 'vue'
import type { ListProps } from './util'
import { modifyArrayList } from './util'
import { _deploy } from '../../../../../../api/instance'
import { onlyMessage } from '@jetlinks-web-core/utils/comm'
import i18n from '@jetlinks-web-core/locales'
import type { DiagnosticContext } from './useDiagnosticState'
/** 单独运行diagnoseDevice领域检查，沿用现有状态和诊断动作契约。 */
export function useDiagnoseDevice(context: DiagnosticContext) {
  const { instanceStore, time, status, device, list } = context
  const diagnoseDevice = async () => {
    const session = context.session()

    const _device = unref(device)
    if (_device.state?.value === 'online') {
      await (async () => {
        if (!(await context.wait(time))) return
        list.value = modifyArrayList(unref(list), {
          key: 'device',
          name: i18n.global.t('Status.index.565893-34'),
          desc: i18n.global.t('Status.index.565893-35'),
          status: 'success',
          text: i18n.global.t('Status.index.565893-2'),
          info: null,
        })
        return {}
      })()
    } else {
      let item: ListProps | undefined = undefined
      if (_device.state?.value === 'notActive') {
        const activateDevice = async () => {
          const _response = await _deploy(unref(device)?.id || '')
          if (!context.isCurrent(session)) return

          if (_response.success) {
            instanceStore.current.state = { value: 'offline', text: i18n.global.t('Status.index.565893-37') }
            onlyMessage(i18n.global.t('Status.index.565893-6'))
            list.value = modifyArrayList(list.value, {
              key: 'device',
              name: i18n.global.t('Status.index.565893-34'),
              desc: i18n.global.t('Status.index.565893-35'),
              status: 'success',
              text: i18n.global.t('Status.index.565893-2'),
              info: null,
            })
          }
          return _response
        }
        item = {
          key: 'device',
          name: i18n.global.t('Status.index.565893-34'),
          desc: i18n.global.t('Status.index.565893-35'),
          status: 'error',
          text: i18n.global.t('Status.index.565893-3'),
          info: context.presentations.renderInactiveDevice({ activateDevice }),
        }
      } else {
        item = {
          key: 'device',
          name: i18n.global.t('Status.index.565893-34'),
          desc: i18n.global.t('Status.index.565893-35'),
          status: 'success',
          text: i18n.global.t('Status.index.565893-2'),
          info: null,
        }
      }
      await (async () => {
        if (!(await context.wait(time))) return
        if (item) {
          list.value = modifyArrayList(unref(list), item)
        }
        return {}
      })()
    }
  }
  return diagnoseDevice
}
