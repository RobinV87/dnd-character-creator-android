const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[ch]);
const onPerson = item => !item.locationId;
const signed = value => value >= 0 ? '+' + value : String(value);

export function assignEquipmentId(item) {
  return item.loadoutId ||= crypto.randomUUID();
}

export function equippedArmorItems(inventory) {
  return (inventory.items ?? []).filter(item => onPerson(item) && item.equipped && Number(item.equipmentAcBonus));
}

export function equippedArmorBonus(inventory) {
  return equippedArmorItems(inventory).reduce((sum, item) => sum + Number(item.equipmentAcBonus), 0);
}

export function availableAttacks(inventory) {
  const equipped = new Set((inventory.items ?? []).filter(item => onPerson(item) && item.equipped).map(item => item.loadoutId));
  return (inventory.attacks ?? []).filter(attack => !attack.equipmentId || equipped.has(attack.equipmentId));
}

export function validEquipmentLoadouts(inventory) {
  const loadouts = inventory.loadouts ?? [];
  const ids = (inventory.items ?? []).flatMap(item => item.loadoutId == null ? [] : [item.loadoutId]);
  return ids.every(id => typeof id === 'string' && id.length > 0) && new Set(ids).size === ids.length &&
    Array.isArray(loadouts) && loadouts.every(loadout => loadout && typeof loadout.name === 'string' &&
      Array.isArray(loadout.items) && loadout.items.every(entry => entry && typeof entry.id === 'string' &&
        typeof entry.equipped === 'boolean' && typeof entry.placement === 'string')) &&
    (inventory.items ?? []).every(item => item.equipmentAcBonus == null ||
      Number.isInteger(item.equipmentAcBonus) && Math.abs(item.equipmentAcBonus) <= 20);
}

export function showLoadouts(root, inventory, change, state) {
  const loadouts = inventory.loadouts ?? [];
  root.innerHTML = `<details class="inventory-location"${state.loadoutOpen ? ' open' : ''}>
    <summary>Equipment loadouts</summary>
    ${state.loadoutMessage ? `<p role="status">${escape(state.loadoutMessage)}</p>` : ''}
    ${loadouts.map((loadout, index) => `<article><strong>${escape(loadout.name)}</strong>
      <div class="sheet-actions"><button type="button" data-apply-loadout="${index}">Apply ${escape(loadout.name)}</button>
      <button type="button" data-remove-loadout="${index}">Remove loadout</button></div></article>`).join('')}
    <form id="inventory-save-loadout"><label>Loadout name<input name="name" maxlength="80" required></label>
      <button>Save current equipment</button></form>
  </details>`;
  root.querySelector('details').ontoggle = event => {
    if (event.currentTarget.isConnected) state.loadoutOpen = event.currentTarget.open;
  };
  const form = root.querySelector('form');
  form.onsubmit = event => {
    event.preventDefault();
    const name = new FormData(form).get('name').trim();
    change(({ inventory }) => {
      if (!name) throw Error('Enter a name for this loadout.');
      const collection = inventory.loadouts ??= [];
      if (collection.some(entry => entry.name.toLowerCase() === name.toLowerCase())) throw Error('A loadout already uses that name.');
      collection.push({ name, items: (inventory.items ?? []).filter(item => onPerson(item) && (item.equipped || item.placement))
        .map(item => ({ id: assignEquipmentId(item), equipped: Boolean(item.equipped), placement: item.placement ?? '' })) });
      state.loadoutMessage = `Saved ${name}.`;
    });
  };
  for (const button of root.querySelectorAll('[data-apply-loadout]')) {
    button.onclick = () => change(({ inventory }) => {
      const loadout = inventory.loadouts[Number(button.dataset.applyLoadout)];
      const previousAc = equippedArmorBonus(inventory);
      const available = new Set(availableAttacks(inventory));
      const desired = new Map(loadout.items.map(entry => [entry.id, entry]));
      const present = (inventory.items ?? []).filter(onPerson);
      for (const item of present) {
        const match = desired.get(item.loadoutId);
        item.equipped = match?.equipped ?? false;
        item.placement = match?.placement ?? '';
        desired.delete(item.loadoutId);
      }
      const attacks = availableAttacks(inventory);
      const added = attacks.filter(attack => !available.has(attack)).map(attack => attack.name);
      const removed = [...available].filter(attack => !attacks.includes(attack)).map(attack => attack.name);
      const delta = equippedArmorBonus(inventory) - previousAc;
      state.loadoutMessage = [
        `Applied ${loadout.name}.`, delta ? `AC ${signed(delta)}.` : '',
        added.length ? `Available: ${added.join(', ')}.` : '',
        removed.length ? `Unavailable: ${removed.join(', ')}.` : '',
        desired.size ? `${desired.size} saved item(s) are unavailable or stored elsewhere.` : ''
      ].filter(Boolean).join(' ');
    });
  }
  for (const button of root.querySelectorAll('[data-remove-loadout]')) {
    button.onclick = () => {
      const index = Number(button.dataset.removeLoadout);
      if (confirm(`Remove ${loadouts[index].name}?`)) change(({ inventory }) => {
        inventory.loadouts.splice(index, 1);
        state.loadoutMessage = '';
      });
    };
  }
}
