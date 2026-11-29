import { addInventoryItem } from './inventoryStorage.js';

const activities = {
  mundane: 'Craft a nonmagical item',
  healing: 'Brew a Potion of Healing',
  scroll: 'Scribe a Spell Scroll',
  magic: 'Craft a magic item',
  lifestyle: 'Pay lifestyle expenses',
  custom: 'Log a DM-set activity'
};
const requirements = {
  mundane: 'Use the appropriate tool with proficiency. Confirm the tool and material availability with your DM.',
  healing: 'Requires a Herbalism Kit and proficiency with it.',
  scroll: 'Requires Arcana or Calligrapher’s Supplies proficiency, the spell prepared each workday, and its material components. Consumed components are used when the scroll is finished.',
  magic: 'Requires Arcana and the appropriate tool proficiency. Prepare any spells the item casts each workday. Confirm materials and any base item with your DM.',
  lifestyle: 'Use the number of days in the week or month your DM uses for payment.',
  custom: 'Use the time and cost your DM sets for research, training, Bastion orders, or other activities.'
};
const scrolls = [[1, 15], [1, 25], [3, 100], [5, 150], [10, 1000], [25, 1500],
  [40, 10000], [50, 12500], [60, 15000], [120, 50000]];
const magic = {
  Common: [5, 50], Uncommon: [10, 200], Rare: [50, 2000],
  'Very Rare': [125, 20000], Legendary: [250, 100000]
};
const rates = { Wretched: 0, Squalid: 10, Poor: 20, Modest: 100, Comfortable: 200, Wealthy: 400, Aristocratic: 1000 };
const craftTypes = ['mundane', 'healing', 'scroll', 'magic'];
const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[ch]);
const gp = cp => `${(cp / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })} gp`;
const days = hours => `${hours / 8} ${hours === 8 ? 'day' : 'days'}`;
const whole = (value, min = 0) => Number.isSafeInteger(value) && value >= min;
const plain = (value, max) => typeof value === 'string' && value.trim() && value.length <= max;

export function validDowntime(projects = []) {
  const ids = new Set();
  return Array.isArray(projects) && projects.every(project => {
    if (!project || !plain(project.id, 80) || ids.has(project.id) || !Object.hasOwn(activities, project.kind) ||
        !plain(project.name, 120) || typeof project.notes !== 'string' || project.notes.length > 1000 ||
        !whole(project.cost) || !whole(project.hours, 1) || !whole(project.progress) || project.hours % 4 || project.progress % 4 ||
        project.progress > project.hours || typeof project.completed !== 'boolean' ||
        (project.completed && project.progress !== project.hours)) return false;
    ids.add(project.id);
    return true;
  });
}

function copper(value) {
  if (!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(value)) throw Error('Enter a GP amount with up to two decimal places.');
  const [gp, cp = ''] = value.split('.');
  const total = Number(gp) * 100 + Number(cp.padEnd(2, '0'));
  if (!whole(total)) throw Error('That cost is too large.');
  return total;
}

function calculate(kind, data) {
  if (kind === 'mundane') {
    const price = copper(data.get('price'));
    return [Math.max(1, Math.ceil(price / 1000)) * 8, Math.floor(price / 2)];
  }
  if (kind === 'healing') return [8, 2500];
  if (kind === 'scroll') {
    const [days, gp] = scrolls[Number(data.get('level'))];
    return [days * 8, gp * 100 + copper(data.get('components'))];
  }
  if (kind === 'magic') {
    const [days, gp] = magic[data.get('rarity')];
    const divisor = data.has('consumable') ? 2 : 1;
    return [days * 8 / divisor, gp * 100 / divisor + copper(data.get('base'))];
  }
  const count = Number(data.get('days'));
  if (!whole(count, 1) || count > 9999) throw Error('Enter between 1 and 9,999 days.');
  return [count * 8, kind === 'lifestyle' ? count * rates[data.get('lifestyle')] : copper(data.get('cost'))];
}

const cashField = (name, label) => `<label>${label}<input name="${name}" type="number" min="0"
  max="99999999" step="0.01" value="0" required inputmode="decimal"></label>`;
const dayField = '<label>Days<input name="days" type="number" min="1" max="9999" value="1" required inputmode="numeric"></label>';
const nameField = label => `<label>${label}<input name="name" maxlength="100" required></label>`;
const options = values => values.map(value => `<option>${escape(value)}</option>`).join('');

function fields(kind) {
  switch (kind) {
    case 'mundane': return nameField('Item name') + cashField('price', 'Normal purchase price (gp)');
    case 'healing': return '';
    case 'scroll': return nameField('Spell name') + `<label>Spell level<select name="level">${scrolls.map((_, index) =>
      `<option value="${index}">${index || 'Cantrip'}</option>`).join('')}</select></label>` +
      cashField('components', 'Additional component cost (gp)');
    case 'magic': return nameField('Item name') + `<label>Rarity<select name="rarity">${options(Object.keys(magic))}</select></label>
      <label><input type="checkbox" name="consumable"> Consumable</label>` + cashField('base', 'Purchased base item cost (gp)');
    case 'lifestyle': return `<label>Lifestyle<select name="lifestyle">${options(Object.keys(rates))}</select></label>` + dayField;
    default: return nameField('Activity name') + dayField + cashField('cost', 'Agreed cost (gp)');
  }
}

