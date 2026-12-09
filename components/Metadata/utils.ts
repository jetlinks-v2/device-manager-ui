import type { ColumnType } from 'ant-design-vue/lib/table'
import { omit} from "lodash-es";


type ColumnsFormType = {
    rules: Array<Record<string, any>>,
    watch: Array<string>
}
export type ColumnsType = Array<ColumnType & { form?: ColumnsFormType }>



/**
 * 规则收集器，收集columns中的rules和watch
 * @param columns
 */
export const collectValidateRules = (columns: ColumnsType):  Record<string, any> => {
    const rules = {}

    columns.forEach(item => {
        if (item.form?.rules) {
            let currentLevel: Record<string, any> = rules; // 从最顶层开始构建
            const field = item.form.field || item.dataIndex
            const parts = Array.isArray(field) ? field : field.split(',')

            for (let i = 0; i < parts.length; i++) {
                const part = parts[i] as string;

                if (i === parts.length - 1) {
                    // 这是最深层的叶子节点
                    currentLevel[part] = [...item.form.rules]
                } else {
                    // 这是中间的父节点（例如 'prop1' 或 'type'）
                    if (!currentLevel[part]) {
                        // 如果当前层级还没有这个属性，就把它定义为一个对象
                        currentLevel[part] = { type: 'object', fields: {} };
                    } else if (currentLevel[part].type !== 'object') {
                        // 如果已经存在但不是对象类型，可能是之前被错误定义为叶子节点，修正它
                        console.warn(`Warning: '${parts.slice(0, i + 1).join('.')}' was expected to be an object but has other rules. Overwriting.`);
                        currentLevel[part] = { type: 'object', fields: {} };
                    }
                    // 进入下一层级，继续构建 `fields`
                    currentLevel = currentLevel[part].fields;
                }
            }
        }
    })
    return rules
}

export const handlePureRecord = (record: Record<string, any>) => {
    if (!record) return {}

    // if (record.expands) {
    //     record.expands = omit(record.expands, ['isProduct'])
    // }
    return omit(record, ['__serial', '__index', '__top', '__selected', '__key', '__dataIndex'])
}



// 未设置 width 的弹性列（如标识、名称）最小宽度，保证输入框可用
export const FLEX_COLUMN_MIN_WIDTH = 120
// 固定列未声明 minWidth 时，空间不足最多压缩到原宽度的比例
export const FIXED_COLUMN_SHRINK_RATIO = 0.7

/**
 * 计算列宽与定位，返回新的列对象，不修改入参（否则首次计算出的宽度会被当作固定宽度沿用）。
 * 1. 空间充足：固定列保持 width，剩余空间平分给弹性列；
 * 2. 空间不足：先保证弹性列达到 minWidth（默认 120），再按各固定列可压缩量（width - minWidth）等比压缩固定列；
 * 3. 固定列全部压到下限仍不足时，剩余空间平分给弹性列。
 */
export const handleColumnsWidth = (columns: any[], warpWidth: number): any[] => {
    const available = Math.max(0, Math.floor(Number(warpWidth) || 0))
    const isFlex = (item: any) => !item.width
    const flexMinWidth = (item: any) => item.minWidth ?? FLEX_COLUMN_MIN_WIDTH
    const fixedMinWidth = (item: any) => Math.min(item.width, item.minWidth ?? Math.round(item.width * FIXED_COLUMN_SHRINK_RATIO))

    let fixedTotal = 0
    let flexMinTotal = 0
    let shrinkCapacity = 0
    let flexCount = 0

    columns.forEach(item => {
        if (isFlex(item)) {
            flexCount += 1
            flexMinTotal += flexMinWidth(item)
        } else {
            fixedTotal += item.width
            shrinkCapacity += item.width - fixedMinWidth(item)
        }
    })

    const shortage = Math.max(0, fixedTotal + flexMinTotal - available)
    const shrinkRatio = shrinkCapacity > 0 ? Math.min(1, shortage / shrinkCapacity) : 0

    const widths: number[] = columns.map(item => isFlex(item)
        ? 0
        : Math.round(item.width - (item.width - fixedMinWidth(item)) * shrinkRatio))

    if (flexCount) {
        const fixedUsed = widths.reduce((sum, width) => sum + width, 0)
        const flexSpace = Math.max(0, available - fixedUsed)
        const average = Math.floor(flexSpace / flexCount)
        let lastFlexIndex = -1
        columns.forEach((item, index) => {
            if (isFlex(item)) {
                widths[index] = average
                lastFlexIndex = index
            }
        })
        widths[lastFlexIndex] += flexSpace - average * flexCount
    }

    let left = 0
    return columns.map((item, index) => {
        const column = { ...item, width: widths[index], left }
        left += widths[index]
        return column
    })
}
