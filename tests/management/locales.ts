import {createI18n} from 'vue-i18n'
import zh from '../../locales/lang/zh.json'
import en from '../../locales/lang/en.json'
import ja from '../../locales/lang/ja.json'
import coreJa from '../../../../jetlinks-web-core/src/locales/lang/ja.json'
import coreZh from '../../../../jetlinks-web-core/src/locales/lang/zh.json'
import coreEn from '../../../../jetlinks-web-core/src/locales/lang/en.json'
export default createI18n({legacy:false,flatJson:true,locale:'zh',messages:{zh:{...coreZh,...zh},en:{...coreEn,...en},ja:{...coreJa,...ja}}})
