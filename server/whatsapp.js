import { createHmac, timingSafeEqual } from 'node:crypto';

const GRAPH_URL = 'https://graph.facebook.com/v26.0/';
const MAX_AUDIO_BYTES = 5 * 1024 * 1024;

export function sameText(a, b) {
  const [left, right] = [Buffer.from(a), Buffer.from(b)];
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Meta signs each webhook with the app secret. Without this check, anyone could send us messages. */
export function isFromMeta(rawBody, signature, appSecret) {
  const expected = `sha256=${createHmac('sha256', appSecret).update(rawBody).digest('hex')}`;
  return typeof signature === 'string' && sameText(signature, expected);
}

/** The messages in one webhook that were sent to our own number. */
export function readMessages(payload, phoneNumberId) {
  const changes = (payload?.entry ?? []).flatMap((entry) => entry.changes ?? []);
  return changes
    .filter(({ value }) => value?.metadata?.phone_number_id === phoneNumberId)
    .flatMap(({ value }) =>
      (value.messages ?? []).map((message) => ({
        id: message.id,
        from: message.from,
        type: message.type,
        text: message.text?.body ?? '',
        audioId: message.audio?.id,
        name: value.contacts?.find((contact) => contact.wa_id === message.from)?.profile?.name ?? '',
      })),
    )
    .filter(({ id, from }) => id && from);
}

export function createWhatsApp({ accessToken, phoneNumberId }, { fetch = globalThis.fetch } = {}) {
  const headers = { Authorization: `Bearer ${accessToken}` };

  async function request(url, options = {}) {
    const response = await fetch(url, {
      ...options,
      headers: { ...headers, ...options.headers },
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new Error(`WhatsApp refused a request: HTTP ${response.status}`);
    return response;
  }

  function send(to, content) {
    return request(new URL(`${encodeURIComponent(phoneNumberId)}/messages`, GRAPH_URL), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to, ...content }),
    });
  }

  return {
    sendText: (to, body) => send(to, { type: 'text', text: { body, preview_url: false } }),

    sendButton: (to, { body, label, url }) =>
      send(to, {
        type: 'interactive',
        interactive: {
          type: 'cta_url',
          body: { text: body },
          action: { name: 'cta_url', parameters: { display_text: label, url } },
        },
      }),

    async downloadAudio(mediaId) {
      const media = await (await request(new URL(encodeURIComponent(mediaId), GRAPH_URL))).json();
      if (Number(media.file_size) > MAX_AUDIO_BYTES) throw new Error('The voice note is too big');
      const file = await request(media.url);
      return { audio: await file.arrayBuffer(), mimeType: media.mime_type ?? 'audio/ogg' };
    },
  };
}
