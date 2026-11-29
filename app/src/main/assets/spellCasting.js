import { bindHearts, heart } from './actionPins.js';
import { concentrationRounds, endConcentration, recordCombat } from './combatPlay.js';
import { spellDescription } from './spellPreview.js';

const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[ch]);

export function showSpellbook(root, inventory, change, browse, state) {
  const spells = inventory.spells ?? [];
  const slots = inventory.spellSlots ?? [];
  const shown = spells.map((spell, index) => ({ spell, index })).filter(({spell}) =>
    (!state.prepared || spell.prepared) &&
    (!state.ritual || spell.ritual) &&
    (!state.concentration || spell.concentration === true || /^concentration\b/i.test(spell.duration ?? '')) &&
    String(spell.name ?? '').toLowerCase().includes((state.query ?? '').trim().toLowerCase()));
  root.innerHTML = `
    <div class="sheet-actions"><button type="button" id="sheet-browse">Browse spells</button>
      <button type="button" id="spell-prepared" aria-pressed="${state.prepared}">Prepared only</button></div>
    <label>Search known spells<input type="search" id="spell-search" value="${escape(state.query ?? '')}"></label>
    <div class="sheet-actions"><button type="button" id="spell-ritual" aria-pressed="${Boolean(state.ritual)}">Ritual</button>
      <button type="button" id="spell-concentration" aria-pressed="${Boolean(state.concentration)}">Concentration</button></div>
    <h3>${state.prepared ? 'Prepared spells' : 'Known spells'}</h3>
    ${inventory.concentration ? `<p>Concentrating on <strong>${escape(inventory.concentration.name)}</strong></p>` : ''}
    ${shown.map(({spell, index}) => {
      const level = Number(spell.level);
      const eligible = slots.map((slot, index) => ({slot, index})).filter(({slot}) =>
        !spell.ritualOnly && level > 0 && slot.level >= level && (slot.used ?? 0) < slot.max);
      const castOptions = [
        ...(level === 0 ? ['<option value="cantrip">Cantrip · no slot</option>'] : []),
        ...eligible.map(({slot, index}) => `<option value="${index}">Level ${slot.level} ${slot.regainOnShortRest ? 'pact ' : ''}slot${slot.level > level ? ' · upcast' : ''}</option>`),
        ...(spell.ritual && level > 0 ? ['<option value="ritual">Ritual · no slot</option>'] : [])
      ];
      return `<details data-spell-card="${index}"${state.open === index ? ' open' : ''}>
        <summary>${escape(spell.name)} · ${level === 0 ? 'Cantrip' : `Level ${escape(spell.level)}`}${spell.prepared ? ' · Prepared' : ''}</summary>
        ${heart(spell.name, 'spell', index, spell.pinId, inventory.pinnedActions)}
        ${spellDescription(spell)}
        <button type="button" data-prepare="${index}">${spell.prepared ? 'Unprepare' : 'Prepare'}</button>
        ${castOptions.length ? `<form data-cast="${index}">
          <label>Cast using<select name="slot">${castOptions.join('')}</select></label>
          ${spell.name.toLowerCase() === 'bless' ? '<label><input type="checkbox" name="self"> Include yourself in Bless</label>' : ''}
          <button>Cast ${escape(spell.name)}</button></form>` : '<p class="muted">No eligible slots remaining.</p>'}
      </details>`;
    }).join('') || '<p class="muted">No spells to show.</p>'}`;
  root.querySelector('#sheet-browse').onclick = browse;
  bindHearts(root, change, button => { state.open = Number(button.dataset.pinKey); });
  const search = root.querySelector('#spell-search');
  search.oninput = () => {
    const position = search.selectionStart;
    state.query = search.value;
    showSpellbook(root, inventory, change, browse, state);
    const next = root.querySelector('#spell-search');
    next.focus();
    next.setSelectionRange(position, position);
  };
  for (const key of ['ritual', 'concentration']) {
    root.querySelector('#spell-' + key).onclick = () => {
      state[key] = !state[key];
      showSpellbook(root, inventory, change, browse, state);
    };
  }
  for (const card of root.querySelectorAll('[data-spell-card]')) {
    card.ontoggle = () => { if (card.isConnected) state.open = card.open ? Number(card.dataset.spellCard) : null; };
  }
  root.querySelector('#spell-prepared').onclick = () => {
    state.prepared = !state.prepared;
    showSpellbook(root, inventory, change, browse, state);
  };
  for (const button of root.querySelectorAll('[data-prepare]')) {
    button.onclick = () => change(row => {
      const index = Number(button.dataset.prepare);
      const spell = row.inventory.spells[index];
      spell.prepared = !spell.prepared;
      state.open = index;
    });
  }
  for (const form of root.querySelectorAll('[data-cast]')) {
    form.onsubmit = event => {
      event.preventDefault();
      const index = Number(form.dataset.cast);
      const values = new FormData(form);
      const spell = spells[index];
      const current = inventory.concentration;
      const concentrating = spell.concentration === true || /^concentration\b/i.test(spell.duration ?? '');
      if (concentrating && current && !confirm(`Casting ${spell.name} ends concentration on ${current.name}. Continue?`)) return;
      change(({ inventory }) => {
        const selection = values.get('slot');
        const slotIndex = Number(selection);
        let spend, method;
        if (selection === 'cantrip' && Number(spell.level) === 0) method = 'cantrip';
        else if (selection === 'ritual' && spell.ritual) method = 'ritual';
        else {
          const slot = inventory.spellSlots?.[slotIndex];
          const used = Number(slot?.used ?? 0);
          if (spell.ritualOnly || !slot || slot.level < Number(spell.level) || used >= slot.max) throw Error('That spell slot is unavailable.');
          slot.used = used + 1;
          spend = { kind: 'slot', index: slotIndex, used: slot.used };
          method = `level ${slot.level} ${slot.regainOnShortRest ? 'pact ' : ''}slot`;
        }
        if (concentrating) {
          endConcentration(inventory);
          inventory.concentration = { name: spell.name, rounds: concentrationRounds(spell.duration) };
          if (values.has('self') && spell.name.toLowerCase() === 'bless') {
            (inventory.activeEffects ??= []).push({
              name: 'Bless', targets: ['attack', 'save'], flat: 0, dice: '1d4',
              rounds: null, concentration: true
            });
          }
        }
        recordCombat(inventory, `Cast ${spell.name} · ${method}${concentrating ? ' · concentrating' : ''}`, spend);
        state.open = index;
      });
    };
  }
}
