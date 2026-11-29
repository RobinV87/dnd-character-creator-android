import { recordCombat } from './combatPlay.js';

const rechargeLabels = { short: 'Short or long rest', long: 'Long rest', manual: 'Manual' };
const rollTargets = { attack: 'Attack rolls', save: 'Saving throws', check: 'Ability checks', initiative: 'Initiative' };
const timings = { manual: 'Manual use', bonus: 'Add bonus dice after rolling', reroll: 'Reroll kept d20 after rolling' };
const dicePattern = /^([1-9]\d?)d(4|6|8|10|12|20|100)([+-]\d{1,3})?$/;
const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[ch]);

export function validCombatResources(resources) {
  if (!Array.isArray(resources)) return false;
  const ids = new Set();
  for (const resource of resources) {
    if (!resource || typeof resource.id !== 'string' || !resource.id || ids.has(resource.id) ||
        typeof resource.name !== 'string' || !resource.name.trim() || resource.name.length > 80 ||
        !Object.hasOwn(rechargeLabels, resource.recharge) || typeof resource.dice !== 'string' ||
        (resource.dice !== '' && !dicePattern.test(resource.dice)) || typeof resource.canUndo !== 'boolean') return false;
    if (resource.max === null) {
      if (resource.remaining !== null || resource.canUndo) return false;
    } else if (!Number.isInteger(resource.max) || resource.max < 1 || resource.max > 999 ||
        !Number.isInteger(resource.remaining) || resource.remaining < 0 || resource.remaining > resource.max ||
        (resource.canUndo && resource.remaining >= resource.max)) return false;
    const after = resource.afterRoll;
    if (after !== undefined && (!after || !['bonus', 'reroll'].includes(after.type) ||
        !Array.isArray(after.targets) || !after.targets.length ||
        !after.targets.every(target => Object.hasOwn(rollTargets, target)) ||
        resource.max === null || (after.type === 'bonus' && !resource.dice))) return false;
    ids.add(resource.id);
  }
  return true;
}

export function rechargeCombatResources(inventory, rest) {
  for (const resource of inventory.combatResources ?? []) {
    if (resource.max === null || resource.recharge === 'manual') continue;
    if (rest === 'long' || resource.recharge === 'short') {
      resource.remaining = resource.max;
      resource.canUndo = false;
    }
  }
}

function fields(resource = {}) {
  return `<label>Name<input name="name" maxlength="80" required value="${escape(resource.name)}"></label>
    <label>Maximum uses (blank for unlimited)<input name="max" type="number" min="1" max="999" value="${resource.max ?? ''}" inputmode="numeric"></label>
    ${resource.max != null ? `<label>Uses remaining<input name="remaining" type="number" min="0" max="999" value="${resource.remaining}" inputmode="numeric"></label>` : ''}
    <label>Recharge<select name="recharge">${Object.entries(rechargeLabels).map(([key, label]) =>
      `<option value="${key}"${key === (resource.recharge ?? 'manual') ? ' selected' : ''}>${label}</option>`).join('')}</select></label>
    <label>Dice (optional)<input name="dice" maxlength="20" placeholder="2d6+3" value="${escape(resource.dice)}"></label>
    <label>Timing<select name="timing">${Object.entries(timings).map(([key, label]) =>
      `<option value="${key}"${key === (resource.afterRoll?.type ?? 'manual') ? ' selected' : ''}>${label}</option>`).join('')}</select></label>
    <fieldset><legend>Offer after these rolls</legend>${Object.entries(rollTargets).map(([key, label]) =>
      `<label><input type="checkbox" name="rollTarget" value="${key}"${resource.afterRoll?.targets.includes(key) ? ' checked' : ''}> ${label}</label>`).join('')}
      <small class="muted">After-roll options spend one use. Bonus dice use the Dice field.</small>
    </fieldset>`;
}

function fromForm(form, previous) {
  const values = new FormData(form);
  const max = values.get('max') === '' ? null : Number(values.get('max'));
  const override = values.get('remaining');
  const resource = {
    id: previous?.id ?? crypto.randomUUID(),
    name: values.get('name').trim(),
    max,
    remaining: max === null ? null : override == null || override === '' ? max : Number(override),
    recharge: values.get('recharge'),
    dice: values.get('dice').replace(/\s/g, '').toLowerCase(),
    canUndo: false
  };
  const timing = values.get('timing');
  if (timing !== 'manual') {
    resource.afterRoll = { type: timing, targets: values.getAll('rollTarget') };
    if (max === null || !resource.afterRoll.targets.length || (timing === 'bonus' && !resource.dice)) {
      throw Error('Set a maximum number of uses, choose the eligible rolls, and enter dice when adding a bonus.');
    }
  }
  if (resource.dice && !dicePattern.test(resource.dice)) throw Error('Use dice notation such as 2d6+3.');
  if (!validCombatResources([resource])) throw Error('Enter a name and a use count within the maximum.');
  return resource;
}

