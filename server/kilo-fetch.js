import {ProxyAgent} from 'undici';
// Some desktop installations use an OS proxy. Scope it to Kilo traffic.
const dispatcher = process.env.KILO_HTTPS_PROXY ? new ProxyAgent(process.env.KILO_HTTPS_PROXY) : undefined;
export const kiloFetch = (url, options) => fetch(url, {...options, dispatcher});
