import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { LANGUAGES, startCall } from '../public/call.js';

console.error = () => {};

/** Stands in for Sarvam's SDK. It copies its callbacks, not its audio. */
function fakeSdk({ start = async () => {} } = {}) {
  const agents = [];
  const audio = { stops: 0 };
  class ConversationAgent {
    constructor(options) {
      this.options = options;
      this.stops = 0;
      this.closed = new Promise((resolve) => (this.close = resolve));
      agents.push(this);
    }
    start = () => start(this);
    waitForDisconnect = () => this.closed;
    async stop() {
      this.stops += 1;
      this.close();
      await this.options.endCallback();
    }
  }
  class BrowserAudioInterface {
    async stop() {
      audio.stops += 1;
    }
  }
  return { sdk: { ConversationAgent, BrowserAudioInterface, InteractionType: { CALL: 'call' } }, agents, audio };
}

const track = { stopped: false, stop() { this.stopped = true; } };
const microphone = { getUserMedia: async () => ({ getTracks: () => [track] }) };
const noMicrophone = (name) => ({
  getUserMedia: async () => { throw Object.assign(new Error(name), { name }); },
});

function begin(sdk, options = {}) {
  const seen = { statuses: [], lines: [], errors: [] };
  const call = startCall({
    sdk,
    problem: '  A customer asked for the price  ',
    name: ' Asha ',
    language: 'Hindi',
    baseUrl: '/api/sarvam/',
    mediaDevices: microphone,
    goodbyeMs: 5,
    onStatus: (status) => seen.statuses.push(status),
    onLine: (line) => seen.lines.push(line),
    onError: (message) => seen.errors.push(message),
    ...options,
  });
  return { call, seen };
}

test('the agent gets the problem, the name and the language, but no key', async () => {
  const { sdk, agents } = fakeSdk();
  const { call } = begin(sdk);
  await wait(5);
  const { apiKey, baseUrl, config } = agents[0].options;
  assert.equal(apiKey, '');
  assert.equal(baseUrl, '/api/sarvam/');
  assert.equal(config.interaction_type, 'call');
  assert.equal(config.initial_language_name, 'Hindi');
  assert.deepEqual(config.agent_variables, { owner_name: 'Asha', problem: 'A customer asked for the price' });
  assert.equal(track.stopped, true);
  call.hangUp();
});

test('a call shows both sides and ends once after the goodbye', async () => {
  const { sdk, agents } = fakeSdk();
  const { seen } = begin(sdk);
  await wait(5);
  const { stateCallback, transcriptCallback, endCallback } = agents[0].options;
  stateCallback('listening');
  await transcriptCallback({ role: 'bot', content: 'Namaste' });
  await transcriptCallback({ role: 'user', content: 'Hello' });
  await transcriptCallback({ role: 'user', content: ' ' });
  await endCallback();
  agents[0].close();
  await wait(30);
  assert.deepEqual(seen.lines, [{ who: 'agent', text: 'Namaste' }, { who: 'owner', text: 'Hello' }]);
  assert.deepEqual(seen.statuses, ['connecting', 'listening', 'ended']);
  assert.deepEqual(seen.errors, []);
  assert.equal(agents[0].stops, 1);
});

test('without a microphone, no call is started', async () => {
  for (const [name, message] of [['NotAllowedError', /needs your microphone/], ['NotFoundError', /No microphone/], ['NotReadableError', /busy/]]) {
    const { sdk, agents } = fakeSdk();
    const { seen } = begin(sdk, { mediaDevices: noMicrophone(name) });
    await wait(5);
    assert.equal(agents.length, 0);
    assert.match(seen.errors[0], message);
    assert.equal(seen.statuses.at(-1), 'ended');
  }
  const { sdk } = fakeSdk();
  const { seen } = begin(sdk, { mediaDevices: undefined });
  await wait(5);
  assert.match(seen.errors[0], /https/);
});

test('the call limit has its own message', async () => {
  const { sdk } = fakeSdk({ start: async () => { throw Object.assign(new Error('x'), { statusCode: 429 }); } });
  const { seen } = begin(sdk);
  await wait(5);
  assert.match(seen.errors[0], /a lot of calls/);
});

test('a call that never connects gives up', async () => {
  const { sdk, agents } = fakeSdk();
  const { seen } = begin(sdk, { connectTimeoutMs: 10 });
  await wait(30);
  assert.equal(seen.errors.length, 1);
  assert.match(seen.errors[0], /didn’t connect/);
  assert.equal(agents[0].stops, 1);
});

test('a connection that closes before the call begins is an error', async () => {
  const { sdk, agents } = fakeSdk();
  const { seen } = begin(sdk);
  await wait(5);
  agents[0].close();
  await wait(5);
  assert.match(seen.errors[0], /didn’t connect/);
});

test('hanging up while connecting closes the call that opens afterwards', async () => {
  let open;
  const { sdk, agents, audio } = fakeSdk({ start: () => new Promise((resolve) => (open = resolve)) });
  const { call, seen } = begin(sdk);
  await wait(5);
  call.hangUp();
  open();
  await wait(1_600);
  assert.equal(agents[0].stops, 2);
  assert.equal(audio.stops, 1);
  assert.deepEqual(seen.statuses, ['connecting', 'ended']);
  assert.deepEqual(seen.errors, []);
});

test('the agent we ask Sarvam for matches what the page sends', async () => {
  const page = await readFile(new URL('../agent/README.md', import.meta.url), 'utf8');
  const [, message] = page.match(/```text\n([\s\S]*?)\n```/);
  const { sdk, agents } = fakeSdk();
  const { call } = begin(sdk);
  await wait(5);
  call.hangUp();
  for (const name of Object.keys(agents[0].options.config.agent_variables)) {
    assert.match(message, new RegExp(`@${name}\\b`));
  }
  const allowed = message.match(/^Allow (.+?)\./m)[1];
  for (const { name } of LANGUAGES) assert.ok(allowed.includes(name), `${name} is missing`);
});
