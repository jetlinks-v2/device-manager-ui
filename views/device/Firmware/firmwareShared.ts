import type { StatusTagStatus } from '@jetlinks-web-core/components';
import type { ConditionFilterTerm } from '@jetlinks-web-core/components/ConditionFilter';

export interface FirmwareApiEnvelope<T = unknown> {
    status?: number;
    success?: boolean;
    message?: string;
    result?: T;
}

/** 统一判断固件相关接口是否业务成功，防止 HTTP 200 且 success=false 误判成功。 */
export function isFirmwareApiSuccess(response?: FirmwareApiEnvelope | null): boolean {
    return Boolean(response && response.status === 200 && response.success !== false);
}

/** 将升级任务或执行记录状态映射为无边框 StatusTag 语义色。 */
export function resolveFirmwareStatusTone(value?: string): StatusTagStatus {
    if (value === 'success' || value === 'successful') return 'success';
    if (value === 'processing') return 'warning';
    if (value === 'failed') return 'error';
    if (value === 'waiting') return 'info';
    if (value === 'canceled') return 'disabled';
    return 'default';
}

/** 判断 ConditionFilter 嵌套条件组中是否包含有效叶条件，避免空分组 [{ terms: [] }] 误触发筛选空态。 */
export function hasConditionLeafTerms(terms?: ConditionFilterTerm[]): boolean {
    return Array.isArray(terms) && terms.some((item) =>
        Array.isArray(item.terms) ? hasConditionLeafTerms(item.terms) : Boolean(item.column),
    );
}
