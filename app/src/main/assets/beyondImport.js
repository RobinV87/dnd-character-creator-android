import { characterSpellSlots } from './characterCreator.js';

const abilityNames = ['strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma'];
const abilities = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'];
const skills = ['Acrobatics', 'Animal Handling', 'Arcana', 'Athletics', 'Deception', 'History', 'Insight',
  'Intimidation', 'Investigation', 'Medicine', 'Nature', 'Perception', 'Performance', 'Persuasion',
  'Religion', 'Sleight of Hand', 'Stealth', 'Survival'];
const list = value => Array.isArray(value) ? value : [];
const plain = value => typeof value === 'string' ? value.trim() : '';
const integer = value => Number.isSafeInteger(value) && value >= 0 ? value : 0;
const slug = name => name.toLowerCase().replaceAll(' ', '-');

export function beyondCharacterId(value) {
  const input = value.trim();
  if (/^\d{1,15}$/.test(input)) return input;
  try {
    const url = new URL(input);
    if (url.protocol === 'https:' && ['www.dndbeyond.com', 'dndbeyond.com'].includes(url.hostname) &&
        !url.username && !url.password && !url.port) {
      const match = url.pathname.match(/^\/(?:profile\/[^/]+\/)?characters\/(\d{1,15})(?:\/|$)/);
      if (match) return match[1];
    }
  } catch {
    // The same message also covers invalid pasted URLs.
  }
  throw Error('Enter a D&D Beyond character link or numeric character ID.');
}

function spellDetails(definition) {
  const duration = definition.duration;
  return {
    name: plain(definition.name),
    level: integer(definition.level),
    school: plain(definition.school),
    concentration: definition.concentration === true,
    ritual: definition.ritual === true,
    duration: duration && [duration.durationInterval, duration.durationUnit].filter(Boolean).join(' '),
    material: plain(definition.componentsDescription),
    description: plain(definition.description).replace(/<\/(?:p|li|div)>|<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '').trim()
  };
}