function rollDice(dice, roll) {
  const [, count, sides, bonus = '0'] = dice.match(dicePattern);
  const rolls = Array.from({ length: Number(count) }, () => roll(Number(sides)));
  const total = rolls.reduce((sum, value) => sum + value, Number(bonus));
  const modifier = Number(bonus) === 0 ? '' : ` ${Number(bonus) > 0 ? '+' : '−'} ${Math.abs(Number(bonus))}`;
  return { total, text: `${total} (${rolls.join(' + ')}${modifier})` };
}

export function afterRollResources(inventory, target) {
  return (inventory.combatResources ?? []).filter(resource =>
    resource.remaining > 0 && resource.afterRoll?.targets.includes(target));
}

export function spendAfterRoll(inventory, id, resourceId, result, roll, format) {
  const entry = inventory.rollLog?.find(entry => entry.id === id);
  const resource = afterRollResources(inventory, result.target).find(resource => resource.id === resourceId);
  if (!entry || entry.revised || !resource) throw Error('This after-roll option is no longer available.');
  let revised;
  if (resource.afterRoll.type === 'bonus') {
    const bonus = rollDice(resource.dice, roll);
    revised = result.addBonus(bonus.total, `${resource.name}: ${resource.dice} → ${bonus.text}`);
  } else {
    revised = result.reroll(roll(20), resource.name);
  }
  entry.revised = `${format(revised)} · 1 use spent`;
  resource.remaining--;
  resource.canUndo = false;
  inventory.undoSpend = { id, kind: 'resource', resourceId };
  return entry.revised;
}

export function showCombatResources(root, resources, change, report, roll) {
  root.innerHTML = `<h3>Actions &amp; resources</h3>
    ${resources.map((resource, index) => `<article class="combat-resource" data-resource="${index}">
      <strong>${escape(resource.name)}</strong>
      <p class="muted">${resource.max === null ? 'Unlimited uses' :
        `${resource.remaining} / ${resource.max} uses · ${rechargeLabels[resource.recharge]}`}${resource.dice ? ` · ${escape(resource.dice)}` : ''}${resource.afterRoll ? ` · ${timings[resource.afterRoll.type]}` : ''}</p>
      <div class="sheet-actions">
        <button type="button" data-use aria-label="Use ${escape(resource.name)}"${resource.remaining === 0 ? ' disabled' : ''}>Use</button>
        ${resource.canUndo ? `<button type="button" data-undo aria-label="Undo use of ${escape(resource.name)}">Undo use</button>` : ''}
      </div>
      <details><summary>Edit ${escape(resource.name)}</summary>
        <form data-edit>${fields(resource)}<button>Save changes</button></form>
        <button type="button" data-remove>Remove action</button>
      </details>
    </article>`).join('') || '<p class="muted">Add a class feature, item charge, or custom action.</p>'}
    <details class="inventory-location"><summary>Add action or resource</summary>
      <form data-add>${fields()}<button>Add action</button></form>
    </details>`;

  root.querySelector('[data-add]').onsubmit = event => {
    event.preventDefault();
    change(row => {
      const resource = fromForm(event.currentTarget);
      (row.inventory.combatResources ??= []).push(resource);
    });
  };
  for (const card of root.querySelectorAll('[data-resource]')) {
    const { id, name } = resources[Number(card.dataset.resource)];
    const locate = row => {
      const resource = row.inventory.combatResources?.find(entry => entry.id === id);
      if (!resource) throw Error('This action no longer exists.');
      return resource;
    };
    card.querySelector('[data-use]').onclick = () => {
      let result;
      const saved = change(row => {
        const resource = locate(row);
        if (resource.remaining === 0) throw Error('No uses remaining.');
        if (resource.max !== null) {
          resource.remaining--;
          resource.canUndo = true;
        }
        result = resource.dice ? `${resource.name}: ${rollDice(resource.dice, roll).text}` : `${resource.name} used.`;
        recordCombat(row.inventory, result + (resource.max === null ? '' : ' · 1 use spent'),
          resource.max === null ? null : { kind: 'resource', resourceId: resource.id });
      });
      if (saved) report(result);
    };
    const undo = card.querySelector('[data-undo]');
    if (undo) undo.onclick = () => change(row => {
      const resource = locate(row);
      if (resource.canUndo) {
        resource.remaining++;
        resource.canUndo = false;
        if (row.inventory.undoSpend?.resourceId === resource.id) delete row.inventory.undoSpend;
        recordCombat(row.inventory, `Undid use of ${resource.name}.`);
      }
    });
    card.querySelector('[data-edit]').onsubmit = event => {
      event.preventDefault();
      change(row => {
        const resource = locate(row);
        const replacement = fromForm(event.currentTarget, resource);
        delete resource.afterRoll;
        Object.assign(resource, replacement);
        if (row.inventory.undoSpend?.resourceId === id) delete row.inventory.undoSpend;
      });
    };
    card.querySelector('[data-remove]').onclick = () => {
      if (confirm(`Remove ${name}?`)) change(row => {
        row.inventory.combatResources = row.inventory.combatResources.filter(entry => entry.id !== id);
        if (row.inventory.undoSpend?.resourceId === id) delete row.inventory.undoSpend;
      });
    };
  }
}
