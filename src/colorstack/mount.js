// Mount the Vue ColorStack app into a host DOM node provided by React.
import { createApp } from 'vue';
import App from './App.vue';
import './style.css';

let appInstance = null;

export function mountColorStack(el) {
  if (appInstance) appInstance.unmount();
  el.classList.add('colorstack-root');
  appInstance = createApp(App);
  appInstance.mount(el);
  return () => {
    if (appInstance) { appInstance.unmount(); appInstance = null; }
    el.classList.remove('colorstack-root');
  };
}
