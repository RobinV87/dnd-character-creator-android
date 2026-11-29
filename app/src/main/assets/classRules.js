const abilities = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'];
const cohorts = {
  abbot: { saves: ['WIS', 'CHA'], skills: ['Medicine', 'Religion'] },
  berserker: { saves: ['STR', 'CON'], skills: ['Athletics', 'Survival'] },
  champion: { saves: ['STR', 'CON'], skills: ['Animal Handling', 'Athletics'] },
  construct: { saves: [], skills: [] },
  cultist: { saves: ['WIS', 'CHA'], skills: ['Deception', 'Persuasion'] },
  hunter: { saves: ['STR', 'DEX'], skills: ['Perception', 'Survival'] },
  mage: { saves: ['INT', 'WIS'], skills: ['Arcana', 'History'] },
  scoundrel: { saves: ['DEX', 'INT'], skills: ['Acrobatics', 'Perception', 'Sleight of Hand', 'Stealth'] },
  templar: { saves: ['WIS', 'CHA'], skills: ['Athletics', 'Religion'] },
  undead: { saves: [], skills: [] }
};

export function cohortRules(classData) {
  return Object.hasOwn(cohorts, classData?.identifier) ? cohorts[classData.identifier] : null;
}

export function classSaves(classData) {
  return cohortRules(classData)?.saves ?? (classData?.saves ?? []).map(save => save.toUpperCase());
}

export function effectiveSaves(stored, classes) {
  const startingClass = classes[0]?.classData;
  const saves = new Set((stored ?? classSaves(startingClass)).map(save => String(save).toUpperCase()));
  if (cohortRules(startingClass)) classSaves(startingClass).forEach(save => saves.add(save));
  for (const { entry, classData } of classes) {
    if (classData.identifier === 'monk' && entry.level >= 14) abilities.forEach(save => saves.add(save));
    if (classData.identifier === 'rogue' && entry.level >= 15) saves.add('WIS');
  }
  return [...saves];
}

export function classFeatures({ entry, classData }) {
  const subclass = classData.subclasses.find(candidate => candidate.name === entry.subclass);
  const byLevel = [classData.featuresByLevel, subclass?.featuresByLevel];
  const features = [ ...classData.level1Features.map(feature => ({ ...feature, level: 1 })),
    ...byLevel.flatMap(levels => Object.entries(levels ?? {}).flatMap(([level, list]) =>
      list.map(feature => ({ ...feature, level: Number(level) })))) ];
  const seen = new Set();
  return features.filter(({ name, level }) => {
    const key = level + ':' + name;
    if (level > entry.level || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).sort((a, b) => a.level - b.level);
}

export function savingThrowOptions(classes) {
  const options = [];
  for (const { entry, classData } of classes) {
    const id = classData.identifier;
    const level = Number(entry.level);
    if (id === 'mage' && level >= 2 || id === 'construct' && level >= 10) {
      options.push({ label: 'Magic Resistance · spell or magical effect' });
    }
    if (id === 'cultist' && level >= 2) options.push({ label: 'Dark Devotion · charmed or frightened' });
    if (id === 'templar' && level >= 2) options.push({ label: 'Brave · avoid or end frightened' });
    if (id === 'undead' && level >= 2) options.push({ label: 'Turn Resistance · effect that turns undead' });
    if (id === 'gunslinger' && level >= 2) options.push({ label: 'Poker Face · conceal motives, emotions, or thoughts' });
  }
  return options;
}

export function classSaveAdvantage(classes, ability) {
  return classes.some(({ entry, classData }) =>
    (classData.identifier === 'talent' && entry.level >= 18 && ['INT', 'WIS', 'CHA'].includes(ability)) ||
    (classData.identifier === 'gunslinger' && entry.level >= 18 && ability === 'CON'));
}