export function importBeyondCharacter(payload, rules) {
  const data = payload?.data ?? payload;
  const rawClasses = list(data?.classes);
  const name = plain(data?.name).slice(0, 120);
  const level = rawClasses.reduce((sum, entry) => sum + integer(entry?.level), 0);
  if (!name || level < 1 || level > 20 || !rawClasses.every(entry => integer(entry?.level) && plain(entry?.definition?.name)) ||
      !abilities.every((_, index) => list(data?.stats).some(stat => stat?.id === index + 1))) {
    throw Error('This is not a supported D&D Beyond character. Check that the sheet is public or choose its character JSON.');
  }

  const modifiers = Object.values(data.modifiers ?? {}).flatMap(list).filter(modifier => modifier?.isGranted === true);
  const stats = Object.fromEntries(abilities.map((ability, index) => {
    const stat = key => list(data[key]).find(value => value?.id === index + 1)?.value;
    const changes = modifiers.filter(modifier => modifier.subType === abilityNames[index] + '-score' &&
      Number.isFinite(modifier.value));
    const bonus = changes.filter(modifier => modifier.type === 'bonus').reduce((sum, modifier) => sum + modifier.value, 0);
    const minimum = Math.max(1, ...changes.filter(modifier => modifier.type === 'set').map(modifier => modifier.value));
    return [ability, stat('overrideStats') ?? Math.max(minimum, (stat('stats') ?? 10) + (stat('bonusStats') ?? 0) + bonus)];
  }));
  const classes = rawClasses.map(raw => {
    const name = plain(raw.definition.name);
    const match = rules.classes.find(entry => entry.name.toLowerCase() === name.toLowerCase());
    return { name, identifier: match?.identifier ?? slug(name), level: raw.level,
      subclass: plain(raw.subclassDefinition?.name ?? raw.definition.subclassDefinition?.name) || null };
  });
  const slotEntries = classes.flatMap(entry => {
    const classData = rules.classes.find(candidate => candidate.identifier === entry.identifier);
    return classData ? [{ entry, classData,
      subclassData: list(classData.subclasses).find(candidate => candidate.name === entry.subclass) }] : [];
  });
  const spellSlots = characterSpellSlots(slotEntries);
  for (const [entries, pact] of [[data.spellSlots, false], [data.pactMagic, true]]) {
    for (const raw of list(entries)) {
      if (!raw || integer(raw.level) < 1 || raw.level > 9) continue;
      let slot = spellSlots.find(slot => slot.level === raw.level && slot.regainOnShortRest === pact);
      const max = integer(raw.available);
      if (!slot && max) spellSlots.push(slot = { level: raw.level, max, regainOnShortRest: pact });
      if (slot) {
        if (max) slot.max = max;
        slot.used = Math.min(slot.max, integer(raw.used));
      }
    }
  }
  const spells = new Map();
  for (const entry of [...list(data.classSpells).flatMap(group => list(group?.spells)),
    ...Object.values(data.spells ?? {}).flatMap(list)]) {
    const definition = entry?.definition;
    if (!plain(definition?.name)) continue;
    const spell = spellDetails(definition);
    const key = spell.name.toLowerCase() + ':' + spell.level;
    spell.prepared = Boolean(entry.prepared || entry.alwaysPrepared || spells.get(key)?.prepared);
    spells.set(key, spell);
  }

  const con = Math.floor((stats.CON - 10) / 2);
  const hpModifiers = modifiers.filter(modifier => modifier.type === 'bonus' && Number.isFinite(modifier.value))
    .reduce((sum, modifier) => sum + (modifier.subType === 'hit-points-per-level' ? modifier.value * level :
      modifier.subType === 'hit-points' ? modifier.value : 0), 0);
  const max = Math.max(1, integer(data.overrideHitPoints) ||
    integer(data.baseHitPoints) + (Number.isInteger(data.bonusHitPoints) ? data.bonusHitPoints : 0) + con * level + hpModifiers);
  const current = Math.max(0, max - integer(data.removedHitPoints));
  const usedDice = {};
  for (const entry of rawClasses) {
    const sides = integer(entry.definition.hitDice);
    if (sides) usedDice[sides] = (usedDice[sides] ?? 0) + Math.min(entry.level, integer(entry.hitDiceUsed));
  }
  const trained = new Set(modifiers.filter(modifier => ['proficiency', 'expertise'].includes(modifier.type)).map(modifier => modifier.subType));
  return {
    character: {
      name, level, stats, race: plain(data.race?.fullName ?? data.race?.baseName),
      background: plain(data.background?.customBackground?.name ?? data.background?.definition?.name),
      class: classes.map(entry => entry.subclass ? `${entry.name} (${entry.subclass})` : entry.name).join(' / '),
      progression: { classes }, hp: `${current} / ${max}`, xp: integer(data.currentXp),
      speed: integer(data.race?.weightSpeeds?.override?.walk ?? data.race?.weightSpeeds?.normal?.walk) || undefined,
      skillProficiencies: skills.filter(skill => trained.has(slug(skill))),
      saveProficiencies: abilities.filter((_, index) => trained.has(abilityNames[index] + '-saving-throws'))
    },
    inventory: {
      hp: { max, current, temp: integer(data.temporaryHitPoints) }, hpMax: max, hitDiceUsed: usedDice,
      spellSlots, spells: [...spells.values()],
      currency: Object.fromEntries(['cp', 'sp', 'ep', 'gp', 'pp'].map(coin => [coin, integer(data.currencies?.[coin])])),
      items: list(data.inventory).filter(entry => plain(entry?.definition?.name)).map(entry => ({
        name: plain(entry.definition.name), quantity: integer(entry.quantity) || 1,
        weight: Number.isFinite(entry.definition.weight) ? entry.definition.weight : null, equipped: entry.equipped === true
      }))
    }
  };
}
