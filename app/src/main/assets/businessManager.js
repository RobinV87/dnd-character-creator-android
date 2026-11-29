import { adjustCoins, coinCountField, coinOptions, coinSummary, coinValues, readCoinAmount } from './currency.js';
import { addInventoryCoins, addInventoryItem, inventoryDestinations } from './inventoryStorage.js';

const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[ch]);
const numbered = (value, min = 0) => Number.isSafeInteger(value) && value >= min;
const title = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 100;
const coins = cp => `${(cp / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })} gp`;
const gpInput = (name, label, value = '0') =>
  `<label>${label}<input name="${name}" type="number" min="0" max="99999999" step="0.01" value="${value}" required inputmode="decimal"></label>`;
const quantityInput = (label, max = 999999) =>
  `<label>${label}<input name="quantity" type="number" min="1" max="${max}" value="1" required inputmode="numeric"></label>`;

const stockFields = {
  weight: value => Number.isFinite(Number(value)) && Number(value) >= 0 &&
    (typeof value === 'number' || typeof value === 'string' && value.trim() !== ''),
  category: value => typeof value === 'string',
  rarity: value => typeof value === 'string',
  source: value => typeof value === 'string',
  value: value => value === null || Number.isFinite(value),
  description: value => typeof value === 'string',
  equipmentAcBonus: value => Number.isInteger(value) && Math.abs(value) <= 20,
  loadoutId: value => typeof value === 'string' && value.length > 0,
  bagAutoDisabled: value => typeof value === 'boolean'
};

function stockDetails(item) {
  return Object.fromEntries(Object.entries(stockFields)
    .filter(([key, valid]) => valid(item[key])).map(([key]) => [key, item[key]]));
}

function validActivity(entry) {
  if (!entry || !Number.isFinite(entry.at)) return false;
  if (entry.kind === 'downtime') {
    return numbered(entry.days, 1) && entry.days <= 9999 &&
      typeof entry.notes === 'string' && entry.notes.trim().length > 0 && entry.notes.length <= 1000 &&
      numbered(entry.income) && numbered(entry.expenses);
  }
  if (['cash-in', 'cash-out'].includes(entry.kind)) {
    return Object.hasOwn(coinValues, entry.coin) && numbered(entry.quantity, 1) &&
      numbered(entry.amount, 1) && entry.amount === entry.quantity * coinValues[entry.coin] &&
      typeof entry.location === 'string' && entry.location.trim().length > 0;
  }
  if (['deposit', 'withdrawal'].includes(entry.kind)) {
    return title(entry.name) && numbered(entry.quantity, 1) &&
      typeof entry.location === 'string' && entry.location.trim().length > 0;
  }
  return ['sale', 'restock'].includes(entry.kind) && title(entry.name) &&
    numbered(entry.quantity, 1) && numbered(entry.amount);
}

function activityText(entry) {
  if (entry.kind === 'downtime') {
    return `Downtime · ${entry.days} ${entry.days === 1 ? 'day' : 'days'} · +${coins(entry.income)} income · −${coins(entry.expenses)} expenses`;
  }
  if (['cash-in', 'cash-out'].includes(entry.kind)) {
    const direction = entry.kind === 'cash-in' ? `from ${entry.location} into shop cash` : `from shop cash to ${entry.location}`;
    return `Moved ${entry.quantity} ${entry.coin} ${direction}`;
  }
  const lot = `${entry.quantity} × ${entry.name}`;
  if (entry.kind === 'deposit') return `Moved ${lot} from ${entry.location} into stock`;
  if (entry.kind === 'withdrawal') return `Moved ${lot} from stock to ${entry.location}`;
  return entry.kind === 'sale' ? `Sold ${lot} · +${coins(entry.amount)}` : `Restocked ${lot} · −${coins(entry.amount)}`;
}

const profileFields = {
  businessType: { label: 'Business type', max: 80 },
  address: { label: 'Location', max: 120 },
  description: { label: 'Business notes', max: 1000 }
};

