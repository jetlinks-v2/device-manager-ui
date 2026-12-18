import type { PackageCategory } from './resourcePackageTypes'
import { cloneDeep } from 'lodash-es'
/** 将资源包中的父子分类补入本地分类树，使尚未实际导入的目标分类也能在表单中正确回显。 */
export const mergePackageCategories = (tree: PackageCategory[], categories: PackageCategory[]) => {
  const result = cloneDeep(tree)
  let current = result
  categories.forEach(categoryItem => {
    let item = current.find((node) => node.id === categoryItem.id)
    if (!item) {
      item = { ...categoryItem, children: [] }
      current.push(item)
    }
    item.children = item.children || []
    current = item.children
  })
  return result
}

/** 资源类型与产品设备类型均使用字符串枚举，展示文案不参与提交。 */
export function getEnumValue(value: unknown): string | undefined {
  if (typeof value === 'string') return value
  return value && typeof value === 'object' && 'value' in value && typeof value.value === 'string' ? value.value : undefined
}

/** JSON 导出包含来源环境的审计信息，导入前必须移除，避免覆盖本地的创建与修改记录。 */
export const clearProductAuditFields = (data: Record<string, unknown>) => {
  [
    'creatorId',
    'creatorName',
    'createTime',
    'modifierId',
    'modifierName',
    'modifyTime',
  ].forEach(field => delete data[field])
}

/** 显式按 UTF-8 读取既有 JSON 导出文件，避免浏览器默认编码影响导入。 */
export const readUtf8File = (file: File) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(String(reader.result || ''))
  reader.onerror = () => reject(reader.error)
  reader.readAsText(file, 'UTF-8')
})


export interface PackageSession { next: () => number; current: () => number; accepts: (identity: number) => boolean }
/** 弹窗重开、换文件和关闭都推进会话代次，网络取消不受支持时仍能拒绝旧响应。 */
export function createPackageSession(): PackageSession {
  let generation = 0
  return { next: () => ++generation, current: () => generation, accepts: identity => identity === generation }
}
