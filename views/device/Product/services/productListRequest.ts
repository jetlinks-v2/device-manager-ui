import type { ConditionFilterTerm } from '@jetlinks-web-core/components/ConditionFilter'
import type { CardBoxAction } from '@jetlinks-web-core/components/CardBox'

export interface ProductListQuery { terms?: ConditionFilterTerm[]; [key: string]: unknown }
export interface ProductListAction extends CardBoxAction { text: string; icon: string; disabled?: boolean; common?: boolean; permission?: string }

import { queryDetailList } from '../../../../api/product'

export function queryProductList(params: Record<string, unknown>, options?: { signal?: AbortSignal }) {
  const config = options?.signal ? { signal: options.signal } : undefined
  return queryDetailList(params, config)
}
