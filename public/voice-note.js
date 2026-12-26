import { checkMicrophone } from './call.js';

/** Saaras takes up to 30 seconds. Stop a little earlier, so a slow stop still fits. */
const MAX_RECORDING_MS = 28_000;

const TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];

/**
 * Record one voice note.
 * Returns { stop, done }: done gives a Blob, once stop() is called or time runs out.
 */
export async function recordVoiceNote({ mediaDevices, Recorder, maxMs = MAX_RECORDING_MS }) {
  await checkMicrophone(mediaDevices);
  const stream = await mediaDevices.getUserMedia({ audio: true });
  const release = () => stream.getTracks().forEach((track) => track.stop());
  try {
    const mimeType = TYPES.find((type) => Recorder.isTypeSupported(type));
    const recorder = new Recorder(stream, { mimeType, audioBitsPerSecond: 32_000 });
    const parts = [];
    const stop = () => recorder.state !== 'inactive' && recorder.stop();
    const timer = setTimeout(stop, maxMs);
    const done = new Promise((resolve, reject) => {
      recorder.ondataavailable = ({ data }) => data.size && parts.push(data);
      recorder.onerror = ({ error }) => reject(error ?? new Error('The recording failed'));
      recorder.onstop = () => resolve(new Blob(parts, { type: recorder.mimeType || mimeType }));
    }).finally(() => {
      clearTimeout(timer);
      release();
    });
    recorder.start();
    return { stop, done };
  } catch (error) {
    release();
    throw error;
  }
}
