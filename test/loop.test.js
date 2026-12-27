import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { createApp } from '../server/app.js';
import { readConfig } from '../server/config.js';
import { MESSAGES, MIRA_STOPPED, NOT_INDIAN, START } from '../server/messages.js';
import { isSigned, sign } from '../server/signature.js';

// The whole loop, with stand-ins for MicroLearn and Sarvam, and a clock we set.
const SECRET = 'shared-secret';
const LINE_SECRET = 'line-secret';
const ENV = {
  SARVAM_API_KEY: 'test-key',
  SARVAM_ORG_ID: 'my-org',
  SARVAM_WORKSPACE_ID: 'my-workspace',
  SARVAM_APP_ID: 'my-app',
  SARVAM_CONNECTION_ID: 'conn',
  SARVAM_PHONE_NUMBER: '+911234567890',
  SARVAM_PHONE_AGENT_VERSION: '3',
  SARVAM_LINE_WEBHOOK_SECRET: LINE_SECRET,
  MICROLEARN_URL: 'https://microlearn.test',
  MICROLEARN_SECRET: SECRET,
  PUBLIC_URL: 'https://app.test/',
};
const OWNER = '919876543210';
const PROBLEM = 'A customer wants a price.';
const FIVE_PM = Date.parse('2026-12-27T17:00:00+05:30');
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const English = MESSAGES.English;

const servers = [];
after(() => servers.forEach((server) => server.close()));

async function serve({ answers = {}, env = {}, start = FIVE_PM } = {}) {
  let time = start;
  const timers = [];
  const [sent, calls, logged] = [[], [], []];
  const services = {
    understand: () => ({ is_problem: true, problem: PROBLEM, language: 'English' }),
    readTime: () => ({ has_time: true, date: '2026-12-27', time: '18:30' }),
    steps: () => '1. Wrote the price',
    transcript: () => [
      { role: 'assistant', content: 'Hello', language_name: 'English' },
      { role: 'user', content: 'I need a price reply', language_name: 'English' },
    ],
    ring: () => Response.json({ attempt_id: 'a' }),
    send: () => Response.json({ ok: true }),
    ...answers,
  };

  async function fakeFetch(input, options = {}) {
    const url = String(input);
    if (url === 'https://microlearn.test/api/public/sahayak/send') {
      const headers = options.headers;
      assert.ok(isSigned({
        secret: SECRET, seconds: headers['X-Sahayak-Timestamp'], signature: headers['X-Sahayak-Signature'], body: options.body, now: () => time,
      }));
      sent.push(JSON.parse(options.body));
      return services.send();
    }
    if (url === 'https://api.sarvam.ai/v2/chat/completions') {
      const { response_format: format } = JSON.parse(options.body);
      const kind = { owner_message: 'understand', call_time: 'readTime' }[format?.json_schema.name] ?? 'steps';
      const answer = services[kind]();
      if (answer instanceof Response) return answer;
      const content = typeof answer === 'string' ? answer : JSON.stringify(answer);
      return Response.json({ choices: [{ message: { content } }] });
    }
    if (url.endsWith('/outbounds')) {
      calls.push(JSON.parse(options.body));
      return services.ring();
    }
    if (url.startsWith('https://apps.sarvam.ai/api/analytics/v1/my-org/my-workspace/my-app/transcripts/')) {
      const messages = services.transcript(decodeURIComponent(url.split('/transcripts/')[1]));
      return messages instanceof Response ? messages : Response.json({ messages });
    }
    throw new Error(`Unexpected request to ${url}`);
  }

  const server = createApp(readConfig({ ...ENV, ...env }), {
    fetch: fakeFetch,
    now: () => time,
    later: (work, ms) => timers.push({ at: time + ms, work }),
    log: { error: (line) => logged.push(line) },
  });
  servers.push(server);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  async function post(address, body, headers = {}) {
    const response = await fetch(base + address, { method: 'POST', headers, body });
    await wait(30);
    return response.status;
  }
  function signed(address, value, { secret, names, seconds = String(Math.floor(time / 1000)) }) {
    const body = JSON.stringify(value);
    return post(address, body, { [`${names}-Timestamp`]: seconds, [`${names}-Signature`]: sign(secret, seconds, body) });
  }

  let nextId = 0;
  return {
    sent, calls, logged, post,
    receive: (message, options) =>
      signed('/webhooks/microlearn', { id: `m${nextId++}`, from: OWNER, type: 'text', ...message }, { secret: SECRET, names: 'X-Sahayak', ...options }),
    lineCall: (value, options) =>
      signed('/webhooks/mira-line', { user_phone_number: `+${OWNER}`, interaction_id: '20261227/line-1', ...value }, { secret: LINE_SECRET, names: 'Sarvam', ...options }),
    /** What Sarvam posts when the last call is over. */
    endCall: (result) =>
      post(new URL(calls.at(-1).webhook_config.url).pathname, JSON.stringify({ status: 'connected', interaction_id: '20261227/call-1', ...result })),
    /** Move the clock on, and run what was due. */
    async pass(ms) {
      time += ms;
      for (let due; (due = timers.findIndex(({ at }) => at <= time)) >= 0; ) {
        timers.splice(due, 1)[0].work();
        await wait(30);
      }
    },
  };
}