function projectName(kind, data) {
  if (kind === 'healing') return 'Potion of Healing';
  if (kind === 'lifestyle') return `${data.get('lifestyle')} lifestyle`;
  const name = data.get('name').trim();
  if (!plain(name, 100)) throw Error('Enter a name for this activity.');
  return kind === 'scroll' ? `Spell Scroll: ${name}` : name;
}

export function showDowntime(root, inventory, change, state) {
  const projects = inventory.downtime ?? [];
  root.innerHTML = `<h3>Downtime</h3>
    <p class="muted">2024 D&D rules. Crafting estimates assume one worker. Costs are tracked here for reference.</p>
    <details class="inventory-location"><summary>Add activity</summary>
      <form id="downtime-add">
        <label>Activity<select name="kind">${Object.entries(activities).map(([key, label]) =>
          `<option value="${key}"${state.kind === key ? ' selected' : ''}>${label}</option>`).join('')}</select></label>
        <div id="downtime-fields"></div>
        <label>Notes<textarea name="notes" maxlength="1000" rows="2"></textarea></label>
        <p id="downtime-estimate" aria-live="polite"></p>
        <button>Add activity</button>
      </form>
    </details>
    ${projects.map((project, index) => `<article class="business-card">
      <strong>${escape(project.name)}</strong>
      <p class="muted">${activities[project.kind]} · ${days(project.progress)} / ${days(project.hours)} · ${gp(project.cost)}${project.completed ? ' · Completed' : ''}</p>
      ${project.notes ? `<p class="sheet-note">${escape(project.notes)}</p>` : ''}
      ${project.progress < project.hours ? `<form data-progress="${index}">
        <label>Days to log<input name="days" type="number" min="0.5" step="0.5" max="${(project.hours - project.progress) / 8}"
          value="${Math.min(1, (project.hours - project.progress) / 8)}" required inputmode="decimal"></label><button>Log time</button>
      </form>` : ''}
      ${!project.completed && project.progress === project.hours ? `<form data-complete="${index}">
        ${craftTypes.includes(project.kind) ? '<label><input type="checkbox" name="addItem" checked> Add finished item to inventory</label>' : ''}
        <button>Complete activity</button></form>` : ''}
    </article>`).join('') || '<p class="muted">No downtime activities yet.</p>'}`;

  const form = root.querySelector('#downtime-add');
  const estimate = root.querySelector('#downtime-estimate');
  const inputs = root.querySelector('#downtime-fields');
  function updateEstimate() {
    try {
      const [hours, cost] = calculate(form.elements.kind.value, new FormData(form));
      estimate.textContent = `${days(hours)} · ${gp(cost)}`;
    } catch {
      estimate.textContent = '';
    }
  }
  function updateFields() {
    const kind = form.elements.kind.value;
    state.kind = kind;
    inputs.innerHTML = `${fields(kind)}<p class="muted">${requirements[kind]}</p>`;
    updateEstimate();
  }
  form.elements.kind.onchange = updateFields;
  form.oninput = updateEstimate;
  updateFields();
  form.onsubmit = event => {
    event.preventDefault();
    const data = new FormData(form);
    change(({ inventory }) => {
      const kind = data.get('kind');
      const name = projectName(kind, data);
      const [hours, cost] = calculate(kind, data);
      const project = { id: crypto.randomUUID(), kind, name, hours, cost, notes: data.get('notes').trim(),
        progress: kind === 'lifestyle' ? hours : 0, completed: kind === 'lifestyle' };
      (inventory.downtime ??= []).unshift(project);
    });
  };
  for (const action of root.querySelectorAll('[data-progress], [data-complete]')) {
    const id = projects[Number(action.dataset.progress ?? action.dataset.complete)].id;
    action.onsubmit = event => {
      event.preventDefault();
      const data = new FormData(action);
      change(({ inventory }) => {
        const project = inventory.downtime?.find(project => project.id === id);
        if (!project || project.completed) throw Error('This activity is no longer in progress.');
        if (action.hasAttribute('data-progress')) {
          const hours = Number(data.get('days')) * 8;
          if (!whole(hours, 4) || hours % 4 || hours + project.progress > project.hours) {
            throw Error('Enter time in half-day increments within the days remaining.');
          }
          project.progress += hours;
        } else {
          if (project.progress !== project.hours) throw Error('Log the remaining time first.');
          if (craftTypes.includes(project.kind) && data.has('addItem')) {
            addInventoryItem(inventory, {
              name: project.name, quantity: 1,
              ...(project.kind === 'healing' ? { weight: 0.5, category: 'consumable',
                description: 'Restores 2d4 + 2 Hit Points when drunk.' } : {})
            });
          }
          project.completed = true;
        }
      });
    };
  }
}
