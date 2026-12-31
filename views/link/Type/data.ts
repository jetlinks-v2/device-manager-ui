import i18n from "@jetlinks-web-core/locales";
export const ParserConfiguration = {
    delimited: '',
    lang: '',
    script: '',
    size: '',
    length: '4',
    offset: undefined,
    little: undefined,
};

export const Configuration = {
    parserType: undefined,
    port: undefined,
    host: undefined,
    publicPort: '',
    publicHost: '',
    remoteHost: '',
    remotePort: '',
    secure: false,
    username: '',
    password: '',
    topicPrefix: '',
    maxMessageSize: 819200,
    certId: undefined,
    privateKeyAlias: '',
    clientId: '',
    parserConfiguration: ParserConfiguration,
};

export const FormStates = {
    name: '',
    type: '',
    shareCluster: true,
    description: '',
    i18nMessages: {},
};

export const FormStates2 = {
    serverId: undefined,
    configuration: Configuration,
};

export const TCPList = [
    'TCP_SERVER',
    'WEB_SOCKET_SERVER',
    'HTTP_SERVER',
    'MQTT_SERVER',
];
export const UDPList = ['UDP', 'COAP_SERVER'];

const VisibleMost = [
    'COAP_SERVER',
    'MQTT_SERVER',
    'WEB_SOCKET_SERVER',
    'TCP_SERVER',
    'UDP',
    'HTTP_SERVER',
];

export const VisibleData = {
    parserType: ['TCP_SERVER'],
    port: VisibleMost,
    host: VisibleMost,
    publicPort: VisibleMost,
    publicHost: VisibleMost,
    serverId: ['MQTT_CLIENT'],
    remoteHost: ['MQTT_CLIENT'],
    remotePort: ['MQTT_CLIENT'],
    secure: ['UDP', 'COAP_SERVER'],
    username: ['MQTT_CLIENT'],
    password: ['MQTT_CLIENT'],
    topicPrefix: ['MQTT_CLIENT'],
    maxMessageSize: ['MQTT_SERVER', 'MQTT_CLIENT'],
    clientId: ['MQTT_CLIENT'],
    delimited: ['DELIMITED'],
    lang: ['SCRIPT'],
    script: ['SCRIPT'],
    size: ['FIXED_LENGTH'],
    length: ['LENGTH_FIELD'],
    offset: ['LENGTH_FIELD'],
    little: ['LENGTH_FIELD'],
};

type TranslateFn = (key: string, ...args: any[]) => string

const defaultTranslate: TranslateFn = (key: string) => i18n.global.t(key)

export const createParserTypeOptions = (t: TranslateFn = defaultTranslate) => [
    { value: 'DIRECT', label: t('Type.data.652947-0') },
    { value: 'DELIMITED', label: t('Type.data.652947-1') },
    { value: 'SCRIPT', label: t('Type.data.652947-2') },
    { value: 'FIXED_LENGTH', label: t('Type.data.652947-3') },
    { value: 'LENGTH_FIELD', label: t('Type.data.652947-4') },
];

export const ParserTypeOptions = createParserTypeOptions();

export const LengthOptions = [
    { value: '1', label: '1' },
    { value: '2', label: '2' },
    { value: '3', label: '3' },
    { value: '4', label: '4' },
    { value: '8', label: '8' },
];

export const createLittleOptions = (t: TranslateFn = defaultTranslate) => [
    { label: t('Type.data.652947-5'), value: 'false' },
    { label: t('Type.data.652947-6'), value: 'true' },
];

export const LittleOptions = createLittleOptions();

export const isVisible = (
    LastName: string,
    dependencies: string | boolean | undefined,
) => VisibleData[LastName as keyof typeof VisibleData]?.includes(String(dependencies ?? '')) ?? false;

