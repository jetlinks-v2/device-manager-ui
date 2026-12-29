import { unref } from 'vue'
import type { ListProps } from './util'
import { modifyArrayList } from './util'
import { detail, _deploy } from '../../../../../../api/instance'
import { onlyMessage } from '@jetlinks-web-core/utils/comm'
import i18n from '@jetlinks-web-core/locales'
import type { DiagnosticContext } from './useDiagnosticState'
/** 单独运行diagnoseParentDevice领域检查，沿用现有状态和诊断动作契约。 */
export function useDiagnoseParentDevice(context: DiagnosticContext) {
  const { time, status, device, parent, bindParentVisible, list } = context
  const diagnoseParentDevice = async () => {
    const session = context.session()

    if (unref(device).state.value === 'online') {
      await (async () => {
        if (!(await context.wait(time))) return
        list.value = modifyArrayList(unref(list), {
          key: 'parent-device',
          name: i18n.global.t('Status.index.565893-23'),
          desc: i18n.global.t('Status.index.565893-24'),
          status: 'success',
          text: i18n.global.t('Status.index.565893-2'),
          info: null,
        })
        return {}
      })()
    } else {
      const _device = unref(device)
      if (!_device?.parentId) {
        await (async () => {
          if (!(await context.wait(time))) return
          const selectParent = () => {
            bindParentVisible.value = true
          }
          list.value = modifyArrayList(unref(list), {
            key: 'parent-device',
            name: i18n.global.t('Status.index.565893-23'),
            desc: i18n.global.t('Status.index.565893-24'),
            status: 'error',
            text: i18n.global.t('Status.index.565893-3'),
            info: context.presentations.renderMissingParentDevice({ selectParent }),
          })
          return {}
        })()
      } else {
        let _item: ListProps | undefined = undefined
        const response = await detail(_device?.parentId)
        if (!context.isCurrent(session)) return

        parent.value = response.result
        if (response.status === 200) {
          if (response?.result?.state?.value === 'notActive') {
            const activateParent = async () => {
              const _response = await _deploy(response?.result?.id || '')
              if (!context.isCurrent(session)) return

              if (_response.success) {
                onlyMessage(i18n.global.t('Status.index.565893-6'))
                list.value = modifyArrayList(list.value, {
                  key: 'parent-device',
                  name: i18n.global.t('Status.index.565893-23'),
                  desc: i18n.global.t('Status.index.565893-24'),
                  status: 'success',
                  text: i18n.global.t('Status.index.565893-2'),
                  info: null,
                })
              }
              return _response
            }
            _item = {
              key: 'parent-device',
              name: i18n.global.t('Status.index.565893-23'),
              desc: i18n.global.t('Status.index.565893-24'),
              status: 'error',
              text: i18n.global.t('Status.index.565893-23'),
              info: context.presentations.renderInactiveParentDevice({ activateParent }),
            }
          } else if (response?.result?.state?.value === 'online') {
            _item = {
              key: 'parent-device',
              name: i18n.global.t('Status.index.565893-23'),
              desc: i18n.global.t('Status.index.565893-24'),
              status: 'success',
              text: i18n.global.t('Status.index.565893-2'),
              info: null,
            }
          } else {
            _item = {
              key: 'parent-device',
              name: i18n.global.t('Status.index.565893-23'),
              desc: i18n.global.t('Status.index.565893-24'),
              status: 'error',
              text: i18n.global.t('Status.index.565893-3'),
              info: context.presentations.renderOfflineParentDevice({}),
            }
          }
          await (async () => {
            if (!(await context.wait(time))) return
            if (_item) {
              list.value = modifyArrayList(unref(list), _item)
            }
            return {}
          })()
        }
      }
    }
  }
  return diagnoseParentDevice
}
