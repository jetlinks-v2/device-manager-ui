import { unref } from 'vue'
import type { ListProps } from './util'
import { modifyArrayList } from './util'
import { startNetwork, startGateway, detail, _deploy } from '../../../../../../api/instance'
import { _deploy as _deployProduct } from '../../../../../../api/product'
import { onlyMessage } from '@jetlinks-web-core/utils/comm'
import i18n from '@jetlinks-web-core/locales'
import type { DiagnosticContext } from './useDiagnosticState'
/** 激活恢复与父设备绑定仅通过显式用户意图执行。 */
export function useDiagnosticRecovery(context: DiagnosticContext) {
  const { props, instanceStore, status, device, gateway, parent, product, bindParentVisible, list } = context
  const recoverDevice = async () => {
    const session = context.session()
    let flag: boolean = true
    if (Object.keys(unref(gateway)).length > 0 && !unref(gateway)?.enabled) {
      const resp = await startGateway(unref(device).accessId || '')
      if (!context.isCurrent(session)) return
      if (resp.status === 200) {
        list.value = modifyArrayList(list.value, {
          key: 'gateway',
          name: i18n.global.t('Status.index.565893-14'),
          desc: i18n.global.t('Status.index.565893-13'),
          status: 'success',
          text: i18n.global.t('Status.index.565893-2'),
          info: null,
        })
      } else {
        flag = false
      }
    }
    if (unref(product)?.state !== 1) {
      const resp = await _deployProduct(unref(device).productId || '')
      if (!context.isCurrent(session)) return
      if (resp.status === 200) {
        list.value = modifyArrayList(list.value, {
          key: 'product',
          name: i18n.global.t('Status.index.565893-30'),
          desc: i18n.global.t('Status.index.565893-31'),
          status: 'success',
          text: i18n.global.t('Status.index.565893-2'),
          info: null,
        })
      } else {
        flag = false
      }
    }
    if (unref(device)?.state?.value === 'notActive') {
      const resp = await _deploy(unref(device)?.id || '')
      if (!context.isCurrent(session)) return
      if (resp.status === 200) {
        unref(device).state = { value: 'offline', text: i18n.global.t('Status.index.565893-37') }
        list.value = modifyArrayList(list.value, {
          key: 'device',
          name: i18n.global.t('Status.index.565893-34'),
          desc: i18n.global.t('Status.index.565893-35'),
          status: 'success',
          text: i18n.global.t('Status.index.565893-2'),
          info: null,
        })
      } else {
        flag = false
      }
    }
    if (props.providerType === 'network' || props.providerType === 'child-device') {
      const address = unref(gateway)?.channelInfo?.addresses || []
      const _label = address.some((i: { health?: number }) => i.health === -1)
      const __label = address.every((i: { health?: number }) => i.health === 1)
      const health = _label ? -1 : __label ? 1 : 0
      if (health === -1 && unref(gateway)?.channelId) {
        const res = await startNetwork(unref(gateway)?.channelId || '')
        if (!context.isCurrent(session)) return
        if (res.status === 200) {
          list.value = modifyArrayList(list.value, {
            key: 'network',
            name: i18n.global.t('Status.index.565893-0'),
            desc: i18n.global.t('Status.index.565893-1'),
            status: 'success',
            text: i18n.global.t('Status.index.565893-2'),
            info: null,
          })
        } else {
          flag = false
        }
      }
    }
    if (props.providerType === 'child-device' && unref(device)?.parentId) {
      if (unref(parent)?.state?.value === 'notActive') {
        const resp = await _deploy(unref(device)?.parentId || '')
        if (!context.isCurrent(session)) return
        if (resp.status === 200) {
          list.value = modifyArrayList(list.value, {
            key: 'parent-device',
            name: i18n.global.t('Status.index.565893-23'),
            desc: i18n.global.t('Status.index.565893-24'),
            status: 'success',
            text: i18n.global.t('Status.index.565893-2'),
            info: null,
          })
        } else {
          flag = false
        }
      }
    }
    if (flag) {
      onlyMessage(i18n.global.t('Status.index.565893-6'))
    }
  }
  const bindParent = async (parentId: string) => {
    const session = context.session()
    let item: ListProps | undefined = undefined
    const response = await detail(parentId)
    if (!context.isCurrent(session)) return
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
        item = {
          key: 'parent-device',
          name: i18n.global.t('Status.index.565893-23'),
          desc: i18n.global.t('Status.index.565893-24'),
          status: 'error',
          text: i18n.global.t('Status.index.565893-3'),
          info: context.presentations.renderBoundInactiveParentDevice({ activateParent }),
        }
      } else if (response?.result?.state?.value === 'online') {
        item = {
          key: 'parent-device',
          name: i18n.global.t('Status.index.565893-23'),
          desc: i18n.global.t('Status.index.565893-24'),
          status: 'success',
          text: i18n.global.t('Status.index.565893-2'),
          info: null,
        }
      } else {
        item = {
          key: 'parent-device',
          name: i18n.global.t('Status.index.565893-23'),
          desc: i18n.global.t('Status.index.565893-24'),
          status: 'error',
          text: i18n.global.t('Status.index.565893-3'),
          info: context.presentations.renderBoundOfflineParentDevice({}),
        }
      }
      if (item) {
        list.value = modifyArrayList(unref(list), item)
      }
      instanceStore.current.parentId = parentId
      bindParentVisible.value = false
    }
  }
  return { recoverDevice, bindParent }
}
