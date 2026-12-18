import type { PropType } from 'vue'
import type { MetadataItem } from '@jetlinks-web-core/components/Metadata/types'
import type { LegacyTableColumn } from './legacyTable.types'
interface RowSelection { selectedRowKeys?: Array<string | number>; onSelect?: (record: MetadataItem, selected: boolean) => void }

export const bodyProps = () => ({
    dataSource: {
        type: Array as PropType<MetadataItem[]>,
        default: () => ([])
    },
    columns: {
        type: Array as PropType<LegacyTableColumn[]>,
        default: () => ([])
    },
    cellHeight: {
        type: Number,
        default: 50
    },
    height: {
        type: Number,
        default: 300
    },
    style: {
        type: Object,
        default: () => ({})
    },
    disableMenu: {
        type: Boolean,
        default: true
    },
    rowKey: {
        type: String,
        default: 'id'
    },
    openGroup: {
        type: Boolean,
        default: false
    },
    rowSelection: {
        type: Object as PropType<RowSelection>,
        default: undefined
    }
})
