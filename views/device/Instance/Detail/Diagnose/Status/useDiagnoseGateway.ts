import type { DiagnosticResponse, DiagnosticGateway, DiagnosticConfiguration } from './diagnostic.types'
import { unref } from 'vue'
import type { ListProps } from './util'
import { modifyArrayList } from './util'
import { startGateway, getGatewayDetail, queryDeviceAccessDetail } from '../../../../../../api/instance'
import { onlyMessage } from '@jetlinks-web-core/utils/comm'
import i18n from '@jetlinks-web-core/locales'
import type { DiagnosticContext } from './useDiagnosticState'
/** 单独运行diagnoseGateway领域检查，沿用现有状态和诊断动作契约。 */
export function useDiagnoseGateway(context: DiagnosticContext) {
  const { props, time, status, device, gateway, configuration, list, manualInspection } = context
  const diagnoseGateway = async () => {
    const session = context.session()

    const desc =
      props.providerType && ['child-device', 'cloud'].includes(props.providerType)
        ? i18n.global.t('Status.index.565893-12')
        : i18n.global.t('Status.index.565893-13')
    if (unref(device).state.value === 'online') {
      await (async () => {
        if (!(await context.wait(time))) return
        list.value = modifyArrayList(list.value, {
          key: 'gateway',
          name: i18n.global.t('Status.index.565893-14'),
          desc: desc,
          status: 'success',
          text: i18n.global.t('Status.index.565893-2'),
          info: null,
        })
        return {}
      })()
    } else {
      let _item: ListProps | undefined = undefined
      if (!unref(gateway)?.id) {
        const accessId = unref(device)?.accessId
        if (accessId) {
          const response: DiagnosticResponse<DiagnosticGateway> = await queryDeviceAccessDetail(unref(device).id)
          if (!context.isCurrent(session)) return

          if (response.status === 200) {
            gateway.value = response.result
            if (response.result?.enabled) {
              if (props.providerType === 'cloud' || unref(device)?.accessProvider === 'gb28181-2016') {
                const inspectConfiguration = async () => {
                  const config: DiagnosticResponse<DiagnosticConfiguration> = await getGatewayDetail(
                    response.result?.id || '',
                  )
                  if (!context.isCurrent(session)) return

                  if (config.status === 200) {
                    manualInspection({
                      type: props.providerType,
                      key: `gateway`,
                      name: i18n.global.t('Status.index.565893-14'),
                      desc: desc,
                      data: { name: `${unref(device)?.accessProvider}配置` },
                      configuration: { ...config.result },
                    })
                  }
                }
                const confirmConfiguration = () => {
                  list.value = modifyArrayList(list.value, {
                    key: 'gateway',
                    name: i18n.global.t('Status.index.565893-14'),
                    desc: desc,
                    status: 'success',
                    text: i18n.global.t('Status.index.565893-2'),
                    info: null,
                  })
                }
                _item = {
                  key: 'gateway',
                  name: i18n.global.t('Status.index.565893-14'),
                  desc: desc,
                  status: 'warning',
                  text: i18n.global.t('Status.index.565893-15'),
                  info: context.presentations.renderGatewayConfigurationWarning({
                    inspectConfiguration,
                    confirmConfiguration,
                  }),
                }
              } else {
                _item = {
                  key: 'gateway',
                  name: i18n.global.t('Status.index.565893-14'),
                  desc: desc,
                  status: 'success',
                  text: i18n.global.t('Status.index.565893-2'),
                  info: null,
                }
              }
            } else {
              const activateGateway = async () => {
                const _response = await startGateway(unref(device).accessId || '')
                if (!context.isCurrent(session)) return

                if (_response.status === 200) {
                  onlyMessage(i18n.global.t('Status.index.565893-6'))
                  list.value = modifyArrayList(list.value, {
                    key: 'gateway',
                    name: i18n.global.t('Status.index.565893-14'),
                    desc: desc,
                    status: 'success',
                    text: i18n.global.t('Status.index.565893-2'),
                    info: null,
                  })
                }
                return _response
              }
              _item = {
                key: 'gateway',
                name: i18n.global.t('Status.index.565893-14'),
                desc: desc,
                status: 'error',
                text: i18n.global.t('Status.index.565893-3'),
                info: context.presentations.renderInactiveGateway({ activateGateway }),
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
            {
              i18n.global.t('Status.index.565893-10')
            }
          }
        } else {
          onlyMessage(i18n.global.t('Status.index.565893-11'), 'error')
        }
      } else {
        if (unref(gateway)?.enabled) {
          if (props.providerType === 'cloud' || unref(device)?.accessProvider === 'gb28181-2016') {
            const inspectConfiguration = async () => {
              const config: DiagnosticResponse<DiagnosticConfiguration> = await getGatewayDetail(
                unref(gateway)?.id || '',
              )
              if (!context.isCurrent(session)) return

              if (config.status === 200) {
                manualInspection({
                  type: props.providerType,
                  key: `gateway`,
                  name: i18n.global.t('Status.index.565893-14'),
                  desc: desc,
                  data: { name: `${unref(device)?.accessProvider}${i18n.global.t('Status.index.565893-22')}` },
                  configuration: { ...config.result },
                })
              }
            }
            const confirmConfiguration = () => {
              list.value = modifyArrayList(list.value, {
                key: 'gateway',
                name: i18n.global.t('Status.index.565893-14'),
                desc: desc,
                status: 'success',
                text: i18n.global.t('Status.index.565893-2'),
                info: null,
              })
            }
            _item = {
              key: 'gateway',
              name: i18n.global.t('Status.index.565893-14'),
              desc: desc,
              status: 'warning',
              text: i18n.global.t('Status.index.565893-15'),
              info: context.presentations.renderCachedGatewayConfigurationWarning({
                inspectConfiguration,
                confirmConfiguration,
              }),
            }
          } else {
            _item = {
              key: 'gateway',
              name: i18n.global.t('Status.index.565893-14'),
              desc: desc,
              status: 'success',
              text: i18n.global.t('Status.index.565893-2'),
              info: null,
            }
          }
        } else {
          const activateGateway = async () => {
            const _response = await startGateway(unref(device).accessId || '')
            if (!context.isCurrent(session)) return

            if (_response.status === 200) {
              onlyMessage(i18n.global.t('Status.index.565893-6'))
              list.value = modifyArrayList(list.value, {
                key: 'gateway',
                name: i18n.global.t('Status.index.565893-14'),
                desc: desc,
                status: 'success',
                text: i18n.global.t('Status.index.565893-2'),
                info: null,
              })
            }
            return _response
          }
          _item = {
            key: 'gateway',
            name: i18n.global.t('Status.index.565893-14'),
            desc: desc,
            status: 'error',
            text: i18n.global.t('Status.index.565893-3'),
            info: context.presentations.renderInactiveCachedGateway({ activateGateway }),
          }
        }
        await (async () => {
          if (!(await context.wait(time))) return
          if (_item) {
            list.value = modifyArrayList(list.value, _item)
          }
          return {}
        })()
      }
    }
  }
  return diagnoseGateway
}
