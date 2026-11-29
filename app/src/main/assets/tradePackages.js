import { adjustCoins, coinsAt, coinSummary, coinValues } from './currency.js';
import { addInventoryCoins, addInventoryItem, inventoryDestinations } from './inventoryStorage.js';

const format = 'character-creator-trade';
const prefix = 'Character Creator Trade\n';
const maxSize = 200_000;
const maxLines = 100;
const record = value => value && typeof value === 'object' && !Array.isArray(value);
const text = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const count = value => Number.isSafeInteger(value) && value >= 1 && value <= 999999;
const idFormat = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const itemFields = {
  name: value => text(value, 200),
  quantity: count,
  weight: value => (typeof value === 'number' || text(value, 30)) && Number.isFinite(Number(value)) && Number(value) >= 0,
  category: value => typeof value === 'string' && value.length <= 100,
  description: value => typeof value === 'string' && value.length <= 30000,
  rarity: value => typeof value === 'string' && value.length <= 100,
  source: value => typeof value === 'string' && value.length <= 100,
  value: value => value === null || Number.isFinite(value),
  equipmentAcBonus: value => Number.isInteger(value) && Math.abs(value) <= 20,
  bagAutoDisabled: value => typeof value === 'boolean'
};

export function tradeItem(item, quantity) {
  const candidate = { ...item, quantity };
  return Object.fromEntries(Object.entries(itemFields)
    .filter(([key, valid]) => valid(candidate[key])).map(([key]) => [key, candidate[key]]));
}

function validPackage(pkg) {
  return record(pkg) && pkg.format === format && pkg.version === 1 && typeof pkg.id === 'string' && idFormat.test(pkg.id) &&
    text(pkg.sender, 120) && Array.isArray(pkg.items) && pkg.items.length <= maxLines &&
    pkg.items.every(item => record(item) && text(item.name, 200) && count(item.quantity) &&
      Object.entries(item).every(([key, value]) => Object.hasOwn(itemFields, key) && itemFields[key](value))) &&
    record(pkg.coins) && Object.entries(pkg.coins).every(([coin, amount]) => Object.hasOwn(coinValues, coin) && count(amount)) &&
    (pkg.items.length > 0 || Object.keys(pkg.coins).length > 0);
}

export function validTradeInventory(inventory) {
  const receipts = inventory.tradeReceipts ?? [];
  const outgoing = inventory.sentTrades ?? [];
  return Array.isArray(receipts) && receipts.every(id => typeof id === 'string' && idFormat.test(id)) &&
    Array.isArray(outgoing) && outgoing.every(pkg =>
      validPackage(pkg) && JSON.stringify(pkg).length <= maxSize);
}

export function readTradePackage(input) {
  const trimmed = input.replace(/^\uFEFF/, '').trim();
  const isMessage = trimmed.startsWith(prefix);
  let value;
  try {
    value = JSON.parse(isMessage ? trimmed.slice(prefix.length) : trimmed);
  } catch {
    if (isMessage) throw Error('This trade message is incomplete. Ask the sender to resend it.');
    return null;
  }
  if (!isMessage && value?.format !== format) return null;
  if (trimmed.length > maxSize + prefix.length || !validPackage(value)) throw Error('This trade package is invalid or unsupported.');
  return value;
}

export const tradeText = pkg => prefix + JSON.stringify(pkg);
export function shareTrade(pkg, asFile) {
  const bridge = window.AndroidCharacterFiles;
  if (asFile) bridge.shareTradeFile('trade-' + pkg.id, JSON.stringify(pkg));
  else bridge.shareTradeText(tradeText(pkg));
}

export function prepareTrade(record, data) {
  const { inventory, character } = record;
  const location = data.get('coinLocation');
  if (!inventoryDestinations(inventory).some(entry => entry.id === location)) throw Error('Choose an available coin location.');
  const coins = {};
  for (const coin of Object.keys(coinValues)) {
    const quantity = Number(data.get('coin-' + coin));
    if (!quantity) continue;
    if (!count(quantity) || quantity > (coinsAt(inventory, location)[coin] ?? 0)) throw Error('Check the number of ' + coin + ' available.');
    coins[coin] = quantity;
  }
  const items = [];
  const debits = [];
  for (const [index, item] of (inventory.items ?? []).entries()) {
    const raw = data.get('item-' + index);
    if (raw == null || raw === '' || raw === '0') continue;
    const quantity = Number(raw);
    if (item.bagId || !count(quantity) || quantity > (item.quantity ?? 1)) {
      throw Error('One of the selected item quantities is no longer available.');
    }
    items.push(tradeItem(item, quantity));
    debits.push({ index, quantity });
  }
  const pkg = { format, version: 1, id: crypto.randomUUID(), sender: character.name, items, coins };
  if (!items.length && !Object.keys(coins).length) throw Error('Add coins or items to the package.');
  if (!validPackage(pkg) || JSON.stringify(pkg).length > maxSize) throw Error('This package is too large or contains an unsupported item. Try a smaller package.');
  for (const [coin, quantity] of Object.entries(coins)) adjustCoins(inventory, location, coin, -quantity);
  for (const { index, quantity } of debits.reverse()) {
    const item = inventory.items[index];
    if (quantity === (item.quantity ?? 1)) inventory.items.splice(index, 1);
    else item.quantity -= quantity;
  }
  (inventory.sentTrades ??= []).unshift(pkg);
  return pkg;
}

