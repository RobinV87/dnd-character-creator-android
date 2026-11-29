import { showTrades } from './tradePackages.js';
import { adjustCoins, coinCountField, coinOptions, coinSummary, coinWeight, readCoinAmount } from './currency.js';
import { showLoadouts } from './equipmentLoadouts.js';

const person = '';
const bagDefaults = {
  'backpack': { capacity: 30, weight: 5 },
  'pouch': { capacity: 6, weight: 1 },
  'quiver': { capacity: null, weight: 1 },
  'sack': { capacity: 30, weight: 0.5 },
  "burglar's pack": { capacity: 30 },
  "diplomat's pack": { capacity: 30 },
  "druid's pack": { capacity: 30 },
  "dungeoneer's pack": { capacity: 30 },
  "entertainer's pack": { capacity: 30 },
  "explorer's pack": { capacity: 30 },
  "priest's pack": { capacity: 30 },
  "scholar's pack": { capacity: 30 },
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
function bagPreset(item) {
  const name = String(item.name ?? '').trim().toLowerCase().replace(/’/g, "'");
  return Object.hasOwn(bagDefaults, name) ? bagDefaults[name] : null;
}
const newStorageId = () => crypto.randomUUID();

function registerBag(inventory, item, capacity, preset) {
  const id = newStorageId();
  const weight = preset?.weight != null && (preset.fixedWeight || !knownWeight(item.weight) || Number(item.weight) === 0)
    ? preset.weight : item.weight;
  if ((item.quantity ?? 1) > 1) {
    item.quantity--;
    item.bagAutoDisabled = true;
    item = { ...item, quantity: 1 };
    delete item.loadoutId;
    inventory.items.push(item);
  }
  delete item.bagAutoDisabled;
  item.bagId = id;
  if (knownWeight(weight)) item.weight = weight;
  (inventory.storage ??= []).push({
    id, kind: 'bag', name: item.name, capacity, fixedWeight: preset?.fixedWeight === true
  });
  return id;
}

export function registerKnownBags(inventory) {
  const bagIds = new Set((inventory.storage ?? []).filter(location => location.kind === 'bag').map(location => location.id));
  let changed = false;
  for (const item of [...(inventory.items ?? [])]) {
    const preset = bagPreset(item);
    if (!preset || item.bagId || item.bagAutoDisabled || bagIds.has(item.locationId)) continue;
    const quantity = item.quantity ?? 1;
    // Avoid expanding an arbitrarily large stack into thousands of records.
    const individualBags = Number.isSafeInteger(quantity) && quantity <= 100 ? quantity : 1;
    for (let count = 0; count < individualBags; count++) {
      registerBag(inventory, item, preset.capacity, preset);
      changed = true;
    }
  }
  return changed;
}

function inventoryView(inventory) {
  const items = inventory.items ?? [];
  const storage = inventory.storage ?? [];
  const byId = new Map(storage.map(location => [location.id, location]));
  const locationOf = item => byId.has(item.locationId) ? item.locationId : person;
  const rows = new Map([[person, []], ...storage.map(location => [location.id, []])]);
  items.forEach((item, index) => rows.get(locationOf(item)).push({ item, index }));
  return { inventory, items, storage, byId, locationOf, rows };
}

function weightOf(rows) {
  return rows.reduce((total, { item }) => {
    if (knownWeight(item.weight)) total.weight += Number(item.weight) * (item.quantity ?? 1);
    else total.unknown += 1;
    return total;
  }, { weight: 0, unknown: 0 });
}

function locationWeight(view, location) {
  const total = weightOf(view.rows.get(location));
  total.weight += coinWeight(view.inventory, location);
  return total;
}

function carriedWeight(view) {
  const carried = view.rows.get(person);
  const total = locationWeight(view, person);
  for (const { item } of carried) {
    const bag = view.byId.get(item.bagId);
    if (!bag || bag.fixedWeight) continue;
    const contents = locationWeight(view, bag.id);
    total.weight += contents.weight;
    total.unknown += contents.unknown;
  }
  return total;
}

function weightText(total, capacity) {
  return `${format(total.weight)}${capacity == null ? '' : ' / ' + format(capacity)} lb${total.unknown ? ' + unweighed items' : ''}`;
}

const quantityOf = item => item.quantity ?? 1;
const personLabel = 'On your person';
const inventorySnapshot = inventory => JSON.stringify({
  items: inventory.items ?? [], storage: inventory.storage ?? [],
  currency: inventory.currency ?? {}, storedCurrency: inventory.storedCurrency ?? {}
});

function locationName(view, id) {
  const location = view.byId.get(id);
  if (!location) return personLabel;
  const bag = location.kind === 'bag' && view.items.find(item => item.bagId === id);
  const parent = bag && view.byId.get(view.locationOf(bag));
  return parent ? `${parent.name} › ${location.name}` : location.name;
}

export function inventoryDestinations(inventory) {
  const view = inventoryView(inventory);
  return [{ id: person, name: personLabel }, ...view.storage.map(location => ({
    ...location, name: locationName(view, location.id)
  }))];
}

function checkDestination(view, item, destination, quantity) {
  const target = view.byId.get(destination);
  if (destination !== person && !target) throw Error('That storage location no longer exists.');
  if (target?.kind !== 'bag') return;
  if (item.bagId || (bagPreset(item) && !item.bagAutoDisabled)) {
    throw Error('Move bags to your person or off-person storage.');
  }
  const total = weightOf([...view.rows.get(destination), { item: { ...item, quantity } }]);
  if (target.capacity != null && total.weight + coinWeight(view.inventory, destination) - target.capacity > 1e-8) {
    throw Error(`${target.name} would exceed its ${format(target.capacity)} lb capacity.`);
  }
}

export function addInventoryCoins(inventory, location, coin, quantity) {
  const view = inventoryView(inventory);
  checkDestination(view, { weight: 1 / 50 }, location, quantity);
  adjustCoins(inventory, location, coin, quantity);
}

export function addInventoryItem(inventory, item, destination = person) {
  const quantity = quantityOf(item);
  if (!Number.isSafeInteger(quantity) || quantity < 1) throw Error('Enter a valid quantity.');
  checkDestination(inventoryView(inventory), item, destination, quantity);
  (inventory.items ??= []).push({ ...item, locationId: destination });
}

function moveItem(inventory, index, destination, quantity) {
  const view = inventoryView(inventory);
  const item = view.items[index];
  if (!item || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > quantityOf(item)) {
    throw Error('Enter a quantity within the number available.');
  }
  if (view.locationOf(item) === destination) throw Error('Choose a different location.');
  checkDestination(view, item, destination, quantity);
  const moved = { ...item, quantity, locationId: destination, placement: '', equipped: false };
  if (quantity === quantityOf(item)) view.items[index] = moved;
  else {
    item.quantity -= quantity;
    delete moved.loadoutId;
    view.items.push(moved);
  }
  registerKnownBags(inventory);
}

export function showInventory(body, record, change, openCatalog, state) {
  const { inventory, character } = record;
  const { expanded } = state;
  const view = inventoryView(inventory);
  const strength = Number((character.sheet?.stats ?? character.stats)?.STR);
  const size = character.sheet?.size ?? character.size ?? 'Medium';
  const multiplier = { Tiny: 0.5, Large: 2, Huge: 4, Gargantuan: 8 }[size] ?? 1;
  const capacity = strength > 0 ? strength * 15 * multiplier : null;
  const carried = carriedWeight(view);
  const locations = inventoryDestinations(inventory);
  const locationOptions = locations.map(location => option(location.id, location.name, state.coinFrom ?? person)).join('');
  const coinLine = id => {
    const coins = coinSummary(inventory, id);
    return coins ? `<p class="muted inventory-coins">${coins} · ${format(coinWeight(inventory, id))} lb of coins</p>` : '';
  };
  const nameAndCount = item => `${item.name}${quantityOf(item) > 1 ? ' × ' + quantityOf(item) : ''}`;
  const metadata = item => [
    item.equipped ? 'Equipped' : '', item.placement, item.category,
    knownWeight(item.weight) ? `${format(Number(item.weight) * quantityOf(item))} lb` : 'Weight unknown'
  ].filter(Boolean).join(' · ');

  function reveal(id) {
    expanded.add(id);
    const bag = view.items.find(item => item.bagId === id);
    if (bag) expanded.add(view.locationOf(bag));
  }

  function itemRow(item, index, searchResult = false) {
    const bag = view.byId.get(item.bagId);
    const contents = bag && view.rows.get(bag.id);
    const place = searchResult ? locationName(view, view.locationOf(item)) + ' · ' : '';
    return `<article class="inventory-item">
      <button type="button" class="inventory-item-open" data-open-item="${index}">
        <strong>${escape(nameAndCount(item))}</strong>
        <span class="muted">${escape(place + metadata(item))}</span>
      </button>
      ${bag && !searchResult ? `<details class="inventory-bag-contents" data-location="${escape(bag.id)}"${expanded.has(bag.id) ? ' open' : ''}>
        <summary>Contents · ${contents.length} · ${escape(weightText(locationWeight(view, bag.id), bag.capacity))}</summary>
        <button type="button" data-add-at="${escape(bag.id)}">Add to ${escape(bag.name)}</button>
        <button type="button" data-coins-at="${escape(bag.id)}">Manage coins</button>
        ${coinLine(bag.id)}
        ${contents.map(({item, index}) => itemRow(item, index)).join('') || (coinSummary(inventory, bag.id) ? '' : '<p class="muted">Empty.</p>')}
      </details>` : ''}
    </article>`;
  }

  function group(rows, empty = '') {
    return rows.map(({item, index}) => itemRow(item, index)).join('') || empty;
  }

  function showItem(index, moving = false) {
    const item = view.items[index];
    const location = view.locationOf(item);
    const bag = view.byId.get(item.bagId);
    const preset = bagPreset(item);
    const onPerson = location === person;
    const destinations = locations.filter(target => target.id !== location &&
      (target.kind !== 'bag' || (!item.bagId && (!preset || item.bagAutoDisabled))));
    const canUse = item.category === 'consumable' && !bag;
    const onCharacter = onPerson || (view.byId.get(location)?.kind === 'bag' &&
      view.items.some(entry => entry.bagId === location && view.locationOf(entry) === person));
    body.innerHTML = `<div class="inventory-detail">
      <button type="button" id="inventory-back">← Back to inventory</button>
      <h3>${escape(nameAndCount(item))}</h3>
      <p class="muted">${escape(locationName(view, location))} · ${escape(metadata(item))}</p>
      ${item.description ? `<p class="sheet-note">${escape(item.description)}</p>` : ''}
      <div class="sheet-actions">
        ${canUse && onCharacter ? '<button type="button" id="inventory-use">Use one</button>' : ''}
        ${onPerson ? `<button type="button" id="inventory-equip">${item.equipped ? 'Unequip' : 'Equip'}</button>` : ''}
        ${destinations.length && !moving ? '<button type="button" id="inventory-move">Move</button>' : ''}
      </div>
      ${moving ? `<form id="inventory-transfer">
        <label>Move to<select name="destination">${destinations.map(target => option(target.id, target.name)).join('')}</select></label>
        ${quantityOf(item) > 1 ? `<label>Quantity<input name="quantity" type="number" min="1" max="${quantityOf(item)}" value="${quantityOf(item)}" required inputmode="numeric"></label>` : ''}
        <button>Move item</button></form>` : ''}
      ${onPerson ? `<form id="inventory-place">
        <label>Body placement<select name="placement">${placements.map((placement, i) =>
          option(i ? placement : '', placement, item.placement ?? '')).join('')}</select></label>
        <button>Set placement</button></form>
        <form id="inventory-ac"><label>AC bonus when equipped<input name="ac" type="number" min="-20" max="20"
          value="${escape(item.equipmentAcBonus ?? 0)}" required></label><button>Save AC bonus</button></form>` : ''}
      ${!bag && view.byId.get(location)?.kind !== 'bag' ? `<form id="inventory-bag"><label>Bag capacity in lb (optional)
        <input name="capacity" type="number" min="0" step="any" value="${escape(preset?.capacity ?? '')}"></label>
        <button>Use as a bag</button></form>` : ''}
      ${bag ? '<button type="button" id="inventory-unregister">Remove bag setup</button>' : ''}
      <button type="button" id="inventory-remove">Remove item</button>
    </div>`;
    body.scrollTop = 0;
    bindClick('#inventory-back', () => {
      showList();
      body.scrollTop = 0;
      body.querySelector('#inventory-query').focus({ preventScroll: true });
    });
    bindClick('#inventory-move', () => {
      showItem(index, true);
      body.querySelector('#inventory-transfer select').focus();
    });
    bindClick('#inventory-use', () => change(row => {
      const items = row.inventory.items;
      if (quantityOf(items[index]) === 1) items.splice(index, 1);
      else items[index].quantity--;
    }));
    bindClick('#inventory-equip', () => change(row => {
      const current = row.inventory.items[index];
      current.equipped = !current.equipped;
    }));
    bindForm('#inventory-transfer', data => {
      const oldUndo = state.undo;
      const destination = data.get('destination');
      const quantity = Number(data.get('quantity') ?? 1);
      if (!change(row => {
        const before = inventorySnapshot(row.inventory);
        moveItem(row.inventory, index, destination, quantity);
        state.undo = { before, after: inventorySnapshot(row.inventory), label: `Moved ${quantity} × ${item.name}` };
        reveal(destination);
      }, true)) state.undo = oldUndo;
    });
    bindForm('#inventory-place', data => change(row => {
      row.inventory.items[index].placement = data.get('placement');
    }));
    bindForm('#inventory-ac', data => change(row => {
      row.inventory.items[index].equipmentAcBonus = Number(data.get('ac'));
    }));
    bindForm('#inventory-bag', data => change(row => {
      const capacity = data.get('capacity');
      reveal(registerBag(row.inventory, row.inventory.items[index], capacity === '' ? null : Number(capacity), preset));
    }));
    const clearBag = inv => {
      if (!bag) return;
      if (coinWeight(inv, bag.id) || inv.items.some(entry => entry.locationId === bag.id)) throw Error('Empty the bag first.');
      inv.storage = inv.storage.filter(entry => entry.id !== bag.id);
    };
    bindClick('#inventory-unregister', () => change(row => {
      clearBag(row.inventory);
      const current = row.inventory.items[index];
      delete current.bagId;
      current.bagAutoDisabled = true;
    }));
    bindClick('#inventory-remove', () => {
      if (!confirm(`Remove ${item.name}?`)) return;
      change(row => {
        clearBag(row.inventory);
        row.inventory.items.splice(index, 1);
      });
    });
  }

  function showList() {
    const local = view.rows.get(person);
    const external = view.storage.filter(location => location.kind !== 'bag');
    const undo = state.undo && state.undo.after === inventorySnapshot(inventory) ? state.undo : null;
    body.innerHTML = `<div class="inventory-toolbar">
      <div class="inventory-weight">
        <div><strong>Carried weight</strong><span>${escape(weightText(carried, capacity))}</span></div>
        ${capacity ? `<progress aria-label="Carried weight" value="${Math.min(carried.weight, capacity)}" max="${capacity}"></progress>` : ''}
        ${capacity && carried.weight > capacity ? '<p class="inventory-warning">Over carrying capacity.</p>' : ''}
      </div>
      <div class="inventory-search"><label>Search your pack<input id="inventory-query" type="search" autocomplete="off" value="${escape(state.query)}"></label>
        <button type="button" id="sheet-browse" class="inventory-add">+ Add item</button></div>
      ${undo ? `<div class="inventory-undo" role="status"><span>${escape(undo.label)}</span><button type="button" id="inventory-undo">Undo</button></div>` : ''}
      <details class="inventory-location"${state.coinsOpen ? ' open' : ''} id="inventory-coins"><summary>Coins${coinSummary(inventory) ? ` · ${coinSummary(inventory)} on your person` : ''}</summary>
        ${locations.filter(location => coinWeight(inventory, location.id)).map(location =>
          `<div><strong>${escape(location.name)}</strong>${coinLine(location.id)}</div>`).join('') || '<p class="muted">No coins recorded.</p>'}
        <form id="inventory-coin-form">
          <label>Action<select name="action"><option value="add">Add coins</option><option value="move">Move coins</option><option value="remove">Remove coins</option></select></label>
          <label id="coin-location-label">Location<select name="location">${locationOptions}</select></label>
          <label id="coin-destination" hidden>To<select name="destination">${locationOptions}</select></label>
          <label>Denomination<select name="coin">${coinOptions}</select></label>
          ${coinCountField}<button>Save coins</button>
        </form>
      </details>
    </div>
    <div id="inventory-trades"></div><div id="inventory-loadouts"></div><div id="inventory-groups"></div>`;
    const coinPanel = body.querySelector('#inventory-coins');
    coinPanel.ontoggle = () => { if (coinPanel.isConnected) state.coinsOpen = coinPanel.open; };
    const coinForm = body.querySelector('#inventory-coin-form');
    coinForm.elements.action.onchange = () => {
      coinForm.querySelector('#coin-destination').hidden = coinForm.elements.action.value !== 'move';
    };
    bindForm('#inventory-coin-form', data => change(({ inventory }) => {
      const { coin, quantity } = readCoinAmount(data);
      const action = data.get('action');
      const location = data.get('location');
      const destination = data.get('destination');
      if (action === 'move' && location === destination) throw Error('Choose a different destination.');
      if (action !== 'add') adjustCoins(inventory, location, coin, -quantity);
      if (action !== 'remove') addInventoryCoins(inventory, action === 'move' ? destination : location, coin, quantity);
      state.coinsOpen = true;
      state.coinFrom = action === 'move' ? destination : location;
      reveal(state.coinFrom);
    }));
    showTrades(body.querySelector('#inventory-trades'), inventory, change);
    showLoadouts(body.querySelector('#inventory-loadouts'), inventory, change, state);
    bindClick('#sheet-browse', () => openCatalog(person));
    bindClick('#inventory-undo', () => {
      if (change(row => {
        if (inventorySnapshot(row.inventory) !== undo.after) throw Error('Inventory changed after the move.');
        Object.assign(row.inventory, JSON.parse(undo.before));
      })) state.undo = null;
    });

    function displayGroups() {
      const root = body.querySelector('#inventory-groups');
      const term = state.query.trim().toLowerCase();
      if (term) {
        const matches = view.items.flatMap((item, index) => {
          const text = [item.name, item.category, locationName(view, view.locationOf(item))].join(' ').toLowerCase();
          return text.includes(term) ? [itemRow(item, index, true)] : [];
        });
        root.innerHTML = `<h4>Search results</h4>${matches.join('') || '<p class="muted">No matching items.</p>'}`;
      } else {
        root.innerHTML = `<h3>On your person</h3>
          ${local.some(({item}) => item.equipped) ? `<h4>Equipped</h4>${group(local.filter(({item}) => item.equipped))}` : ''}
          ${local.some(({item}) => item.equipped) && local.some(({item}) => !item.equipped) ? '<h4>Carried</h4>' : ''}
          ${group(local.filter(({item}) => !item.equipped), local.length ? '' : '<p class="muted">Nothing carried.</p>')}
          <h3>Stored elsewhere</h3>
          ${external.map(location => {
            const rows = view.rows.get(location.id);
            return `<details class="inventory-location" data-location="${escape(location.id)}"${expanded.has(location.id) ? ' open' : ''}>
              <summary><strong>${escape(location.name)}</strong> · ${rows.length}</summary>
              <button type="button" data-add-at="${escape(location.id)}">Add to ${escape(location.name)}</button>
              ${coinLine(location.id)}
              ${group(rows, coinSummary(inventory, location.id) ? '' : '<p class="muted">Empty.</p>')}
              <button type="button" data-remove-storage="${escape(location.id)}">Remove storage</button>
            </details>`;
          }).join('')}
          <details class="inventory-location"><summary>Add off-person storage</summary>
            <form id="register-storage"><label>Storage name<input name="name" maxlength="80" placeholder="Safe house chest" required></label>
            <label>Type<select name="kind"><option value="chest">Chest</option><option value="vehicle">Cart or vehicle</option><option value="cache">Other storage</option></select></label>
            <button>Add storage</button></form></details>`;
      }
      for (const button of root.querySelectorAll('[data-open-item]')) {
        button.onclick = () => showItem(Number(button.dataset.openItem));
      }
      for (const button of root.querySelectorAll('[data-add-at]')) {
        button.onclick = () => openCatalog(button.dataset.addAt);
      }
      for (const button of root.querySelectorAll('[data-coins-at]')) {
        button.onclick = () => {
          coinPanel.open = true;
          coinForm.elements.location.value = button.dataset.coinsAt;
          coinForm.elements.location.focus();
        };
      }
      for (const details of root.querySelectorAll('[data-location]')) {
        details.ontoggle = () => {
          if (!details.isConnected) return;
          if (details.open) expanded.add(details.dataset.location);
          else expanded.delete(details.dataset.location);
        };
      }
      for (const button of root.querySelectorAll('[data-remove-storage]')) button.onclick = () => change(row => {
        const id = button.dataset.removeStorage;
        if (coinWeight(row.inventory, id) || (row.inventory.items ?? []).some(item => item.locationId === id)) throw Error('Move the contents out before removing storage.');
        row.inventory.storage = row.inventory.storage.filter(entry => entry.id !== id);
        expanded.delete(id);
      });
      bindForm('#register-storage', data => change(row => {
        const name = data.get('name').trim();
        if (!name) throw Error('Enter a storage name.');
        const id = newStorageId();
        (row.inventory.storage ??= []).push({ id, name, kind: data.get('kind') });
        expanded.add(id);
      }));
    }
    const input = body.querySelector('#inventory-query');
    input.oninput = () => {
      state.query = input.value;
      displayGroups();
    };
    displayGroups();
  }

  function bindClick(selector, handler) {
    const button = body.querySelector(selector);
    if (button) button.onclick = handler;
  }
  function bindForm(selector, handler) {
    const form = body.querySelector(selector);
    if (form) form.onsubmit = event => {
      event.preventDefault();
      handler(new FormData(form));
    };
  }

  showList();
}
