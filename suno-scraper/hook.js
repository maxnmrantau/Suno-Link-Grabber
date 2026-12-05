// Only relay Suno links while the extension is waiting for the Copy link action.
(() => {
  let armed = false;
  window.addEventListener('__suno_watch', e => { armed = e.detail === 'on'; });
  function capture(value) {
    if (armed && /^https:\/\/(?:www\.)?suno\.com\/(?:s|song)\/[\w-]+(?:[?#][^\s]*)?$/i.test(String(value).trim())) {
      window.dispatchEvent(new CustomEvent('__suno_copy', { detail: String(value).trim() }));
    }
  }
  if (globalThis.Clipboard?.prototype.writeText) {
    const original = Clipboard.prototype.writeText;
    Clipboard.prototype.writeText = function (value) {
      capture(value);
      return original.call(this, value);
    };
  }
  document.addEventListener('copy', event => {
    if (!armed) return;
    capture(event.clipboardData?.getData('text/plain'));
    const el = document.activeElement;
    if (el?.matches('textarea,input')) capture(el.value.slice(el.selectionStart, el.selectionEnd));
    capture(String(getSelection()));
  }, true);
})();
