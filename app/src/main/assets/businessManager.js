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

export function validBusinesses(businesses, sidekicks = []) {
  if (!Array.isArray(businesses)) return false;
  const ids = new Set(), assigned = new Set();
  const owners = new Set((sidekicks ?? []).map(sidekick => sidekick.id));
  for (const shop of businesses) {
    if (!shop || typeof shop.id !== 'string' || !shop.id || ids.has(shop.id) || !title(shop.name) ||
        !numbered(shop.cash) || !Array.isArray(shop.stock) || !Array.isArray(shop.staff) || !Array.isArray(shop.history)) return false;
    ids.add(shop.id);
    const stock = new Set();
    for (const entry of shop.stock) {
      if (!entry || typeof entry.id !== 'string' || !entry.id || stock.has(entry.id) ||
          !title(entry.name) || !numbered(entry.quantity) || !numbered(entry.price)) return false;
      stock.add(entry.id);
    }
    for (const worker of shop.staff) {
      if (!worker || !owners.has(worker.sidekickId) || assigned.has(worker.sidekickId) ||
          !['shop', 'adventure'].includes(worker.status)) return false;
      assigned.add(worker.sidekickId);
    }
    if (shop.history.some(entry => !entry || !['sale', 'restock'].includes(entry.kind) ||
        !title(entry.name) || !numbered(entry.quantity, 1) || !numbered(entry.amount) ||
        !Number.isFinite(entry.at))) return false;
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
  shop.history.unshift({ kind, name: item.name, quantity, amount, at: Date.now() });
}

export function showBusinesses(root, inventory, change, state) {
  const businesses = inventory.businesses ?? [];
  const sidekicks = inventory.sidekicks ?? [];
  const assigned = new Set(businesses.flatMap(shop => shop.staff.map(worker => worker.sidekickId)));
  const available = sidekicks.filter(sidekick => !assigned.has(sidekick.id));
  const current = businesses.find(shop => shop.id === state.shop);
  const newBusiness = `<details class="inventory-location"><summary>Add business</summary>
    <form id="business-add"><label>Business name<input name="name" maxlength="100" required></label>
    ${gpInput('cash', 'Opening cash (gp)')}<button>Create business</button></form></details>`;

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
      (inv.businesses ??= []).push(shop);
      state.shop = shop.id;
    });
    root.scrollTop = 0;
  }

  function renderShop(shop) {
    root.innerHTML = `
      <button type="button" id="sheet-business-back">← Back to businesses</button>
      <h3>${escape(shop.name)}</h3>
      <div class="inventory-weight"><div><strong>Shop cash</strong><span>${coins(shop.cash)}</span></div></div>
      <h4>Stock</h4>
      ${shop.stock.map((item, index) => `<details class="business-card" data-stock="${index}"${state.stock === item.id ? ' open' : ''}>
        <summary><strong>${escape(item.name)}</strong> · ${item.quantity} in stock · ${coins(item.price)} each</summary>
        ${item.quantity ? `<form data-sale="${index}">${quantityInput('Quantity to sell', item.quantity)}<button>Record sale</button></form>` : '<p class="muted">Out of stock.</p>'}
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
      ${shop.history.length ? `<details class="inventory-location"><summary>Transaction history</summary>
        ${shop.history.map(entry => `<p>${entry.kind === 'sale' ? 'Sold' : 'Restocked'} ${entry.quantity} × ${escape(entry.name)} ·
          ${entry.kind === 'sale' ? '+' : '−'}${coins(entry.amount)}
          <small class="muted">${escape(new Date(entry.at).toLocaleString())}</small></p>`).join('')}</details>` : ''}
      <details class="inventory-location"><summary>Business settings</summary>
        <form id="business-rename"><label>Business name<input name="name" maxlength="100" required value="${escape(shop.name)}"></label>
          <button>Save name</button></form>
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
    bindForm('#business-rename', (inv, data) => edit(inv, stored => {
      const name = data.get('name').trim();
      if (!title(name)) throw Error('Enter a business name.');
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
