import { randomBytes } from 'node:crypto';
import { toWhatsApp } from './format.js';
import { createLimits } from './limits.js';
import { MESSAGES, MIRA_STOPPED, NOT_INDIAN, START, STOPPED, TIP } from './messages.js';
import { createStore } from './store.js';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const MAX_PROBLEM_LENGTH = 300;
const MAX_MESSAGE_LENGTH = 2_000;
const MAX_LINES = 200;
const MAX_LINE_LENGTH = 1_000;
const MAX_WHATSAPP_TEXT = 4_000;
const SUMMARIES_PER_INVITE = 3;
const DEFAULT_LANGUAGE = 'Hindi';

// WhatsApp lets us answer for 24 hours after someone writes. A call must end inside that,
// or its steps could never be sent.
const MAX_AHEAD = 20 * HOUR;
// If the server was down at the booked time, a call this late is still welcome.
const MAX_LATE = 15 * MINUTE;
// After this long without news of a call, the owner can ask for another.
const CALL_TIMEOUT = 15 * MINUTE;
// Sarvam can take a moment to have the transcript ready.
const TRANSCRIPT_WAITS = [0, 10_000, 30_000];

/** Every button of ours starts with this, so that MicroLearn knows which taps are for Mira. */
const BUTTON = 'mira:';
const ACTIONS = ['ask', 'now', 'hour', 'other', 'cancel', 'worked', 'stuck'];

const STOP = /^\s*stop\s*[.!]*\s*$/i;
const GREETING = /^\s*(hi+|hello|hey|namaste|namaskar|नमस्ते|नमस्कार|નમસ્તે)\s*[.!]*\s*$/i;
const KEYWORD = /^\s*(mira|meera|call me|मीरा|मिरा|મીરા)\s*[.!]*\s*$/i;

/** Keep only well-formed lines, because the transcript can come from a browser. */
export function readTranscript(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((line) => ['owner', 'agent'].includes(line?.who) && typeof line.text === 'string' && line.text.trim())
    .slice(-MAX_LINES)
    .map(({ who, text }) => ({ who, text: text.trim().slice(0, MAX_LINE_LENGTH) }));
}

/**
 * The WhatsApp side: the problem, then a time, then Mira's call, then the steps
 * and "did it work?". If it didn't, we ask for another time. When we can't ring
 * phones, a link to the call page takes the place of the time and the call.
 * We only ever answer someone who wrote first, and forget them after a day.
 *
 * `ring` rings a phone and returns 'ringing', 'full' or 'failed'. Leave it out
 * when phone calls aren't set up.
 */
