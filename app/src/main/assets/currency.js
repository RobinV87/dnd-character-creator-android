export const coinValues = { cp: 1, sp: 10, ep: 50, gp: 100, pp: 1000 };
export const coinOptions = Object.keys(coinValues).map(coin =>
  `<option value="${coin}"${coin === 'gp' ? ' selected' : ''}>${coin.toUpperCase()}</option>`).join('');
export const coinCountField = '<label>Number of coins<input name="quantity" type="number" min="1" max="999999" value="1" required inputmode="numeric"></label>';

export function coinsAt(inventory, location = '') {
  return (location ? (Object.hasOwn(inventory.storedCurrency ?? {}, location) ? inventory.storedCurrency[location] : undefined) : inventory.currency) ?? {};
}

export function coinWeight(inventory, location = '') {
  return Object.keys(coinValues).reduce((sum, coin) => sum + (coinsAt(inventory, location)[coin] ?? 0) / 50, 0);
}

export function coinSummary(inventory, location = '') {
  return Object.keys(coinValues).filter(coin => coinsAt(inventory, location)[coin] > 0)
    .map(coin => `${coinsAt(inventory, location)[coin]} ${coin}`).join(' · ');
}

export function readCoinAmount(data) {
  const coin = data.get('coin');
  const quantity = Number(data.get('quantity'));
  if (!Object.hasOwn(coinValues, coin) || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 999999) {
    throw Error('Choose a denomination and enter a valid number of coins.');
  }
  return { coin, quantity };
}

export function adjustCoins(inventory, location, coin, delta) {
  const balance = (coinsAt(inventory, location)[coin] ?? 0) + delta;
  if (!Number.isSafeInteger(balance) || balance < 0) throw Error('That location has insufficient coins or the balance is too large.');
  const coins = { ...coinsAt(inventory, location), [coin]: balance };
  if (!location) {
    inventory.currency = coins;
  } else {
    const stored = inventory.storedCurrency ??= {};
    if (Object.values(coins).some(Boolean)) {
      Object.defineProperty(stored, location, { value: coins, enumerable: true, configurable: true, writable: true });
    } else {
      delete stored[location];
    }
  }
}

export function validCurrency(inventory, locations) {
  const record = value => value && typeof value === 'object' && !Array.isArray(value);
  const validCoins = value => record(value) && Object.entries(value).every(([coin, amount]) =>
    Object.hasOwn(coinValues, coin) && Number.isSafeInteger(amount) && amount >= 0);
  return (inventory.currency == null || validCoins(inventory.currency)) &&
    (inventory.storedCurrency == null || record(inventory.storedCurrency) &&
      Object.entries(inventory.storedCurrency).every(([location, coins]) => locations.has(location) && validCoins(coins)));
}
