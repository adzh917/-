export function createEventLog(target) {
  let count = 0;

  function log(message) {
    count += 1;
    target.textContent += `[${count}] ${new Date().toLocaleTimeString()} ${message}\n`;
  }

  window.addEventListener('focus', () => log('window focus'));
  window.addEventListener('blur', () => log('window blur'));
  document.addEventListener('visibilitychange', () => log(`visibility ${document.visibilityState}`));
  window.addEventListener('pageshow', (event) => log(`pageshow persisted=${event.persisted}`));
  window.addEventListener('pagehide', (event) => log(`pagehide persisted=${event.persisted}`));

  log('loaded');
}
