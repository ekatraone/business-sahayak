import { mount } from './page.js';

mount({
  document,
  mediaDevices: navigator.mediaDevices,
  loadSdk: () => import('/sdk/browser.js'),
});
