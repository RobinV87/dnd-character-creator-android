const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[ch]);

export function heart(label, type, key, id, pins = []) {
  const pinned = pins.some(pin => pin.type === type && pin.id === id);
  return `<button type="button" class="pin-heart" data-pin-type="${type}" data-pin-key="${key}"
    aria-label="${pinned ? 'Unpin' : 'Pin'} ${escape(label)}" aria-pressed="${pinned}">${pinned ? '♥' : '♡'}</button>`;
}

export function bindHearts(root, change, beforeChange = () => {}) {
  for (const button of root.querySelectorAll('[data-pin-type]')) {
    button.onclick = () => {
      beforeChange(button);
      change(({ inventory }) => {
        const { pinType: type, pinKey: key } = button.dataset;
        const entries = type === 'attack' ? inventory.attacks : inventory.spells;
        const entry = type === 'check' ? null : entries?.[Number(key)];
        if (type !== 'check' && !entry) throw Error('That action is no longer available.');
        const id = entry ? (entry.pinId ||= crypto.randomUUID()) : key;
        const pins = inventory.pinnedActions ??= [];
        const index = pins.findIndex(pin => pin.type === type && pin.id === id);
        if (index >= 0) pins.splice(index, 1);
        else pins.push({ type, id });
      });
    };
  }
}