const bodyOf = ({ payload }) => payload.text?.body ?? payload.interactive.body.text;
const buttonsOf = ({ payload }) => payload.interactive.action.buttons.map(({ reply }) => reply);
const tap = (message, title) => ({ type: 'interactive', replyId: buttonsOf(message).find((reply) => reply.title === title).id });

test('WhatsApp to call and back: problem, time, call, steps, "did it work?"', async () => {
  const { sent, calls, receive, pass, endCall } = await serve();
  await receive({ text: 'MIRA' });
  assert.equal(bodyOf(sent[0]), START);
  assert.deepEqual([sent[0].to, sent[0].awaitsReply], [OWNER, true]);

  await receive({ text: 'so this customer wants a price', name: 'Asha Patil' });
  assert.equal(bodyOf(sent[1]), English.when(PROBLEM));
  assert.deepEqual(buttonsOf(sent[1]).map(({ title }) => title), [English.callNow, English.inAnHour, English.otherTime]);
  assert.ok(buttonsOf(sent[1]).every(({ id }) => id.startsWith('mira:')));

  await receive({ text: 'half past six' });
  assert.match(bodyOf(sent[2]), /Mira will call you today, 6:30\s?pm/i);
  assert.equal(calls.length, 0);

  await pass(89 * MINUTE);
  assert.equal(calls.length, 0);
  await pass(MINUTE);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].user_config.user_phone_number, '+919876543210');
  assert.deepEqual(calls[0].app_config.agent_variables, { owner_name: 'Asha', problem: PROBLEM });
  assert.match(calls[0].webhook_config.url, /^https:\/\/app\.test\/webhooks\/call\/[\w-]{22}$/);
  assert.equal(bodyOf(sent[3]), English.calling);

  await endCall();
  assert.equal(bodyOf(sent[4]), English.summary('1. Wrote the price'));
  assert.equal(bodyOf(sent[5]), English.check);
  await receive(tap(sent[5], English.worked));
  assert.equal(bodyOf(sent[6]), English.workedReply);
  await endCall(); // The same news twice changes nothing.
  assert.equal(sent.length, 7);
});

test('"Call me now" rings once, however often it is tapped', async () => {
  const { sent, calls, receive } = await serve();
  await receive({ text: 'price?' });
  const now = tap(sent[0], English.callNow);
  await receive(now);
  await receive(now);
  assert.equal(calls.length, 1);
});

test('the owner can skip the problem, and tell Mira on the call', async () => {
  const { sent, calls, receive } = await serve();
  await receive({ text: 'hello' });
  await receive({ type: 'interactive', replyId: buttonsOf(sent[0])[0].id });
  assert.equal(bodyOf(sent[1]), MESSAGES.Hindi.whenOnly);
  await receive(tap(sent[1], MESSAGES.Hindi.callNow));
  assert.equal(calls[0].app_config.agent_variables.problem, '');
});

test('a booked call can move, be cancelled, or end with STOP', async () => {
  const { sent, calls, receive, pass } = await serve();
  await receive({ text: 'price?' });
  await receive(tap(sent[0], English.inAnHour));
  assert.match(bodyOf(sent[1]), /6:00/);
  await receive(tap(sent[1], English.otherTime));
  assert.equal(bodyOf(sent[2]), English.askTime);
  await receive({ text: '6:30' });
  await pass(HOUR);
  assert.equal(calls.length, 0, 'the first time no longer counts');
  await receive(tap(sent[3], English.cancel));
  assert.equal(bodyOf(sent[4]), English.cancelled);
  await pass(HOUR);
  assert.equal(calls.length, 0);

  await receive({ text: 'price again' });
  await receive(tap(sent[5], English.inAnHour));
  await receive({ text: 'STOP' });
  assert.equal(bodyOf(sent.at(-1)), MIRA_STOPPED);
  await pass(2 * HOUR);
  assert.equal(calls.length, 0);
});

test('a new problem replaces the call that was booked', async () => {
  const { sent, calls, receive, pass } = await serve();
  await receive({ text: 'price?' });
  await receive(tap(sent[0], English.inAnHour));
  await receive({ text: 'something else' });
  await receive(tap(sent[2], English.inAnHour));
  await pass(HOUR);
  assert.equal(calls.length, 1);
});

