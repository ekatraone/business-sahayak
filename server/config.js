const CALL_SETTINGS = {
  apiKey: 'SARVAM_API_KEY',
  orgId: 'SARVAM_ORG_ID',
  workspaceId: 'SARVAM_WORKSPACE_ID',
  appId: 'SARVAM_APP_ID',
};

const WHATSAPP_SETTINGS = {
  accessToken: 'WHATSAPP_ACCESS_TOKEN',
  phoneNumberId: 'WHATSAPP_PHONE_NUMBER_ID',
  appSecret: 'WHATSAPP_APP_SECRET',
  verifyToken: 'WHATSAPP_VERIFY_TOKEN',
  publicUrl: 'PUBLIC_URL',
};

function readGroup(env, settings) {
  const values = Object.fromEntries(
    Object.entries(settings).map(([name, variable]) => [name, (env[variable] ?? '').trim()]),
  );
  const missing = Object.entries(settings)
    .filter(([name]) => !values[name])
    .map(([, variable]) => variable);
  return { ...values, missing };
}

function wholeNumber(value, fallback) {
  const number = Number(value);
  return value !== undefined && value !== '' && Number.isInteger(number) && number >= 0
    ? number
    : fallback;
}

export function readConfig(env) {
  const calls = readGroup(env, CALL_SETTINGS);
  const whatsapp = readGroup(env, WHATSAPP_SETTINGS);
  return {
    ...calls,
    appVersion: (env.SARVAM_APP_VERSION ?? '').trim(),
    // Sarvam's docs don't say whether a Voice Agents key also works for its
    // speech and text models, so a second key can be set for those.
    modelsApiKey: (env.SARVAM_MODELS_API_KEY ?? '').trim() || calls.apiKey,
    whatsapp: { ...whatsapp, publicUrl: whatsapp.publicUrl.replace(/\/+$/, '') },
    port: wholeNumber(env.PORT, 3000),
    maxVoiceNotesPerDay: wholeNumber(env.MAX_VOICE_NOTES_PER_DAY, 200),
    maxVoiceNotesPerVisitorPerHour: wholeNumber(env.MAX_VOICE_NOTES_PER_VISITOR_PER_HOUR, 20),
    maxCallsPerDay: wholeNumber(env.MAX_CALLS_PER_DAY, 40),
    maxCallsPerVisitorPerHour: wholeNumber(env.MAX_CALLS_PER_VISITOR_PER_HOUR, 5),
    trustProxyHops: wholeNumber(env.TRUST_PROXY_HOPS, 0),
  };
}
