import { validTradeInventory } from './tradePackages.js';
import { coinSummary, validCurrency } from './currency.js';
import { validDowntime } from './downtime.js';
import { validCombatPlay } from './combatPlay.js';
import { validEquipmentLoadouts } from './equipmentLoadouts.js';
import { validBusinesses } from './businessManager.js';
import { validCombatResources } from './combatResources.js';
import { validSidekicks } from './sidekicks.js';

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
  if (inventory.pinnedActions != null && (!Array.isArray(inventory.pinnedActions) ||
      !inventory.pinnedActions.every(pin => pin && ['check', 'attack', 'spell'].includes(pin.type) &&
        typeof pin.id === 'string' && pin.id.length > 0 && pin.id.length <= 80))) {
    throw Error('This character file has invalid pinned actions.');
  }
  if (!validTradeInventory(inventory)) throw Error('This character file has invalid trade records.');
  if (!validDowntime(inventory.downtime)) throw Error('This character file has invalid downtime records.');
  if (!validCombatPlay(inventory) || !validEquipmentLoadouts(inventory)) {
    throw Error('This character file has invalid combat or equipment data.');
  }
  if (inventory.combatResources != null && !validCombatResources(inventory.combatResources)) {
    throw Error('This character file has invalid combat resources.');
  }
  if (!validSidekicks(inventory.sidekicks)) throw Error('This character file has invalid sidekicks.');
  if (inventory.businesses != null && !validBusinesses(inventory.businesses, inventory.sidekicks)) {
    throw Error('This character file has invalid business records.');
  }
  if (inventory.attacks != null && (!Array.isArray(inventory.attacks) || !inventory.attacks.every(attack =>
    isRecord(attack) && typeof attack.name === 'string' && typeof attack.damage === 'string'))) {
    throw Error('This character file has invalid attacks.');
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
  if (!validCurrency(inventory, locations)) throw Error('This character file has invalid currency.');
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
  const level = Number(profile.level);
  const dexterity = Number(profile.stats?.DEX);
  const initiative = Number.isFinite(dexterity) ? Math.floor((dexterity - 10) / 2) : null;
  const storage = new Map((inventory.storage ?? []).map(location => [location.id, location.name]));
  const items = (inventory.items ?? []).map(item => {
    const location = storage.get(item.locationId) || item.placement || 'On your person';
    return `${item.name} × ${item.quantity ?? 1} · ${location}${item.equipped ? ' · Equipped' : ''}`;
  });
  const spellGroups = Array.from({ length: 10 }, (_, level) => ({
    title: level === 0 ? 'Cantrips' : `Level ${level}`,
    lines: [
      ...(inventory.spellSlots ?? []).filter(slot => Number(slot.level) === level)
        .map(slot => `${slot.regainOnShortRest ? 'Pact slots' : 'Slots'}: ${slot.max - (slot.used ?? 0)} / ${slot.max}`),
      ...(inventory.spells ?? []).filter(spell => Number(spell.level) === level)
        .map(spell => spell.name)
    ]
  }));
  return JSON.stringify({
    name: character.name,
    summary: [profile.race, profile.class, level > 0 ? `Level ${level}` : '', profile.background].filter(Boolean).join(' · '),
    abilities: ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'].map(key => {
      const score = Number(profile.stats?.[key]);
      if (!Number.isFinite(score)) return { label: key, value: '—' };
      const modifier = Math.floor((score - 10) / 2);
      return { label: key, value: String(score), detail: modifier >= 0 ? `+${modifier}` : String(modifier) };
    }),
    combat: [
      { label: 'HP', value: hp ? `${hp.current} / ${hp.max}` : String(profile.hp || inventory.hpMax || '—'),
        detail: hp?.temp ? `${hp.temp} temporary` : '' },
      { label: 'ARMOR CLASS', value: String(inventory.armorClass?.value ?? profile.ac ?? '—') },
      { label: 'INITIATIVE', value: initiative == null ? '—' : initiative >= 0 ? `+${initiative}` : String(initiative) },
      { label: 'SPEED', value: profile.speed ? `${profile.speed} ft` : '—' },
      { label: 'PROFICIENCY', value: level > 0 ? `+${2 + Math.floor((level - 1) / 4)}` : '—' }
    ],
    skills: (profile.skillProficiencies ?? []).map(String),
    saves: (profile.saveProficiencies ?? []).map(ability => String(ability).toUpperCase()),
    features: (profile.highlights ?? []).map(String),
    conditions: (inventory.conditions ?? []).map(String),
    background: [profile.background, profile.size ? `Size: ${profile.size}` : '', `XP: ${character.xp ?? 0}`].filter(Boolean),
    coins: [coinSummary(inventory), ...(inventory.storage ?? []).map(location => {
      const coins = coinSummary(inventory, location.id);
      return coins && `${location.name}: ${coins}`;
    })].filter(Boolean),
    inventory: items,
    spellGroups
  });
}

const backupFormat = 'character-creator-backup';

export function backupFile(characters) {
  return JSON.stringify({ format: backupFormat, version: 1, characters }, null, 2);
}

export function readBackupFile(text) {
  let data;
  try { data = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { return null; }
  if (data?.format !== backupFormat) return null;
  if (data.version !== 1 || !isRecord(data.characters)) throw Error('This backup format is not supported.');
  const characters = {};
  for (const [key, row] of Object.entries(data.characters)) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(key)) throw Error('This backup has an invalid character key.');
    const record = readCharacterFile(JSON.stringify({ character: row?.character, inventory: row?.inventory }));
    if (row.journal != null) {
      if (!Array.isArray(row.journal) || !row.journal.every(entry =>
        isRecord(entry) && typeof entry.text === 'string' && Number.isFinite(entry.createdAt))) {
        throw Error('This backup has an invalid journal.');
      }
      record.journal = row.journal;
    }
    characters[key] = record;
  }
  return { characters };
}
