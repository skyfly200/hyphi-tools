import { createApp } from 'vue';
import App from './App.vue';
import { loadPreset } from './store.js';

let appInstance = null;
export function mountTessera(el) {
  if (appInstance) appInstance.unmount();
  el.classList.add('tessera-root');
  appInstance = createApp(App);
  appInstance.mount(el);
  loadPreset('VOX cube');
  return () => { if (appInstance) { appInstance.unmount(); appInstance = null; } el.classList.remove('tessera-root'); };
}
