import type { DiagnosticResponse, DiagnosticProtocolDefinition } from './diagnostic.types'
import { unref } from 'vue'
import { modifyArrayList, isExit } from './util'
import { queryDeviceConfig } from '../../../../../../api/instance'
import { map } from 'lodash-es'
import i18n from '@jetlinks-web-core/locales'
import type { DiagnosticContext } from './useDiagnosticState'
/** 单独运行diagnoseDeviceAuthConfig领域检查，沿用现有状态和诊断动作契约。 */
export function useDiagnoseDeviceAuthConfig(context: DiagnosticContext) {
  const { time, status, device, configuration, list, manualInspection, jumpDeviceConfig } = context
  const diagnoseDeviceAuthConfig = async () => {
    const session = context.session()

    const _device = unref(device)
    if (_device.id) {
      const response: DiagnosticResponse<DiagnosticProtocolDefinition[]> = await queryDeviceConfig(_device.id)
      if (!context.isCurrent(session)) return

      if (response.status === 200 && response.result.length > 0) {
        configuration.device = response.result
        const _configuration = _device?.configuration || {}
        await Promise.all(
          response.result.map(async (item: { name?: string; properties?: { property: string }[] }, i: number) => {
            const _list = [...list.value]
            if (!map(_list, 'key').includes(`device-auth${i}`)) {
              list.value = modifyArrayList(
                list.value,
                {
                  key: `device-auth${i}`,
                  name: i18n.global.t('Status.index.565893-46', [item?.name]),
                  desc: i18n.global.t('Status.index.565893-47', [item?.name]),
                  status: 'loading',
                  text: i18n.global.t('Status.index.565893-41'),
                  info: null,
                },
                list.value.length,
              )
            }
            const properties = map(item?.properties, 'property')
            if (_device.state?.value === 'online') {
              await (async () => {
                if (!(await context.wait(time))) return
                list.value = modifyArrayList(list.value, {
                  key: `device-auth${i}`,
                  name: i18n.global.t('Status.index.565893-46', [item?.name]),
                  desc: i18n.global.t('Status.index.565893-47', [item?.name]),
                  status: 'success',
                  text: i18n.global.t('Status.index.565893-2'),
                  info: null,
                })
                return {}
              })()
            } else if (
              !isExit(
                properties,
                Object.keys(_configuration).filter((k: string) => !!_configuration[k]),
              )
            ) {
              await (async () => {
                if (!(await context.wait(time))) return
                const openConfiguration = () => {
                  jumpDeviceConfig()
                }
                const confirmConfiguration = () => {
                  list.value = modifyArrayList(list.value, {
                    key: `device-auth${i}`,
                    name: i18n.global.t('Status.index.565893-46', [item?.name]),
                    desc: i18n.global.t('Status.index.565893-47', [item?.name]),
                    status: 'success',
                    text: i18n.global.t('Status.index.565893-2'),
                    info: null,
                  })
                }
                list.value = modifyArrayList(list.value, {
                  key: `device-auth${i}`,
                  name: i18n.global.t('Status.index.565893-46', [item?.name]),
                  desc: i18n.global.t('Status.index.565893-47', [item?.name]),
                  status: 'error',
                  text: i18n.global.t('Status.index.565893-3'),
                  info: context.presentations.renderMissingDeviceAuthentication({
                    openConfiguration,
                    confirmConfiguration,
                  }),
                })
                return {}
              })()
            } else {
              await (async () => {
                if (!(await context.wait(time))) return
                const inspectConfiguration = () => {
                  manualInspection({
                    type: 'device',
                    key: `device-auth${i}`,
                    name: i18n.global.t('Status.index.565893-46', [item?.name]),
                    desc: i18n.global.t('Status.index.565893-47', [item?.name]),
                    data: { ...item },
                    configuration: _configuration,
                    productId: unref(device).productId,
                  })
                }
                const confirmConfiguration = () => {
                  list.value = modifyArrayList(list.value, {
                    key: `device-auth${i}`,
                    name: i18n.global.t('Status.index.565893-46', [item?.name]),
                    desc: i18n.global.t('Status.index.565893-47', [item?.name]),
                    status: 'success',
                    text: i18n.global.t('Status.index.565893-2'),
                    info: null,
                  })
                }
                list.value = modifyArrayList(list.value, {
                  key: `device-auth${i}`,
                  name: i18n.global.t('Status.index.565893-46', [item?.name]),
                  desc: i18n.global.t('Status.index.565893-47', [item?.name]),
                  status: 'warning',
                  text: i18n.global.t('Status.index.565893-15'),
                  info: context.presentations.renderDeviceAuthenticationWarning({
                    inspectConfiguration,
                    item,
                    confirmConfiguration,
                  }),
                })
                return {}
              })()
            }
          }),
        )
      } else {
        return {}
      }
    }
  }
  return diagnoseDeviceAuthConfig
}
