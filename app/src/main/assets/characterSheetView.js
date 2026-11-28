import { xpTrack } from './dndXp.js';

const abilities = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'];
const signed = value => value >= 0 ? '+' + value : String(value);
const modifier = score => Math.floor((score - 10) / 2);
const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[ch]);
const integer = (value, fallback = 0) => {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : fallback;
};

const catalogCache = new Map();
const nameKey = name => String(name ?? '').trim().toLowerCase();
const spellLevel = level => Number(level) === 0 ? 'Cantrip' : `Level ${level}`;

async function loadCatalog(kind) {
  if (!catalogCache.has(kind)) {
    const filename = kind === 'item' ? 'itemLibrary.json' : 'spellLibrary.json';
    const response = await fetch('/' + filename);
    if (!response.ok) throw Error('Could not load the catalog.');
    catalogCache.set(kind, await response.json());
  }
  return catalogCache.get(kind);
}

function sheetData(record) {
  const { character, inventory } = record;
  const profile = { ...character, ...character.sheet };
  const [startingHp, maximumHp] = String(profile.hp ?? '').split('/').map(value => integer(value.trim()));
  const max = integer(inventory.hp?.max, integer(inventory.hpMax, maximumHp || startingHp));
  return {
    profile,
    hp: {
      current: Math.min(max, integer(inventory.hp?.current, maximumHp ? startingHp : max)),
      max,
      temp: integer(inventory.hp?.temp)
    },
    slots: inventory.spellSlots ?? [],
    items: inventory.items ?? [],
    spells: inventory.spells ?? [],
    journal: record.journal ?? []
  };
}

