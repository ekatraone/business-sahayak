import { mount } from './page.js';

mount({
  window,
  mediaDevices: navigator.mediaDevices,
  loadSdk: () => import('/sdk/browser.js'),
});
