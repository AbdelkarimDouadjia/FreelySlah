// Promise-based replacements for window.confirm / window.prompt / window.alert, drawn by <DialogHost/>.
// They keep the native contracts, so a call site only gains an `await`:
//   askConfirm(...)  -> true | false
//   askText(...)     -> the typed text, or null when cancelled
//   notice(...)      -> resolves when dismissed
let queue = [];
let listener = null;
let nextId = 1;

const emit = () => listener?.(queue[0] || null);

function open(kind, message, options) {
  return new Promise((resolve) => {
    queue = [...queue, { id: nextId++, kind, message, ...options, resolve }];
    emit();
  });
}

/** Called by the host when the current dialog closes. */
export function settle(id, value) {
  const item = queue.find((d) => d.id === id);
  if (!item) return;
  queue = queue.filter((d) => d.id !== id);
  item.resolve(value);
  emit();
}

export function subscribe(fn) {
  listener = fn;
  emit();
  return () => {
    if (listener === fn) listener = null;
  };
}

/** @param {string} message  @param {{title?:string, confirmLabel?:string, cancelLabel?:string, danger?:boolean}} [options] */
export const askConfirm = (message, options = {}) => open("confirm", message, options);

/** @param {string} message  @param {string} [defaultValue]  @param {{title?:string, placeholder?:string, confirmLabel?:string, required?:boolean}} [options] */
export const askText = (message, defaultValue = "", options = {}) => open("prompt", message, { defaultValue: defaultValue ?? "", ...options });

/** @param {string} message  @param {{title?:string}} [options] */
export const notice = (message, options = {}) => open("notice", message, options);