test('a time that is past, too far away or unreadable is asked again', async () => {
  const times = [
    { has_time: true, date: '2026-12-27', time: '09:00' },
    { has_time: true, date: '2026-12-29', time: '09:00' },
    { has_time: false, date: '', time: '' },
    { has_time: true, date: 'soon', time: 'later' },
    new Response('', { status: 503 }),
    { has_time: true, date: '2026-12-28', time: '11:00' },
  ];
  const { sent, receive } = await serve({ answers: { readTime: () => times.shift() } });
  await receive({ text: 'price?' });
  for (let i = 1; i <= 5; i++) {
    await receive({ text: 'some time' });
    assert.equal(bodyOf(sent[i]), English.badTime);
  }
  await receive({ text: 'tomorrow 11' });
  assert.match(bodyOf(sent[6]), /tomorrow, 11:00/);
});

test('no answer brings the question back, and "not yet" offers another call', async () => {
  const { sent, calls, receive, endCall } = await serve();
  await receive({ text: 'price?' });
  await receive(tap(sent[0], English.callNow));
  await endCall({ status: 'no_answer', interaction_id: null });
  assert.equal(bodyOf(sent[2]), English.noAnswer);
  await receive(tap(sent[2], English.callNow));
  await endCall();
  await receive(tap(sent[5], English.stuck));
  assert.equal(bodyOf(sent[6]), English.againCall);
  await receive(tap(sent[6], English.callNow));
  assert.equal(calls.length, 2, 'two calls an hour is the limit for one number');
  assert.equal(bodyOf(sent[7]), English.busy);
});

test('when Sarvam refuses the call or has no transcript, the owner hears about it', async () => {
  const refused = await serve({ answers: { ring: () => new Response('test-key', { status: 422 }) } });
  await refused.receive({ text: 'price?' });
  await refused.receive(tap(refused.sent[0], English.callNow));
  assert.equal(bodyOf(refused.sent[1]), English.failed);
  assert.doesNotMatch(refused.logged.join(), /test-key|9876543210/);

  const silent = await serve({ answers: { transcript: () => new Response('', { status: 503 }) } });
  await silent.receive({ text: 'price?' });
  await silent.receive(tap(silent.sent[0], English.callNow));
  await silent.endCall();
  await silent.pass(10_000);
  await silent.pass(30_000);
  assert.equal(bodyOf(silent.sent[2]), English.noSteps);
});

test('someone who rings Mira gets their steps on WhatsApp, once', async () => {
  const { sent, lineCall } = await serve();
  assert.equal(await lineCall({}, { secret: 'wrong' }), 401);
  assert.equal(await lineCall({}, { seconds: String(FIVE_PM / 1000 - 600) }), 401);
  assert.equal(sent.length, 0);
  assert.equal(await lineCall(), 200);
  await lineCall();
  assert.deepEqual(sent.map(bodyOf), [English.summary('1. Wrote the price'), English.check]);
  assert.equal(sent[0].to, OWNER);
});

test('a booked call survives a restart, and a late one is asked about', async () => {
  const file = path.join(await mkdtemp(path.join(tmpdir(), 'calls-')), 'data', 'calls.json');
  const env = { DATA_FILE: file };
  const first = await serve({ env });
  await first.receive({ text: 'price?' });
  await first.receive(tap(first.sent[0], English.inAnHour));
  const saved = await readFile(file, 'utf8');

  const second = await serve({ env, start: FIVE_PM + 30 * MINUTE });
  await second.pass(30 * MINUTE);
  assert.equal(second.calls.length, 1);

  await writeFile(file, saved);
  const late = await serve({ env, start: FIVE_PM + 3 * HOUR });
  await late.pass(0);
  assert.equal(late.calls.length, 0);
  assert.equal(bodyOf(late.sent[0]), English.missed);
});

test('only MicroLearn’s signed messages count', async () => {
  const { sent, receive, post } = await serve();
  assert.equal(await receive({ text: 'MIRA' }, { secret: 'wrong' }), 401);
  assert.equal(await receive({ text: 'MIRA' }, { seconds: String(FIVE_PM / 1000 - 600) }), 401);
  assert.equal(await post('/webhooks/microlearn', '{}'), 401);
  assert.equal(await receive({ from: 'nobody' }), 400);
  assert.equal(await post(`/webhooks/call/${'x'.repeat(22)}`, '{"status":"connected"}'), 200);
  assert.equal(sent.length, 0);
  const off = await serve({ env: { MICROLEARN_SECRET: '' } });
  assert.equal(await off.receive({ text: 'MIRA' }), 503);
});

test('voice notes and numbers outside India get a clear answer', async () => {
  const { sent, calls, receive } = await serve();
  await receive({ type: 'audio' });
  assert.equal(bodyOf(sent[0]), MESSAGES.Hindi.cannotListen);
  await receive({ from: '12125550100', text: 'price?' });
  await receive({ from: '12125550100', ...tap(sent[1], English.callNow) });
  assert.equal(bodyOf(sent[2]), NOT_INDIAN);
  assert.equal(calls.length, 0);
});