export const Validator = {
    regIpv4: new RegExp(
        /^((([01]?[0-9]{1,2})|(2[0-4][0-9])|(25[0-5]))\.){3}(([01]?[0-9]{1,2})|(2[0-4][0-9])|(25[0-5]))$/,
    ),
    regIPv6: new RegExp(/^\s*((([0-9A-Fa-f]{1,4}:){7}([0-9A-Fa-f]{1,4}|:))|(([0-9A-Fa-f]{1,4}:){6}(:[0-9A-Fa-f]{1,4}|((25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3})|:))|(([0-9A-Fa-f]{1,4}:){5}(((:[0-9A-Fa-f]{1,4}){1,2})|:((25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3})|:))|(([0-9A-Fa-f]{1,4}:){4}(((:[0-9A-Fa-f]{1,4}){1,3})|((:[0-9A-Fa-f]{1,4})?:((25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}))|:))|(([0-9A-Fa-f]{1,4}:){3}(((:[0-9A-Fa-f]{1,4}){1,4})|((:[0-9A-Fa-f]{1,4}){0,2}:((25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}))|:))|(([0-9A-Fa-f]{1,4}:){2}(((:[0-9A-Fa-f]{1,4}){1,5})|((:[0-9A-Fa-f]{1,4}){0,3}:((25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}))|:))|(([0-9A-Fa-f]{1,4}:){1}(((:[0-9A-Fa-f]{1,4}){1,6})|((:[0-9A-Fa-f]{1,4}){0,4}:((25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}))|:))|(:(((:[0-9A-Fa-f]{1,4}){1,7})|((:[0-9A-Fa-f]{1,4}){0,5}:((25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}))|:)))(%.+)?\s*$/),
    regDomain: new RegExp(
        // /^https?:\/\/(([a-zA-Z0-9_-])+(\.)?)*(:\d+)?(\/((\.)?(\?)?=?&?[a-zA-Z0-9_-](\?)?)*)*$/i,
        /^(?=.{1,253}$)(?=.*[a-zA-Z])[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/i
    ),
    regOnlyNumber: new RegExp(/^\d+$/),
};

const isValidPort = (port: string): boolean => {
    const portNumber = Number(port);

    return Validator.regOnlyNumber.test(port) && portNumber >= 1 && portNumber <= 65535;
};

const getAddressHost = (value: string): string => {
    if (!value || /\s/.test(value)) {
        return '';
    }

    // 兼容历史配置中误用反斜杠的协议写法，仅用于校验解析，不改写原始配置值。
    const normalizedValue = value.replace(/^(https?):\\+/i, '$1://');
    const addressWithoutProtocol = normalizedValue.replace(/^(https?|ftp):\/\//i, '');
    const hostWithPort = addressWithoutProtocol.split(/[/?#]/)[0];

    if (!hostWithPort) {
        return '';
    }

    if (hostWithPort.startsWith('[')) {
        const bracketEndIndex = hostWithPort.indexOf(']');

        if (bracketEndIndex === -1) {
            return '';
        }

        const host = hostWithPort.slice(1, bracketEndIndex);
        const rest = hostWithPort.slice(bracketEndIndex + 1);

        if (!host || (rest && (!rest.startsWith(':') || !isValidPort(rest.slice(1))))) {
            return '';
        }

        return host;
    }

    const [host, port, ...extraPortSegments] = hostWithPort.split(':');

    if (!host || extraPortSegments.length || (port !== undefined && !isValidPort(port))) {
        return '';
    }

    return host;
};

const validateAddress = (_rule: any, value: string): Promise<any> => {
    return new Promise((resolve, reject) => {
        const address = (value || '').trim();
        const host = getAddressHost(address);

        if (
            Validator.regIpv4.test(address) ||
            Validator.regIPv6.test(address) ||
            Validator.regIpv4.test(host) ||
            Validator.regIPv6.test(host) ||
            Validator.regDomain.test(host)
        ) {
            return resolve('');
        } else {
            return value ? reject(i18n.global.t('Type.data.652947-7')) : resolve('');
        }
    });
};

const sizeValidator = (_rule:any, value: number | string | null | undefined):Promise<any> =>{
    return new Promise((resolve,reject)=>{
        if (value === undefined || value === null || value === '') {
            return resolve('');
        }
        const posReg = /^[0-9]\d*$/;
        const num = Number(value);
        // 38819 可以输入0
        if(posReg.test(String(value)) && num >= 0 && num <=65535 ){
            return resolve('');
        }else {
            return reject(_rule.message);
        }
    })
}

export const createNetworkRules = (t: TranslateFn = defaultTranslate) => ({
    name: [
        {
            required: true,
            message: t('Type.data.652947-8'),
        },
        {
            max: 64,
            message: t('Type.data.652947-9'),
        },
    ],
    type: [
        {
            required: true,
            message: t('Type.data.652947-10'),
        },
    ],
    shareCluster: [
        {
            required: true,
            message: t('Type.data.652947-11'),
        },
    ],
    serverId: [
        {
            required: true,
            message: t('Type.data.652947-12'),
        },
    ],
    host: [
        {
            required: true,
            message: t('Type.data.652947-13'),
        },
    ],
    port: [
        {
            required: true,
            message: t('Type.data.652947-14'),
        },
    ],
    publicHost: [
        {
            required: true,
            message: t('Type.data.652947-15'),
        },
        {
            validator: validateAddress,
            message: t('Type.data.652947-7'),
        },
    ],
    publicPort: [
        {
            required: true,
            message: t('Type.data.652947-16'),
        },
        {
            pattern: Validator.regOnlyNumber,
            message: t('Type.data.652947-17'),
        },
    ],
    remoteHost: [
        {
            required: true,
            message: t('Type.data.652947-18'),
        },
        {
            validator: validateAddress,
            message: t('Type.data.652947-19'),
        },
    ],
    remotePort: [
        {
            required: true,
            message: t('Type.data.652947-20'),
        },
        {
            pattern: Validator.regOnlyNumber,
            message: t('Type.data.652947-17'),
        },
    ],
    clientId: [
        {
            required: true,
            message: t('Type.data.652947-21'),
        },
        {
            max: 64,
            message: t('Type.data.652947-9'),
        },
    ],
    username: [
        {
            required: true,
            message: t('Type.data.652947-22'),
        },
        {
            max: 64,
            message: t('Type.data.652947-9'),
        },
    ],
    password: [
        {
            required: true,
            message: t('Type.data.652947-23'),
        },
        {
            max: 64,
            message: t('Type.data.652947-9'),
        },
    ],
    topicPrefix: [
        {
            max: 64,
            message: t('Type.data.652947-9'),
        },
    ],
    maxMessageSize: [
        {
            required: true,
            message: t('Type.data.652947-24'),
        },
    ],
    secure: [
        {
            required: true,
        },
    ],
    certId: [
        {
            required: true,
            message: t('Type.data.652947-25'),
        },
    ],
    privateKeyAlias: [
        {
            required: true,
            message: t('Type.data.652947-26'),
        },
        {
            max: 64,
            message: t('Type.data.652947-9'),
        },
    ],
    parserType: [
        {
            required: true,
            message: t('Type.data.652947-27'),
        },
    ],
    delimited: [
        {
            required: true,
            message: t('Type.data.652947-28'),
        },
        {
            max: 64,
            message: t('Type.data.652947-9'),
        },
    ],
    lang: [
        {
            required: true,
            message: t('Type.data.652947-29'),
        },
        {
            max: 64,
            message: t('Type.data.652947-9'),
        },
    ],
    script: [
        {
            required: true,
            message: t('Type.data.652947-30'),
        },
    ],
    size: [
        {
            required: true,
            message: t('Type.data.652947-31'),
        },
        {
            validator: sizeValidator,
            message: t('Type.data.652947-32'),
            trigger: 'change',
        },
    ],
    length: [
        {
            required: true,
            message: t('Type.data.652947-33'),
        },
    ],
    offset: [
        {
            pattern: Validator.regOnlyNumber,
            message: t('Type.data.652947-34'),
        },
    ],
    tagsFilter: [
        {
            required: true,
            message: t('Type.data.652947-12'),
        },
        {
          validator: (_rule: any, value: any) => {
            if (!Array.isArray(value) || value.length === 0) {
              return Promise.reject(t('Type.data.652947-12'));
            }
            return Promise.resolve();
          },
        },
    ],
});

export const Rules = createNetworkRules();
