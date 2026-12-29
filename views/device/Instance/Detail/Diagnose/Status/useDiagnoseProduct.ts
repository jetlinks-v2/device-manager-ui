import type { ProductItem } from '../../../../Product/typings'
import type { DiagnosticResponse } from './diagnostic.types'
import { unref } from 'vue'
import type { ListProps } from './util'
import { modifyArrayList } from './util'
import { queryProductState } from '../../../../../../api/instance'
import { _deploy as _deployProduct } from '../../../../../../api/product'
import { onlyMessage } from '@jetlinks-web-core/utils/comm'
import i18n from '@jetlinks-web-core/locales'
import type { DiagnosticContext } from './useDiagnosticState'
/** 单独运行diagnoseProduct领域检查，沿用现有状态和诊断动作契约。 */
export function useDiagnoseProduct(context: DiagnosticContext) {
  const { time, status, device, product, list } = context
  const diagnoseProduct = async () => {
    const session = context.session()

    if (unref(device).state?.value === 'online') {
      await (async () => {
        if (!(await context.wait(time))) return
        list.value = modifyArrayList(unref(list), {
          key: 'product',
          name: i18n.global.t('Status.index.565893-30'),
          desc: i18n.global.t('Status.index.565893-31'),
          status: 'success',
          text: i18n.global.t('Status.index.565893-2'),
          info: null,
        })
        return {}
      })()
    } else {
      const _device = unref(device)
      if (_device.productId) {
        const response: DiagnosticResponse<Partial<ProductItem>> = await queryProductState(_device.productId)
        if (!context.isCurrent(session)) return

        if (response.status === 200) {
          product.value = response.result
          let _item: ListProps | undefined = undefined
          const state = response.result?.state
          const activateProduct = async () => {
            const _response = await _deployProduct(unref(device).productId || '')
            if (!context.isCurrent(session)) return

            if (_response.status === 200) {
              onlyMessage(i18n.global.t('Status.index.565893-6'))
              list.value = modifyArrayList(list.value, {
                key: 'product',
                name: i18n.global.t('Status.index.565893-30'),
                desc: i18n.global.t('Status.index.565893-31'),
                status: 'success',
                text: i18n.global.t('Status.index.565893-2'),
                info: null,
              })
            }
            return _response
          }
          _item = {
            key: 'product',
            name: i18n.global.t('Status.index.565893-30'),
            desc: i18n.global.t('Status.index.565893-31'),
            status: state === 1 ? 'success' : 'error',
            text: state === 1 ? i18n.global.t('Status.index.565893-2') : i18n.global.t('Status.index.565893-3'),
            info: state === 1 ? null : context.presentations.renderInactiveProduct({ activateProduct }),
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
  return diagnoseProduct
}