function profileInputs(shop = {}) {
  return Object.entries(profileFields).map(([key, { label, max }]) => {
    const value = escape(shop[key]);
    return key === 'description'
      ? `<label>${label}<textarea name="${key}" maxlength="${max}" rows="3">${value}</textarea></label>`
      : `<label>${label}<input name="${key}" maxlength="${max}" value="${value}"></label>`;
  }).join('');
}

function saveProfile(shop, data) {
  for (const [key, { max }] of Object.entries(profileFields)) {
    const value = data.get(key).trim();
    if (value.length > max) throw Error('One of the business profile fields is too long.');
    if (value) shop[key] = value;
    else delete shop[key];
  }
}

export function validBusinesses(businesses, sidekicks = []) {
  if (!Array.isArray(businesses)) return false;
  const ids = new Set(), assigned = new Set();
  const owners = new Set((sidekicks ?? []).map(sidekick => sidekick.id));
  for (const shop of businesses) {
    if (!shop || typeof shop.id !== 'string' || !shop.id || ids.has(shop.id) || !title(shop.name) ||
        !numbered(shop.cash) || !Array.isArray(shop.stock) || !Array.isArray(shop.staff) || !Array.isArray(shop.history)) return false;
    if (Object.entries(profileFields).some(([key, field]) =>
      shop[key] !== undefined && (typeof shop[key] !== 'string' || shop[key].length > field.max))) return false;
    ids.add(shop.id);
    const stock = new Set();
    for (const entry of shop.stock) {
      if (!entry || typeof entry.id !== 'string' || !entry.id || stock.has(entry.id) ||
          !title(entry.name) || !numbered(entry.quantity) || !numbered(entry.price) ||
          (entry.details !== undefined && (!entry.details || typeof entry.details !== 'object' || Array.isArray(entry.details) ||
            Object.entries(entry.details).some(([key, value]) => !Object.hasOwn(stockFields, key) || !stockFields[key](value))))) return false;
      stock.add(entry.id);
    }
    for (const worker of shop.staff) {
      if (!worker || !owners.has(worker.sidekickId) || assigned.has(worker.sidekickId) ||
          !['shop', 'adventure'].includes(worker.status)) return false;
      assigned.add(worker.sidekickId);
    }
    if (!shop.history.every(validActivity)) return false;
  }
  return true;
}

function copper(value) {
  if (!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(value)) throw Error('Enter a GP amount with up to two decimal places.');
  const [whole, cents = ''] = value.split('.');
  const result = Number(whole) * 100 + Number(cents.padEnd(2, '0'));
  if (!numbered(result)) throw Error('That amount is too large.');
  return result;
}

function itemQuantity(value, minimum = 1) {
  const quantity = Number(value);
  if (!numbered(quantity, minimum) || quantity > 999999) throw Error('Enter a valid stock quantity.');
  return quantity;
}

function transact(shop, item, kind, quantity, unitPrice) {
  const amount = quantity * unitPrice;
  if (!numbered(amount)) throw Error('That amount is too large.');
  if (kind === 'sale' && quantity > item.quantity) throw Error('There is not enough stock for that sale.');
  if (kind === 'restock' && amount > shop.cash) throw Error('The business does not have enough cash to restock.');
  const cash = shop.cash + (kind === 'sale' ? amount : -amount);
  const stock = item.quantity + (kind === 'sale' ? -quantity : quantity);
  if (!numbered(cash) || !numbered(stock) || stock > 999999) throw Error('That transaction exceeds the supported balance or stock.');
  shop.cash = cash;
  item.quantity = stock;
  if (kind === 'sale' && item.details) delete item.details.loadoutId;
  shop.history.unshift({ kind, name: item.name, quantity, amount, at: Date.now() });
}

