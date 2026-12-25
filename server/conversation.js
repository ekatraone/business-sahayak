import { randomBytes } from 'node:crypto';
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
 * The WhatsApp side: tip, then problem, then a link to the call, then a summary.
 * We only ever answer someone who wrote first. Everything is kept in memory and
 * forgotten after a day.
 */
export function createConversation({ whatsapp, sarvam, publicUrl, now = Date.now, log = console }) {
  const seen = createDayMap(now); // message id -> true
  const owners = createDayMap(now); // phone number -> { language }
  const invites = createDayMap(now); // call link token -> what the owner told us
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
    const token = randomBytes(16).toString('base64url');
    owners.set(from, { language });
    invites.set(token, { from, problem, language, name: message.name.split(/\s+/)[0].slice(0, 40), summaries: 0 });

    const { ready, button } = MESSAGES[language];
    return whatsapp.sendButton(from, { body: ready(problem), label: button, url: `${publicUrl}/c/${token}` });
  }

  async function sendTip(from) {
    await whatsapp.sendText(from, TIP);
    owners.set(from, {});
  }

  return {
    /** Never throws: WhatsApp has already been told that we have the message. */
    async receive(message) {
      if (seen.get(message.id)) return; // WhatsApp sends a message again if our answer was slow.
      seen.set(message.id, true);
      if (!limits.take(message.from).ok) return;
      try {
        await answer(message);
      } catch (error) {
        log.error(error.message);
      }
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
        const text = MESSAGES[invite.language].summary(steps).slice(0, MAX_WHATSAPP_TEXT);
        await whatsapp.sendText(invite.from, text);
        return true;
      } catch (error) {
        log.error(error.message);
        invite.summaries -= 1;
        return false;
      }
    },
  };
}
