import { randomBytes } from 'node:crypto';
import { toWhatsApp } from './format.js';
import { createLimits } from './limits.js';
import { MESSAGES, STOPPED, TIP } from './messages.js';

const DAY = 24 * 60 * 60 * 1000;
const MAX_PROBLEM_LENGTH = 300;
const MAX_MESSAGE_LENGTH = 2_000;
const MAX_LINES = 200;
const MAX_LINE_LENGTH = 1_000;
const MAX_WHATSAPP_TEXT = 4_000;
const SUMMARIES_PER_INVITE = 3;
const DEFAULT_LANGUAGE = 'Hindi';
const WORKED = 'worked:';
const STUCK = 'stuck:';

const STOP = /^\s*stop\s*[.!]*\s*$/i;
const GREETING = /^\s*(hi+|hello|hey|namaste|namaskar|नमस्ते|नमस्कार|નમસ્તે)\s*[.!]*\s*$/i;

/** A Map that forgets each entry a day after it was set. */
function createDayMap(now) {
  const entries = new Map();
  return {
    set(key, value) {
      for (const [other, { time }] of entries) {
        if (now() - time < DAY) break; // Entries are in order, so the rest are newer.
        entries.delete(other);
      }
      entries.delete(key);
      entries.set(key, { value, time: now() });
    },
    get(key) {
      const entry = entries.get(key);
      return entry && now() - entry.time < DAY ? entry.value : undefined;
    },
    delete: (key) => entries.delete(key),
    keys: () => [...entries.keys()],
  };
}

/** Keep only well-formed lines, because the transcript comes from a browser. */
export function readTranscript(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((line) => ['owner', 'agent'].includes(line?.who) && typeof line.text === 'string' && line.text.trim())
    .slice(-MAX_LINES)
    .map(({ who, text }) => ({ who, text: text.trim().slice(0, MAX_LINE_LENGTH) }));
}

/**
 * The WhatsApp side: tip, then problem, then a link to the call, then a summary
 * and "did it work?". If it didn't, they get a new link.
 * We only ever answer someone who wrote first. Everything is kept in memory and
 * forgotten after a day.
 */
export function createConversation({ whatsapp, sarvam, publicUrl, now = Date.now, log = console }) {
  const seen = createDayMap(now); // message id -> true
  const owners = createDayMap(now); // phone number -> { language }
  const invites = createDayMap(now); // call link token -> what the owner told us
  const queues = new Map(); // phone number -> the last message we're still working on
  const limits = createLimits({ perDay: 300, perPersonPerHour: 12, now });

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
      if (invites.get(token)?.from === from) invites.delete(token);
    }
  }

  async function answer(message) {
    const { from, type } = message;
    if (STOP.test(message.text)) {
      forget(from);
      return whatsapp.sendText(from, STOPPED);
    }

    if (message.buttonId) return answerCheck(from, message.buttonId);

    const owner = owners.get(from);
    const isVoice = type === 'audio' && message.audioId;
    if (GREETING.test(message.text) || (!isVoice && type !== 'text' && !owner)) return sendTip(from);
    if (!isVoice && type !== 'text') return undefined; // A picture or a reaction, for example.

    const heard = isVoice ? await readVoiceNote(message.audioId) : { text: message.text.trim() };
    const text = heard.text.slice(0, MAX_MESSAGE_LENGTH);
    if (!text) {
      return isVoice && whatsapp.sendText(from, MESSAGES[owner?.language ?? DEFAULT_LANGUAGE].voiceNote);
    }

    const understood = await understand(text, !owner);
    if (!understood.isProblem) return owner ? undefined : sendTip(from);

    const language = heard.language ?? understood.language ?? owner?.language ?? DEFAULT_LANGUAGE;
    const problem = understood.problem.slice(0, MAX_PROBLEM_LENGTH);
    owners.set(from, { language });
    const name = message.name.split(/\s+/)[0].slice(0, 40);
    return sendLink({ from, problem, language, name }, MESSAGES[language].ready(problem));
  }

  function sendLink({ from, problem, language, name }, body) {
    const token = randomBytes(16).toString('base64url');
    invites.set(token, { from, problem, language, name, summaries: 0, asked: false });
    return whatsapp.sendButton(from, { body, label: MESSAGES[language].button, url: `${publicUrl}/c/${token}` });
  }

  /** After the summary. They wrote to us within the day, so this needs no template. */
  function askIfItWorked(token, invite) {
    const { check, worked, stuck } = MESSAGES[invite.language];
    invite.asked = true;
    return whatsapp.sendChoices(invite.from, {
      body: check,
      choices: [
        { id: WORKED + token, title: worked },
        { id: STUCK + token, title: stuck },
      ],
    });
  }

  async function answerCheck(from, buttonId) {
    const prefix = [WORKED, STUCK].find((start) => buttonId.startsWith(start));
    const invite = prefix && invites.get(buttonId.slice(prefix.length));
    if (invite?.from !== from) return sendTip(from); // Older than a day, so we've forgotten the problem.
    if (!invite.asked) return undefined; // People often tap twice.
    invite.asked = false;
    const { workedReply, again } = MESSAGES[invite.language];
    return prefix === WORKED ? whatsapp.sendText(from, workedReply) : sendLink(invite, again);
  }

  async function sendTip(from) {
    await whatsapp.sendText(from, TIP);
    owners.set(from, {});
  }

  /**
   * One message at a time for each person. Otherwise a STOP could overtake the
   * problem sent just before it, and a call link would still go out.
   */
  async function inTurn(from, work) {
    const turn = (queues.get(from) ?? Promise.resolve()).then(work).catch((error) => log.error(error.message));
    queues.set(from, turn);
    await turn;
    if (queues.get(from) === turn) queues.delete(from);
  }

  return {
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

    /** Returns true when the summary went out. */
    async finishCall(token, transcript) {
      const invite = invites.get(token);
      const lines = readTranscript(transcript);
      if (!invite || !lines.some(({ who }) => who === 'owner')) return false;
      if (invite.summaries >= SUMMARIES_PER_INVITE) return false;
      invite.summaries += 1;
      try {
        const steps = await sarvam.sumUp(lines, invite.language);
        if (!invites.get(token)) return false; // They sent STOP in the meantime.
        const text = MESSAGES[invite.language].summary(toWhatsApp(steps)).slice(0, MAX_WHATSAPP_TEXT);
        await whatsapp.sendText(invite.from, text);
      } catch (error) {
        log.error(error.message);
        invite.summaries -= 1;
        return false;
      }
      // Unless they sent STOP while the summary was on its way.
      if (invites.get(token)) await askIfItWorked(token, invite).catch((error) => log.error(error.message));
      return true;
    },
  };
}
