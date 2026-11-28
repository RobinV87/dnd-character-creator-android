const format = 'character-creator';
const isRecord = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const slugify = value => value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

export function characterFile(record) {
  const { character, inventory } = record;
  return JSON.stringify({ format, version: 1, character, inventory }, null, 2);
}

export function readCharacterFile(text) {
  let data;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw Error('Choose a Character Creator JSON file.');
  }
  if (!isRecord(data) || !isRecord(data.character) || !isRecord(data.inventory)) {
    throw Error('This file does not contain a character and inventory.');
  }
  if (('format' in data || 'version' in data) && (data.format !== format || data.version !== 1)) {
    throw Error('This character file format is not supported.');
  }

  const { character, inventory } = data;
  if (typeof character.name !== 'string' || !character.name.trim() || character.name.length > 120) {
    throw Error('This character file has an invalid name.');
  }
  if (character.sheet != null && !isRecord(character.sheet)) {
    throw Error('This character file has invalid sheet data.');
  }
  const profile = { ...character, ...character.sheet };
  for (const key of ['highlights', 'skillProficiencies', 'saveProficiencies']) {
    if (profile[key] != null && !Array.isArray(profile[key])) throw Error('This character file has invalid sheet data.');
  }
  for (const key of ['items', 'spells', 'spellSlots', 'storage']) {
    const entries = inventory[key] ?? [];
    if (!Array.isArray(entries) || !entries.every(isRecord)) {
      throw Error('This character file has invalid inventory data.');
    }
    inventory[key] = entries;
  }
  if (inventory.conditions != null && (!Array.isArray(inventory.conditions) ||
      !inventory.conditions.every(condition => typeof condition === 'string'))) {
    throw Error('This character file has invalid combat conditions.');
  }

  const locations = new Map();
  for (const location of inventory.storage) {
    if (typeof location.id !== 'string' || !location.id || locations.has(location.id) ||
        typeof location.name !== 'string' || !location.name.trim() ||
        !['bag', 'chest', 'vehicle', 'cache'].includes(location.kind)) {
      throw Error('This character file has invalid storage locations.');
    }
    locations.set(location.id, location);
  }
  const bagIds = new Set();
  for (const item of inventory.items) {
    if (typeof item.name !== 'string' || !item.name.trim() ||
        (item.quantity != null && (!Number.isSafeInteger(item.quantity) || item.quantity < 1)) ||
        (item.locationId && !locations.has(item.locationId))) {
      throw Error('This character file has an invalid item.');
    }
    if (item.bagId) {
      if (locations.get(item.bagId)?.kind !== 'bag' || bagIds.has(item.bagId) ||
          locations.get(item.locationId)?.kind === 'bag') throw Error('This character file has invalid bag contents.');
      bagIds.add(item.bagId);
    }
  }
  if ([...locations.values()].some(location => location.kind === 'bag' && !bagIds.has(location.id))) {
    throw Error('This character file has a bag with no inventory item.');
  }
  if (inventory.spells.some(spell => typeof spell.name !== 'string' || !spell.name.trim())) {
    throw Error('This character file has an invalid spell.');
  }
  character.name = character.name.trim();
  return { character, inventory };
}

export function saveImportedCharacter(characters, record) {
  const original = record.character.name;
  const names = new Set(Object.values(characters).map(row => row.character.name.toLowerCase()));
  const slug = slugify(original) || 'character';
  let key = slug;
  let name = original;
  for (let copy = 2; Object.prototype.hasOwnProperty.call(characters, key) || names.has(name.toLowerCase()); copy++) {
    key = `${slug}-${copy}`;
    const suffix = ` (${copy})`;
    name = original.slice(0, 120 - suffix.length) + suffix;
  }
  record.character.name = name;
  characters[key] = record;
  return name;
}

export function characterPdf(record) {
  const { character, inventory } = record;
  const profile = { ...character, ...character.sheet };
  const hp = inventory.hp;
  const lines = [
    character.name,
    [profile.race, profile.class, profile.level ? `Level ${profile.level}` : '', profile.background].filter(Boolean).join(' · '),
    '',
    'ABILITIES',
    ...Object.entries(profile.stats ?? {}).map(([ability, score]) => `${ability}  ${score}`),
    '',
    'COMBAT & PROFICIENCIES',
    hp ? `Hit points: ${hp.current} / ${hp.max} (${hp.temp ?? 0} temporary)`
      : `Hit points: ${profile.hp || inventory.hpMax || '—'}`,
    `Speed: ${profile.speed ? `${profile.speed} ft` : '—'}`,
    `Skills: ${(profile.skillProficiencies ?? []).join(', ') || '—'}`,
    `Saves: ${(profile.saveProficiencies ?? []).join(', ') || '—'}`,
    `XP: ${character.xp ?? 0}`
  ];
  if (profile.highlights?.length) lines.push('', 'FEATURES', ...profile.highlights);
  if (inventory.conditions?.length) lines.push(`Conditions: ${inventory.conditions.join(', ')}`);
  lines.push('', 'INVENTORY');
  const storage = new Map((inventory.storage ?? []).map(location => [location.id, location.name]));
  for (const item of inventory.items ?? []) {
    const location = storage.get(item.locationId) || item.placement || 'On your person';
    lines.push(`${item.name} × ${item.quantity ?? 1} · ${location}${item.equipped ? ' · Equipped' : ''}`);
  }
  if (inventory.currency) {
    lines.push(Object.entries(inventory.currency).map(([coin, value]) => `${value} ${coin}`).join(' · '));
  }
  if (inventory.spells?.length || inventory.spellSlots?.length) {
    lines.push('', 'SPELLBOOK');
    for (const slot of inventory.spellSlots ?? []) {
      lines.push(`Level ${slot.level} slots: ${slot.max - (slot.used ?? 0)} / ${slot.max}`);
    }
    for (const spell of inventory.spells ?? []) {
      const level = Number(spell.level) === 0 ? 'Cantrip' : `Level ${spell.level}`;
      lines.push(`${spell.name} · ${level}`);
    }
  }
  return lines.join('\n');
}
