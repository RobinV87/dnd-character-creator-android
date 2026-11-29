const targets = { attack: 'Attack rolls', save: 'Saving throws', check: 'Ability checks', initiative: 'Initiative', ac: 'Armor class' };
const dicePattern = /^([+-]?)([1-9]\d?)d(4|6|8|10|12|20|100)$/;
const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[ch]);
const signed = value => value >= 0 ? '+' + value : String(value);
const validRounds = value => value === null || Number.isInteger(value) && value >= 1 && value <= 999;

export function validCombatPlay(inventory) {
  const effects = inventory.activeEffects ?? [];
  const log = inventory.rollLog ?? [];
  const concentration = inventory.concentration;
  const undo = inventory.undoSpend;
  return (!undo || typeof undo.id === 'string' && (
      undo.kind === 'resource' && typeof undo.resourceId === 'string' ||
      undo.kind === 'slot' && Number.isInteger(undo.index) && undo.index >= 0 &&
      Number.isInteger(undo.used) && undo.used > 0
    )) && Array.isArray(effects) && effects.every(effect => effect && typeof effect.name === 'string' &&
    Array.isArray(effect.targets) && effect.targets.every(target => Object.hasOwn(targets, target)) &&
    Number.isInteger(effect.flat) && Math.abs(effect.flat) <= 99 &&
    typeof effect.dice === 'string' && (!effect.dice || dicePattern.test(effect.dice)) &&
    (!effect.targets.includes('ac') || !effect.dice) && validRounds(effect.rounds)) &&
    Array.isArray(log) && log.every(entry => entry && typeof entry.id === 'string' &&
      typeof entry.text === 'string' && (entry.revised === undefined || typeof entry.revised === 'string') && Number.isFinite(entry.at)) &&
    (!concentration || typeof concentration.name === 'string' && validRounds(concentration.rounds));
}

export function recordCombat(inventory, text, spend) {
  const id = crypto.randomUUID();
  inventory.rollLog = [{ id, text, at: Date.now() }, ...(inventory.rollLog ?? [])].slice(0, 100);
  if (spend) inventory.undoSpend = { ...spend, id };
  return id;
}

export function endConcentration(inventory) {
  delete inventory.concentration;
  inventory.activeEffects = (inventory.activeEffects ?? []).filter(effect => !effect.concentration);
}

export function effectsForTarget(inventory, target) {
  return (inventory.activeEffects ?? []).filter(effect => effect.targets.includes(target));
}

export function combatRoll(inventory, name, target, base, mode, roll) {
  const dice = [roll(20)];
  if (mode !== 'normal') dice.push(roll(20));
  const terms = [`base ${signed(base)}`];
  let modifier = base;
  for (const effect of effectsForTarget(inventory, target)) {
    const match = effect.dice.match(dicePattern);
    const dice = match ? Array.from({ length: Number(match[2]) }, () => roll(Number(match[3]))) : [];
    const bonus = effect.flat + (match?.[1] === '-' ? -1 : 1) * dice.reduce((sum, value) => sum + value, 0);
    modifier += bonus;
    terms.push(`${effect.name} ${signed(bonus)}${match ? ` (${effect.dice}: ${dice.join(', ')})` : ''}`);
  }
  function format(d20s, adjustment = 0, detail = '') {
    const natural = mode === 'advantage' ? Math.max(...d20s) : mode === 'disadvantage' ? Math.min(...d20s) : d20s[0];
    const d20 = `d20: ${d20s.join(', ')}${d20s.length === 2 ? ` (${mode}, kept ${natural})` : ''}`;
    return { natural, text: `${name}: ${natural + modifier + adjustment} · ${[d20, ...terms, ...(detail ? [detail] : [])].join(' · ')}` };
  }
  const original = format(dice);
  return {
    ...original,
    target,
    addBonus: (bonus, detail) => format(dice, bonus, detail),
    reroll: (replacement, name) => {
      const revised = [...dice];
      revised[dice.indexOf(original.natural)] = replacement;
      return format(revised, 0, `${name}: rerolled ${original.natural} → ${replacement}`);
    }
  };
}

export function concentrationRounds(duration) {
  const match = /\b(\d+)\s*(round|minute|hour)s?\b/i.exec(String(duration ?? ''));
  if (!match) return null;
  const multiplier = { round: 1, minute: 10, hour: 600 }[match[2].toLowerCase()];
  const rounds = Number(match[1]) * multiplier;
  return validRounds(rounds) ? rounds : null;
}

function effectFields(effect = {}, concentrating) {
  return `<label>Effect name<input name="name" maxlength="80" required value="${escape(effect.name)}"></label>
    <div class="sheet-actions">${Object.entries(targets).map(([key, label]) =>
      `<label><input type="checkbox" name="target" value="${key}"${effect.targets?.includes(key) ? ' checked' : ''}> ${label}</label>`).join('')}</div>
    <label>Flat modifier<input type="number" name="flat" value="${effect.flat ?? 0}" min="-99" max="99" required></label>
    <label>Bonus dice (optional)<input name="dice" maxlength="12" placeholder="1d4 or -1d4" value="${escape(effect.dice)}"></label>
    <label>Duration in rounds (optional)<input name="rounds" type="number" min="1" max="999" value="${effect.rounds ?? ''}"></label>
    ${concentrating ? `<label><input type="checkbox" name="concentration"${effect.concentration ? ' checked' : ''}> End with concentration</label>` : ''}`;
}

