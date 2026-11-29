// The bundled rules export flattened tables into prose. Recognize the original
// headings and recover rows only when their cells match the expected shape.
const ordinal = '[0-9]{1,2}(?:st|nd|rd|th)';
const number = '(?:[+−-]?[0-9]+(?:d[0-9]+)?|[—–-])';
const slots = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'];
const known = ['Cantrips Known', 'Spells Known'];
const full = ['Level', ...known, ...slots];
const third = ['Level', ...known, ...slots.slice(0, 4)];
const tables = [
  ['Witch Spellcasting Table Level Hexes Known Cantrips Known Spells Known ' + slots.join(' '), ['Level', 'Hexes Known', ...full.slice(1)]],
  ['Necromancer Spellcasting ' + full.join(' '), full],
  ['Rage Mage Spellcasting Table Rage Mage Spellcasting Barbarian ' + third.join(' '), third],
  ['Temple Raider Spellcasting - Spell Slots per Spell Level - Rogue ' + third.join(' '), third],
  ['Soulblood Shaman Spellcasting Table Soulblood Shaman Spellcasting Warden ' + third.join(' '), third],
  ['Bishop Spellcasting Warmage Level Spells Known 1st 2nd 3rd 4th', ['Level', 'Spells Known', ...slots.slice(0, 4)]],
  ['Dynamo Engineer Spellcasting Alchemist Level Spells Known Spell Dynamos Slot Level',
    ['Level', 'Spells Known', 'Spell Dynamos', 'Slot Level'], [number, number, ordinal]],
  ['Occultist Spellcasting Investigator Level Cantrips Known Spells Known Spell Slots Slot Level',
    ['Level', ...known, 'Spell Slots', 'Slot Level']],
  ['Hit Points Spellcasting Spell Level Point Cost', ['Spell Level', 'HP Cost']],
  ['Creating Spell Slots Spell Slot Level Sorcery Point Cost', ['Spell Slot Level', 'Sorcery Point Cost']],
  ['Black Arcana Spell Slot Points Regained', ['Spell Slot', 'Points Regained']],
  ['Spell Level Hit Dice', ['Spell Level', 'Hit Dice']],
  ['Cleric Level Destroys Undead of CR...', ['Cleric Level', 'Destroys Undead of CR'], ['[0-9/]+ or lower']],
  ['Fighter Level Number of Runes Known', ['Fighter Level', 'Runes Known']],
  ['Fighter Level Armor Class', ['Fighter Level', 'Armor Class']],
  ['Fighter Level Damage', ['Fighter Level', 'Damage']],
  ['Fighter Level Jump Height', ['Fighter Level', 'Jump Height'], ['[0-9]+ feet']],
  ['Ranger Level Unarmed Strike Damage', ['Ranger Level', 'Unarmed Strike Damage']],
  ['Learning New Powers Order Learning Period', ['Order', 'Learning Period'], ['[0-9]+ Days?']],
  ['Warlock Level Battle Dice', ['Warlock Level', 'Battle Dice']],
  ['Wizard Level Battle Dice', ['Wizard Level', 'Battle Dice']],
  ['Warden Level Battle Dice', ['Warden Level', 'Battle Dice']],
  ['Masterwork Properties Properties Craftsman Level Cost', ['Properties', 'Craftsman Level', 'Cost'],
    [ordinal, '(?:[0-9]+ gp|—)'], '(?:Apprentice|Journeyman|Master|Legendary)'],
  ['Mad Melody Round Psychic Damage Effect', ['Round', 'Psychic Damage', 'Effect'],
    [number, '(?:The target .*?\\.|—)']]
];

const escape = value => String(value).replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[ch]);

export function ruleDescription(description) {
  const source = String(description ?? '');
  if (!source.trim()) return '';
  const segments = [];
  for (const [heading, columns, cells = columns.slice(1).map(() => number), first = ordinal] of tables) {
    const start = source.indexOf(heading);
    if (start < 0) continue;
    const rowPattern = new RegExp('\\s+(' + [first, ...cells].join(')\\s+(') + ')(?=\\s|$)', 'y');
    let end = start + heading.length;
    const rows = [];
    for (;;) {
      rowPattern.lastIndex = end;
      const row = rowPattern.exec(source);
      if (!row) break;
      rows.push(row.slice(1));
      end = rowPattern.lastIndex;
    }
    if (rows.length >= 2) segments.push({ start, end, columns, rows });
  }
  const prose = value => value.trim() ? `<p class="sheet-note">${escape(value.trim())}</p>` : '';
  let cursor = 0;
  let html = '';
  for (const { start, end, columns, rows } of segments.sort((a, b) => a.start - b.start)) {
    if (start < cursor) continue;
    html += prose(source.slice(cursor, start));
    html += `<div class="rule-table" tabindex="0" role="region" aria-label="Rules table"><table>
      <thead><tr>${columns.map(column => `<th scope="col">${escape(column)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(([level, ...values]) => `<tr><th scope="row">${escape(level)}</th>
        ${values.map(value => `<td>${escape(value)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    cursor = end;
  }
  return html + prose(source.slice(cursor));
}
