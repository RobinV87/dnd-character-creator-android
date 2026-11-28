const person = '';
const bagDefaults = {
  'backpack': { capacity: 30, weight: 5 },
  'pouch': { capacity: 6, weight: 1 },
  'sack': { capacity: 30, weight: 0.5 },
  'bag of holding': { capacity: 500, weight: 15, fixedWeight: true }
};
const placements = ['Carried loose', 'Main hand', 'Off hand', 'Both hands', 'Back',
  'Head', 'Neck', 'Torso', 'Waist', 'Arms', 'Hands', 'Legs', 'Feet'];

const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[ch]);
const format = weight => weight.toLocaleString(undefined, { maximumFractionDigits: 2 });
const knownWeight = value => value != null && value !== '' && Number.isFinite(Number(value)) && Number(value) >= 0;
const option = (value, label, selected) =>
  `<option value="${escape(value)}"${value === selected ? ' selected' : ''}>${escape(label)}</option>`;
const bagPreset = item => Object.hasOwn(bagDefaults, item.name.trim().toLowerCase())
  ? bagDefaults[item.name.trim().toLowerCase()] : {};
const newStorageId = () => crypto.randomUUID();

function inventoryView(inventory) {
  const items = inventory.items ?? [];
  const storage = inventory.storage ?? [];
  const byId = new Map(storage.map(location => [location.id, location]));
  const locationOf = item => byId.has(item.locationId) ? item.locationId : person;
  const rows = new Map([[person, []], ...storage.map(location => [location.id, []])]);
  items.forEach((item, index) => rows.get(locationOf(item)).push({ item, index }));
  return { items, storage, byId, locationOf, rows };
}

function weightOf(rows) {
  return rows.reduce((total, { item }) => {
    if (knownWeight(item.weight)) total.weight += Number(item.weight) * (item.quantity ?? 1);
    else total.unknown += 1;
    return total;
  }, { weight: 0, unknown: 0 });
}

function carriedWeight(view) {
  const carried = view.rows.get(person);
  const total = weightOf(carried);
  for (const { item } of carried) {
    const bag = view.byId.get(item.bagId);
    if (!bag || bag.fixedWeight) continue;
    const contents = weightOf(view.rows.get(bag.id));
    total.weight += contents.weight;
    total.unknown += contents.unknown;
  }
  return total;
}

function weightText(total, capacity) {
  return `${format(total.weight)}${capacity == null ? '' : ' / ' + format(capacity)} lb${total.unknown ? ' + unweighed items' : ''}`;
}

function moveItem(inventory, index, destination) {
  const view = inventoryView(inventory);
  const item = view.items[index];
  const target = view.byId.get(destination);
  if (destination && !target) throw Error('That storage location no longer exists.');
  if (view.locationOf(item) === destination) return;
  if (target?.kind === 'bag') {
    if (item.bagId) throw Error('Move bags to your person or off-person storage.');
    const total = weightOf([...view.rows.get(destination), { item }]);
    if (target.capacity != null && total.weight - target.capacity > 1e-8) {
      throw Error(`${target.name} would exceed its ${format(target.capacity)} lb capacity.`);
    }
  }
  item.locationId = destination;
  item.placement = '';
  item.equipped = false;
}

