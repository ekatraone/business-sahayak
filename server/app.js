import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCallLimits } from './limits.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const SDK_DIR = path.join(ROOT, 'node_modules/@sarvam/voice-agents-sdk/dist');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
};

// The voice SDK asks for this path when a call starts.
const SIGNED_URL_PATH = /^\/api\/sarvam\/orgs\/[^/]+\/workspaces\/[^/]+\/apps\/[^/]+\/url$/;

function send(res, status, body, headers = {}) {
  res.writeHead(status, {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'microphone=(self)',
    'Content-Security-Policy': "frame-ancestors 'none'",
    'Cache-Control': 'no-cache',
    ...headers,
  });
  res.end(body);
}

function sendJson(res, status, value) {
  send(res, status, JSON.stringify(value), {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
}

async function readFrom(dir, relativePath) {
  const file = path.join(dir, relativePath);
  if (!file.startsWith(dir + path.sep) || !TYPES[path.extname(file)]) return null;
  try {
    return { body: await readFile(file), type: TYPES[path.extname(file)] };
  } catch (error) {
    if (['ENOENT', 'EISDIR', 'ENOTDIR'].includes(error.code)) return null;
    throw error;
  }
}

async function sendFile(res, dir, relativePath) {
  const file = await readFrom(dir, relativePath);
  if (!file) return sendJson(res, 404, { error: 'Not found.' });
  return send(res, 200, file.body, { 'Content-Type': file.type });
}

/**
 * The SDK's files import each other without file extensions ("./conversation"),
 * which a browser can't follow. Redirect each such import to the real file, so
 * that the page can use the SDK without a build step.
 */
async function sendSdkFile(res, sdkDir, relativePath) {
  if (path.extname(relativePath)) return sendFile(res, sdkDir, relativePath);
  for (const candidate of [`${relativePath}.js`, `${relativePath}/index.js`]) {
    if (await readFrom(sdkDir, candidate)) {
      return send(res, 302, '', { Location: `/sdk/${candidate}` });
    }
  }
  return sendJson(res, 404, { error: 'Not found.' });
}

function visitorOf(req, trustProxy) {
  // The last entry is the one that our own hosting provider's proxy added.
  const forwarded = trustProxy && req.headers['x-forwarded-for']?.split(',').at(-1).trim();
  return forwarded || req.socket.remoteAddress;
}

export function createApp(config, { fetch = globalThis.fetch, sdkDir = SDK_DIR, now, log = console } = {}) {
  const limits = createCallLimits({
    perDay: config.maxCallsPerDay,
    perVisitorPerHour: config.maxCallsPerVisitorPerHour,
    now,
  });

  /**
   * Asks Sarvam for a single-use call address. The API key and the agent's
   * details are added here, so the browser never sees the key and can't pick
   * another agent. The audio then goes straight from the browser to Sarvam.
   */
  async function sendSignedUrl(req, res) {
    if (config.missing.length) {
      return sendJson(res, 503, { error: 'Calls are not set up yet.' });
    }
    const site = req.headers['sec-fetch-site'];
    if (site && site !== 'same-origin') {
      return sendJson(res, 403, { error: 'Calls can only start from this page.' });
    }
    const call = limits.take(visitorOf(req, config.trustProxy));
    if (!call.ok) {
      return sendJson(res, 429, { error: 'Too many calls for now.' });
    }

    const { orgId, workspaceId, appId, appVersion } = config;
    const url = new URL(
      `orgs/${encodeURIComponent(orgId)}/workspaces/${encodeURIComponent(workspaceId)}` +
        `/apps/${encodeURIComponent(appId)}/url`,
      config.runtimeUrl,
    );
    url.searchParams.set('interaction_type', 'call');
    if (appVersion) url.searchParams.set('version', appVersion);

    try {
      const upstream = await fetch(url, {
        headers: { 'X-API-Key': config.apiKey },
        signal: AbortSignal.timeout(10_000),
      });
      if (!upstream.ok) {
        log.error(`Sarvam refused to start a call: HTTP ${upstream.status}`);
        call.release();
        return sendJson(res, upstream.status === 429 ? 429 : 502, {
          error: 'Sarvam could not start the call.',
        });
      }
      const { url: callUrl, reference_id: referenceId } = await upstream.json();
      if (!callUrl || !referenceId) throw new Error('Sarvam sent no call address');
      return sendJson(res, 200, { url: callUrl, reference_id: referenceId });
    } catch (error) {
      log.error(`Could not reach Sarvam: ${error.message}`);
      call.release();
      return sendJson(res, 502, { error: 'Sarvam could not be reached.' });
    }
  }

  async function handle(req, res) {
    if (req.method !== 'GET') return sendJson(res, 405, { error: 'Not allowed.' });
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);

    if (pathname === '/api/status') return sendJson(res, 200, { ready: !config.missing.length });
    if (SIGNED_URL_PATH.test(pathname)) return sendSignedUrl(req, res);
    if (pathname.startsWith('/sdk/')) return sendSdkFile(res, sdkDir, pathname.slice('/sdk/'.length));
    return sendFile(res, PUBLIC_DIR, pathname === '/' ? 'index.html' : pathname.slice(1));
  }

  return createServer((req, res) => {
    handle(req, res).catch((error) => {
      if (error instanceof URIError) return sendJson(res, 400, { error: 'Bad address.' });
      log.error(error);
      return sendJson(res, 500, { error: 'Something went wrong.' });
    });
  });
}