export function showBusinesses(root, inventory, change, state) {
  const businesses = inventory.businesses ?? [];
  const destinations = inventoryDestinations(inventory);
  const locationNames = new Map(destinations.map(location => [location.id, location.name]));
  const transferable = (inventory.items ?? []).flatMap((item, index) => item.bagId ? [] : [{ item, index }]);
  const sidekicks = inventory.sidekicks ?? [];
  const assigned = new Set(businesses.flatMap(shop => shop.staff.map(worker => worker.sidekickId)));
  const available = sidekicks.filter(sidekick => !assigned.has(sidekick.id));
  const current = businesses.find(shop => shop.id === state.shop);
  const newBusiness = `<details class="inventory-location"><summary>Add business</summary>
    <form id="business-add"><label>Business name<input name="name" maxlength="100" required></label>
    ${profileInputs()}${gpInput('cash', 'Opening cash (gp)')}<button>Create business</button></form></details>`;

  function renderList() {
    root.innerHTML = `<h3>Businesses</h3>${businesses.map(shop => `
      <article class="business-card"><button type="button" class="inventory-item-open" data-business-open="${escape(shop.id)}">
        <strong>${escape(shop.name)}</strong><span class="muted">${coins(shop.cash)} · ${shop.stock.length} stock lines · ${shop.staff.length} staff</span>
      </button></article>`).join('') || '<p class="muted">This character has no businesses yet.</p>'}${newBusiness}`;
    for (const button of root.querySelectorAll('[data-business-open]')) {
      button.onclick = () => {
        state.shop = button.dataset.businessOpen;
        renderShop(businesses.find(shop => shop.id === state.shop));
      };
    }
    bindForm('#business-add', (inv, data) => {
      const name = data.get('name').trim();
      if (!title(name)) throw Error('Enter a business name.');
      const cash = copper(data.get('cash'));
      const shop = { id: crypto.randomUUID(), name, cash, stock: [], staff: [], history: [] };
      saveProfile(shop, data);
      (inv.businesses ??= []).push(shop);
      state.shop = shop.id;
    });
    root.scrollTop = 0;
  }

  function renderShop(shop) {
    root.innerHTML = `
      <button type="button" id="sheet-business-back">← Back to businesses</button>
      <h3>${escape(shop.name)}</h3>
      ${shop.businessType || shop.address ? `<p class="muted">${[shop.businessType, shop.address].filter(Boolean).map(escape).join(' · ')}</p>` : ''}
      ${shop.description ? `<p class="sheet-note">${escape(shop.description)}</p>` : ''}
      <div class="inventory-weight"><div><strong>Shop cash</strong><span>${coins(shop.cash)}</span></div></div>
      <details class="inventory-location"${state.cashOpen === shop.id ? ' open' : ''}><summary>Transfer coins</summary>
        <form id="business-cash-transfer">
          <label>Direction<select name="direction">
            <option value="cash-in"${state.cashDirection === 'cash-in' ? ' selected' : ''}>Deposit into shop</option>
            <option value="cash-out"${state.cashDirection === 'cash-out' ? ' selected' : ''}>Withdraw from shop</option>
          </select></label>
          <label>Character coin location<select name="coinLocation">${destinations.map(location =>
            `<option value="${escape(location.id)}">${escape(location.name)} · ${coinSummary(inventory, location.id) || 'No coins'}</option>`).join('')}</select></label>
          <label>Denomination<select name="coin">${coinOptions}</select></label>
          ${coinCountField}
          <p class="muted">Shop cash pools the value of deposits. Choose the denomination you want to withdraw.</p>
          <button>Transfer coins</button>
        </form>
      </details>
      <details class="inventory-location"><summary>Log downtime</summary>
        <form id="business-downtime">
          <label>Days spent<input name="days" type="number" min="1" max="9999" value="1" required inputmode="numeric"></label>
          <label>What happened?<textarea name="notes" maxlength="1000" required></textarea></label>
          ${gpInput('income', 'Additional income (gp)')}
          ${gpInput('expenses', 'Additional expenses (gp)')}
          <p class="muted">Sales and restocks already recorded are reflected in shop cash.</p>
          <button>Save downtime</button>
        </form>
      </details>
      <h4>Stock</h4>
      <details class="inventory-location"><summary>Move from inventory</summary>
        ${transferable.length ? `<form id="business-deposit">
          <label>Inventory item<select name="item">${transferable.map(({ item, index }) =>
            `<option value="${index}">${escape(item.name)} × ${item.quantity ?? 1} ·
              ${escape(locationNames.get(item.locationId) ?? destinations[0].name)}${item.equipped ? ' · Equipped' : ''}</option>`).join('')}</select></label>
          ${quantityInput('Quantity to move')}
          <button>Move to stock</button></form>` : '<p class="muted">No transferable items in inventory.</p>'}
        <p class="muted">Move individual items out of bags, chests, or other storage. Registered bags stay in inventory.</p>
      </details>
      ${shop.stock.map((item, index) => `<details class="business-card" data-stock="${index}"${state.stock === item.id ? ' open' : ''}>
        <summary><strong>${escape(item.name)}</strong> · ${item.quantity} in stock · ${coins(item.price)} each${item.details?.weight != null ? ` · ${escape(item.details.weight)} lb each` : ''}</summary>
        ${item.quantity ? `<form data-sale="${index}">${quantityInput('Quantity to sell', item.quantity)}<button>Record sale</button></form>` : '<p class="muted">Out of stock.</p>'}
        ${item.quantity ? `<details class="inventory-location"><summary>Move to inventory</summary>
          <form data-withdraw="${escape(item.id)}">${quantityInput('Quantity to take', Math.min(item.quantity, 999999))}
            <label>Destination<select name="destination">${destinations.map(location =>
              `<option value="${escape(location.id)}">${escape(location.name)}</option>`).join('')}</select></label>
            <button>Take from stock</button></form></details>` : ''}
        <form data-restock="${index}">${quantityInput('Quantity to restock')}
          ${gpInput('cost', 'Restock cost per unit (gp)')}<button>Restock</button></form>
        <form data-price="${index}">${gpInput('price', 'Sale price per unit (gp)', item.price / 100)}
          <button>Save price</button></form>
        <button type="button" data-remove-stock="${index}">Remove stock line</button>
      </details>`).join('') || '<p class="muted">No stock yet.</p>'}
      <details class="inventory-location"><summary>Add stock</summary>
        <form id="business-stock"><label>Item name<input name="name" maxlength="100" required></label>
          <label>Starting stock<input name="quantity" type="number" min="0" max="999999" value="0" required inputmode="numeric"></label>
          ${gpInput('price', 'Sale price per unit (gp)')}<button>Add stock line</button></form></details>
      <h4>Staff</h4>
      ${shop.staff.map((worker, index) => {
        const sidekick = sidekicks.find(entry => entry.id === worker.sidekickId);
        if (!sidekick) return '';
        return `<article class="business-card">
          <strong>${escape(sidekick.name)}</strong><p class="muted">${escape(sidekick.role)} · ${worker.status === 'shop' ? 'Working in shop' : 'On adventure'}</p>
          <div class="sheet-actions"><button type="button" data-staff-toggle="${index}">${worker.status === 'shop' ? 'Take adventuring' : 'Return to shop'}</button>
          <button type="button" data-staff-remove="${index}">Unassign</button></div>
        </article>`;
      }).join('') || '<p class="muted">No staff assigned.</p>'}
      ${available.length ? `<form id="business-staff"><label>Sidekick<select name="sidekick">
        ${available.map(sidekick => `<option value="${escape(sidekick.id)}">${escape(sidekick.name)}</option>`).join('')}</select></label>
        <button>Assign to shop</button></form>` : '<p class="muted">Add an available sidekick from the Sidekicks tab.</p>'}
      <details class="inventory-location"${state.history === shop.id ? ' open' : ''}>
        <summary>Shop activity</summary>
        ${shop.history.map(entry => `<article><strong>${escape(activityText(entry))}</strong>
          ${entry.kind === 'downtime' ? `<p class="sheet-note">${escape(entry.notes)}</p>` : ''}
          <p class="muted"><small>${escape(new Date(entry.at).toLocaleString())}</small></p></article>`).join('')
          || '<p class="muted">No activity recorded yet.</p>'}
      </details>
      <details class="inventory-location"><summary>Business settings</summary>
        <form id="business-rename"><label>Business name<input name="name" maxlength="100" required value="${escape(shop.name)}"></label>
          ${profileInputs(shop)}<button>Save profile</button></form>
        <button type="button" id="business-remove">Remove business</button></details>`;
    root.querySelector('#sheet-business-back').onclick = () => {
      state.shop = null;
      state.stock = null;
      renderList();
    };
    const edit = (inv, action) => {
      const stored = inv.businesses.find(entry => entry.id === shop.id);
      if (!stored) throw Error('This business no longer exists.');
      action(stored, inv);
    };
    bindForm('#business-cash-transfer', (inv, data) => edit(inv, stored => {
      const kind = data.get('direction');
      const { coin, quantity } = readCoinAmount(data);
      const locationId = data.get('coinLocation');
      const location = inventoryDestinations(inv).find(location => location.id === locationId);
      if (!location || !['cash-in', 'cash-out'].includes(kind)) throw Error('Choose a valid transfer direction and coin location.');
      const amount = coinValues[coin] * quantity;
      const deposit = kind === 'cash-in';
      const cash = stored.cash + (deposit ? amount : -amount);
      if (!numbered(cash)) throw Error('The shop has insufficient cash or the balance is too large.');
      if (deposit) adjustCoins(inv, locationId, coin, -quantity);
      else addInventoryCoins(inv, locationId, coin, quantity);
      stored.cash = cash;
      stored.history.unshift({ kind, coin, quantity, amount, location: location.name, at: Date.now() });
      state.cashOpen = stored.id;
      state.cashDirection = kind;
      state.history = stored.id;
    }));
    bindForm('#business-downtime', (inv, data) => edit(inv, stored => {
      const days = Number(data.get('days'));
      const notes = data.get('notes').trim();
      const income = copper(data.get('income'));
      const expenses = copper(data.get('expenses'));
      if (!numbered(days, 1) || days > 9999 || !notes || notes.length > 1000) {
        throw Error('Enter 1 to 9,999 days and a note about what happened.');
      }
      const cash = stored.cash + (income - expenses);
      if (!numbered(cash)) throw Error('The shop cannot cover those expenses or the balance is too large.');
      stored.cash = cash;
      stored.history.unshift({ kind: 'downtime', days, notes, income, expenses, at: Date.now() });
      state.history = stored.id;
    }));
    const deposit = root.querySelector('#business-deposit');
    if (deposit) {
      const updateMax = () => {
        deposit.elements.quantity.max = Math.min(inventory.items[Number(deposit.elements.namedItem("item").value)].quantity ?? 1, 999999);
      };
      deposit.elements.namedItem("item").onchange = () => {
        updateMax();
        deposit.elements.quantity.value = '1';
      };
      updateMax();
    }
    bindForm('#business-deposit', (inv, data) => edit(inv, stored => {
      const index = Number(data.get('item'));
      const item = inv.items?.[index];
      const quantity = itemQuantity(data.get('quantity'));
      if (!item || item.bagId || quantity > (item.quantity ?? 1)) throw Error('That quantity is no longer available to move.');
      const name = item.name.trim();
      if (!title(name)) throw Error('Shop stock names must be 100 characters or fewer.');
      const fullStack = quantity === (item.quantity ?? 1);
      const details = stockDetails(item);
      if (!fullStack) delete details.loadoutId;
      const key = JSON.stringify(details);
      const sameName = stored.stock.filter(entry => entry.name.toLowerCase() === name.toLowerCase());
      let stock = details.loadoutId ? null : sameName.find(entry => JSON.stringify(stockDetails(entry.details ?? {})) === key);
      if (!stock) {
        stock = { id: crypto.randomUUID(), name, quantity: 0, price: sameName[0]?.price ?? 0, details };
        stored.stock.push(stock);
      }
      if (stock.quantity + quantity > 999999) throw Error('That stock line cannot hold more than 999,999 items.');
      stock.quantity += quantity;
      const location = locationNames.get(item.locationId) ?? destinations[0].name;
      if (fullStack) inv.items.splice(index, 1);
      else item.quantity -= quantity;
      stored.history.unshift({ kind: 'deposit', name, quantity, location, at: Date.now() });
      state.stock = stock.id;
      state.history = stored.id;
    }));
    for (const form of root.querySelectorAll('[data-withdraw]')) {
      form.onsubmit = event => {
        event.preventDefault();
        const data = new FormData(form);
        change(({ inventory: inv }) => edit(inv, stored => {
          const stock = stored.stock.find(item => item.id === form.dataset.withdraw);
          const quantity = itemQuantity(data.get('quantity'));
          if (!stock || quantity > stock.quantity) throw Error('There is not enough stock to move.');
          const destination = data.get('destination');
          const details = stockDetails(stock.details ?? {});
          if (details.loadoutId && inv.items?.some(item => item.loadoutId === details.loadoutId)) delete details.loadoutId;
          addInventoryItem(inv, { ...details, name: stock.name, quantity }, destination);
          stock.quantity -= quantity;
          if (stock.details) delete stock.details.loadoutId;
          const location = locationNames.get(destination);
          stored.history.unshift({ kind: 'withdrawal', name: stock.name, quantity, location, at: Date.now() });
          state.stock = stock.id;
          state.history = stored.id;
        }));
      };
    }
    bindForm('#business-rename', (inv, data) => edit(inv, stored => {
      const name = data.get('name').trim();
      if (!title(name)) throw Error('Enter a business name.');
      saveProfile(stored, data);
      stored.name = name;
    }));
    bindForm('#business-stock', (inv, data) => edit(inv, stored => {
      const name = data.get('name').trim();
      if (!title(name)) throw Error('Enter an item name.');
      if (stored.stock.some(entry => entry.name.toLowerCase() === name.toLowerCase())) {
        throw Error('This item already has a stock line. Use Restock to add more.');
      }
      stored.stock.push({ id: crypto.randomUUID(), name, quantity: itemQuantity(data.get('quantity'), 0), price: copper(data.get('price')) });
    }));
    bindForm('#business-staff', (inv, data) => edit(inv, stored => {
      const sidekickId = data.get('sidekick');
      if (!inv.sidekicks?.some(sidekick => sidekick.id === sidekickId) ||
          inv.businesses.some(entry => entry.staff.some(worker => worker.sidekickId === sidekickId))) {
        throw Error('That sidekick is unavailable.');
      }
      stored.staff.push({ sidekickId, status: 'shop' });
    }));
    for (const [selector, operation] of [
      ['sale', (stored, item, data) => transact(stored, item, 'sale', itemQuantity(data.get('quantity')), item.price)],
      ['restock', (stored, item, data) => transact(stored, item, 'restock', itemQuantity(data.get('quantity')), copper(data.get('cost')))],
      ['price', (stored, item, data) => { item.price = copper(data.get('price')); }]
    ]) {
      for (const form of root.querySelectorAll(`[data-${selector}]`)) {
        form.onsubmit = event => {
          event.preventDefault();
          const index = Number(form.dataset[selector]);
          const data = new FormData(form);
          change(row => edit(row.inventory, stored => {
            operation(stored, stored.stock[index], data);
            state.stock = stored.stock[index].id;
          }));
        };
      }
    }
    for (const button of root.querySelectorAll('[data-staff-toggle], [data-staff-remove]')) {
      button.onclick = () => change(row => edit(row.inventory, stored => {
        if (button.hasAttribute('data-staff-remove')) stored.staff.splice(Number(button.dataset.staffRemove), 1);
        else {
          const worker = stored.staff[Number(button.dataset.staffToggle)];
          worker.status = worker.status === 'shop' ? 'adventure' : 'shop';
        }
      }));
    }
    for (const button of root.querySelectorAll('[data-remove-stock]')) {
      button.onclick = () => {
        const index = Number(button.dataset.removeStock);
        if (confirm(`Remove ${shop.stock[index].name} from stock?`)) change(row => edit(row.inventory, stored => stored.stock.splice(index, 1)));
      };
    }
    root.querySelector('#business-remove').onclick = () => {
      if (!confirm(`Remove ${shop.name} and its stock and history? Staff will stay on the character sheet.`)) return;
      change(row => {
        row.inventory.businesses = row.inventory.businesses.filter(entry => entry.id !== shop.id);
        state.shop = null;
        state.stock = null;
      });
    };
  }

  function bindForm(selector, apply) {
    const form = root.querySelector(selector);
    if (!form) return;
    form.onsubmit = event => {
      event.preventDefault();
      change(row => apply(row.inventory, new FormData(form)));
    };
  }

  if (current) renderShop(current);
  else renderList();
}