export function createConversation({
  whatsapp,
  sarvam,
  publicUrl,
  ring,
  now = Date.now,
  later = (work, ms) => setTimeout(work, ms).unref(),
  log = console,
  store = createStore({ now, log }),
}) {
  const seen = store.dayMap('seen'); // message id -> true
  const owners = store.dayMap('owners'); // phone number -> { language, awaits, token }
  const invites = store.dayMap('invites'); // token -> what the owner told us, and their call
  const queues = new Map(); // phone number -> the last message we're still working on
  const limits = createLimits({ perDay: 300, perPersonPerHour: 30, now });

  const button = (action, token = '') => `${BUTTON}${action}:${token}`;
  const change = (map, key, value) => map.set(key, { ...map.get(key), ...value });
  const say = (invite) => MESSAGES[invite.language];

  async function readVoiceNote(audioId) {
    try {
      const { audio, mimeType } = await whatsapp.downloadAudio(audioId);
      return await sarvam.transcribe(audio, mimeType);
    } catch (error) {
      log.error(error.message);
      return { text: '' };
    }
  }

  async function understand(text, isNew) {
    try {
      return await sarvam.understand(text);
    } catch (error) {
      log.error(error.message);
      // Carry on without the summary: a new person gets the tip, and anyone
      // else has just answered our question.
      return { isProblem: !isNew, problem: text };
    }
  }

  function forget(from) {
    owners.delete(from);
    for (const token of invites.keys()) {
      if (invites.get(token)?.from === from) invites.delete(token); // Its booked call goes with it.
    }
  }

  async function answer(message) {
    const { from, type } = message;
    if (STOP.test(message.text)) {
      forget(from);
      return whatsapp.sendText(from, whatsapp.sharedNumber ? MIRA_STOPPED : STOPPED);
    }
    if (message.buttonId) return answerButton(from, message.buttonId, message.name);
    if (KEYWORD.test(message.text)) return askProblem(from);

    const owner = owners.get(from);
    const isVoice = type === 'audio' && (message.audioId || !whatsapp.voiceNotes);
    if (GREETING.test(message.text) || (!isVoice && type !== 'text' && !owner)) return sendTip(from);
    if (!isVoice && type !== 'text') return undefined; // A picture or a reaction, for example.

    if (isVoice && !whatsapp.voiceNotes) {
      const { cannotListen } = MESSAGES[owner?.language ?? DEFAULT_LANGUAGE];
      return whatsapp.sendText(from, cannotListen, { awaitsReply: true });
    }
    const heard = isVoice ? await readVoiceNote(message.audioId) : { text: message.text.trim() };
    const text = heard.text.slice(0, MAX_MESSAGE_LENGTH);
    if (!text) {
      return isVoice && whatsapp.sendText(from, MESSAGES[owner?.language ?? DEFAULT_LANGUAGE].voiceNote);
    }

    if (owner?.awaits === 'time' && invites.get(owner.token)) return answerTime(owner.token, text);

    const understood = await understand(text, !owner);
    if (!understood.isProblem) {
      if (owner?.awaits === 'problem') return askProblem(from); // They're still trying to tell us.
      return owner ? undefined : sendTip(from);
    }

    const language = heard.language ?? understood.language ?? owner?.language ?? DEFAULT_LANGUAGE;
    const problem = understood.problem.slice(0, MAX_PROBLEM_LENGTH);
    return offerCall({ from, problem, language, name: firstName(message.name) });
  }

  const firstName = (name) => name.split(/\s+/)[0].slice(0, 40);

  /** A new offer replaces an older one, so nobody has two calls booked. */
  function offerCall({ from, problem, language, name }, retry) {
    for (const token of invites.keys()) {
      const other = invites.get(token);
      if (other?.from === from && other.callAt) invites.set(token, { ...other, callAt: undefined });
    }
    const token = randomBytes(16).toString('base64url');
    invites.set(token, { from, problem, language, name, summaries: 0, asked: false });
    const messages = MESSAGES[language];
    if (ring) return askTime(token, retry ?? (problem ? messages.when(problem) : messages.whenOnly));
    owners.set(from, { language });
    return whatsapp.sendButton(from, {
      body: retry ?? messages.ready(problem),
      label: messages.button,
      url: `${publicUrl}/c/${token}`,
    });
  }

  function askTime(token, body) {
    const invite = invites.get(token);
    owners.set(invite.from, { language: invite.language, awaits: 'time', token });
    const { callNow, inAnHour, otherTime } = say(invite);
    return whatsapp.sendChoices(
      invite.from,
      {
        body,
        choices: [
          { id: button('now', token), title: callNow },
          { id: button('hour', token), title: inAnHour },
          { id: button('other', token), title: otherTime },
        ],
      },
      { awaitsReply: true },
    );
  }

  async function answerTime(token, text) {
    let moment;
    try {
      moment = await sarvam.readTime(text, now());
    } catch (error) {
      log.error(error.message);
    }
    const invite = invites.get(token);
    if (!moment || moment < now() - MINUTE || moment > now() + MAX_AHEAD) return askTime(token, say(invite).badTime);
    return moment < now() + MINUTE ? callNow(token) : book(token, moment);
  }

  /** "today, 6:30 pm" in the owner's language, on India's clock. */
  function spellTime(moment, language) {
    const { locale, today, tomorrow } = MESSAGES[language];
    const inIndia = (options) => (time) => new Intl.DateTimeFormat(locale, { timeZone: 'Asia/Kolkata', ...options }).format(time);
    const day = inIndia({ dateStyle: 'short' });
    const clock = inIndia({ hour: 'numeric', minute: '2-digit', hour12: true });
    return `${day(moment) === day(now()) ? today : tomorrow}, ${clock(moment)}`;
  }

  function book(token, moment) {
    change(invites, token, { callAt: moment });
    const invite = invites.get(token);
    owners.set(invite.from, { language: invite.language });
    wakeAt(token, moment);
    const { booked, otherTime, cancel } = say(invite);
    return whatsapp.sendChoices(invite.from, {
      body: booked(spellTime(moment, invite.language)),
      choices: [
        { id: button('other', token), title: otherTime },
        { id: button('cancel', token), title: cancel },
      ],
    });
  }

  function wakeAt(token, moment) {
    later(() => {
      const invite = invites.get(token);
      // They changed the time, cancelled, or sent STOP.
      if (invite?.callAt !== moment) return;
      inTurn(invite.from, () => {
        if (invites.get(token)?.callAt !== moment) return undefined;
        if (now() - moment > MAX_LATE) {
          change(invites, token, { callAt: undefined });
          return askTime(token, say(invite).missed);
        }
        return callNow(token);
      });
    }, Math.max(0, moment - now()));
  }

  async function callNow(token) {
    const { calledAt } = invites.get(token);
    if (calledAt && now() - calledAt < CALL_TIMEOUT) return undefined; // People often tap twice.
    change(invites, token, { callAt: undefined, calledAt: now() });
    const invite = invites.get(token);
    owners.set(invite.from, { language: invite.language });
    const outcome = await ring({
      to: invite.from,
      problem: invite.problem,
      name: invite.name,
      language: invite.language,
      resultUrl: `${publicUrl}/webhooks/call/${token}`,
    });
    if (outcome === 'ringing') return whatsapp.sendText(invite.from, say(invite).calling);
    change(invites, token, { calledAt: undefined });
    if (outcome === 'foreign') return whatsapp.sendText(invite.from, NOT_INDIAN);
    return askTime(token, outcome === 'full' ? say(invite).busy : say(invite).failed);
  }

  /** Mira's call is over. Sarvam tells us how it went, and we fetch what was said ourselves. */
  async function callEnded(token, { connected, interactionId }) {
    const invite = invites.get(token);
    if (!invite?.calledAt) return;
    change(invites, token, { calledAt: undefined });
    const heard = connected && interactionId ? await fetchTranscript(interactionId) : { lines: [] };
    await inTurn(invite.from, async () => {
      if (!invites.get(token)) return;
      if (heard.failed) await whatsapp.sendText(invite.from, say(invite).noSteps);
      else if (!heard.lines.some(({ who }) => who === 'owner')) await askTime(token, say(invite).noAnswer);
      else await sendSteps(token, heard.lines);
    });
  }

  /** Someone rang Mira's own number. They get their steps only if they've also written to us today. */
  async function lineCallEnded({ from, interactionId }) {
    if (seen.get(interactionId)) return;
    seen.set(interactionId, true);
    const { lines, language = DEFAULT_LANGUAGE } = await fetchTranscript(interactionId);
    if (!lines.some(({ who }) => who === 'owner')) return;
    await inTurn(from, async () => {
      const token = randomBytes(16).toString('base64url');
      invites.set(token, { from, problem: '', language, name: '', summaries: 0, asked: false });
      await sendSteps(token, lines);
    });
  }

  async function fetchTranscript(interactionId) {
    let failed = false;
    for (const wait of TRANSCRIPT_WAITS) {
      if (wait) await new Promise((resolve) => later(resolve, wait));
      try {
        const { lines, language } = await sarvam.transcript(interactionId);
        failed = false;
        if (lines.length) return { lines: readTranscript(lines), language };
      } catch (error) {
        log.error(error.message);
        failed = true;
      }
    }
    return { lines: [], failed };
  }

  /** Returns true when the steps went out. */
  async function sendSteps(token, lines) {
    const invite = invites.get(token);
    if (invite.summaries >= SUMMARIES_PER_INVITE) return false;
    change(invites, token, { summaries: invite.summaries + 1 });
    try {
      const steps = await sarvam.sumUp(lines, invite.language);
      if (!invites.get(token)) return false; // They sent STOP in the meantime.
      await whatsapp.sendText(invite.from, say(invite).summary(toWhatsApp(steps)).slice(0, MAX_WHATSAPP_TEXT));
    } catch (error) {
      log.error(error.message);
      if (invites.get(token)) change(invites, token, { summaries: invite.summaries });
      return false;
    }
    // Unless they sent STOP while the steps were on their way.
    if (invites.get(token)) await askIfItWorked(token).catch((error) => log.error(error.message));
    return true;
  }

  /** After the steps. They wrote to us within the day, so this needs no template. */
  function askIfItWorked(token) {
    change(invites, token, { asked: true });
    const invite = invites.get(token);
    const { check, worked, stuck } = say(invite);
    return whatsapp.sendChoices(invite.from, {
      body: check,
      choices: [
        { id: button('worked', token), title: worked },
        { id: button('stuck', token), title: stuck },
      ],
    });
  }

  async function answerButton(from, id, name) {
    const [prefix, action, token] = id.split(':');
    if (`${prefix}:` !== BUTTON || !ACTIONS.includes(action)) return sendTip(from);
    if (action === 'ask') {
      return offerCall({ from, problem: '', language: owners.get(from)?.language ?? DEFAULT_LANGUAGE, name: firstName(name) });
    }
    const invite = invites.get(token);
    if (invite?.from !== from) return sendTip(from); // Older than a day, so we've forgotten the problem.

    if (action === 'worked' || action === 'stuck') {
      if (!invite.asked) return undefined; // People often tap twice.
      change(invites, token, { asked: false });
      if (action === 'worked') return whatsapp.sendText(from, say(invite).workedReply);
      return offerCall(invite, ring ? say(invite).againCall : say(invite).again);
    }
    if (!ring) return sendTip(from);
    if (action === 'now') return callNow(token);
    if (action === 'hour') return book(token, now() + HOUR);
    if (action === 'cancel') {
      if (!invite.callAt) return undefined;
      change(invites, token, { callAt: undefined });
      return whatsapp.sendText(from, say(invite).cancelled);
    }
    // Another time. A call that's already booked stays until they give the new one.
    owners.set(from, { language: invite.language, awaits: 'time', token });
    return whatsapp.sendText(from, say(invite).askTime, { awaitsReply: true });
  }

  async function sendTip(from) {
    if (ring) return askProblem(from);
    await whatsapp.sendText(from, TIP);
    owners.set(from, {});
    return undefined;
  }

  async function askProblem(from) {
    if (!ring) return sendTip(from);
    owners.set(from, { language: owners.get(from)?.language, awaits: 'problem' });
    return whatsapp.sendChoices(
      from,
      { body: START, choices: [{ id: button('ask'), title: 'कॉल करें / Call me' }] },
      { awaitsReply: true },
    );
  }

  /**
   * One message at a time for each person. Otherwise a STOP could overtake the
   * problem sent just before it, and a call would still be offered.
   */
  async function inTurn(from, work) {
    const turn = (queues.get(from) ?? Promise.resolve()).then(work).catch((error) => log.error(error.message));
    queues.set(from, turn);
    await turn;
    if (queues.get(from) === turn) queues.delete(from);
  }

  // After a restart, the booked calls are still in the store, but their timers aren't.
  if (ring) {
    for (const token of invites.keys()) {
      const callAt = invites.get(token)?.callAt;
      if (callAt) wakeAt(token, callAt);
    }
  }

  return {
    callEnded,
    lineCallEnded,

    /** Never throws: WhatsApp has already been told that we have the message. */
    async receive(message) {
      if (seen.get(message.id)) return; // WhatsApp sends a message again if our answer was slow.
      seen.set(message.id, true);
      if (!limits.take(message.from).ok) return;
      await inTurn(message.from, () => answer(message));
    },

    /** What the call page may show to whoever has the link. Never the phone number. */
    invite(token) {
      const invite = invites.get(token);
      return invite && { problem: invite.problem, language: invite.language, name: invite.name };
    },

    /** The call page sends its transcript here. Returns true when the steps went out. */
    async finishCall(token, transcript) {
      const lines = readTranscript(transcript);
      if (!invites.get(token) || !lines.some(({ who }) => who === 'owner')) return false;
      return sendSteps(token, lines);
    },
  };
}
