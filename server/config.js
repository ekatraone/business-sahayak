const REQUIRED = {
  apiKey: 'SARVAM_API_KEY',
  orgId: 'SARVAM_ORG_ID',
  workspaceId: 'SARVAM_WORKSPACE_ID',
  appId: 'SARVAM_APP_ID',
};

function wholeNumber(value, fallback) {
  const number = Number(value);
  return value !== undefined && value !== '' && Number.isInteger(number) && number >= 0
    ? number
    : fallback;
}

export function readConfig(env) {
  const config = {};
  for (const [name, variable] of Object.entries(REQUIRED)) {
    config[name] = (env[variable] ?? '').trim();
  }
  config.missing = Object.entries(REQUIRED)
    .filter(([name]) => !config[name])
    .map(([, variable]) => variable);
  config.appVersion = (env.SARVAM_APP_VERSION ?? '').trim();
  config.runtimeUrl = 'https://apps.sarvam.ai/api/app-runtime/';
  config.port = wholeNumber(env.PORT, 3000);
  config.maxCallsPerDay = wholeNumber(env.MAX_CALLS_PER_DAY, 40);
  config.maxCallsPerVisitorPerHour = wholeNumber(env.MAX_CALLS_PER_VISITOR_PER_HOUR, 5);
  config.trustProxy = env.TRUST_PROXY === '1';
  return config;
}
