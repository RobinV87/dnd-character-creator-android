const groups = {
  'sim-melee': ['Club', 'Dagger', 'Greatclub', 'Handaxe', 'Javelin', 'Light Hammer', 'Mace', 'Quarterstaff', 'Sickle', 'Spear'],
  'sim-ranged': ['Light Crossbow', 'Dart', 'Shortbow', 'Sling'],
  'mar-melee': ['Battleaxe', 'Flail', 'Glaive', 'Greataxe', 'Greatsword', 'Halberd', 'Lance', 'Longsword', 'Maul',
    'Morningstar', 'Pike', 'Rapier', 'Scimitar', 'Shortsword', 'Trident', 'War Pick', 'Warhammer', 'Whip'],
  'mar-ranged': ['Blowgun', 'Hand Crossbow', 'Heavy Crossbow', 'Longbow', 'Net']
};
const key = name => name.toLowerCase().replace(/[^a-z]/g, '');
export function standardWeapons(catalog, proficiencies = []) {
  const items = new Map(catalog.map(item => [item.name, item]));
  return Object.entries(groups).flatMap(([group, names]) => names.flatMap(name => {
    const item = items.get(name);
    if (!item) return [];
    const type = group.split('-')[0];
    const trained = proficiencies.includes(type) || proficiencies.includes(type + ':' + key(name));
    return [{ ...item, category: 'weapon', group, trained }];
  }));
}
export function weaponChoice(name, weapons) {
  const match = /^Any (simple|martial)(?: (melee|ranged))? weapons?$/i.exec(name);
  if (!match) return null;
  const type = match[1].toLowerCase() === 'simple' ? 'sim' : 'mar';
  return weapons.filter(weapon => weapon.group.startsWith(type) &&
    (!match[2] || weapon.group.endsWith('-' + match[2].toLowerCase())));
}
