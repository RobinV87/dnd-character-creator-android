import { investigatorRitual, warmageCantrips } from './classSpells.js';
import { characterSpellSlots } from './characterCreator.js';

export const abilities = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'];
export const abilityModifier = value => Math.floor(((Number(value) || 10) - 10) / 2);
export const proficiencyBonus = level => 2 + Math.floor((Math.max(1, Number(level) || 1) - 1) / 4);

export function resolveClasses(character, rules) {
  let entries = character.progression?.classes;
  if (!Array.isArray(entries) || !entries.length) {
    const name = String(character.class ?? '');
    const match = rules.classes.find(cls => name === cls.name || name.startsWith(cls.name + ' ('));
    entries = match ? [{
      identifier: match.identifier, name: match.name, level: Number(character.level) || 1,
      subclass: name.startsWith(match.name + ' (') ? name.slice(match.name.length + 2, -1) : null
    }] : [];
  }
  return entries.map(entry => ({
    entry,
    classData: rules.classes.find(cls => cls.identifier === entry.identifier || cls.name === entry.name)
  })).filter(cls => cls.classData);
}

export function hitDice(record, rules) {
  const dice = new Map();
  for (const { entry, classData } of resolveClasses(record.character, rules)) {
    const sides = Number(String(classData.hitDie).replace(/^d/i, ''));
    if (sides > 0) dice.set(sides, (dice.get(sides) ?? 0) + Number(entry.level));
  }
  return [...dice].map(([sides, max]) => ({
    sides, max, used: Math.min(max, Number(record.inventory.hitDiceUsed?.[sides]) || 0)
  }));
}

export function levelChoices(selected, subclassName, spells = [], known = []) {
  const { entry, classData } = selected;
  const level = Number(entry.level) + 1;
  const subclasses = !entry.subclass && level >= classData.subclassLevel && classData.subclassLevel
    ? classData.subclasses : [];
  const subclass = classData.subclasses.find(option => option.name === (entry.subclass || subclassName));
  const knownNames = new Set(known.map(spell => spell.name));
  const spellChoices = [];
  if (classData.identifier === 'investigator') {
    const options = spells.filter(spell => !knownNames.has(spell.name) && investigatorRitual(spell, level));
    if (options.length) spellChoices.push({ label: 'Learn an Investigator ritual', options, ritualOnly: true });
  } else if (classData.identifier === 'warmage' && warmageCantrips(level) > warmageCantrips(level - 1)) {
    const options = spells.filter(spell => !knownNames.has(spell.name) && spell.level === 0 && spell.classes?.includes('Warmage'));
    if (options.length) spellChoices.push({ label: 'Learn a Warmage cantrip', options, ritualOnly: false });
  }
  return {
    level, subclasses, subclass,
    features: [...classData.featuresByLevel?.[level] ?? [], ...subclass?.featuresByLevel?.[level] ?? []],
    choices: [...classData.choicesByLevel?.[level] ?? [], ...subclass?.choicesByLevel?.[level] ?? [], ...spellChoices],
    improvement: classData.asiLevels?.includes(level) ?? false
  };
}

export function advanceCharacter(record, rules, classIndex, selections, hp) {
  const { character, inventory } = record;
  const oldLevel = Number(character.level) || 1;
  const classes = resolveClasses(character, rules);
  const selected = classes[classIndex];
  if (oldLevel >= 20 || !selected) throw Error('This character cannot advance another level.');
  if (character.progression?.classes?.length > classes.length) throw Error('Some classes do not have bundled progression data.');
  const { level, subclasses, subclass, features, choices, improvement } = levelChoices(selected, selections.subclass, rules.spells, inventory.spells);
  if (subclasses.length && !subclass) throw Error('Choose a subclass.');
  const learned = [];
  const chosen = choices.map((choice, index) => {
    const picked = choice.options.find(option => option.name === selections.features[index]);
    if (!picked) throw Error(`Choose an option for ${choice.label}.`);
    if (choice.ritualOnly !== undefined) {
      learned.push(choice.ritualOnly ? { ...picked, ritual: true, ritualOnly: true } : { ...picked });
    }
    return picked.name;
  });
  const stats = { ...(character.sheet?.stats ?? character.stats ?? {}) };
  const oldCon = abilityModifier(stats.CON);
  if (improvement && selections.feat) {
    if (!rules.feats.some(feat => feat.name === selections.feat && ['General', 'Epic Boon'].includes(feat.category)
      && (feat.category !== 'Epic Boon' || oldLevel + 1 >= 19))) throw Error('Choose an available feat.');
    chosen.push('Feat: ' + selections.feat);
  } else if (improvement) {
    const { first, second } = selections;
    if (!abilities.includes(first) || (second && (!abilities.includes(second) || first === second))) {
      throw Error('Choose one ability for +2, or two different abilities for +1.');
    }
    for (const ability of [first, second].filter(Boolean)) {
      const score = (Number(stats[ability]) || 10) + (second ? 1 : 2);
      if (score > 20) throw Error('An ability score cannot exceed 20.');
      stats[ability] = score;
    }
  }

  const sides = Number(String(selected.classData.hitDie).replace(/^d/i, '')) || 8;
  const newCon = abilityModifier(stats.CON);
  const gain = Math.max(1, Math.floor(sides / 2) + 1 + newCon) + (newCon - oldCon) * oldLevel;
  const max = Math.max(oldLevel + 1, hp.max + gain);
  const current = hp.current === 0 ? 0 : Math.max(0, Math.min(max, hp.current + gain));
  selected.entry = {
    ...selected.entry, level, subclass: subclass?.name ?? null,
    advancement: [...selected.entry.advancement ?? [], { level, choices: chosen }]
  };
  character.progression = { ...character.progression, classes: classes.map(cls => cls.entry) };
  character.level = oldLevel + 1;
  character.class = classes.map(({ entry }) => entry.subclass ? `${entry.name} (${entry.subclass})` : entry.name).join(' / ');
  const highlights = [...new Set([...(character.sheet?.highlights ?? character.highlights ?? []),
    ...features.map(feature => feature.name), ...chosen])];
  Object.assign(character, { stats, hp: `${current} / ${max}`, highlights });
  if (character.sheet) Object.assign(character.sheet, { stats, hp: character.hp, highlights });
  inventory.hp = { ...hp, current, max };
  inventory.hpMax = max;
  const oldSlots = inventory.spellSlots ?? [];
  delete inventory.undoSpend;
  inventory.spellSlots = characterSpellSlots(classes).map(slot => {
    const previous = oldSlots.find(old => Boolean(old.regainOnShortRest) === slot.regainOnShortRest
      && (slot.regainOnShortRest || Number(old.level) === slot.level));
    return { ...slot, used: Math.min(slot.max, Number(previous?.used) || 0) };
  });
  if (learned.length) (inventory.spells ??= []).push(...learned);
  const spellNames = new Set((inventory.spells ?? []).map(spell => spell.name));
  for (const spell of rules.spells) {
    if (!spellNames.has(spell.name) && (spell.grantedBy ?? []).some(grant =>
      grant.classIdentifier === selected.classData.identifier && grant.subclass === selected.entry.subclass && grant.level <= level)) {
      (inventory.spells ??= []).push({ ...spell });
      spellNames.add(spell.name);
    }
  }
}
