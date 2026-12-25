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

export async function mount({ document, mediaDevices, loadSdk, fetch = globalThis.fetch }) {
  const get = (id) => document.getElementById(id);
  const [form, callPanel, lines] = [get('start'), get('call'), get('lines')];
  const showMessage = (text) => (get('message').textContent = text);
  let call;

  addLanguages(document, get('languages'));

  function showLine({ who, text }) {
    const line = document.createElement('li');
    line.className = who;
    const speaker = document.createElement('span');
    speaker.textContent = who === 'owner' ? 'You' : 'Helper';
    line.append(speaker, text);
    lines.append(line);
    line.scrollIntoView?.({ block: 'nearest' });
  }

  function showStatus(status) {
    get('status').textContent = STATUS_TEXT[status];
    callPanel.dataset.status = status;
    get('hang-up').hidden = status === 'ended';
    get('again').hidden = status !== 'ended';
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
    lines.replaceChildren();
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

  get('hang-up').addEventListener('click', () => call.hangUp());
  get('again').addEventListener('click', () => {
    showMessage('');
    callPanel.hidden = true;
    form.hidden = false;
    get('problem').focus();
  });

  get('start-call').disabled = false;
}
