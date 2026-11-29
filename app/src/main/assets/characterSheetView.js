import { showBusinesses } from './businessManager.js';
import { spellDescription } from './spellPreview.js';
import { rechargeCombatResources, showCombatResources } from './combatResources.js';
import { showSidekicks } from './sidekicks.js';
import { xpTrack } from './dndXp.js';
import { addInventoryItem, inventoryDestinations, showInventory } from './inventoryStorage.js';
import { abilities, advanceCharacter, hitDice, levelChoices, proficiencyBonus, resolveClasses } from './sheetProgression.js';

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
    spells: inventory.spells ?? [],
    journal: record.journal ?? []
  };
}

export function openCharacterSheet(dialog, read, update, rules) {
  let section = 'Overview';
  const inventoryState = { expanded: new Set(), query: '', undo: null };
  const expandedSidekicks = new Set();
  const businessState = { shop: null, stock: null };
  const sections = ['Overview', 'Combat', 'Sidekicks', 'Inventory', 'Spellbook', 'Business', 'Journal'];
  dialog.innerHTML = `
    <header><button type="button" id="sheet-close" aria-label="Close character sheet">←</button>
      <div><h2 id="sheet-title"></h2><p class="muted sheet-subtitle"></p></div></header>
    <nav aria-label="Sheet sections"></nav>
    <div class="sheet-body" tabindex="0"></div>
    <p class="sheet-status" role="status"></p>`;
  const title = dialog.querySelector('h2');
  const subtitle = dialog.querySelector('.sheet-subtitle');
  const nav = dialog.querySelector('nav');
  const body = dialog.querySelector('.sheet-body');
  const status = dialog.querySelector('[role=status]');
  title.textContent = read().character.name;

  function change(mutator, resetScroll = false) {
    try {
      update(mutator);
      status.textContent = '';
      title.textContent = read().character.name;
      render(resetScroll);
      return true;
    } catch (error) {
      status.textContent = error.message || 'Could not save the change.';
      return false;
    }
  }

  async function openCatalog(kind, destination = '') {
    const isItem = kind === 'item';
    const destinations = isItem ? inventoryDestinations(read().inventory) : [];
    const destinationField = () => `<label>Add to<select name="destination">${destinations.map(target =>
      `<option value="${escape(target.id)}"${target.id === destination ? ' selected' : ''}>${escape(target.name)}</option>`).join('')}</select></label>`;
    body.innerHTML = `
      <button type="button" id="sheet-catalog-back">Back to ${section.toLowerCase()}</button>
      <h3>${isItem ? 'Add item' : 'Spell catalog'}</h3>
      ${isItem ? `<details class="inventory-location"><summary>Custom item</summary>
        <form id="catalog-custom"><label>Item name<input name="name" maxlength="100" required></label>
        <label>Quantity<input name="quantity" type="number" min="1" value="1" required inputmode="numeric"></label>
        <label>Weight per item in lb (optional)<input name="weight" type="number" min="0" step="any" inputmode="decimal"></label>
        ${destinationField()}<button>Add custom item</button></form></details>` : ''}
      <form class="sheet-catalog-filters">
        <label>Search ${isItem ? 'items' : 'spells'}<input type="search" name="query" autocomplete="off"></label>
        <label>${isItem ? 'Category' : 'Spell level'}<select name="filter"><option value="">All</option></select></label>
        ${isItem ? `<div class="inventory-catalog-target">
          <label>Quantity<input type="number" name="quantity" min="1" value="1" required inputmode="numeric"></label>
          ${destinationField()}</div>` : ''}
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
    const form = body.querySelector('.sheet-catalog-filters');
    const custom = body.querySelector('#catalog-custom');
    function saveItem(item, target) {
      update(row => addInventoryItem(row.inventory, item, target));
      inventoryState.expanded.add(target);
      const contents = read().inventory;
      const bag = (contents.items ?? []).find(entry => entry.bagId === target);
      if (bag?.locationId) inventoryState.expanded.add(bag.locationId);
      status.textContent = `Added ${item.name}.`;
    }
    if (custom) custom.onsubmit = event => {
      event.preventDefault();
      const fields = new FormData(custom);
      const name = fields.get('name').trim();
      const weight = fields.get('weight');
      try {
        if (!name) throw Error('Enter an item name.');
        saveItem({ name, quantity: Number(fields.get('quantity')),
          ...(weight === '' ? {} : { weight: Number(weight) }) }, fields.get('destination'));
        custom.elements.name.value = '';
      } catch (error) {
        status.textContent = error.message || 'Could not save the item.';
      }
    };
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
            if (isItem) {
              saveItem({ ...entry, quantity: Number(quantity.value) }, form.elements.destination.value);
            } else {
              update(row => { (row.inventory.spells ??= []).push({ ...entry }); });
              markAdded();
              status.textContent = `Added ${entry.name}.`;
            }
          } catch (error) {
            status.textContent = error.message || 'Could not save the change.';
          }
        };
        if (isItem) {
          article.append(title, info, add);
        } else {
          article.classList.add('spell-catalog-entry');
          const preview = document.createElement('details');
          const summary = document.createElement('summary');
          summary.append(title, info);
          const description = document.createElement('div');
          description.innerHTML = spellDescription(entry);
          preview.append(summary, description, add);
          article.append(preview);
        }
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

  const roll = sides => 1 + Math.floor(Math.random() * sides);
  const options = values => values.map(value => `<option value="${escape(value)}">${escape(value)}</option>`).join('');
  const emptyOption = '<option value="">Choose…</option>';

  function bindAdvancement(classes) {
    const form = body.querySelector('#sheet-advance');
    if (!form) return;
    const classField = form.elements.classIndex;
    const choicesRoot = form.querySelector('#advance-choices');
    function showChoices(subclassName = '') {
      const choice = levelChoices(classes[Number(classField.value)], subclassName);
      choicesRoot.innerHTML = `
        ${choice.subclasses.length ? `<label>Subclass<select name="subclass" required>${emptyOption}
          ${options(choice.subclasses.map(subclass => subclass.name))}</select></label>` : ''}
        ${choice.features.length ? `<ul>${choice.features.map(feature => `<li>${escape(feature.name)}</li>`).join('')}</ul>` : ''}
        ${choice.choices.map((feature, index) => `<label>${escape(feature.label)}<select name="feature-${index}" required>
          ${emptyOption}${options(feature.options.map(option => option.name))}</select></label>`).join('')}
        ${choice.improvement ? `<p>Choose an ability score improvement or a feat you qualify for.</p>
          <label>Feat (optional)<select name="feat"><option value="">Ability score improvement</option>
          ${options(rules.feats.filter(feat => feat.category === 'General' ||
            (feat.category === 'Epic Boon' && Number(read().character.level) >= 18)).map(feat => feat.name))}</select></label>
          <label>First ability<select name="first">${emptyOption}${options(abilities)}</select></label>
          <label>Second ability (optional)<select name="second"><option value="">Give first ability +2</option>${options(abilities)}</select></label>` : ''}`;
      if (form.elements.subclass) {
        form.elements.subclass.value = subclassName;
        form.elements.subclass.onchange = event => showChoices(event.target.value);
      }
    }
    classField.onchange = () => showChoices();
    showChoices();
    submit('#sheet-advance', data => change(row => advanceCharacter(row, rules, Number(data.get('classIndex')), {
      subclass: data.get('subclass'), feat: data.get('feat'), first: data.get('first'), second: data.get('second'),
      features: [...data.entries()].filter(([name]) => name.startsWith('feature-')).map(([, value]) => value)
    }, sheetData(row).hp)));
  }

  function render(resetScroll = false) {
    const record = read();
    const { profile, hp, slots, spells, journal } = sheetData(record);
    subtitle.textContent = [profile.race, profile.class, profile.level && `Level ${profile.level}`].filter(Boolean).join(' · ');
    const classes = resolveClasses(record.character, rules);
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
        <div class="sheet-hero" aria-hidden="true"></div>
        <p class="muted sheet-background">${escape(profile.background ?? '')}</p>
        <h3>Ability scores</h3>
        <div class="sheet-stats">${abilities.map(ability => {
          const score = Number(profile.stats?.[ability]);
          return Number.isFinite(score) ? `<button type="button" data-roll="${ability}"
            data-modifier="${modifier(score)}" aria-label="Roll ${ability}">${ability}
            <strong>${score}</strong><small>${signed(modifier(score))}</small></button>`
            : `<div>${ability}<strong>—</strong></div>`;
        }).join('')}</div>
        <p>Speed ${escape(profile.speed || '—')}${profile.speed ? ' ft' : ''} · Proficiency ${signed(proficiency)}</p>
        <details class="sheet-edit"><summary>Edit character</summary>
          <form id="sheet-edit"><label>Name<input name="name" maxlength="120" required value="${escape(record.character.name)}"></label>
          <label>Background<input name="background" maxlength="100" value="${escape(profile.background)}"></label>
          <label>Speed (ft)<input name="speed" type="number" min="0" value="${escape(profile.speed)}"></label>
          <label>Armor class (optional)<input name="ac" type="number" min="0" max="99" value="${escape(profile.ac)}"></label>
          <label>Maximum HP<input name="hpMax" type="number" min="1" value="${hp.max || ''}"></label>
          <div class="sheet-stats">${abilities.map(ability => `<label>${ability}<input name="${ability}" type="number" min="1" max="30" value="${escape(profile.stats?.[ability])}"></label>`).join('')}</div>
          <button>Save changes</button></form>
        </details>
        <h3>Proficiencies</h3>
        <p>Skills: ${(profile.skillProficiencies ?? []).map(escape).join(', ') || '—'}</p>
        <p>Saves: ${(profile.saveProficiencies ?? []).map(escape).join(', ') || '—'}</p>
        ${profile.highlights?.length ? `<h3>Features</h3><ul>${profile.highlights.map(text => `<li>${escape(text)}</li>`).join('')}</ul>` : ''}
        <h3>Experience</h3>
        <form id="sheet-xp"><label>Total XP<input name="xp" type="number" inputmode="numeric" min="0" required value="${xp.total}"></label>
          <button>Save XP</button></form>
        <p class="muted">${xp.next === null ? 'Maximum level' : xp.ready ? 'Ready to level up' : `${xp.needed} XP to level ${xp.level + 1}`}</p>
        ${xp.level < 20 && classes.length ? `<details><summary>Level up to ${xp.level + 1}</summary>
          <form id="sheet-advance"><label>Class<select name="classIndex">${classes.map(({entry}, index) =>
            `<option value="${index}">${escape(entry.name)} → ${Number(entry.level) + 1}</option>`).join('')}</select></label>
          <div id="advance-choices"></div><button>Apply level-up</button></form></details>` : ''}`;
      body.querySelectorAll('[data-roll]').forEach(button => {
        button.onclick = () => {
          const roll = 1 + Math.floor(Math.random() * 20);
          const bonus = Number(button.dataset.modifier);
          status.textContent = `${button.dataset.roll}: ${roll + bonus} (d20: ${roll}, modifier: ${signed(bonus)})`;
        };
      });
      submit('#sheet-xp', data => change(row => { row.character.xp = integer(data.get('xp')); }));
      submit('#sheet-edit', data => change(row => {
        const name = data.get('name').trim();
        if (!name) throw Error('Enter a character name.');
        row.character.name = name;
        const values = { background: data.get('background').trim(), speed: data.get('speed'), ac: data.get('ac'),
          stats: { ...profile.stats } };
        for (const ability of abilities) {
          const value = data.get(ability);
          if (value !== '') values.stats[ability] = Number(value);
          else delete values.stats[ability];
        }
        Object.assign(row.character, values);
        if (row.character.sheet) Object.assign(row.character.sheet, values);
        if (data.get('hpMax') !== '') {
          const max = Number(data.get('hpMax'));
          row.inventory.hp = { ...hp, max, current: Math.min(max, hp.current) };
          row.inventory.hpMax = max;
        }
      }));
      bindAdvancement(classes);
    } else if (section === 'Combat') {
      const dice = hitDice(record, rules);
      const bonus = proficiencyBonus(record.character.level);
      const initiative = modifier(Number(profile.stats?.DEX) || 10);
      const casters = classes.filter(({classData}) => classData.spellAbility);
      const attacks = record.inventory.attacks ?? [];
      body.innerHTML = `
        <div class="sheet-stats">
          <div>Armor class<strong>${escape(profile.ac || (profile.stats?.DEX != null ? 10 + initiative : '—'))}</strong><small>${profile.ac ? 'Set on sheet' : 'Unarmored baseline'}</small></div>
          <button type="button" id="sheet-initiative">Initiative<strong>${signed(initiative)}</strong></button>
          <div>Proficiency<strong>${signed(bonus)}</strong></div>
        </div>
        ${casters.map(({classData}) => {
          const ability = classData.spellAbility.toUpperCase();
          const attack = bonus + modifier(Number(profile.stats?.[ability]) || 10);
          return `<p>${escape(classData.name)} · Spell attack ${signed(attack)} · Save DC ${8 + attack}</p>`;
        }).join('')}
        <section id="combat-resources"></section>
        <h3>Weapon attacks</h3>
        ${attacks.map((attack, index) => `<article><strong>${escape(attack.name)}</strong>
          <button type="button" data-attack="${index}">Roll attack</button>
          <button type="button" data-remove-attack="${index}">Remove</button></article>`).join('')}
        <details><summary>Set up a weapon attack</summary><form id="sheet-attack">
          <label>Attack name<input name="name" required maxlength="80"></label>
          <label>Ability<select name="ability">${options(abilities)}</select></label>
          <label>Damage dice<input name="damage" required pattern="[1-9][0-9]?d(4|6|8|10|12|20)" placeholder="1d8"></label>
          <label><input name="proficient" type="checkbox" checked> Add proficiency to attack</label>
          <button>Add attack</button></form></details>

        <h3>Hit points</h3><p><strong>${hp.current} / ${hp.max}</strong> HP · ${hp.temp} temporary</p>
        <progress aria-label="Hit points" value="${hp.current}" max="${hp.max || 1}"></progress>
        <form id="sheet-hp"><label>Amount<input name="amount" type="number" inputmode="numeric" min="0" value="1" required></label>
          <div class="sheet-actions"><button name="action" value="damage">Damage</button>
          <button name="action" value="heal">Heal</button><button name="action" value="temp">Set temp HP</button></div></form>
        <h3>Rest</h3>
        <form id="sheet-short-rest">
          ${dice.map(({sides, max, used}) => `<label>d${sides} Hit Dice to spend (${max - used} available)
            <input name="d${sides}" type="number" min="0" max="${max - used}" value="0"></label>`).join('')}
          <button>Short rest</button>
        </form>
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
      showCombatResources(body.querySelector('#combat-resources'), record.inventory.combatResources ?? [],
        change, text => { status.textContent = text; }, roll);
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
      body.querySelector('#sheet-initiative').onclick = () => {
        const die = roll(20);
        status.textContent = `Initiative ${die + initiative} (d20: ${die}, modifier: ${signed(initiative)})`;
      };
      submit('#sheet-attack', data => change(row => {
        const name = data.get('name').trim();
        if (!name) throw Error('Enter an attack name.');
        (row.inventory.attacks ??= []).push({
          name, ability: data.get('ability'), damage: data.get('damage'), proficient: data.has('proficient')
        });
      }));
      body.querySelectorAll('[data-attack]').forEach(button => {
        button.onclick = () => {
          const attack = attacks[Number(button.dataset.attack)];
          const damage = /^(\d{1,2})d(4|6|8|10|12|20)$/.exec(attack.damage);
          if (!damage) return;
          const mod = modifier(Number(profile.stats?.[attack.ability]) || 10);
          const die = roll(20);
          const damageRoll = Array.from({ length: Number(damage[1]) * (die === 20 ? 2 : 1) },
            () => roll(Number(damage[2]))).reduce((total, value) => total + value, 0);
          const outcome = die === 20 ? 'Natural 20' : die === 1 ? 'Natural 1' : `d20: ${die}`;
          status.textContent = `${attack.name}: ${die + mod + (attack.proficient ? bonus : 0)} to hit (${outcome}) · ${Math.max(0, damageRoll + mod)} damage`;
        };
      });
      body.querySelectorAll('[data-remove-attack]').forEach(button => {
        button.onclick = () => change(row => row.inventory.attacks.splice(Number(button.dataset.removeAttack), 1));
      });
      submit('#sheet-short-rest', data => {
        let healed = 0;
        let complete = false;
        change(row => {
          const health = sheetData(row).hp;
          const constitution = modifier(Number(profile.stats?.CON) || 10);
          for (const { sides, max, used } of hitDice(row, rules)) {
            const spent = Math.min(max - used, integer(data.get(`d${sides}`)));
            if (spent) {
              (row.inventory.hitDiceUsed ??= {})[sides] = used + spent;
              for (let i = 0; i < spent; i++) healed += Math.max(0, roll(sides) + constitution);
            }
          }
          healed = Math.min(health.max - health.current, healed);
          row.inventory.hp = { ...health, current: health.current + healed };
          for (const slot of row.inventory.spellSlots ?? []) if (slot.regainOnShortRest) slot.used = 0;
          rechargeCombatResources(row.inventory, 'short');
          complete = true;
        });
        if (complete) status.textContent = `Short rest complete. Recovered ${healed} HP.`;
      });
      body.querySelector('#sheet-rest').onclick = () => change(row => {
        const health = sheetData(row).hp;
        row.inventory.hp = { ...health, current: health.max, temp: 0 };
        for (const slot of row.inventory.spellSlots ?? []) slot.used = 0;
        row.inventory.hitDiceUsed = {};
        rechargeCombatResources(row.inventory, 'long');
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
    } else if (section === 'Sidekicks') {
      showSidekicks(body, record.inventory.sidekicks ?? [], change, expandedSidekicks, record.inventory.businesses ?? []);
    } else if (section === 'Business') {
      showBusinesses(body, record.inventory, change, businessState);
    } else if (section === 'Inventory') {
      showInventory(body, record, change, destination => openCatalog('item', destination), inventoryState);
    } else if (section === 'Spellbook') {
      body.innerHTML = `<h3>Known spells</h3><button type="button" id="sheet-browse">Browse spells</button>${spells.map(spell => `<details>
        <summary>${escape(spell.name)} · ${Number(spell.level) === 0 ? 'Cantrip' : `Level ${escape(spell.level)}`}</summary>
        ${spellDescription(spell)}</details>`).join('') || '<p>No spells known yet.</p>'}`;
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