export function openCharacterSheet(dialog, read, update) {
  let section = 'Overview';
  const sections = ['Overview', 'Combat', 'Inventory', 'Spellbook', 'Journal'];
  dialog.innerHTML = `
    <header><div><p class="muted">Character sheet</p><h2 id="sheet-title"></h2></div>
      <button type="button" id="sheet-close" aria-label="Close character sheet">×</button></header>
    <nav aria-label="Sheet sections"></nav>
    <div class="sheet-body" tabindex="0"></div>
    <p class="sheet-status" role="status"></p>`;
  const title = dialog.querySelector('h2');
  const nav = dialog.querySelector('nav');
  const body = dialog.querySelector('.sheet-body');
  const status = dialog.querySelector('[role=status]');
  title.textContent = read().character.name;

  function change(mutator) {
    try {
      update(mutator);
      status.textContent = '';
      render();
    } catch (error) {
      status.textContent = error.message || 'Could not save the change.';
    }
  }

  async function openCatalog(kind) {
    const isItem = kind === 'item';
    body.innerHTML = `
      <button type="button" id="sheet-catalog-back">Back to ${section.toLowerCase()}</button>
      <h3>${isItem ? 'Item catalog' : 'Spell catalog'}</h3>
      <form class="sheet-catalog-filters">
        <label>Search ${isItem ? 'items' : 'spells'}<input type="search" name="query" autocomplete="off"></label>
        <label>${isItem ? 'Category' : 'Spell level'}<select name="filter"><option value="">All</option></select></label>
        ${isItem ? '<label>Quantity<input type="number" name="quantity" min="1" value="1" required inputmode="numeric"></label>' : ''}
      </form>
      <p class="muted" id="catalog-count" role="status">Loading catalog…</p>
      <div id="catalog-results"></div>
      <button type="button" id="catalog-more" hidden>Show more</button>`;
    body.scrollTop = 0;
    status.textContent = '';
    const back = body.querySelector('#sheet-catalog-back');
    back.onclick = () => {
      status.textContent = '';
      render(true);
      body.querySelector('#sheet-browse')?.focus({ preventScroll: true });
    };
    const form = body.querySelector('form');
    form.onsubmit = event => event.preventDefault();
    const filter = form.elements.filter;
    const query = form.elements.query;
    const quantity = form.elements.quantity;
    const results = body.querySelector('#catalog-results');
    const count = body.querySelector('#catalog-count');
    const more = body.querySelector('#catalog-more');
    const pageSize = 30;
    let matches = [];

    const filterValue = entry => isItem ? entry.category : String(entry.level);

    function appendPage() {
      const offset = results.childElementCount;
      for (const entry of matches.slice(offset, offset + pageSize)) {
        const article = document.createElement('article');
        article.className = 'sheet-catalog-entry';
        const title = document.createElement('strong');
        title.textContent = entry.name;
        const info = document.createElement('p');
        info.className = 'muted';
        info.textContent = isItem
          ? [entry.category, entry.rarity, entry.weight > 0 ? `${entry.weight} lb` : '', entry.value > 0 ? `${entry.value} gp` : ''].filter(Boolean).join(' · ')
          : [spellLevel(entry.level), entry.school, entry.castingTime].filter(Boolean).join(' · ');
        const add = document.createElement('button');
        add.type = 'button';
        const alreadyKnown = () => (read().inventory.spells ?? []).some(spell => nameKey(spell.name) === nameKey(entry.name));
        const markAdded = () => {
          add.disabled = true;
          add.textContent = 'In spellbook';
        };
        add.textContent = 'Add';
        add.setAttribute('aria-label', `Add ${entry.name}`);
        if (!isItem && alreadyKnown()) markAdded();
        add.onclick = () => {
          if (quantity && !quantity.reportValidity()) return;
          try {
            if (!isItem && alreadyKnown()) {
              markAdded();
              return;
            }
            update(row => {
              if (isItem) {
                const amount = integer(quantity.value, 1);
                (row.inventory.items ??= []).push({ ...entry, quantity: amount });
              } else {
                (row.inventory.spells ??= []).push({ ...entry });
              }
            });
            if (!isItem) markAdded();
            status.textContent = `Added ${entry.name}.`;
          } catch (error) {
            status.textContent = error.message || 'Could not save the change.';
          }
        };
        article.append(title, info, add);
        results.append(article);
      }
      more.hidden = results.childElementCount >= matches.length;
    }

    try {
      const entries = await loadCatalog(kind);
      if (!back.isConnected || !dialog.open) return;
      const filters = [...new Set(entries.map(filterValue).filter(Boolean))].sort((a, b) =>
        isItem ? a.localeCompare(b) : Number(a) - Number(b));
      for (const value of filters) filter.add(new Option(isItem ? value : spellLevel(value), value));
      const refresh = () => {
        const term = nameKey(query.value);
        matches = entries.filter(entry => (!filter.value || filter.value === filterValue(entry))
          && nameKey(entry.name).includes(term));
        results.replaceChildren();
        count.textContent = matches.length ? `${matches.length} results` : 'No matching entries.';
        appendPage();
      };
      query.oninput = refresh;
      filter.onchange = refresh;
      more.onclick = appendPage;
      refresh();
    } catch {
      if (back.isConnected) count.textContent = 'Could not load the catalog. Go back and try again.';
    }
  }

  function render(resetScroll = false) {
    const record = read();
    const { profile, hp, slots, items, spells, journal } = sheetData(record);
    const previousScroll = body.scrollTop;
    const previousNavScroll = nav.scrollLeft;
    nav.innerHTML = sections.map(name => `<button type="button" data-section="${name}"
      aria-pressed="${name === section}">${name}</button>`).join('');
    nav.querySelectorAll('button').forEach(button => {
      button.onclick = () => {
        section = button.dataset.section;
        status.textContent = '';
        render(true);
        const current = nav.querySelector('[aria-pressed=true]');
        current.focus({ preventScroll: true });
        current.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      };
    });

    nav.scrollLeft = previousNavScroll;

    if (section === 'Overview') {
      const xp = xpTrack(record.character.level, record.character.xp);
      const proficiency = 2 + Math.floor((xp.level - 1) / 4);
      body.innerHTML = `
        <p class="muted">${[profile.race, profile.class, `Level ${xp.level}`, profile.background].filter(Boolean).map(escape).join(' · ')}</p>
        <h3>Ability scores</h3>
        <div class="sheet-stats">${abilities.map(ability => {
          const score = Number(profile.stats?.[ability]);
          return Number.isFinite(score) ? `<button type="button" data-roll="${ability}"
            data-modifier="${modifier(score)}" aria-label="Roll ${ability}">${ability}
            <strong>${score}</strong><small>${signed(modifier(score))}</small></button>`
            : `<div>${ability}<strong>—</strong></div>`;
        }).join('')}</div>
        <p>Speed ${escape(profile.speed || '—')}${profile.speed ? ' ft' : ''} · Proficiency ${signed(proficiency)}</p>
        <h3>Proficiencies</h3>
        <p>Skills: ${(profile.skillProficiencies ?? []).map(escape).join(', ') || '—'}</p>
        <p>Saves: ${(profile.saveProficiencies ?? []).map(escape).join(', ') || '—'}</p>
        ${profile.highlights?.length ? `<h3>Features</h3><ul>${profile.highlights.map(text => `<li>${escape(text)}</li>`).join('')}</ul>` : ''}
        <h3>Experience</h3>
        <form id="sheet-xp"><label>Total XP<input name="xp" type="number" inputmode="numeric" min="0" required value="${xp.total}"></label>
          <button>Save XP</button></form>
        <p class="muted">${xp.next === null ? 'Maximum level' : xp.ready ? 'Ready to level up' : `${xp.needed} XP to level ${xp.level + 1}`}</p>`;
      body.querySelectorAll('[data-roll]').forEach(button => {
        button.onclick = () => {
          const roll = 1 + Math.floor(Math.random() * 20);
          const bonus = Number(button.dataset.modifier);
          status.textContent = `${button.dataset.roll}: ${roll + bonus} (d20: ${roll}, modifier: ${signed(bonus)})`;
        };
      });
      submit('#sheet-xp', data => change(row => { row.character.xp = integer(data.get('xp')); }));
    } else if (section === 'Combat') {
      body.innerHTML = `
        <h3>Hit points</h3><p><strong>${hp.current} / ${hp.max}</strong> HP · ${hp.temp} temporary</p>
        <progress aria-label="Hit points" value="${hp.current}" max="${hp.max || 1}"></progress>
        <form id="sheet-hp"><label>Amount<input name="amount" type="number" inputmode="numeric" min="0" value="1" required></label>
          <div class="sheet-actions"><button name="action" value="damage">Damage</button>
          <button name="action" value="heal">Heal</button><button name="action" value="temp">Set temp HP</button></div></form>
        <button id="sheet-rest" type="button">Long rest</button>
        <h3>Conditions</h3>
        <ul>${(record.inventory.conditions ?? []).map((value, index) => `<li>${escape(value)}
          <button type="button" data-condition="${index}" aria-label="Remove ${escape(value)}">Remove</button></li>`).join('') || '<li>None</li>'}</ul>
        <form id="sheet-condition"><label>New condition<input name="condition" maxlength="40" required></label><button>Add condition</button></form>
        ${slots.length ? `<h3>Spell slots</h3>${slots.map((slot, index) => `<div class="sheet-slot">
          <span>Level ${escape(slot.level)} · ${slot.max - integer(slot.used)}/${slot.max}</span>
          <button type="button" data-slot="${index}" data-delta="1" ${integer(slot.used) >= slot.max ? 'disabled' : ''}>Use</button>
          <button type="button" data-slot="${index}" data-delta="-1" ${!integer(slot.used) ? 'disabled' : ''}>Restore</button>
        </div>`).join('')}` : ''}`;
      submit('#sheet-hp', (data, button) => change(row => {
        const health = sheetData(row).hp;
        const amount = integer(data.get('amount'));
        if (button?.value === 'damage') {
          health.current = Math.max(0, health.current - Math.max(0, amount - health.temp));
          health.temp = Math.max(0, health.temp - amount);
        } else if (button?.value === 'temp') {
          health.temp = amount;
        } else if (button?.value === 'heal') {
          health.current = Math.min(health.max, health.current + amount);
        }
        row.inventory.hp = health;
      }));
      body.querySelector('#sheet-rest').onclick = () => change(row => {
        const health = sheetData(row).hp;
        row.inventory.hp = { ...health, current: health.max, temp: 0 };
        for (const slot of row.inventory.spellSlots ?? []) slot.used = 0;
      });
      submit('#sheet-condition', data => change(row => {
        const condition = data.get('condition').trim();
        if (!condition) return;
        const conditions = row.inventory.conditions ??= [];
        if (!conditions.some(value => value.toLowerCase() === condition.toLowerCase())) conditions.push(condition);
      }));
      body.querySelectorAll('[data-condition]').forEach(button => {
        button.onclick = () => change(row => row.inventory.conditions.splice(Number(button.dataset.condition), 1));
      });
      body.querySelectorAll('[data-slot]').forEach(button => {
        button.onclick = () => change(row => {
          const slot = row.inventory.spellSlots[Number(button.dataset.slot)];
          slot.used = Math.max(0, Math.min(slot.max, integer(slot.used) + Number(button.dataset.delta)));
        });
      });
    } else if (section === 'Inventory') {
      body.innerHTML = `<h3>Equipment</h3><button type="button" id="sheet-browse">Browse items</button>
        <p class="muted">${Object.entries(record.inventory.currency ?? {}).map(([coin, amount]) => `${escape(amount)} ${escape(coin)}`).join(' · ')}</p>
        ${items.map((item, index) => `<article><strong>${escape(item.name)} × ${escape(item.quantity ?? 1)}</strong>
          ${item.description ? `<p class="muted">${escape(item.description)}</p>` : ''}
          <button type="button" data-item="${index}">${item.equipped ? 'Unequip' : 'Equip'}</button>
          <button type="button" data-remove-item="${index}">Remove</button></article>`).join('') || '<p>No items yet.</p>'}
        <form id="sheet-item"><h3>Add a custom item</h3><label>Item name<input name="name" maxlength="100" required></label>
          <label>Quantity<input type="number" name="quantity" min="1" value="1" inputmode="numeric" required></label>
          <button>Add item</button></form>`;
      body.querySelector('#sheet-browse').onclick = () => openCatalog('item');
      submit('#sheet-item', data => change(row => {
        const name = data.get('name').trim();
        if (name) (row.inventory.items ??= []).push({ name, quantity: integer(data.get('quantity'), 1) });
      }));
      body.querySelectorAll('[data-item]').forEach(button => {
        button.onclick = () => change(row => {
          const item = row.inventory.items[Number(button.dataset.item)];
          item.equipped = !item.equipped;
        });
      });
      body.querySelectorAll('[data-remove-item]').forEach(button => {
        button.onclick = () => {
          const index = Number(button.dataset.removeItem);
          if (confirm(`Remove ${items[index].name}?`)) change(row => row.inventory.items.splice(index, 1));
        };
      });
    } else if (section === 'Spellbook') {
      body.innerHTML = `<h3>Known spells</h3><button type="button" id="sheet-browse">Browse spells</button>${spells.map(spell => `<details>
        <summary>${escape(spell.name)} · ${Number(spell.level) === 0 ? 'Cantrip' : `Level ${escape(spell.level)}`}</summary>
        <p class="muted">${[spell.school, spell.castingTime, spell.range, spell.duration, Array.isArray(spell.components) ? spell.components.join(', ') : spell.components, spell.concentration ? 'Concentration' : '', spell.ritual ? 'Ritual' : ''].filter(Boolean).map(escape).join(' · ')}</p>
        ${spell.material ? `<p>Materials: ${escape(spell.material)}</p>` : ''}
        <p class="sheet-note">${escape(spell.description)}</p></details>`).join('') || '<p>No spells known yet.</p>'}`;
      body.querySelector('#sheet-browse').onclick = () => openCatalog('spell');
    } else {
      body.innerHTML = `<h3>Journal</h3><form id="sheet-journal">
        <label>New entry<textarea name="text" maxlength="4000" rows="4" required></textarea></label><button>Add entry</button>
        </form>${journal.map((entry, index) => `<article><time class="muted">${escape(new Date(entry.createdAt).toLocaleString())}</time>
          <p class="sheet-note">${escape(entry.text)}</p><button type="button" data-entry="${index}">Delete entry</button></article>`).join('')}`;
      submit('#sheet-journal', data => change(row => {
        const text = data.get('text').trim();
        if (text) (row.journal ??= []).unshift({ text, createdAt: Date.now() });
      }));
      body.querySelectorAll('[data-entry]').forEach(button => {
        button.onclick = () => {
          if (confirm('Delete this journal entry?')) change(row => row.journal.splice(Number(button.dataset.entry), 1));
        };
      });
    }
    body.scrollTop = resetScroll ? 0 : previousScroll;
  }

  function submit(selector, handler) {
    body.querySelector(selector).onsubmit = event => {
      event.preventDefault();
      handler(new FormData(event.currentTarget), event.submitter);
    };
  }

  dialog.querySelector('#sheet-close').onclick = () => dialog.close();
  render(true);
  dialog.showModal();
}
