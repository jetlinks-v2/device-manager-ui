import type { DiagnosticResponse, DiagnosticProtocolDefinition } from './diagnostic.types'
import { unref } from 'vue'
import type { ListProps } from './util'
import { modifyArrayList } from './util'
import { queryDeviceConfig } from '../../../../../../api/instance'
import i18n from '@jetlinks-web-core/locales'
import type { DiagnosticContext } from './useDiagnosticState'
/** 单独运行diagnoseCTWing领域检查，沿用现有状态和诊断动作契约。 */
export function useDiagnoseCTWing(context: DiagnosticContext) {
  const { time, status, device, product, configuration, list, manualInspection, jumpDeviceConfig } = context
  const diagnoseCTWing = async () => {
    const session = context.session()

    const _device = unref(device)
    if (_device?.accessProvider === 'Ctwing') {
      const response: DiagnosticResponse<DiagnosticProtocolDefinition[]> = await queryDeviceConfig(_device?.id || '')
      if (!context.isCurrent(session)) return

      configuration.device = response.result
      const _configuration = _device?.configuration || {}
      let item: ListProps | undefined = undefined
      const config = unref(product)?.configuration
      if (
        _device.configuration?.ctwing_imei ||
        _device.configuration?.ctwing_imsi ||
        (config && (config.ctwing_product_id || config.master_key))
      ) {
        const inspectConfiguration = () => {
          manualInspection({
            type: 'device',
            key: `ctwing`,
            name: i18n.global.t('Status.index.565893-52'),
            desc: i18n.global.t('Status.index.565893-53'),
            data: { ...response.result[0] },
            configuration: _configuration,
          })
        }
        const confirmConfiguration = () => {
          list.value = modifyArrayList(list.value, {
            key: `ctwing`,
            name: i18n.global.t('Status.index.565893-52'),
            desc: i18n.global.t('Status.index.565893-53'),
            status: 'success',
            text: i18n.global.t('Status.index.565893-2'),
            info: null,
          })
        }
        item = {
          key: `ctwing`,
          name: i18n.global.t('Status.index.565893-52'),
          desc: i18n.global.t('Status.index.565893-53'),
          status: 'warning',
          text: i18n.global.t('Status.index.565893-15'),
          info: context.presentations.renderCTWingConfigurationWarning({ inspectConfiguration, confirmConfiguration }),
        }
      } else {
        const openConfiguration = () => {
          jumpDeviceConfig()
        }
        const confirmConfiguration = () => {
          list.value = modifyArrayList(list.value, {
            key: `ctwing`,
            name: i18n.global.t('Status.index.565893-52'),
            desc: i18n.global.t('Status.index.565893-53'),
            status: 'success',
            text: i18n.global.t('Status.index.565893-2'),
            info: null,
          })
        }
        item = {
          key: `ctwing`,
          name: i18n.global.t('Status.index.565893-52'),
          desc: i18n.global.t('Status.index.565893-53'),
          status: 'error',
          text: i18n.global.t('Status.index.565893-3'),
          info: context.presentations.renderMissingCTWingConfiguration({ openConfiguration, confirmConfiguration }),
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
  return diagnoseCTWing
}