export function showActiveEffects(root, inventory, change) {
  const effects = inventory.activeEffects ?? [];
  const concentration = inventory.concentration;
  root.innerHTML = `<h3>Active effects</h3>
    ${concentration ? `<div class="inventory-weight"><strong>Concentrating on ${escape(concentration.name)}</strong>
      ${concentration.rounds === null ? '' : `<p>${concentration.rounds} rounds remaining</p>`}
      <button type="button" id="combat-end-concentration">End concentration</button></div>` : ''}
    ${effects.map((effect, index) => `<article><strong>${escape(effect.name)}</strong>
      <p class="muted">${escape(effect.targets.map(target => targets[target]).join(', '))}
       · ${signed(effect.flat)}${effect.dice ? ` · ${escape(effect.dice)}` : ''}
       · ${effect.rounds === null ? 'Manual' : `${effect.rounds} rounds`}</p>
      <details><summary>Edit ${escape(effect.name)}</summary><form data-edit-effect="${index}">
        ${effectFields(effect, concentration)}<button>Save effect</button></form></details>
      <button type="button" data-remove-effect="${index}">Remove effect</button></article>`).join('')}
    ${effects.some(effect => effect.rounds !== null) || (concentration && concentration.rounds !== null)
      ? '<button type="button" id="combat-next-round">Next round</button>' : ''}
    <details><summary>Add effect</summary><form id="combat-effect">
      ${effectFields({}, concentration)}<button>Add effect</button>
    </form></details>`;
  const end = root.querySelector('#combat-end-concentration');
  if (end) end.onclick = () => change(row => endConcentration(row.inventory));
  const next = root.querySelector('#combat-next-round');
  if (next) next.onclick = () => change(({ inventory }) => {
    inventory.activeEffects = (inventory.activeEffects ?? []).filter(effect => effect.rounds === null || --effect.rounds > 0);
    if (inventory.concentration?.rounds != null && --inventory.concentration.rounds <= 0) endConcentration(inventory);
  });
  for (const button of root.querySelectorAll('[data-remove-effect]')) {
    button.onclick = () => change(row => row.inventory.activeEffects.splice(Number(button.dataset.removeEffect), 1));
  }
  for (const form of root.querySelectorAll('form')) form.onsubmit = event => {
    event.preventDefault();
    const values = new FormData(form);
    change(({ inventory }) => {
      const name = values.get('name').trim();
      const selected = values.getAll('target');
      const dice = values.get('dice').replace(/\s/g, '').toLowerCase();
      if (!name || !selected.length) throw Error('Name the effect and choose at least one target.');
      if (dice && (!dicePattern.test(dice) || selected.includes('ac'))) {
        throw Error('Enter dice like 1d4 for rolls. Armor class uses flat modifiers.');
      }
      const effect = {
        name, targets: selected, flat: Number(values.get('flat')), dice,
        rounds: values.get('rounds') === '' ? null : Number(values.get('rounds')),
        concentration: Boolean(inventory.concentration && values.has('concentration'))
      };
      const list = inventory.activeEffects ??= [];
      if (form.dataset.editEffect === undefined) list.push(effect);
      else list[Number(form.dataset.editEffect)] = effect;
    });
  };
}

export function showCombatHistory(root, inventory, change) {
  const pending = inventory.undoSpend;
  root.innerHTML = `<h3>Roll & action history</h3>${(inventory.rollLog ?? []).map(entry =>
    `<article>${entry.revised
      ? `<p><strong>Original</strong> · ${escape(entry.text)}</p><p><strong>Revised</strong> · ${escape(entry.revised)}</p>`
      : `<p>${escape(entry.text)}</p>`}<small class="muted">${escape(new Date(entry.at).toLocaleString())}</small>
      ${pending?.id === entry.id ? '<button type="button" id="history-undo">Undo spend</button>' : ''}</article>`).join('')
      || '<p class="muted">Your rolls and actions will appear here.</p>'}`;
  const undo = root.querySelector('#history-undo');
  if (undo) undo.onclick = () => change(({ inventory }) => {
    const spend = inventory.undoSpend;
    if (spend?.kind === 'slot') {
      const slot = inventory.spellSlots?.[spend.index];
      if (!slot || !Number.isInteger(slot.used) || slot.used < 1 || slot.used !== spend.used) throw Error('That spell slot has changed.');
      slot.used--;
    } else if (spend?.kind === 'resource') {
      const resource = inventory.combatResources?.find(entry => entry.id === spend.resourceId);
      const entry = inventory.rollLog?.find(row => row.id === spend.id);
      if (!resource || resource.max === null || resource.remaining >= resource.max ||
          (!entry?.revised && !resource.canUndo)) throw Error('That resource has changed.');
      resource.remaining++;
      resource.canUndo = false;
      if (entry?.revised) delete entry.revised;
    } else throw Error('There is no spend to undo.');
    delete inventory.undoSpend;
    recordCombat(inventory, 'Resource spend undone.');
  });
}