export function showInventory(body, record, change, openCatalog, expandedLocations) {
  const { inventory, character } = record;
  const view = inventoryView(inventory);
  const stats = character.sheet?.stats ?? character.stats;
  const strength = Number(stats?.STR);
  const size = character.sheet?.size ?? character.size ?? 'Medium';
  const sizeMultiplier = { Tiny: 0.5, Large: 2, Huge: 4, Gargantuan: 8 }[size] ?? 1;
  const capacity = strength > 0 ? strength * 15 * sizeMultiplier : null;
  const carried = carriedWeight(view);
  const coinLine = Object.entries(inventory.currency ?? {})
    .map(([coin, amount]) => `${escape(amount)} ${escape(coin)}`).join(' · ');

  function itemMarkup(item, index, onPerson, inExternal) {
    const location = view.locationOf(item);
    const options = view.storage.filter(target => !item.bagId || target.kind !== 'bag');
    const bag = view.byId.get(item.bagId);
    const preset = bagPreset(item);
    return `<article class="inventory-item">
      <strong>${escape(item.name)} × ${escape(item.quantity ?? 1)}</strong>
      <p class="muted">${[onPerson ? item.placement : '', onPerson && item.equipped ? 'Equipped' : '',
        inExternal ? '' : knownWeight(item.weight) ? `${format(Number(item.weight))} lb each` : 'Weight unknown'].filter(Boolean).map(escape).join(' · ')}</p>
      <details><summary>Manage ${escape(item.name)}</summary>
        ${item.description ? `<p class="sheet-note">${escape(item.description)}</p>` : ''}
        ${options.length || !onPerson ? `<form data-move="${index}">
          <label>Move to<select name="destination">${option(person, 'On your person', location)}
            ${options.map(target => option(target.id, target.name, location)).join('')}</select></label>
          <button>Move item</button></form>` : ''}
        ${onPerson ? `<form data-place="${index}"><label>Body placement<select name="placement">
          ${placements.map((placement, i) => option(i ? placement : '', placement, item.placement ?? '')).join('')}
          </select></label><button>Set placement</button></form>
          <button type="button" data-equip="${index}">${item.equipped ? 'Unequip' : 'Equip'}</button>` : ''}
        ${!bag && (onPerson || inExternal) ? `<details><summary>Use as a bag</summary><form data-bag="${index}">
          <label>Capacity in lb (optional)<input type="number" name="capacity" inputmode="decimal" min="0" step="any" value="${escape(preset.capacity ?? '')}"></label>
          <button>Register bag</button></form></details>` : ''}
        ${bag ? `<button type="button" data-empty-bag="${index}">Remove bag setup</button>` : ''}
        <button type="button" data-remove-item="${index}">Remove item</button>
      </details></article>`;
  }

  function locationMarkup(location) {
    const id = location?.id ?? person;
    const rows = view.rows.get(id);
    const external = location && location.kind !== 'bag';
    const parent = location?.kind === 'bag' ? view.items.find(item => item.bagId === id) : null;
    const storedAt = parent && view.byId.get(view.locationOf(parent));
    const description = external ? 'Off-person storage' : location
      ? [storedAt ? `Stored in ${storedAt.name}` : 'Carried bag', weightText(weightOf(rows), location.capacity)].join(' · ')
      : `Carried weight ${weightText(carried, capacity)}`;
    return `<details class="inventory-location" data-location="${escape(id)}"${expandedLocations.has(id) ? ' open' : ''}>
      <summary><strong>${escape(location?.name ?? 'On your person')}</strong> · ${rows.length} ${rows.length === 1 ? 'entry' : 'entries'}
      <span class="inventory-location-note muted">${escape(description)}</span></summary>
      ${!location && capacity != null && carried.weight > capacity ? '<p class="inventory-warning">Over carrying capacity.</p>' : ''}
      ${rows.map(({ item, index }) => itemMarkup(item, index, !location, external)).join('') || '<p class="muted">Empty.</p>'}
      ${external ? `<button type="button" data-remove-storage="${escape(id)}">Remove storage</button>` : ''}
    </details>`;
  }

  body.innerHTML = `<h3>Equipment</h3><button type="button" id="sheet-browse">Browse items</button>
    ${coinLine ? `<p class="muted">${coinLine}</p>` : ''}
    ${locationMarkup(null)}${view.storage.map(locationMarkup).join('')}
    <details class="inventory-location"><summary>Add off-person storage</summary>
      <form id="register-storage"><label>Storage name<input name="name" maxlength="80" placeholder="Safe house chest" required></label>
        <label>Type<select name="kind"><option value="chest">Chest</option><option value="vehicle">Cart or vehicle</option><option value="cache">Other storage</option></select></label>
        <button>Add storage</button></form></details>
    <details class="inventory-location"><summary>Add a custom item</summary>
      <form id="sheet-item"><label>Item name<input name="name" maxlength="100" required></label>
        <label>Quantity<input type="number" name="quantity" min="1" value="1" inputmode="numeric" required></label>
        <label>Weight per item in lb (optional)<input type="number" name="weight" min="0" step="any" inputmode="decimal"></label>
        <button>Add item</button></form></details>`;
  body.querySelector('#sheet-browse').onclick = openCatalog;

  for (const details of body.querySelectorAll('[data-location]')) {
    details.ontoggle = () => {
      if (!details.isConnected) return;
      if (details.open) expandedLocations.add(details.dataset.location);
      else expandedLocations.delete(details.dataset.location);
    };
  }

  function forms(selector, handler) {
    for (const form of body.querySelectorAll(selector)) {
      form.onsubmit = event => {
        event.preventDefault();
        change(row => handler(row.inventory, new FormData(form), form.dataset));
      };
    }
  }
  forms('#register-storage', (inventory, data) => {
    const name = data.get('name').trim();
    if (!name) throw Error('Enter a storage name.');
    const id = newStorageId();
    (inventory.storage ??= []).push({ id, name, kind: data.get('kind') });
    expandedLocations.add(id);
  });
  forms('#sheet-item', (inventory, data) => {
    const name = data.get('name').trim();
    const quantity = Number(data.get('quantity'));
    if (!name || !Number.isSafeInteger(quantity) || quantity < 1) throw Error('Enter an item name and valid quantity.');
    const weight = data.get('weight');
    (inventory.items ??= []).push({ name, quantity, ...(weight ? { weight: Number(weight) } : {}) });
    expandedLocations.add(person);
  });
  forms('[data-move]', (inventory, data, dataset) => {
    const destination = data.get('destination');
    moveItem(inventory, Number(dataset.move), destination);
    expandedLocations.add(destination);
  });
  forms('[data-place]', (inventory, data, dataset) => {
    inventory.items[Number(dataset.place)].placement = data.get('placement');
  });
  forms('[data-bag]', (inventory, data, dataset) => {
    const item = inventory.items[Number(dataset.bag)];
    const preset = bagPreset(item);
    const capacity = data.get('capacity');
    const id = newStorageId();
    if ((item.quantity ?? 1) > 1) {
      item.quantity--;
      inventory.items.push({ ...item, quantity: 1, bagId: id, weight: preset.weight ?? item.weight });
    } else {
      item.bagId = id;
      item.weight = preset.weight ?? item.weight;
    }
    (inventory.storage ??= []).push({ id, kind: 'bag', name: item.name, capacity: capacity === '' ? null : Number(capacity),
      fixedWeight: preset.fixedWeight === true });
    expandedLocations.add(id);
  });

  function buttons(selector, handler) {
    for (const button of body.querySelectorAll(selector)) {
      button.onclick = () => handler(button.dataset);
    }
  }
  buttons('[data-equip]', dataset => change(row => {
    const item = row.inventory.items[Number(dataset.equip)];
    item.equipped = !item.equipped;
  }));
  buttons('[data-empty-bag]', dataset => change(row => {
    const inventory = row.inventory;
    const item = inventory.items[Number(dataset.emptyBag)];
    if (inventory.items.some(entry => entry.locationId === item.bagId)) throw Error('Empty the bag before removing its setup.');
    inventory.storage = inventory.storage.filter(location => location.id !== item.bagId);
    delete item.bagId;
  }));
  buttons('[data-remove-item]', dataset => {
    const index = Number(dataset.removeItem);
    if (!confirm(`Remove ${view.items[index].name}?`)) return;
    change(row => {
      const inventory = row.inventory;
      const item = inventory.items[index];
      if (item.bagId && inventory.items.some(entry => entry.locationId === item.bagId)) throw Error('Empty the bag before removing it.');
      if (item.bagId) inventory.storage = inventory.storage.filter(location => location.id !== item.bagId);
      inventory.items.splice(index, 1);
    });
  });
  buttons('[data-remove-storage]', dataset => change(row => {
    const inventory = row.inventory;
    const id = dataset.removeStorage;
    if ((inventory.items ?? []).some(item => item.locationId === id)) throw Error('Move the contents out before removing storage.');
    inventory.storage = inventory.storage.filter(location => location.id !== id);
    expandedLocations.delete(id);
  }));
}
