import type { TreeNode } from '../utils'

/** 后端运算符和本地属性/标签节点共用的真实树形契约。 */
export interface OperatorItem extends TreeNode {
  code: string
  key?: string
  description?: string
  children?: OperatorItem[]
  isLeaf?: boolean
  type?: string
  i18nMessages?: Record<string, Record<string, string>>
}
