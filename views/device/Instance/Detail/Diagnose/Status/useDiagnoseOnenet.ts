import type { DiagnosticResponse, DiagnosticProtocolDefinition } from './diagnostic.types'
import { unref } from 'vue'
import type { ListProps } from './util'
import { modifyArrayList } from './util'
import { queryDeviceConfig } from '../../../../../../api/instance'
import i18n from '@jetlinks-web-core/locales'
import type { DiagnosticContext } from './useDiagnosticState'
/** 单独运行diagnoseOnenet领域检查，沿用现有状态和诊断动作契约。 */
export function useDiagnoseOnenet(context: DiagnosticContext) {
  const { time, status, device, product, configuration, list, manualInspection, jumpDeviceConfig } = context
  const diagnoseOnenet = async () => {
    const session = context.session()

    const _device = unref(device)
    if (_device?.accessProvider === 'OneNet') {
      const response: DiagnosticResponse<DiagnosticProtocolDefinition[]> = await queryDeviceConfig(_device?.id || '')
      if (!context.isCurrent(session)) return

      configuration.device = response.result
      const _configuration = _device?.configuration || {}
      let item: ListProps | undefined = undefined
      if (
        _device.configuration?.onenet_imei ||
        _device.configuration?.onenet_imsi ||
        unref(product)?.configuration?.['api-key']
      ) {
        const inspectConfiguration = () => {
          manualInspection({
            type: 'device',
            key: `onenet`,
            name: i18n.global.t('Status.index.565893-49'),
            desc: i18n.global.t('Status.index.565893-50'),
            data: { ...response.result[0] },
            configuration: _configuration,
          })
        }
        const confirmConfiguration = () => {
          list.value = modifyArrayList(list.value, {
            key: `onenet`,
            name: i18n.global.t('Status.index.565893-49'),
            desc: i18n.global.t('Status.index.565893-50'),
            status: 'success',
            text: i18n.global.t('Status.index.565893-2'),
            info: null,
          })
        }
        item = {
          key: `onenet`,
          name: i18n.global.t('Status.index.565893-49'),
          desc: i18n.global.t('Status.index.565893-50'),
          status: 'warning',
          text: i18n.global.t('Status.index.565893-15'),
          info: context.presentations.renderOneNetConfigurationWarning({ inspectConfiguration, confirmConfiguration }),
        }
      } else {
        const openConfiguration = () => {
          jumpDeviceConfig()
        }
        const confirmConfiguration = () => {
          list.value = modifyArrayList(list.value, {
            key: `onenet`,
            name: i18n.global.t('Status.index.565893-49'),
            desc: i18n.global.t('Status.index.565893-50'),
            status: 'success',
            text: i18n.global.t('Status.index.565893-2'),
            info: null,
          })
        }
        item = {
          key: `onenet`,
          name: i18n.global.t('Status.index.565893-49'),
          desc: i18n.global.t('Status.index.565893-50'),
          status: 'error',
          text: i18n.global.t('Status.index.565893-3'),
          info: context.presentations.renderMissingOneNetConfiguration({ openConfiguration, confirmConfiguration }),
        }
      }
      await (async () => {
        if (!(await context.wait(time))) return
        if (item) {
          list.value = modifyArrayList(list.value, item, list.value.length)
        }
        return {}
      })()
    } else {
      return {}
    }
  }
  return diagnoseOnenet
}
