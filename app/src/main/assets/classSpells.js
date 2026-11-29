// These tables match the 2014 Mage Hand Press classes bundled in the app.
const warmageCounts = [4, 4, 5, 5, 6, 6, 6, 6, 7, 7, 7, 7, 8, 8, 8, 8, 9, 9, 9, 10];
const investigatorBonusRituals = new Set([
  'Detect Evil and Good', 'Disguise Self', 'Heroism', 'Arcane Lock', "Arcanist's Magic Aura",
  'Knock', 'Locate Object', 'Nondescript', 'See Invisibility', 'Spider Climb', 'Zone of Truth',
  'After Image', 'Clairvoyance', 'Fly', 'Magic Circle', 'Remove Curse', 'Séance', 'Sending',
  'Speak with Plants', 'Locate Creature', 'Private Sanctum', 'Dream', 'Legend Lore', 'Find the Path', 'Game of Fate'
].map(name => name.toLowerCase()));

export const warmageCantrips = level => warmageCounts[level - 1] ?? 0;
export const investigatorRitualLevel = level => Math.min(6, Math.ceil(level / 2));

export function investigatorRitual(spell, level, starting = false) {
  if (!spell) return false;
  const onList = spell.classes?.includes('Investigator');
  const tagged = spell.ritual && (starting ? spell.classes?.length : onList);
  const bonus = onList && investigatorBonusRituals.has(spell.name.toLowerCase().replaceAll('’', "'"));
  return spell.level >= 1 && spell.level <= investigatorRitualLevel(level) && Boolean(tagged || bonus);
}
