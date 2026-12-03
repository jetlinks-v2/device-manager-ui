import i18n from "@jetlinks-web-core/locales";
const entries = [
    ['int', 'Base.columns.448718-33'], ['long', 'Base.columns.448718-34'],
    ['float', 'Base.columns.448718-35'], ['double', 'Base.columns.448718-36'],
    ['string', 'Base.columns.448718-37'], ['boolean', 'Base.columns.448718-38'],
    ['date', 'Base.columns.448718-39'], ['enum', 'Base.columns.448718-40'],
    ['array', 'Base.columns.448718-41'], ['object', 'Base.columns.448718-42'],
    ['file', 'Base.columns.448718-43'], ['password', 'Base.columns.448718-44'],
    ['geoPoint', 'Base.columns.448718-45'],
];
const label = (value:string,key:string,t:(key:string)=>string) => `${value === 'string' ? 'text' : value}(${t(key)})`;
const type = entries.map(([value, key]) => ({
    value,
    get label() { return label(value,key,i18n.global.t); },
}));

export const findTypeItem = (value: string) => {
    return type.find(item => item.value === value)
}

export const getTypeMap = (t:(key:string)=>string=i18n.global.t) => {
    return entries.reduce<Record<string,string>>((prev, [value,key]) => {
        prev[value] = label(value,key,t)
        return prev
    }, {})
}

export default type
