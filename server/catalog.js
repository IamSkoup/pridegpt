import {kiloFetch} from './kilo-fetch.js';
import {readFileSync} from 'node:fs';
const providers = JSON.parse(readFileSync(new URL('../providers.json', import.meta.url)));
let cached, expires = 0, pending;
export function freeModels(rows) {
  const models = {};
  for (const [family, id] of Object.entries(providers.freeModels)) {
    const m = rows.find(row => row.id === id);
    if (!m?.isFree || !id.endsWith(':free') || !['prompt','completion'].every(k => String(m.pricing?.[k]) === '0')) continue;
    models[family] = {id, contextLength:m.context_length, inputModalities:m.architecture.input_modalities,
      reasoningEfforts:Object.keys(m.opencode?.variants||{}), inputUsdPerMillion:0, outputUsdPerMillion:0};
  }
  return models;
}
export async function catalogue() {
  if (Date.now() < expires) return cached;
  pending ??= kiloFetch(providers.catalogue, {signal:AbortSignal.timeout(10000)}).then(async r => {
    if (!r.ok) throw Error('catalogue');
    const models = freeModels((await r.json()).data);
    cached = models;
    expires = Date.now() + 300000;
    return models;
  }).finally(() => { pending = undefined; });
  try { return await pending; } catch { throw Object.assign(Error('Каталог Kilo временно недоступен'), {status:503}); }
}
