export const MAP_TOOL = {
    'rectangle': 'rectangle',
    'polygon': 'polygon',
    'circle': 'circle',
    'tool': 'tool',
    'district': 'district',
    'geoJson': 'geoJson',
}

export const DISTRICT_LEVEL = 4

/** 旧项目省级为一级，内置目录另含国家层。 */
export function legacyCatalogLevel(level?: number) {
    return level == null ? undefined : level + 1
}