export function tradeSummary(pkg) {
  return [...pkg.items.map(item => `${item.quantity} × ${item.name}`),
    ...Object.entries(pkg.coins).map(([coin, quantity]) => `${quantity} ${coin}`)];
}

export function receiveTrade(characters, slug, pkg) {
  const target = Object.hasOwn(characters, slug) ? characters[slug] : null;
  if (!target) throw Error('Choose an available character.');
  if (target.inventory.sentTrades?.some(sent => sent.id === pkg.id)) throw Error('Choose a character other than the sender.');
  if (Object.values(characters).some(row => row.inventory.tradeReceipts?.includes(pkg.id))) {
    throw Error('This package has already been claimed on this device.');
  }
  for (const item of pkg.items) addInventoryItem(target.inventory, tradeItem(item, item.quantity));
  for (const [coin, quantity] of Object.entries(pkg.coins)) addInventoryCoins(target.inventory, '', coin, quantity);
  (target.inventory.tradeReceipts ??= []).push(pkg.id);
  return target;
}

const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[ch]);

export function showTrades(root, inventory, change) {
  const destinations = inventoryDestinations(inventory);
  const names = new Map(destinations.map(location => [location.id, location.name]));
  root.innerHTML = `<details class="inventory-location"><summary>Send a trade package</summary>
    <form data-trade>
      <label>Take coins from<select name="coinLocation">${destinations.map(location =>
        `<option value="${escape(location.id)}">${escape(location.name)} · ${coinSummary(inventory, location.id) || 'No coins'}</option>`).join('')}</select></label>
      <div data-trade-coins></div>
      <details><summary>Choose items</summary>
        ${(inventory.items ?? []).map((item, index) => item.bagId ? '' : `<label>
          ${escape(item.name)} · ${escape(names.get(item.locationId) ?? destinations[0].name)} · ${item.quantity ?? 1} available
          <input aria-label="${escape(item.name)} quantity" name="item-${index}" type="number" min="0"
            max="${Math.min(item.quantity ?? 1, 999999)}" inputmode="numeric"></label>`).join('')}
        <p class="muted">Registered bags stay with your character. Items inside them can be sent individually.</p>
      </details>
      <p class="muted">Creating a package removes its contents from your inventory. You can resend it from Sent packages.</p>
      <button>Create package</button>
    </form></details>
    <details class="inventory-location" data-sent-trades><summary>Sent packages</summary>
      ${(inventory.sentTrades ?? []).map((pkg, index) => `<article><strong>${escape(tradeSummary(pkg).join(' · '))}</strong>
        <div class="sheet-actions"><button type="button" data-share-trade="${index}">Share as message</button>
        <button type="button" data-file-trade="${index}">Share as file</button></div></article>`).join('') ||
        '<p class="muted">No packages sent yet.</p>'}</details>`;
  const form = root.querySelector('[data-trade]');
  const location = form.elements.coinLocation;
  const renderCoins = () => {
    const balance = coinsAt(inventory, location.value);
    form.querySelector('[data-trade-coins]').innerHTML = Object.entries(coinValues).filter(([coin]) => balance[coin] > 0)
      .map(([coin]) => `<label>${coin.toUpperCase()} · ${balance[coin]} available<input name="coin-${coin}" type="number" min="0"
        max="${Math.min(balance[coin], 999999)}" inputmode="numeric"></label>`).join('');
  };
  location.onchange = renderCoins;
  renderCoins();
  form.onsubmit = event => {
    event.preventDefault();
    const data = new FormData(form);
    if (change(row => prepareTrade(row, data))) {
      const current = document.querySelector('#inventory-trades [data-sent-trades]');
      current.open = true;
      current.querySelector('[data-share-trade]').focus();
      current.scrollIntoView({ block: 'nearest' });
    }
  };
  for (const button of root.querySelectorAll('[data-share-trade], [data-file-trade]')) {
    button.onclick = () => shareTrade(inventory.sentTrades[Number(button.dataset.shareTrade ?? button.dataset.fileTrade)],
      button.hasAttribute('data-file-trade'));
  }
}
