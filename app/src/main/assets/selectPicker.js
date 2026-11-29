const picker = document.querySelector('#select-picker');
const title = picker.querySelector('h2');
const options = picker.querySelector('#select-picker-options');
let activeSelect;

function openPicker(select) {
  if (select.matches(':disabled') || select.multiple || select.size > 1 || picker.open) return false;
  activeSelect = select;
  const label = select.labels?.[0];
  const labelText = label?.cloneNode(true);
  labelText?.querySelectorAll('select').forEach(child => child.remove());
  title.textContent = select.getAttribute('aria-label') || labelText?.textContent.trim() || 'Choose an option';
  options.replaceChildren();
  for (const option of select.options) {
    if (option.hidden || option.closest('optgroup')?.hidden) continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = option.label || 'None';
    button.disabled = option.disabled || Boolean(option.closest('optgroup')?.disabled);
    if (option.selected) button.setAttribute('aria-current', 'true');
    button.onclick = () => {
      const changed = select.selectedIndex !== option.index;
      select.selectedIndex = option.index;
      picker.close();
      if (changed) {
        select.dispatchEvent(new Event('input', { bubbles: true }));
        select.dispatchEvent(new Event('change', { bubbles: true }));
      }
    };
    options.append(button);
  }
  picker.showModal();
  return true;
}

document.addEventListener('pointerdown', event => {
  const select = event.target.closest('select');
  if (event.pointerType !== "touch" && event.button === 0 && select && openPicker(select)) event.preventDefault();
}, true);

let touchStart;
document.addEventListener('touchstart', event => {
  const select = event.target.closest('select');
  const touch = event.touches[0];
  touchStart = select && event.touches.length === 1 ? { select, x: touch.clientX, y: touch.clientY } : null;
}, { capture: true, passive: true });

document.addEventListener('touchend', event => {
  const start = touchStart;
  touchStart = null;
  const touch = event.changedTouches[0];
  if (start && Math.hypot(touch.clientX - start.x, touch.clientY - start.y) < 12 && openPicker(start.select)) {
    event.preventDefault();
  }
}, { capture: true, passive: false });

document.addEventListener('touchcancel', () => { touchStart = null; }, true);

document.addEventListener('click', event => {
  const select = event.target.closest('select');
  if (select && (picker.open || openPicker(select))) event.preventDefault();
}, true);

document.addEventListener('keydown', event => {
  const select = event.target.closest('select');
  if (select && [' ', 'Enter', 'F4'].includes(event.key) && openPicker(select)) event.preventDefault();
}, true);

picker.onclick = event => {
  if (event.target !== picker) return;
  const bounds = picker.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right ||
      event.clientY < bounds.top || event.clientY > bounds.bottom) picker.close();
};
picker.onclose = () => {
  if (activeSelect?.isConnected) activeSelect.focus({ preventScroll: true });
  activeSelect = null;
};
