import { detail, queryDetailList } from '../../../../api/product'

/** 编辑仅加载提交需要的字段，避免借用共享详情 Store 和设备数量统计。 */
export async function loadProductEditSource(id: string) {
  const [product, aggregate] = await Promise.all([detail(id), queryDetailList({ pageSize: 1, terms: [{ column: 'id', value: id }] })])
  if (product.status !== 200 || aggregate.status !== 200) throw new Error('product-edit-source')
  return { ...aggregate.result?.data?.[0], ...product.result }
}
