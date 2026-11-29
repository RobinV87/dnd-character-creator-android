import { effectsForTarget } from './combatPlay.js';
import { equippedArmorItems } from './equipmentLoadouts.js';

const signed = value => value >= 0 ? '+' + value : String(value);
const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[ch]);

const abilityTerm = (stats, ability) => {
  const score = Number(stats?.[ability]) || 10;
  return { name: `${ability} modifier`, value: Math.floor((score - 10) / 2),
    source: stats?.[ability] ? `Ability score ${score}` : 'Default ability score 10' };
};

const proficiencyTerm = bonus => ({ name: 'Proficiency bonus', value: bonus, source: 'Character level' });

function effectSource(effect, concentration) {
  const duration = effect.rounds == null ? '' : `${effect.rounds} rounds remaining`;
  const tied = effect.concentration && concentration
    ? `Ends with concentration on ${concentration.name}${concentration.rounds == null ? '' : ` (${concentration.rounds} rounds remaining)`}`
    : '';
  return [duration, tied].filter(Boolean).join(' · ') || 'Until removed';
}

function effectTerms(inventory, target) {
  return effectsForTarget(inventory, target).map(effect => ({
    name: effect.name, value: effect.flat, source: effectSource(effect, inventory.concentration),
    dice: effect.dice || ''
  }));
}

const sum = terms => terms.reduce((total, term) => total + term.value, 0);

export function armorBreakdown(profile, inventory) {
  const manual = profile.ac != null && profile.ac !== '' ? Number(profile.ac) : NaN;
  const base = Number.isFinite(manual)
    ? [{ name: 'Base armor class', value: manual, source: 'Set in Overview', base: true }]
    : profile.stats?.DEX != null
      ? [{ name: 'Unarmored base', value: 10, source: 'Default AC before modifiers', base: true }, abilityTerm(profile.stats, 'DEX')]
      : [];
  const equipment = equippedArmorItems(inventory).map(item => ({
    name: item.name, value: Number(item.equipmentAcBonus), source: 'Equipped item · configured AC bonus'
  }));
  const effects = effectTerms(inventory, 'ac');
  return {
    name: 'Armor class', total: base.length ? sum([...base, ...equipment, ...effects]) : null,
    terms: [...base, ...equipment, ...effects], bonus: false,
    base: base.length ? sum(base) : null, gear: sum(equipment), effects: sum(effects),
    note: base.length ? '' : 'Set base AC in Overview or add a Dexterity score to calculate a total.'
  };
}

export function attackBreakdown(name, profile, inventory, ability, proficiency) {
  const base = [abilityTerm(profile.stats, ability)];
  if (proficiency !== null) base.push(proficiencyTerm(proficiency));
  const terms = [...base, ...effectTerms(inventory, 'attack')];
  return {
    name, total: sum(terms), base: sum(base), terms, bonus: true,
    note: proficiency === null ? 'This attack does not include proficiency.' : ''
  };
}

export function spellDcBreakdown(name, profile, ability, proficiency) {
  const terms = [{ name: 'Base save DC', value: 8, source: 'Spell save DC rule', base: true },
    abilityTerm(profile.stats, ability), proficiencyTerm(proficiency)];
  return { name, total: sum(terms), terms, bonus: false };
}

export function statValue(stat) {
  if (stat.total === null) return '—';
  return stat.bonus ? signed(stat.total) : String(stat.total);
}

export function openStatBreakdown(dialog, stat) {
  const display = statValue(stat);
  const variable = stat.terms.some(term => term.dice);
  dialog.innerHTML = `<h2 id="stat-breakdown-title">${stat.total === null ? 'How is this calculated?' : `Why is this number ${display}?`}</h2>
    <p class="stat-breakdown-name">${escape(stat.name)}${variable ? ' · fixed total' : ''}</p>
    <dl class="stat-breakdown-terms">${stat.terms.map(term => `<div><dt><strong>${escape(term.name)}</strong>
      <small>${escape(term.source)}</small></dt><dd>${term.base ? term.value : signed(term.value)}${term.dice ? ` + ${escape(term.dice.startsWith('-') ? '(' + term.dice + ')' : term.dice.replace(/^\+/, ''))}` : ''}</dd></div>`).join('')}</dl>
    ${variable ? '<p>Bonus dice are rolled with the attack and are separate from the fixed total.</p>' : ''}
    ${stat.note ? `<p>${escape(stat.note)}</p>` : ''}
    <form method="dialog"><button>Done</button></form>`;
  dialog.showModal();
}
