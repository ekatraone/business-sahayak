import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { after, test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { createApp } from '../server/app.js';
import { readConfig } from '../server/config.js';
import { toWhatsApp } from '../server/format.js';
import { MESSAGES, START, STOPPED, TIP } from '../server/messages.js';

const ENV = {
  SARVAM_API_KEY: 'test-key',
  SARVAM_ORG_ID: 'my-org',
  SARVAM_WORKSPACE_ID: 'my-workspace',
  SARVAM_APP_ID: 'my-app',
  WHATSAPP_ACCESS_TOKEN: 'test-token',
  WHATSAPP_PHONE_NUMBER_ID: '111',
  WHATSAPP_APP_SECRET: 'test-secret',
  WHATSAPP_VERIFY_TOKEN: 'test-verify',
  PUBLIC_URL: 'https://app.test/',
};
const OWNER = '910000000000';
const PROBLEM = 'ग्राहक ने दाम पूछा है';

const servers = [];
after(() => servers.forEach((server) => server.close()));

/** Stands in for Meta and Sarvam. `answers` changes what a service sends back. */
async function serve({ answers = {}, env = {}, now } = {}) {
  const sent = [];
  const asked = [];
  const logged = [];
  const services = {
    understand: () => ({ is_problem: true, problem: PROBLEM, language: 'Hindi' }),
    sumUp: () => '1. दाम लिखा',
    transcribe: () => Response.json({ transcript: PROBLEM, language_code: 'mr-IN' }),
    send: () => Response.json({}),
    ...answers,
  };
  async function fakeFetch(input, options = {}) {
    const url = String(input);
    if (url === 'https://graph.facebook.com/v26.0/111/messages') {
      assert.equal(options.headers.Authorization, 'Bearer test-token');
      sent.push(JSON.parse(options.body));
      return services.send();
    }
    if (url === 'https://graph.facebook.com/v26.0/media-1') {
      return Response.json({ url: 'https://media.test/file', mime_type: 'audio/ogg; codecs=opus', file_size: 9 });
    }
    if (url === 'https://media.test/file') return new Response('audio');
    if (url === 'https://api.sarvam.ai/speech-to-text') {
      asked.push({ model: options.body.get('model'), type: options.body.get('file').type });
      return services.transcribe();
    }
    if (url === 'https://api.sarvam.ai/v2/chat/completions') {
      const body = JSON.parse(options.body);
      asked.push(body);
      const answer = body.response_format ? services.understand() : services.sumUp();
      if (answer instanceof Response) return answer;
      const content = typeof answer === 'string' ? answer : JSON.stringify(answer);
      return Response.json({ choices: [{ message: { content } }] });
    }
    throw new Error(`Unexpected request to ${url}`);
  }

  const server = createApp(readConfig({ ...ENV, ...env }), { fetch: fakeFetch, now, log: { error: (line) => logged.push(line) } });
  servers.push(server);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  let nextId = 0;
  const receive = (message, { id = `m${nextId++}`, ...options } = {}) =>
    post({ messages: [{ id, from: OWNER, ...message }] }, options);

  async function post(news, { secret = 'test-secret', to = '111' } = {}) {
    const body = JSON.stringify({
      entry: [
        {
          changes: [
            {
              value: {
                metadata: { phone_number_id: to },
                contacts: [{ wa_id: OWNER, profile: { name: 'Asha Patil' } }],
                ...news,
              },
            },
          ],
        },
      ],
    });
    const signature = `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
    const response = await fetch(`${base}/webhooks/whatsapp`, {
      method: 'POST',
      headers: { 'X-Hub-Signature-256': signature },
      body,
    });
    await wait(30);
    return response.status;
  }
  const text = (body) => ({ type: 'text', text: { body } });
  const tap = (id) => ({ type: 'interactive', interactive: { type: 'button_reply', button_reply: { id, title: '' } } });
  const choicesIn = (message) => message.interactive.action.buttons.map(({ reply }) => reply);
  const linkIn = (message) => message.interactive.action.parameters.url;
  const finish = async (token, lines, headers = {}) =>
    (await fetch(`${base}/api/invites/${token}/transcript`, { method: 'POST', headers, body: JSON.stringify({ lines }) })).json();
  return { base, sent, asked, logged, receive, post, text, tap, choicesIn, linkIn, finish };
}

const LINES = [{ who: 'agent', text: 'Namaste' }, { who: 'owner', text: 'Hello' }];

test('hi, tip, problem, call link, summary', async () => {
  const { base, sent, asked, receive, text, linkIn, finish } = await serve();
  await receive(text('Hi'));
  assert.equal(sent[0].text.body, TIP);
  assert.equal(asked.length, 0);

  await receive(text('customer daam pooch raha hai'));
  assert.equal(sent[1].to, OWNER);
  assert.equal(sent[1].interactive.type, 'cta_url');
  assert.match(sent[1].interactive.body.text, new RegExp(PROBLEM));
  const link = linkIn(sent[1]);
  assert.match(link, /^https:\/\/app\.test\/c\/[\w-]{22}$/);

  const token = link.split('/').at(-1);
  assert.match(await (await fetch(`${base}/c/${token}`)).text(), /Start call/);
  const invite = await (await fetch(`${base}/api/invites/${token}`)).json();
  assert.deepEqual(invite, { problem: PROBLEM, language: 'Hindi', name: 'Asha' });

  assert.deepEqual(await finish(token, LINES), { sent: true });
  assert.equal(asked.at(-1).messages[1].content, 'Helper: Namaste\nOwner: Hello');
  assert.equal(sent[2].to, OWNER);
  assert.equal(sent[2].text.body, MESSAGES.Hindi.summary('1. दाम लिखा'));
});

/** Up to "did it work?" after a first call. */
async function afterCall(options) {
  const chat = await serve(options);
  await chat.receive(chat.text('customer asks price'));
  const token = chat.linkIn(chat.sent[0]).split('/').at(-1);
  await chat.finish(token, LINES);
  const [worked, stuck] = chat.choicesIn(chat.sent[2]);
  return { ...chat, token, worked, stuck };
}

test('after the summary we ask if it worked, and a second tap does nothing', async () => {
  const { sent, receive, tap, worked, stuck } = await afterCall();
  assert.equal(sent[2].interactive.body.text, MESSAGES.Hindi.check);
  assert.deepEqual([worked.title, stuck.title], [MESSAGES.Hindi.worked, MESSAGES.Hindi.stuck]);
  await receive(tap(worked.id));
  await receive(tap(worked.id));
  assert.equal(sent.length, 4);
  assert.equal(sent[3].text.body, MESSAGES.Hindi.workedReply);
});

test('"not yet" brings a new link with the same problem', async () => {
  const { base, sent, receive, tap, stuck, token, linkIn } = await afterCall();
  await receive(tap(stuck.id));
  assert.equal(sent[3].interactive.body.text, MESSAGES.Hindi.again);
  const next = linkIn(sent[3]).split('/').at(-1);
  assert.notEqual(next, token);
  assert.equal((await (await fetch(`${base}/api/invites/${next}`)).json()).problem, PROBLEM);
});

test('a tap that we no longer know, or on someone else’s button, only gets the tip', async () => {
  let time = 0;
  const { sent, receive, tap, stuck } = await afterCall({ now: () => time });
  await receive({ ...tap(stuck.id), from: '910000000001' });
  time = 25 * 60 * 60 * 1000;
  await receive(tap(stuck.id));
  assert.deepEqual(sent.slice(3).map(({ text }) => text.body), [TIP, TIP]);
});

test('if asking fails, the summary still counts as sent', async () => {
  let sends = 0;
  const { receive, text, linkIn, finish, sent, logged } = await serve({
    answers: { send: () => (++sends === 3 ? new Response('', { status: 500 }) : Response.json({})) },
  });
  await receive(text('customer asks price'));
  assert.deepEqual(await finish(linkIn(sent[0]).split('/').at(-1), LINES), { sent: true });
  assert.equal(logged.length, 1);
});

test('a STOP sent straight after a problem still closes the link', async () => {
  let release;
  const slow = new Promise((resolve) => (release = resolve));
  const { base, sent, receive, text, linkIn } = await serve({
    answers: {
      understand: () =>
        new Response(
          new ReadableStream({
            async start(stream) {
              await slow;
              const content = JSON.stringify({ is_problem: true, problem: PROBLEM, language: 'Hindi' });
              stream.enqueue(new TextEncoder().encode(JSON.stringify({ choices: [{ message: { content } }] })));
              stream.close();
            },
          }),
        ),
    },
  });
  await receive(text('customer asks price'));
  await receive(text('STOP'));
  assert.equal(sent.length, 0);
  release();
  await wait(30);
  assert.equal(sent[1].text.body, STOPPED);
  assert.equal((await fetch(`${base}/api/invites/${linkIn(sent[0]).split('/').at(-1)}`)).status, 404);
});

test('the log says why a message failed, without the person’s number', async () => {
  const refusal = { error: { code: 131030, message: 'Recipient phone number not in allowed list' } };
  const { receive, post, text, logged } = await serve({ answers: { send: () => Response.json(refusal, { status: 400 }) } });
  await receive(text('hi'));
  await post({
    statuses: [
      { id: 'a', status: 'failed', recipient_id: OWNER, errors: [{ code: 131047, title: 'Re-engagement message' }] },
      { id: 'b', status: 'delivered', recipient_id: OWNER },
    ],
  });
  assert.deepEqual(logged, [
    'WhatsApp refused a request: HTTP 400, 131030 Recipient phone number not in allowed list',
    'WhatsApp could not deliver a message: 131047 Re-engagement message',
  ]);
});

test('Gemma’s Markdown becomes WhatsApp’s formatting', () => {
  assert.equal(
    toWhatsApp('## **Your steps**\n\n\n\n1. Open **WhatsApp**\n- See [the guide](https://a.test)\n* Send it\n'),
    '*Your steps*\n\n1. Open *WhatsApp*\n• See the guide (https://a.test)\n• Send it',
  );
  assert.equal(toWhatsApp('1. *दाम* लिखा'), '1. *दाम* लिखा');
});

test('a voice note becomes text, and its own language is used', async () => {
  const { sent, asked, receive } = await serve();
  await receive({ type: 'audio', audio: { id: 'media-1', voice: true } });
  assert.deepEqual(asked[0], { model: 'saaras:v4', type: 'audio/ogg' });
  assert.equal(asked[1].messages[1].content, PROBLEM);
  assert.equal(sent[0].interactive.action.parameters.display_text, MESSAGES.Marathi.button);
});

test('a voice note that Saaras refuses gets a helpful answer', async () => {
  const { sent, receive } = await serve({ answers: { transcribe: () => new Response('', { status: 400 }) } });
  await receive({ type: 'audio', audio: { id: 'media-1' } });
  assert.equal(sent[0].text.body, MESSAGES.Hindi.voiceNote);
});

test('if Gemma is down, the owner’s own words go to the call', async () => {
  const { sent, receive, text } = await serve({ answers: { understand: () => new Response('', { status: 503 }) } });
  await receive(text('Hello'));
  await receive(text('I am stuck on the price'));
  assert.match(sent[1].interactive.body.text, /I am stuck on the price/);
});

test('a thank-you, a picture and a repeated message get no answer', async () => {
  const { sent, receive, text } = await serve({
    answers: { understand: () => ({ is_problem: false, problem: '', language: 'English' }) },
  });
  await receive(text('hi'), { id: 'same' });
  await receive(text('hi'), { id: 'same' });
  await receive(text('thanks'));
  await receive({ type: 'image', image: { id: 'x' } });
  assert.equal(sent.length, 1);
});

test('STOP ends it: the link closes and no summary goes out', async () => {
  const { base, sent, receive, text, linkIn, finish } = await serve();
  await receive(text('customer asks price'));
  const token = linkIn(sent[0]).split('/').at(-1);
  await receive(text(' Stop. '));
  assert.equal(sent[1].text.body, STOPPED);
  assert.equal((await fetch(`${base}/api/invites/${token}`)).status, 404);
  assert.deepEqual(await finish(token, LINES), { sent: false });
  assert.equal(sent.length, 2);
});

test('a link closes after a day', async () => {
  let time = 0;
  const { base, sent, receive, text, linkIn } = await serve({ now: () => time });
  await receive(text('customer asks price'));
  const token = linkIn(sent[0]).split('/').at(-1);
  time = 25 * 60 * 60 * 1000;
  assert.equal((await fetch(`${base}/api/invites/${token}`)).status, 404);
});

test('no summary without the owner’s words, from another site, or a fourth time', async () => {
  const { base, sent, receive, text, linkIn, finish } = await serve();
  await receive(text('customer asks price'));
  const token = linkIn(sent[0]).split('/').at(-1);
  assert.deepEqual(await finish(token, [LINES[0]]), { sent: false });
  assert.deepEqual(await finish(token, 'nonsense'), { sent: false });
  assert.deepEqual(await finish('unknown', LINES), { sent: false });
  const other = await fetch(`${base}/api/invites/${token}/transcript`, {
    method: 'POST',
    headers: { 'Sec-Fetch-Site': 'cross-site' },
    body: JSON.stringify({ lines: LINES }),
  });
  assert.equal(other.status, 403);
  for (const expected of [true, true, true, false]) {
    assert.deepEqual(await finish(token, LINES), { sent: expected });
  }
});

test('only Meta’s signed messages to our own number count', async () => {
  const { base, sent, receive, text } = await serve();
  assert.equal(await receive(text('hi'), { secret: 'wrong' }), 401);
  assert.equal(await receive(text('hi'), { to: '222' }), 200);
  assert.equal((await fetch(`${base}/webhooks/whatsapp`, { method: 'POST', body: '{}' })).status, 401);
  assert.equal(sent.length, 0);
});

test('Meta can verify the webhook only with our token', async () => {
  const { base } = await serve();
  const verify = (token) =>
    fetch(`${base}/webhooks/whatsapp?hub.mode=subscribe&hub.challenge=42&hub.verify_token=${token}`);
  assert.equal(await (await verify('test-verify')).text(), '42');
  assert.equal((await verify('guess')).status, 403);
});

test('WhatsApp stays off until it is set up, and one person can’t flood it', async () => {
  const off = await serve({ env: { PUBLIC_URL: '' } });
  assert.equal(await off.receive(off.text('hi')), 503);
  const on = await serve();
  for (let i = 0; i < 33; i++) await on.receive(on.text('hi'));
  assert.equal(on.sent.length, 30);
});

test('every fixed message fits WhatsApp’s limits', () => {
  assert.ok(TIP.length <= 1024 && START.length <= 1024);
  const keys = Object.keys(MESSAGES.English);
  for (const [language, messages] of Object.entries(MESSAGES)) {
    assert.deepEqual(Object.keys(messages), keys, language);
    const { ready, when, button, worked, stuck, callNow, inAnHour, otherTime, cancel } = messages;
    for (const label of [button, worked, stuck, callNow, inAnHour, otherTime, cancel]) assert.ok(label.length <= 20, label);
    assert.ok(ready('x'.repeat(300)).length <= 1024 && when('x'.repeat(300)).length <= 1024);
  }
});
