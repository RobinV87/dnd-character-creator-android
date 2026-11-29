const roles = ['Expert', 'Spellcaster', 'Warrior'];
const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[ch]);
const inRange = (value, lower, upper) => Number.isSafeInteger(value) && value >= lower && value <= upper;

export function validSidekicks(sidekicks) {
  if (sidekicks == null) return true;
  if (!Array.isArray(sidekicks)) return false;
  const seen = new Set();
  for (const sidekick of sidekicks) {
    if (!sidekick || typeof sidekick.id !== 'string' || !sidekick.id || seen.has(sidekick.id) ||
        typeof sidekick.name !== 'string' || !sidekick.name.trim() || sidekick.name.length > 80 ||
        !roles.includes(sidekick.role) || !inRange(sidekick.level, 1, 20) ||
        !inRange(sidekick.ac, 0, 99) || !inRange(sidekick.maxHp, 1, 9999) ||
        !inRange(sidekick.hp, 0, sidekick.maxHp) ||
        typeof sidekick.actions !== 'string' || typeof sidekick.notes !== 'string') return false;
    seen.add(sidekick.id);
  }
  return true;
}

function fields(sidekick = {}) {
  return `<label>Name<input name="name" maxlength="80" required value="${escape(sidekick.name)}"></label>
    <label>Role<select name="role">${roles.map(role =>
      `<option${sidekick.role === role ? ' selected' : ''}>${role}</option>`).join('')}</select></label>
    <div class="sidekick-fields">
      <label>Level<input name="level" type="number" min="1" max="20" required value="${sidekick.level ?? 1}" inputmode="numeric"></label>
      <label>AC<input name="ac" type="number" min="0" max="99" required value="${sidekick.ac ?? ''}" inputmode="numeric"></label>
      <label>Max HP<input name="maxHp" type="number" min="1" max="9999" required value="${sidekick.maxHp ?? ''}" inputmode="numeric"></label>
    </div>
    <label>Actions<textarea name="actions" maxlength="4000" rows="3">${escape(sidekick.actions)}</textarea></label>
    <label>Notes<textarea name="notes" maxlength="4000" rows="3">${escape(sidekick.notes)}</textarea></label>`;
}

function readSidekick(form, previous) {
  const data = new FormData(form);
  const maxHp = Number(data.get('maxHp'));
  const sidekick = {
    id: previous?.id ?? crypto.randomUUID(),
    name: data.get('name').trim(),
    role: data.get('role'),
    level: Number(data.get('level')),
    ac: Number(data.get('ac')),
    maxHp,
    hp: previous ? Math.min(maxHp, previous.hp) : maxHp,
    actions: data.get('actions').trim(),
    notes: data.get('notes').trim()
  };
  if (!validSidekicks([sidekick])) throw Error('Enter a name and valid sidekick stats.');
  return sidekick;
}

export function showSidekicks(body, sidekicks, change, expanded, businesses) {
  const assignments = new Map(businesses.flatMap(shop => shop.staff.map(worker => [
    worker.sidekickId, `${worker.status === 'shop' ? 'Working in' : 'On adventure · Assigned to'} ${shop.name}`
  ])));
  body.innerHTML = `
    <h3>Sidekicks</h3>
    <details class="inventory-location"><summary>Add sidekick</summary>
      <form data-sidekick-add>${fields()}<button>Add sidekick</button></form>
    </details>
    ${sidekicks.map((sidekick, index) => `<details class="inventory-location" data-sidekick="${index}"${expanded.has(sidekick.id) ? ' open' : ''}>
      <summary><strong>${escape(sidekick.name)}</strong>
        <span class="inventory-location-note muted">${escape(sidekick.role)} · Level ${sidekick.level} · AC ${sidekick.ac} · ${sidekick.hp} / ${sidekick.maxHp} HP</span>
        ${assignments.has(sidekick.id) ? `<span class="inventory-location-note muted">${escape(assignments.get(sidekick.id))}</span>` : ''}
      </summary>
      <progress aria-label="${escape(sidekick.name)} hit points" value="${sidekick.hp}" max="${sidekick.maxHp}"></progress>
      <form data-sidekick-hp="${index}">
        <label>HP amount<input name="amount" type="number" min="0" max="9999" value="1" required inputmode="numeric"></label>
        <div class="sheet-actions"><button name="action" value="damage">Damage</button>
        <button name="action" value="heal">Heal</button></div>
      </form>
      <h4>Actions</h4><p class="sheet-note">${escape(sidekick.actions) || 'None recorded.'}</p>
      <h4>Notes</h4><p class="sheet-note">${escape(sidekick.notes) || 'None recorded.'}</p>
      <details><summary>Edit sidekick</summary>
        <form data-sidekick-edit="${index}">${fields(sidekick)}<button>Save sidekick</button></form>
      </details>
      <button type="button" data-sidekick-remove="${index}">Remove sidekick</button>
    </details>`).join('') || '<p class="muted">This character has no sidekicks yet.</p>'}`;
  body.querySelector('[data-sidekick-add]').onsubmit = event => {
    event.preventDefault();
    change(row => {
      const sidekick = readSidekick(event.currentTarget);
      (row.inventory.sidekicks ??= []).push(sidekick);
      expanded.add(sidekick.id);
    });
  };
  for (const card of body.querySelectorAll('[data-sidekick]')) {
    const index = Number(card.dataset.sidekick);
    const { id, name } = sidekicks[index];
    card.ontoggle = () => {
      if (!card.isConnected) return;
      if (card.open) expanded.add(id);
      else expanded.delete(id);
    };
    card.querySelector('[data-sidekick-hp]').onsubmit = event => {
      event.preventDefault();
      if (!event.submitter) return;
      change(row => {
        const sidekick = row.inventory.sidekicks[index];
        const amount = Number(new FormData(event.currentTarget).get('amount'));
        const delta = event.submitter.value === 'damage' ? -amount : amount;
        sidekick.hp = Math.max(0, Math.min(sidekick.maxHp, sidekick.hp + delta));
        expanded.add(id);
      });
    };
    card.querySelector('[data-sidekick-edit]').onsubmit = event => {
      event.preventDefault();
      change(row => {
        const list = row.inventory.sidekicks;
        list[index] = readSidekick(event.currentTarget, list[index]);
        expanded.add(id);
      });
    };
    card.querySelector('[data-sidekick-remove]').onclick = () => {
      if (!confirm(`Remove ${name} from this character?`)) return;
      change(row => {
        row.inventory.sidekicks.splice(index, 1);
        for (const shop of row.inventory.businesses ?? []) {
          shop.staff = shop.staff.filter(worker => worker.sidekickId !== id);
        }
        expanded.delete(id);
      });
    };
  }
}
