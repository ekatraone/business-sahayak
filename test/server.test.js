import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { createApp } from '../server/app.js';
import { readConfig } from '../server/config.js';

const ENV = {
  SARVAM_API_KEY: 'test-key',
  SARVAM_ORG_ID: 'my-org',
  SARVAM_WORKSPACE_ID: 'my-workspace',
  SARVAM_APP_ID: 'my-app',
};
const CALL_PATH = '/api/sarvam/orgs/other/workspaces/other/apps/other/url?interaction_type=call';
const signed = () => Response.json({ url: 'wss://example.test/call', reference_id: 'ref-1', extra: 'x' });

const servers = [];
after(() => servers.forEach((server) => server.close()));

async function serve({ env = {}, ...options } = {}) {
  const server = createApp(readConfig({ ...ENV, ...env }), {
    fetch: async () => signed(),
    log: { error() {} },
    ...options,
  });
  servers.push(server);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${server.address().port}`;
}

test('a call uses the server’s key and agent, whatever the browser asks for', async () => {
  const requests = [];
  const base = await serve({
    env: { SARVAM_APP_VERSION: '3' },
    fetch: async (url, options) => {
      requests.push({ url: String(url), key: options.headers['X-API-Key'] });
      return signed();
    },
  });
  const response = await fetch(base + CALL_PATH, { headers: { 'X-API-Key': 'from-browser' } });

  assert.deepEqual(await response.json(), { url: 'wss://example.test/call', reference_id: 'ref-1' });
  assert.deepEqual(requests, [
    {
      url: 'https://apps.sarvam.ai/api/app-runtime/orgs/my-org/workspaces/my-workspace/apps/my-app/url?interaction_type=call&version=3',
      key: 'test-key',
    },
  ]);
});

test('the browser never receives the key or Sarvam’s error text', async () => {
  const base = await serve({ fetch: async () => new Response('bad key test-key', { status: 401 }) });
  const response = await fetch(base + CALL_PATH);
  assert.equal(response.status, 502);
  assert.doesNotMatch(await response.text(), /test-key/);
});

test('a network failure gives a clear error', async () => {
  const base = await serve({ fetch: async () => { throw new Error('offline'); } });
  assert.equal((await fetch(base + CALL_PATH)).status, 502);
});

test('calls stay off until every Sarvam detail is set', async () => {
  const base = await serve({ env: { SARVAM_APP_ID: ' ' } });
  assert.deepEqual(await (await fetch(`${base}/api/status`)).json(), { ready: false, voiceNotes: true });
  assert.equal((await fetch(base + CALL_PATH)).status, 503);
});

test('another website can’t start calls', async () => {
  const base = await serve();
  const response = await fetch(base + CALL_PATH, { headers: { 'Sec-Fetch-Site': 'cross-site' } });
  assert.equal(response.status, 403);
});

test('a visitor’s hourly limit resets after an hour', async () => {
  let time = 0;
  const base = await serve({ env: { MAX_CALLS_PER_VISITOR_PER_HOUR: '2' }, now: () => time });
  const statuses = [];
  for (let i = 0; i < 3; i++) statuses.push((await fetch(base + CALL_PATH)).status);
  time = 61 * 60 * 1000;
  statuses.push((await fetch(base + CALL_PATH)).status);
  assert.deepEqual(statuses, [200, 200, 429, 200]);
});

test('the daily limit covers all visitors together', async () => {
  const base = await serve({ env: { MAX_CALLS_PER_DAY: '1', TRUST_PROXY_HOPS: '1' } });
  const from = (ip) => fetch(base + CALL_PATH, { headers: { 'X-Forwarded-For': ip } });
  assert.equal((await from('1.1.1.1')).status, 200);
  assert.equal((await from('2.2.2.2')).status, 429);
});

test('behind two proxies, each visitor has their own limit and can’t fake an address', async () => {
  const base = await serve({ env: { MAX_CALLS_PER_VISITOR_PER_HOUR: '1', TRUST_PROXY_HOPS: '2' } });
  const from = async (list) => (await fetch(base + CALL_PATH, { headers: { 'X-Forwarded-For': list } })).status;
  assert.equal(await from('1.1.1.1, 9.9.9.9'), 200);
  assert.equal(await from('2.2.2.2, 9.9.9.9'), 200);
  assert.equal(await from('3.3.3.3, 1.1.1.1, 9.9.9.9'), 429);
});

test('without a proxy, the address list is ignored', async () => {
  const base = await serve({ env: { MAX_CALLS_PER_VISITOR_PER_HOUR: '1' } });
  const from = async (list) => (await fetch(base + CALL_PATH, { headers: { 'X-Forwarded-For': list } })).status;
  assert.equal(await from('1.1.1.1'), 200);
  assert.equal(await from('2.2.2.2'), 429);
});

test('a call that Sarvam refuses doesn’t use up the limit', async () => {
  const answers = [new Response('', { status: 500 }), signed()];
  const base = await serve({ env: { MAX_CALLS_PER_DAY: '1' }, fetch: async () => answers.shift() });
  assert.equal((await fetch(base + CALL_PATH)).status, 502);
  assert.equal((await fetch(base + CALL_PATH)).status, 200);
});

test('the page loads, and files outside the public folder don’t', async () => {
  const base = await serve();
  assert.match(await (await fetch(base)).text(), /Start call/);
  for (const address of ['/.env', '/..%2f.env', '/..%2fpackage.json', '/server/app.js', '/sdk/..%2f..%2f..%2fpackage.json']) {
    assert.equal((await fetch(base + address)).status, 404, address);
  }
  assert.equal((await fetch(`${base}/%zz`)).status, 400);
});

test('SDK imports without a file extension lead to the real file', async () => {
  const sdkDir = await mkdtemp(path.join(tmpdir(), 'sdk-'));
  await mkdir(path.join(sdkDir, 'types'));
  await writeFile(path.join(sdkDir, 'conversation.js'), 'export {}');
  await writeFile(path.join(sdkDir, 'types/index.js'), 'export {}');
  const base = await serve({ sdkDir });
  assert.equal((await fetch(`${base}/sdk/conversation`)).url, `${base}/sdk/conversation.js`);
  assert.equal((await fetch(`${base}/sdk/types`)).url, `${base}/sdk/types/index.js`);
  assert.equal((await fetch(`${base}/sdk/nothing`)).status, 404);
});

const sendNote = (base, options = {}) =>
  fetch(`${base}/api/voice-note`, {
    method: 'POST',
    headers: { 'Content-Type': 'audio/webm;codecs=opus', ...options.headers },
    body: options.body ?? 'sound',
  });

test('a voice note on the page needs only the key, and comes back as text', async () => {
  const asked = [];
  const base = await serve({
    env: { SARVAM_ORG_ID: '', SARVAM_WORKSPACE_ID: '', SARVAM_APP_ID: '' },
    fetch: async (url, { headers, body }) => {
      const file = body.get('file');
      asked.push({ url: String(url), key: headers['api-subscription-key'], name: file.name, type: file.type, text: await file.text() });
      return Response.json({ transcript: ' ग्राहक ने दाम पूछा है ', language_code: 'hi-IN' });
    },
  });
  const response = await sendNote(base);
  assert.deepEqual(await response.json(), { text: 'ग्राहक ने दाम पूछा है', language: 'Hindi' });
  assert.deepEqual(asked, [
    { url: 'https://api.sarvam.ai/speech-to-text', key: 'test-key', name: 'voice-note.webm', type: 'audio/webm', text: 'sound' },
  ]);
});

test('the page’s voice notes are limited, and refused from elsewhere or in another format', async () => {
  let asked = 0;
  const fake = async () => {
    asked += 1;
    return asked === 1 ? new Response('test-key', { status: 403 }) : Response.json({ transcript: 'ok', language_code: 'ta-IN' });
  };
  const base = await serve({ env: { MAX_VOICE_NOTES_PER_VISITOR_PER_HOUR: '1' }, fetch: fake });
  assert.equal((await sendNote(base, { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403);
  assert.equal((await sendNote(base, { headers: { 'Content-Type': 'text/plain' } })).status, 415);
  assert.equal((await sendNote(base, { body: Buffer.alloc(0) })).status, 400);
  assert.equal(asked, 0);

  const refused = await sendNote(base);
  assert.equal(refused.status, 502);
  assert.doesNotMatch(await refused.text(), /test-key/);
  assert.deepEqual(await (await sendNote(base)).json(), { text: 'ok', language: null });
  assert.equal((await sendNote(base)).status, 429);

  const off = await serve({ env: { SARVAM_API_KEY: '' } });
  assert.equal((await sendNote(off)).status, 503);
});
