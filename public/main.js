import { mount } from './page.js';

mount({
  window,
  mediaDevices: navigator.mediaDevices,
  Recorder: window.MediaRecorder,
  loadSdk: () => import('/sdk/browser.js'),
});
