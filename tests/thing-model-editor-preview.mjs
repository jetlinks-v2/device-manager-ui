import { createApp, h, ref, computed, provide, nextTick } from 'vue';
import { createI18n } from 'vue-i18n';
import { createPinia } from 'pinia';
import Antd, { Button, MenuItem } from 'ant-design-vue';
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
import '@jetlinks-web-core/style.css';
const i18n = createI18n({ legacy: false, flatJson: true, locale: 'zh', messages: { zh: { ...coreZh, ...zh }, en: { ...coreEn, ...en }, ja: { ...coreJa, ...ja } } });
const units = [{ label: '摄氏度 (°C)', value: 'celsius' }, { label: '百分比 (%)', value: 'percent' }];
const property = (id, name, groupId = 'environment', type = 'double') => ({ id, name, valueType: { type, scale: 0, unit: 'celsius' }, expands: { source: 'device', type: ['report'], groupId, groupName: groupId === 'environment' ? '环境' : '电源', custom: { zero: 0, flag: false }, i18nMessages: { name: { en: `${name} · long translated device property`, ja: `${name}・デバイス属性` } } } });
const App = { setup() {
        const unitOptions = ref(units);
        provide('metadata-unit', unitOptions);
        const kind = ref('properties'), scenario = ref('product'), width = ref('100%'), size = ref(3), message = ref(''), measurements = ref({}), editor = ref(), fail = ref(false);
        const seed = () => kind.value === 'properties' ? [property('temperature', '环境温度'), { ...property('battery', '电池电量', 'power', 'int'), valueType: { type: 'int', unit: 'percent' } }, { ...property('location', '设备安装位置', 'environment', 'string'), valueType: { type: 'string', expands: { maxLength: 0, custom: 'keep' } } }] : kind.value === 'functions' ? [{id:'setTarget',name:'设置目标温度',async:false,inputs:[{id:'target',name:'目标温度',valueType:{type:'double',unit:'celsius',scale:1},expands:{i18nMessages:{name:{en:'Target temperature',ja:'目標温度'}}}}],output:{type:'boolean',trueText:'成功',trueValue:'true',falseText:'失败',falseValue:'false'},expands:{}}, { id: 'restart', name: '重启设备', async: true, inputs: [], output: {}, expands: {i18nMessages:{name:{en:'Restart the collection controller',ja:'収集コントローラを再起動'}}} }] : kind.value === 'events' ? [{ id: 'fault', name: '设备故障', valueType: { type: 'object', properties: [{ id: 'code', name: '故障码', valueType: { type: 'int' }, expands: {} }] }, expands: { level: 'warn' } }] : [{ id: 'position', name: '安装位置', valueType: { type: 'string', expands: {} }, expands: {} }];
        const source = () => size.value === 3 ? seed() : Array.from({length:size.value}, (_, index) => {
          const item = structuredClone(seed()[index % seed().length]);
          item.id = `point_${index}`; item.name = `测点 ${index}`;
          if (kind.value === 'properties') { item.expands.groupId = `group_${Math.floor(index / 1000)}`; item.expands.groupName = `分组 ${Math.floor(index / 1000)}`; }
          return item;
        });
        const data = ref(source());
        let inputStarted = 0;
        async function measure(operation, started) {
          await nextTick();
          let previous = -1, stable = 0;
          function frame() {
            const mounted=document.querySelectorAll('.model-row').length;
            stable=mounted===previous?stable+1:0; previous=mounted;
            if ((operation==='loadMs' && data.value.length && !mounted) || stable<2) { requestAnimationFrame(frame); return; }
            measurements.value = {...measurements.value, [operation]: Math.round(performance.now()-started),
              rows:data.value.length, mounted,
              shells:document.querySelectorAll('.model-row-shell').length};
          }
          requestAnimationFrame(frame);
        }
        const context = computed(() => ({ target: scenario.value === 'inherited' ? 'device' : 'product', kind: kind.value, scope: `fixture:${scenario.value}:${kind.value}:${size.value}`, readonly: scenario.value === 'readonly', canAdd: scenario.value !== 'readonly', canEditExisting: scenario.value !== 'readonly', immutableIds: source().map(item=>item.id), unitOptions:unitOptions.value }));
        const allColumns = Object.fromEntries(['properties', 'functions', 'events', 'tags'].map(type => [type, useColumns(data, type, 'product', ref({}), ref({})).columns]));
        const columns = computed(() => allColumns[kind.value].value);
        function load() { const started=performance.now(); data.value = scenario.value === 'empty' ? [] : scenario.value === 'incomplete' ? [{id:'legacy',name:'尚未配置类型和来源',expands:{}}] : source(); if (scenario.value === 'ungrouped')
            data.value.forEach(row => { delete row.expands.groupId; delete row.expands.groupName; }); if (scenario.value === 'inherited')
            data.value[0].expands.isProduct = true; message.value = ''; measurements.value = {}; void measure('loadMs',started); }
        async function save() { const started=performance.now(); const result = await editor.value?.validate(); if (!result) {
            message.value = '请检查未完成的字段';
            return;
        } if (fail.value) {
            message.value = '模拟保存失败，草稿保留';
            return;
        } editor.value?.accept(); measurements.value={...measurements.value,savedRows:result.length,savedName:result[0]?.name}; void measure('saveMs',started); message.value = '组件验证保存成功（未调用业务 API）'; }
        return () => h('main', {onInputCapture:()=>inputStarted=performance.now()}, [
            h('div', { class: 'preview-tools' }, [
                h('select', { 'aria-label': '场景', value: scenario.value, onChange: (e) => { scenario.value = e.target.value; load(); } }, ['product', 'ungrouped', 'inherited', 'empty', 'readonly', 'incomplete'].map(value => h('option', { value }, value))),
                h('select', { 'aria-label': '模型类别', value: kind.value, onChange: (e) => { kind.value = e.target.value; load(); } }, ['properties', 'functions', 'events', 'tags'].map(value => h('option', { value }, value))),
                h('select', { 'aria-label': '模型规模', value: size.value, onChange: e => { size.value = Number(e.target.value); load(); } }, [3,1000,10000].map(value => h('option', {value}, String(value)))),
                h('select', { 'aria-label': '语言', value: i18n.global.locale.value, onChange: (e) => i18n.global.locale.value = e.target.value }, ['zh', 'en', 'ja'].map(value => h('option', { value }, value))),
                h('select', { 'aria-label': '容器宽度', value: width.value, onChange: (e) => width.value = e.target.value }, ['100%', '320px', '390px', '640px', '800px', '1280px'].map(value => h('option', { value }, value))),
                h('label', [h('input', { type: 'checkbox', 'aria-label': '模拟保存失败', checked: fail.value, onChange: (e) => fail.value = e.target.checked }), '模拟保存失败']),
                h('label', [h('input', { type: 'checkbox', 'aria-label': '单位字典已加载', checked: !!unitOptions.value.length, onChange: e => unitOptions.value = e.target.checked ? units : [] }), '单位字典已加载']),
            ]), h('output', { class: 'preview-summary' }, message.value), h('output',{class:'preview-performance','aria-label':'性能测量'},JSON.stringify(measurements.value)),
            h('div', { class: 'preview-container', style: { width: width.value } }, [h(Editor, { key: context.value.scope, ref: editor, onSave: save, dataSource: data.value, columns: columns.value, context: context.value, 'onUpdate:dataSource': (value) => { data.value = value; if(inputStarted) {void measure('editMs',inputStarted);inputStarted=0;} } }, {
                    ...(!context.value.readonly ? {'import-options':()=>h(MenuItem,{key:'model',onClick:()=>message.value='导入入口验证，未调用业务 API'},()=>i18n.global.t('ThingModelEditor.importModel'))} : {}),
                    'primary-action': () => context.value.readonly ? undefined : h(Button, { type:'primary',onClick: save, 'aria-label': '保存', 'aria-keyshortcuts':'Control+s Meta+s', title:'保存（Ctrl/⌘+S）' }, () => '保存'),
                })]),
        ]);
    } };
createApp(App).use(createPinia()).use(Antd).use(Jetlinks).use(i18n).mount('#app');
