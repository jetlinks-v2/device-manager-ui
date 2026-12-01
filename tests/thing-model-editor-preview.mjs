import { createApp, h, ref, computed, provide } from 'vue';
import { createI18n } from 'vue-i18n';
import { createPinia } from 'pinia';
import Antd, { Button } from 'ant-design-vue';
import Jetlinks from '@jetlinks-web/components';
import Editor from '../components/ThingModelEditor';
import { useColumns } from '../views/device/components/Metadata/Base/columns';
import zh from '../locales/lang/zh.json';
import en from '../locales/lang/en.json';
import ja from '../locales/lang/ja.json';
import coreZh from '../../../jetlinks-web-core/src/locales/lang/zh.json';
import coreEn from '../../../jetlinks-web-core/src/locales/lang/en.json';
import coreJa from '../../../jetlinks-web-core/src/locales/lang/ja.json';
import 'ant-design-vue/dist/reset.css';
const i18n = createI18n({ legacy: false, flatJson: true, locale: 'zh', messages: { zh: { ...coreZh, ...zh }, en: { ...coreEn, ...en }, ja: { ...coreJa, ...ja } } });
const units = [{ label: '摄氏度 (°C)', value: 'celsius' }, { label: '百分比 (%)', value: 'percent' }];
const property = (id, name, groupId = 'environment', type = 'double') => ({ id, name, valueType: { type, scale: 0, unit: 'celsius' }, expands: { source: 'device', type: ['report'], groupId, groupName: groupId === 'environment' ? '环境' : '电源', custom: { zero: 0, flag: false }, i18nMessages: { name: { en: `${name} · long translated device property`, ja: `${name}・デバイス属性` } } } });
const App = { setup() {
        const unitOptions = ref(units);
        provide('metadata-unit', unitOptions);
        const kind = ref('properties'), scenario = ref('product'), width = ref('100%'), message = ref(''), editor = ref(), fail = ref(false);
        const source = () => kind.value === 'properties' ? [property('temperature', '环境温度'), { ...property('battery', '电池电量', 'power', 'int'), valueType: { type: 'int', unit: 'percent' } }, { ...property('location', '设备安装位置', 'environment', 'string'), valueType: { type: 'string', expands: { maxLength: 0, custom: 'keep' } } }] : kind.value === 'functions' ? [{ id: 'restart', name: '重启设备', async: false, inputs: [], output: {}, expands: {} }] : kind.value === 'events' ? [{ id: 'fault', name: '设备故障', valueType: { type: 'object', properties: [{ id: 'code', name: '故障码', valueType: { type: 'int' }, expands: {} }] }, expands: { level: 'warn' } }] : [{ id: 'position', name: '安装位置', valueType: { type: 'string', expands: {} }, expands: {} }];
        const data = ref(source());
        const context = computed(() => ({ target: scenario.value === 'inherited' ? 'device' : 'product', kind: kind.value, scope: `fixture:${scenario.value}:${kind.value}`, readonly: scenario.value === 'readonly', canAdd: scenario.value !== 'readonly', canEditExisting: scenario.value !== 'readonly', immutableIds: source().map(item=>item.id), unitOptions:unitOptions.value }));
        const allColumns = Object.fromEntries(['properties', 'functions', 'events', 'tags'].map(type => [type, useColumns(data, type, 'product', ref({}), ref({})).columns]));
        const columns = computed(() => allColumns[kind.value].value);
        function load() { data.value = scenario.value === 'empty' ? [] : scenario.value === 'incomplete' ? [{id:'legacy',name:'尚未配置类型和来源',expands:{}}] : source(); if (scenario.value === 'ungrouped')
            data.value.forEach(row => { delete row.expands.groupId; delete row.expands.groupName; }); if (scenario.value === 'inherited')
            data.value[0].expands.isProduct = true; message.value = ''; }
        async function save() { const result = await editor.value?.validate(); if (!result) {
            message.value = '请检查未完成的字段';
            return;
        } if (fail.value) {
            message.value = '模拟保存失败，草稿保留';
            return;
        } editor.value?.accept(); message.value = '组件验证保存成功（未调用业务 API）'; }
        return () => h('main', [
            h('div', { class: 'preview-tools' }, [
                h('select', { 'aria-label': '场景', value: scenario.value, onChange: (e) => { scenario.value = e.target.value; load(); } }, ['product', 'ungrouped', 'inherited', 'empty', 'readonly', 'incomplete'].map(value => h('option', { value }, value))),
                h('select', { 'aria-label': '模型类别', value: kind.value, onChange: (e) => { kind.value = e.target.value; load(); } }, ['properties', 'functions', 'events', 'tags'].map(value => h('option', { value }, value))),
                h('select', { 'aria-label': '语言', value: i18n.global.locale.value, onChange: (e) => i18n.global.locale.value = e.target.value }, ['zh', 'en', 'ja'].map(value => h('option', { value }, value))),
                h('select', { 'aria-label': '容器宽度', value: width.value, onChange: (e) => width.value = e.target.value }, ['100%', '640px', '800px'].map(value => h('option', { value }, value))),
                h('label', [h('input', { type: 'checkbox', 'aria-label': '模拟保存失败', checked: fail.value, onChange: (e) => fail.value = e.target.checked }), '模拟保存失败']),
                h('label', [h('input', { type: 'checkbox', 'aria-label': '单位字典已加载', checked: !!unitOptions.value.length, onChange: e => unitOptions.value = e.target.checked ? units : [] }), '单位字典已加载']),
            ]), h('output', { class: 'preview-summary' }, message.value),
            h('div', { class: 'preview-container', style: { width: width.value } }, [h(Editor, { key: context.value.scope, ref: editor, dataSource: data.value, columns: columns.value, context: context.value, 'onUpdate:dataSource': (value) => data.value = value }, {
                    toolbar: () => h(Button, { onClick: save, 'aria-label': '保存' }, () => '保存'),
                })]),
        ]);
    } };
createApp(App).use(createPinia()).use(Antd).use(Jetlinks).use(i18n).mount('#app');
