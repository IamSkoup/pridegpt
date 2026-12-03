export function validateRelease(env) {
  if (env.NODE_ENV !== 'production') return;
  if (env.LOCAL_SERVAL === 'true') throw Error('Production requires the remote model gateway');
  if (!env.KILO_API_KEY?.trim()) throw Error('Production gateway is not configured');
  if ((env.KILO_BASE_URL || 'https://ai-gateway.kilo.ai/api/v1').replace(/\/$/, '') !== 'https://ai-gateway.kilo.ai/api/v1') throw Error('Unexpected production gateway');
  if (!env.APP_URL || new URL(env.APP_URL).protocol !== 'https:') throw Error('Production requires an HTTPS origin');
  if (!env.FIREBASE_PROJECT_ID) throw Error('Production requires Firebase');
}
