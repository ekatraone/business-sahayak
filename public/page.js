import { LANGUAGES, startCall } from './call.js';

const STATUS_TEXT = {
  connecting: 'Connecting…',
  listening: 'Listening. Go ahead and speak.',
  speaking: 'Your helper is speaking.',
  ended: 'The call has ended.',
};

function addLanguages(document, holder) {
  LANGUAGES.forEach(({ name, label }, index) => {
    const option = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'language';
    input.value = name;
    input.checked = index === 0;
    option.append(input, label);
    holder.append(option);
  });
}

/** The link that we send on WhatsApp ends in /c/ and a token. */
const tokenIn = (pathname) => pathname.match(/^\/c\/([\w-]+)$/)?.[1];

const MAX_LINES_SENT = 100;

export async function mount({ window, mediaDevices, loadSdk, fetch = globalThis.fetch }) {
  const { document } = window;
  const get = (id) => document.getElementById(id);
  const [form, callPanel, lines] = [get('start'), get('call'), get('lines')];
  const showMessage = (text) => (get('message').textContent = text);
  const token = tokenIn(window.location.pathname);
  let call;
  let spoken = [];

  addLanguages(document, get('languages'));

  function showLine({ who, text }) {
    const line = document.createElement('li');
    line.className = who;
    const speaker = document.createElement('span');
    speaker.textContent = who === 'owner' ? 'You' : 'Helper';
    line.append(speaker, text);
    lines.append(line);
    line.scrollIntoView?.({ block: 'nearest' });
    spoken.push({ who, text });
  }

  /** Someone who came from WhatsApp gets the steps there after the call. */
  async function sendTranscript() {
    const lines = spoken.slice(-MAX_LINES_SENT);
    spoken = [];
    if (!token || !lines.some(({ who }) => who === 'owner')) return;
    try {
      const response = await fetch(`/api/invites/${token}/transcript`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lines }),
        keepalive: true, // Still goes out if the page is being closed.
      });
      if (!(await response.json()).sent) throw new Error('The summary was not sent');
      get('after').textContent = 'We’ve sent your steps to you on WhatsApp.';
    } catch (error) {
      console.error(error);
      get('after').textContent = 'We couldn’t send your steps on WhatsApp. The conversation is still on this page.';
    }
  }

  async function fillInFromWhatsApp() {
    const response = await fetch(`/api/invites/${token}`);
    if (!response.ok) {
      showMessage('This link has expired, but you can still write your problem here.');
      return;
    }
    const { problem, name, language } = await response.json();
    get('problem').value = problem;
    get('name').value = name;
    form.elements.language.value = language;
  }

  function showStatus(status) {
    get('status').textContent = STATUS_TEXT[status];
    callPanel.dataset.status = status;
    get('hang-up').hidden = status === 'ended';
    get('again').hidden = status !== 'ended';
    if (status === 'ended') sendTranscript();
  }

  // Load the SDK before the button works. Browsers allow sound only right after
  // a tap, and a slow download in between could use that up.
  let sdk;
  try {
    const status = await (await fetch('/api/status')).json();
    if (!status.ready) {
      showMessage('Calls aren’t switched on yet. The team still has to add its Sarvam details.');
      return;
    }
    if (token) await fillInFromWhatsApp();
    sdk = await loadSdk();
  } catch (error) {
    console.error(error);
    showMessage('This page didn’t load fully. Please refresh it.');
    return;
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!get('problem').value.trim()) {
      showMessage('Write a line about your problem first.');
      return;
    }
    showMessage('');
    get('after').textContent = '';
    lines.replaceChildren();
    spoken = [];
    form.hidden = true;
    callPanel.hidden = false;
    call = startCall({
      sdk,
      mediaDevices,
      baseUrl: '/api/sarvam/',
      problem: get('problem').value,
      name: get('name').value,
      language: form.elements.language.value,
      onStatus: showStatus,
      onLine: showLine,
      onError: showMessage,
    });
  });

  window.addEventListener('pagehide', sendTranscript);
  get('hang-up').addEventListener('click', () => call.hangUp());
  get('again').addEventListener('click', () => {
    showMessage('');
    callPanel.hidden = true;
    form.hidden = false;
    get('problem').focus();
  });

  get('start-call').disabled = false;
}
