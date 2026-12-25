export const LANGUAGES = [
  { name: 'Hindi', label: 'हिन्दी' },
  { name: 'Marathi', label: 'मराठी' },
  { name: 'Gujarati', label: 'ગુજરાતી' },
  { name: 'English', label: 'English' },
];

export const MAX_PROBLEM_LENGTH = 300;

const CONNECT_TIMEOUT_MS = 20_000;
// Lets the agent's goodbye finish playing before the sound is switched off.
const GOODBYE_MS = 2_500;

/** An error whose message is written for the person on the page. */
export class CallError extends Error {}

/**
 * Ask for the microphone before the call starts. The SDK asks only after it has
 * connected, so a "no" there would leave a paid call open with nobody on it.
 */
export async function checkMicrophone(mediaDevices) {
  if (!mediaDevices?.getUserMedia) {
    throw new CallError('This browser can’t use the microphone here. Open the page over https, in Chrome or Safari.');
  }
  try {
    const stream = await mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((track) => track.stop());
  } catch (error) {
    if (error.name === 'NotAllowedError') {
      throw new CallError('The call needs your microphone. Allow it in your browser, then tap Start call again.');
    }
    if (error.name === 'NotFoundError') {
      throw new CallError('No microphone was found on this device.');
    }
    throw new CallError('The microphone is busy. Close other apps that use it, then try again.');
  }
}

function messageFor(error) {
  if (error instanceof CallError) return error.message;
  if (error?.name === 'RateLimitError' || error?.statusCode === 429) {
    return 'We’ve had a lot of calls. Please try again in an hour.';
  }
  return 'The call didn’t connect. Check your internet, then try again.';
}

/**
 * Start one call. The SDK can't reconnect, so every call gets a new agent.
 *
 * onStatus receives: connecting, listening, speaking, ended
 * onLine receives: { who: 'owner' | 'agent', text }
 * onError receives a message for the person
 */
export function startCall({
  sdk,
  problem,
  name,
  language,
  baseUrl,
  mediaDevices,
  onStatus,
  onLine,
  onError,
  connectTimeoutMs = CONNECT_TIMEOUT_MS,
  goodbyeMs = GOODBYE_MS,
}) {
  let agent;
  let audio;
  let connected = false;
  let finished = false;
  let connectTimer;

  async function finish(error) {
    if (finished) return;
    finished = true;
    clearTimeout(connectTimer);
    if (error) {
      console.error(error);
      onError(messageFor(error));
    }
    onStatus('ended');
    try {
      await agent?.stop();
    } catch (stopError) {
      console.error(stopError);
    }
    // If the call was hung up while the SDK was still opening the microphone,
    // that microphone opens after stop(). Close it as well.
    if (audio && !connected) setTimeout(() => audio.stop().catch(console.error), 1_500);
  }

  function endAfterGoodbye() {
    if (!finished) setTimeout(finish, goodbyeMs);
  }

  async function run() {
    onStatus('connecting');
    await checkMicrophone(mediaDevices);
    if (finished) return;

    connectTimer = setTimeout(() => finish(new Error('The call took too long to connect')), connectTimeoutMs);

    audio = new sdk.BrowserAudioInterface();
    agent = new sdk.ConversationAgent({
      // Our server adds the key, and swaps these three ids for the real ones.
      apiKey: '',
      baseUrl,
      platform: 'browser',
      config: {
        org_id: 'server',
        workspace_id: 'server',
        app_id: 'server',
        // A random id for each call, so that no one's number or email is used.
        user_identifier_type: 'custom',
        user_identifier: crypto.randomUUID(),
        interaction_type: sdk.InteractionType.CALL,
        input_sample_rate: 16000,
        output_sample_rate: 16000,
        initial_language_name: language,
        agent_variables: {
          owner_name: name.trim(),
          problem: problem.trim().slice(0, MAX_PROBLEM_LENGTH),
        },
      },
      audioInterface: audio,
      transcriptCallback: async ({ role, content }) => {
        if (content?.trim()) onLine({ who: role === 'user' ? 'owner' : 'agent', text: content.trim() });
      },
      stateCallback: (state) => {
        if (finished) return;
        if (state === 'error') finish(new Error('The connection failed'));
        if (state === 'listening' || state === 'speaking') {
          connected = true;
          clearTimeout(connectTimer);
          onStatus(state);
        }
      },
      endCallback: async () => endAfterGoodbye(),
    });

    await agent.start();
    // Hung up while the address was being fetched: close what has just opened.
    if (finished) return agent.stop();
    await agent.waitForDisconnect();
    if (!connected) throw new Error('The connection closed before the call began');
    endAfterGoodbye();
  }

  run().catch(finish);
  return { hangUp: () => finish() };
}
