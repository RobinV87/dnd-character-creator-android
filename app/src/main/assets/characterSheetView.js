import { ruleDescription } from './ruleDescription.js';
import { classFeatures, classSaveAdvantage, cohortRules, effectiveSaves, savingThrowOptions } from './classRules.js';
import { bindHearts, heart } from './actionPins.js';
import { showDowntime } from './downtime.js';
import { armorBreakdown, attackBreakdown, openStatBreakdown, spellDcBreakdown, statValue } from './statBreakdowns.js';
import { combatRoll, endConcentration, recordCombat, showActiveEffects, showCombatHistory } from './combatPlay.js';
import { assignEquipmentId, availableAttacks } from './equipmentLoadouts.js';
import { showSpellbook } from './spellCasting.js';
import { showBusinesses } from './businessManager.js';
import { spellDescription } from './spellPreview.js';
import { afterRollResources, rechargeCombatResources, showCombatResources, spendAfterRoll } from './combatResources.js';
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
  const downtimeState = {};
  const businessState = { shop: null, stock: null };
  const spellbookState = { prepared: false, open: null };
  let rollMode = 'normal';
  const sections = ['Overview', 'Combat', 'Sidekicks', 'Inventory', 'Spellbook', 'History', 'Business', 'Downtime', 'Journal'];
  dialog.innerHTML = `
    <header><button type="button" id="sheet-close" aria-label="Close character sheet">←</button>
      <div><h2 id="sheet-title"></h2><p class="muted sheet-subtitle"></p></div></header>
    <nav aria-label="Sheet sections"></nav>
    <div class="sheet-body" tabindex="0"></div>
    <p class="sheet-status" role="status"></p>
    <dialog class="action-dialog" id="stat-breakdown" aria-labelledby="stat-breakdown-title"></dialog>
    <dialog class="action-dialog" id="ability-roll" aria-labelledby="ability-roll-title">
      <h2 id="ability-roll-title"></h2>
      <button type="button" data-ability-check>Ability check</button>
      <button type="button" data-ability-save>Saving throw</button>
      <form method="dialog"><button>Cancel</button></form>
    </dialog>
    <dialog class="action-dialog" id="after-roll" aria-labelledby="after-roll-title"></dialog>`;
  const title = dialog.querySelector('h2');
  const subtitle = dialog.querySelector('.sheet-subtitle');
  const nav = dialog.querySelector('nav');
  const body = dialog.querySelector('.sheet-body');
  const status = dialog.querySelector('[role=status]');
  const inspector = dialog.querySelector('#stat-breakdown');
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

  function showRoll(result, format = outcome => outcome.text) {
    const original = format(result);
    let id;
    if (!change(row => { id = recordCombat(row.inventory, original); })) return;
    status.textContent = original;
    const resources = afterRollResources(read().inventory, result.target);
    if (!resources.length) return;

    const prompt = dialog.querySelector('#after-roll');
    prompt.innerHTML = `<h3 id="after-roll-title">Spend after roll</h3>
      <p>${escape(original)}</p>
      <p class="muted">Choose one resource to spend a use. Rerolls replace the kept d20 and apply advantage or disadvantage again.</p>
      <div class="sheet-actions">${resources.map((resource, index) =>
        `<button type="button" data-spend="${index}">${escape(resource.name)} ·
          ${resource.afterRoll.type === 'bonus' ? escape(resource.dice) : 'Reroll d20'} · ${resource.remaining} left</button>`).join('')}</div>
      <p role="status" data-spend-error></p>
      <form method="dialog"><button autofocus>Keep original roll</button></form>`;
    for (const button of prompt.querySelectorAll('[data-spend]')) {
      button.onclick = () => {
        let revised;
        const resource = resources[Number(button.dataset.spend)];
        if (change(({ inventory }) => { revised = spendAfterRoll(inventory, id, resource.id, result, roll, format); })) {
          status.textContent = revised;
          prompt.close();
        } else {
          prompt.querySelector('[data-spend-error]').textContent = status.textContent;
        }
      };
    }
    prompt.showModal();
  }

  function bindAdvancement(classes) {
    const form = body.querySelector('#sheet-advance');
    if (!form) return;
    const classField = form.elements.classIndex;
    const choicesRoot = form.querySelector('#advance-choices');
    function showChoices(subclassName = '') {
      const choice = levelChoices(classes[Number(classField.value)], subclassName, rules.spells, read().inventory.spells);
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
    const saves = effectiveSaves(profile.saveProficiencies, classes);
    const specialSaves = savingThrowOptions(classes);
    const saveFeatures = () => classes.flatMap(classFeatures).filter(feature =>
      /saving throw/i.test(feature.description ?? '') &&
      /advantage|reroll|no damage|proficiency|instinctive dodge/i.test(feature.description ?? ''));
    function rollSave(ability, advantage = false, reason = '') {
      const trained = saves.some(save => save === ability || save === ({
        STR: 'STRENGTH', DEX: 'DEXTERITY', CON: 'CONSTITUTION',
        INT: 'INTELLIGENCE', WIS: 'WISDOM', CHA: 'CHARISMA'
      })[ability]);
      const base = modifier(Number(profile.stats?.[ability]) || 10) + (trained ? proficiencyBonus(record.character.level) : 0);
      const hasAdvantage = advantage || classSaveAdvantage(classes, ability);
      const mode = hasAdvantage ? (rollMode === 'disadvantage' ? 'normal' : 'advantage') : rollMode;
      const name = `${ability} save${reason ? ' · ' + reason : ''}`;
      showRoll(combatRoll(record.inventory, name, 'save', base, mode, roll));
    }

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
      const pins = record.inventory.pinnedActions ?? [];
      const skillsByAbility = {
        STR: ['Athletics'],
        DEX: ['Acrobatics', 'Sleight of Hand', 'Stealth'],
        INT: ['Arcana', 'History', 'Investigation', 'Nature', 'Religion'],
        WIS: ['Animal Handling', 'Insight', 'Medicine', 'Perception', 'Survival'],
        CHA: ['Deception', 'Intimidation', 'Performance', 'Persuasion']
      };
      const abilityNames = ['Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma'];
      const proficiencies = [
        ...[...new Set([...profile.skillProficiencies ?? [], ...cohortRules(classes[0]?.classData)?.skills ?? []])].map(name => ({
          name, kind: 'check',
          ability: Object.keys(skillsByAbility).find(key => skillsByAbility[key].some(skill =>
            skill.toLowerCase() === String(name).trim().toLowerCase()))
        })),
        ...saves.map(name => ({
          name: name + ' save', kind: 'save',
          ability: abilities.find((key, index) => [key, abilityNames[index].toUpperCase()].includes(String(name).trim().toUpperCase()))
        }))
      ];
      const resolved = pins.map(pin => {
        const entries = pin.type === 'attack' ? record.inventory.attacks : pin.type === 'spell' ? spells : [];
        const index = (entries ?? []).findIndex(entry => entry.pinId === pin.id);
        const entry = index >= 0 ? entries[index] : null;
        const name = pin.type === 'check' && abilities.includes(pin.id) ? pin.id + ' check' : entry?.name;
        return { ...pin, index, name };
      });
      body.innerHTML = `
        <div class="sheet-hero" aria-hidden="true"></div>
        <p class="muted sheet-background">${escape(profile.background ?? '')}</p>
        <h3>Pinned actions</h3>
        ${resolved.map((pin, index) => `<article><div class="sheet-actions">
          <button type="button" data-run-pin="${index}"${pin.name ? '' : ' disabled'}>${escape(pin.name ?? 'Action unavailable')}${pin.type === 'spell' && pin.name ? ' · Open spell' : ''}</button>
          <button type="button" class="pin-heart" data-remove-pin="${index}" aria-label="Unpin ${escape(pin.name ?? 'unavailable action')}">♥</button>
        </div></article>`).join('') || '<p class="muted">Pin a favorite attack, spell, or ability check.</p>'}
        <h3>Pinned notes</h3>
        ${(record.inventory.pinnedNotes ?? []).map((note, index) => `<article><p class="sheet-note">${escape(note)}</p>
          <button type="button" data-unpin-note="${index}">Remove pin</button></article>`).join('')}
        <details><summary>Pin a rule or note</summary><form id="pin-note">
          <label>Rule or note<textarea name="text" maxlength="1000" required></textarea></label><button>Pin note</button>
        </form></details>
        <h3>Ability scores</h3>
        <div class="sheet-stats">${abilities.map(ability => {
          const score = Number(profile.stats?.[ability]);
          return Number.isFinite(score) ? `<div class="ability-action"><button type="button" data-roll="${ability}"
            data-modifier="${modifier(score)}" aria-label="Roll ${ability}" aria-haspopup="dialog">${ability}
            <strong>${score}</strong><small>${signed(modifier(score))}</small></button>${heart(ability + ' check', 'check', ability, ability, pins)}</div>`
            : `<div>${ability}<strong>—</strong></div>`;
        }).join('')}</div>
        <p>Speed ${escape(profile.speed || '—')}${profile.speed ? ' ft' : ''} · Proficiency ${signed(proficiency)}</p>
        <details class="sheet-edit"><summary>Edit character</summary>
          <form id="sheet-edit"><label>Name<input name="name" maxlength="120" required value="${escape(record.character.name)}"></label>
          <label>Background<input name="background" maxlength="100" value="${escape(profile.background)}"></label>
          <label>Speed (ft)<input name="speed" type="number" min="0" value="${escape(profile.speed)}"></label>
          <label>Armor class (optional)<input name="ac" type="number" min="0" max="99" value="${escape(profile.ac)}"></label>
          <p class="muted">Enter base AC before equipment bonuses and active effects.</p>
          <label>Maximum HP<input name="hpMax" type="number" min="1" value="${hp.max || ''}"></label>
          <div class="sheet-stats">${abilities.map(ability => `<label>${ability}<input name="${ability}" type="number" min="1" max="30" value="${escape(profile.stats?.[ability])}"></label>`).join('')}</div>
          <button>Save changes</button></form>
        </details>
        <h3>Proficiencies</h3>
        <div class="sheet-actions">${proficiencies.map(({name, ability}, index) => ability
          ? `<button type="button" data-roll-proficiency="${index}">Roll ${escape(name)}</button>`
          : `<span>${escape(name)}</span>`).join('') || '—'}</div>
        ${profile.highlights?.length ? `<h3>Features</h3><ul>${profile.highlights.map(text => `<li>${escape(text)}</li>`).join('')}</ul>` : ''}
        ${classes.map(cls => {
          const features = classFeatures(cls);
          return features.length ? `<details><summary>${escape(cls.entry.name)} class features</summary>
            ${features.map(feature => `<details><summary>Level ${feature.level} · ${escape(feature.name)}</summary>
              ${ruleDescription(feature.description)}</details>`).join('')}</details>` : '';
        }).join('')}
        <h3>Experience</h3>
        <form id="sheet-xp"><label>Total XP<input name="xp" type="number" inputmode="numeric" min="0" required value="${xp.total}"></label>
          <button>Save XP</button></form>
        <p class="muted">${xp.next === null ? 'Maximum level' : xp.ready ? 'Ready to level up' : `${xp.needed} XP to level ${xp.level + 1}`}</p>
        ${xp.level < 20 && classes.length ? `<details><summary>Level up to ${xp.level + 1}</summary>
          <form id="sheet-advance"><label>Class<select name="classIndex">${classes.map(({entry}, index) =>
            `<option value="${index}">${escape(entry.name)} → ${Number(entry.level) + 1}</option>`).join('')}</select></label>
          <div id="advance-choices"></div><button>Apply level-up</button></form></details>` : ''}`;
      const abilityMenu = dialog.querySelector('#ability-roll');
      for (const button of body.querySelectorAll('[data-roll]')) {
        button.onclick = () => {
          const { roll: ability, modifier: bonus } = button.dataset;
          abilityMenu.querySelector('h2').textContent = ability + ' roll';
          abilityMenu.querySelector('[data-ability-check]').onclick = () => {
            abilityMenu.close();
            showRoll(combatRoll(record.inventory, ability, 'check', Number(bonus), rollMode, roll));
          };
          abilityMenu.querySelector('[data-ability-save]').onclick = () => {
            abilityMenu.close();
            rollSave(ability);
          };
          abilityMenu.showModal();
        };
      }
      bindHearts(body, change);
      for (const button of body.querySelectorAll('[data-roll-proficiency]')) {
        button.onclick = () => {
          const {name, kind, ability} = proficiencies[Number(button.dataset.rollProficiency)];
          if (kind === 'save') rollSave(ability);
          else {
            const bonus = modifier(Number(profile.stats?.[ability]) || 10) + proficiency;
            showRoll(combatRoll(record.inventory, name, kind, bonus, rollMode, roll));
          }
        };
      }
      for (const button of body.querySelectorAll('[data-remove-pin]')) {
        button.onclick = () => change(({ inventory }) => inventory.pinnedActions.splice(Number(button.dataset.removePin), 1));
      }
      for (const button of body.querySelectorAll('[data-run-pin]')) {
        button.onclick = () => {
          const pin = resolved[Number(button.dataset.runPin)];
          if (pin.type === 'check') {
            const score = Number(profile.stats?.[pin.id]);
            if (!Number.isFinite(score)) { status.textContent = 'Set this ability score first.'; return; }
            showRoll(combatRoll(read().inventory, pin.id, 'check', modifier(score), rollMode, roll));
          } else if (pin.type === 'attack') {
            section = 'Combat';
            render(true);
            const attack = body.querySelector(`[data-attack="${pin.index}"]`);
            if (attack?.disabled) status.textContent = 'Equip the linked weapon to use this attack.';
            else attack?.click();
          } else {
            spellbookState.open = pin.index;
            spellbookState.query = '';
            spellbookState.prepared = false;
            spellbookState.ritual = false;
            spellbookState.concentration = false;
            section = 'Spellbook';
            render(true);
            body.querySelector(`[data-spell-card="${pin.index}"]`)?.scrollIntoView({ block: 'start' });
          }
        };
      }
      submit('#pin-note', data => change(({ inventory }) => {
        const text = data.get('text').trim();
        if (text) (inventory.pinnedNotes ??= []).push(text);
      }));
      for (const button of body.querySelectorAll('[data-unpin-note]')) {
        button.onclick = () => change(({ inventory }) => inventory.pinnedNotes.splice(Number(button.dataset.unpinNote), 1));
      }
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
      const saveReferences = saveFeatures();
      const bonus = proficiencyBonus(record.character.level);
      const initiative = modifier(Number(profile.stats?.DEX) || 10);
      const casters = classes.filter(({classData}) => classData.spellAbility);
      const attacks = record.inventory.attacks ?? [];
      const readyAttacks = new Set(availableAttacks(record.inventory));
      const carriedItems = (record.inventory.items ?? []).map((item, index) => ({item, index})).filter(({item}) => !item.locationId);
      const armor = armorBreakdown(profile, record.inventory);
      const spellStats = casters.map(({classData}) => {
        const ability = classData.spellAbility.toUpperCase();
        return {
          attack: attackBreakdown(`${classData.name} spell attack`, profile, record.inventory, ability, bonus),
          dc: spellDcBreakdown(`${classData.name} spell save DC`, profile, ability, bonus)
        };
      });
      const weaponStats = attacks.map(attack => attackBreakdown(
        attack.name, profile, record.inventory, attack.ability, attack.proficient ? bonus : null));
      const breakdowns = new Map([['ac', armor]]);
      spellStats.forEach(({attack, dc}, index) => {
        breakdowns.set(`spell-attack-${index}`, attack);
        breakdowns.set(`spell-dc-${index}`, dc);
      });
      weaponStats.forEach((attack, index) => breakdowns.set(`weapon-${index}`, attack));
      const shown = stat => statValue(stat) + (stat.terms.some(term => term.dice) ? ' + dice' : '');
      body.innerHTML = `
        <div class="sheet-stats">
          <button type="button" class="stat-inspect" data-stat="ac">Armor class<strong>${statValue(armor)}</strong><small>${[armor.base == null ? 'Set base AC in Overview' : `Base ${armor.base}`, armor.gear ? `Gear ${signed(armor.gear)}` : '', armor.effects ? `Effects ${signed(armor.effects)}` : ''].filter(Boolean).join(' · ')}</small></button>
          <button type="button" id="sheet-initiative">Initiative<strong>${signed(initiative)}</strong></button>
          <div>Proficiency<strong>${signed(bonus)}</strong></div>
        </div>
        ${casters.map(({classData}, index) => {
          const { attack, dc } = spellStats[index];
          return `<article class="spell-attack-stats"><strong>${escape(classData.name)}</strong>
            <div class="sheet-actions"><button type="button" class="stat-inspect" data-stat="spell-attack-${index}">Spell attack ${shown(attack)}</button>
            <button type="button" class="stat-inspect" data-stat="spell-dc-${index}">Save DC ${statValue(dc)}</button></div>
            <button type="button" data-spell-attack="${index}">Roll ${escape(classData.name)} spell attack</button></article>`;
        }).join('')}
        <div class="sheet-actions">
          <button type="button" id="combat-cast">Cast a spell</button><button type="button" id="combat-history">Roll &amp; action history</button>
        </div>
        <label>Roll mode<select id="combat-roll-mode">${['normal', 'advantage', 'disadvantage'].map(mode =>
          `<option value="${mode}"${rollMode === mode ? ' selected' : ''}>${mode}</option>`).join('')}</select></label>
        <form id="combat-saving-throw"><label>Saving throw<select name="ability">${options(abilities)}</select></label>
          ${specialSaves.length ? `<label>Class save feature<select name="special"><option value="">None</option>
            ${specialSaves.map((option, index) => `<option value="${index}">${escape(option.label)}</option>`).join('')}</select></label>` : ''}
          <button>Roll save</button></form>
        ${saveReferences.length
          ? `<details><summary>Class features that affect saves</summary>
            ${saveReferences.map(feature => `<details><summary>${escape(feature.name)}</summary>${ruleDescription(feature.description)}</details>`).join('')}
          </details>` : ''}
        <section id="combat-effects"></section>
        <section id="combat-resources"></section>
        <h3>Weapon attacks</h3>
        ${attacks.map((attack, index) => `<article><strong>${escape(attack.name)}</strong>
          <button type="button" class="stat-inspect" data-stat="weapon-${index}" aria-label="${escape(attack.name)} attack bonus">To hit ${shown(weaponStats[index])}</button>
          <button type="button" data-attack="${index}"${readyAttacks.has(attack) ? '' : ' disabled'}>${readyAttacks.has(attack) ? 'Roll attack' : 'Weapon unequipped'}</button>
          ${heart(attack.name, 'attack', index, attack.pinId, record.inventory.pinnedActions)}
          <button type="button" data-remove-attack="${index}">Remove</button></article>`).join('')}
        <details><summary>Set up a weapon attack</summary><form id="sheet-attack">
          <label>Attack name<input name="name" required maxlength="80"></label>
          <label>Ability<select name="ability">${options(abilities)}</select></label>
          <label>Linked equipment (optional)<select name="equipment"><option value="">Always available</option>
            ${carriedItems.map(({item, index}) => `<option value="${index}">${escape(item.name)}</option>`).join('')}</select></label>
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
      for (const button of body.querySelectorAll('[data-stat]')) {
        button.onclick = () => openStatBreakdown(inspector, breakdowns.get(button.dataset.stat));
      }
      showActiveEffects(body.querySelector('#combat-effects'), record.inventory, change);
      body.querySelector('#combat-cast').onclick = () => nav.querySelector('[data-section="Spellbook"]').click();
      body.querySelector('#combat-history').onclick = () => nav.querySelector('[data-section="History"]').click();
      body.querySelector('#combat-roll-mode').onchange = event => { rollMode = event.target.value; };
      for (const button of body.querySelectorAll('[data-spell-attack]')) {
        button.onclick = () => {
          const name = casters[Number(button.dataset.spellAttack)].classData.name;
          showRoll(combatRoll(record.inventory, `${name} spell attack`, 'attack', spellStats[Number(button.dataset.spellAttack)].attack.base, rollMode, roll));
        };
      }
      submit('#combat-saving-throw', data => {
        const special = data.get('special');
        const option = special ? specialSaves[Number(special)] : null;
        rollSave(data.get('ability'), Boolean(option), option?.label);
      });
      showCombatResources(body.querySelector('#combat-resources'), record.inventory.combatResources ?? [],
        change, text => { status.textContent = text; }, roll);
      submit('#sheet-hp', (data, button) => {
        let concentrationDc;
        const saved = change(row => {
          const health = sheetData(row).hp;
          const amount = integer(data.get('amount'));
          if (button?.value === 'damage') {
            health.current = Math.max(0, health.current - Math.max(0, amount - health.temp));
            health.temp = Math.max(0, health.temp - amount);
            if (row.inventory.concentration && amount > 0) {
              if (health.current === 0) endConcentration(row.inventory);
              else concentrationDc = Math.max(10, Math.floor(amount / 2));
            }
          } else if (button?.value === 'temp') {
            health.temp = amount;
          } else if (button?.value === 'heal') {
            health.current = Math.min(health.max, health.current + amount);
          }
          row.inventory.hp = health;
        });
        if (saved && concentrationDc) status.textContent = `Concentration check: DC ${concentrationDc} Constitution save.`;
      });
      body.querySelector('#sheet-initiative').onclick = () =>
        showRoll(combatRoll(record.inventory, 'Initiative', 'initiative', initiative, rollMode, roll));
      submit('#sheet-attack', data => change(row => {
        const name = data.get('name').trim();
        if (!name) throw Error('Enter an attack name.');
        (row.inventory.attacks ??= []).push({
          name, ability: data.get('ability'), damage: data.get('damage'), proficient: data.has('proficient'),
          ...(data.get('equipment') !== '' ? { equipmentId: assignEquipmentId(row.inventory.items[Number(data.get('equipment'))]) } : {})
        });
      }));
      bindHearts(body, change);
      body.querySelectorAll('[data-attack]').forEach(button => {
        button.onclick = () => {
          const attack = attacks[Number(button.dataset.attack)];
          const damage = /^(\d{1,2})d(4|6|8|10|12|20)$/.exec(attack.damage);
          if (!damage) return;
          const mod = modifier(Number(profile.stats?.[attack.ability]) || 10);
          const result = combatRoll(record.inventory, attack.name, 'attack', weaponStats[Number(button.dataset.attack)].base, rollMode, roll);
          const rollDamage = () => Array.from({ length: Number(damage[1]) }, () => roll(Number(damage[2])));
          const baseDice = rollDamage();
          let criticalDice;
          showRoll(result, outcome => {
            const dice = outcome.natural === 20 ? [...baseDice, ...(criticalDice ??= rollDamage())] : baseDice;
            const total = Math.max(0, dice.reduce((sum, value) => sum + value, mod));
            const critical = outcome.natural === 20 ? ' · Natural 20' : outcome.natural === 1 ? ' · Natural 1' : '';
            return `${outcome.text} to hit${critical} · ${total} damage (${dice.join(' + ')}; modifier ${signed(mod)})`;
          });
        };
      });
      body.querySelectorAll('[data-remove-attack]').forEach(button => {
        button.onclick = () => change(row => row.inventory.attacks.splice(Number(button.dataset.removeAttack), 1));
      });
      submit('#sheet-short-rest', data => {
        const spentDice = dice.map(die => `${integer(data.get(`d${die.sides}`))}d${die.sides}`).join(', ');
        const shortResources = (record.inventory.combatResources ?? []).filter(resource =>
          resource.max !== null && resource.recharge === 'short' && resource.remaining < resource.max).map(resource => resource.name);
        const shortSlots = slots.filter(slot => slot.regainOnShortRest && slot.used > 0);
        if (!confirm(`Short rest: spend ${spentDice || 'no Hit Dice'}. Healing is rolled after confirmation. Restore ${shortSlots.length} pact slot groups and ${shortResources.join(', ') || 'no tracked resources'}?`)) return;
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
          delete row.inventory.undoSpend;
          recordCombat(row.inventory, `Short rest · recovered ${healed} HP`);
          complete = true;
        });
        if (complete) status.textContent = `Short rest complete. Recovered ${healed} HP.`;
      });
      body.querySelector('#sheet-rest').onclick = () => {
        const resources = (record.inventory.combatResources ?? []).filter(resource =>
          resource.max !== null && resource.recharge !== 'manual' && resource.remaining < resource.max).map(resource => resource.name);
        if (!confirm(`Long rest: restore HP to ${hp.max}, all used Hit Dice and spell slots, and ${resources.join(', ') || 'no tracked resources'}. Temporary HP and concentration end. Continue?`)) return;
        change(row => {
        const health = sheetData(row).hp;
        row.inventory.hp = { ...health, current: health.max, temp: 0 };
        for (const slot of row.inventory.spellSlots ?? []) slot.used = 0;
        row.inventory.hitDiceUsed = {};
        rechargeCombatResources(row.inventory, 'long');
        delete row.inventory.undoSpend;
        endConcentration(row.inventory);
        recordCombat(row.inventory, 'Long rest · restored HP, Hit Dice, and rest resources.');
        });
      };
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
          const index = Number(button.dataset.slot);
          const slot = row.inventory.spellSlots[index];
          const delta = Number(button.dataset.delta);
          slot.used = Math.max(0, Math.min(slot.max, integer(slot.used) + delta));
          delete row.inventory.undoSpend;
          recordCombat(row.inventory, `${delta > 0 ? 'Spent' : 'Restored'} a level ${slot.level} slot.`,
            delta > 0 ? { kind: 'slot', index, used: slot.used } : null);
        });
      });
    } else if (section === 'Sidekicks') {
      showSidekicks(body, record.inventory.sidekicks ?? [], change, expandedSidekicks, record.inventory.businesses ?? []);
    } else if (section === 'Business') {
      showBusinesses(body, record.inventory, change, businessState);
    } else if (section === 'Downtime') {
      showDowntime(body, record.inventory, change, downtimeState);
    } else if (section === 'Inventory') {
      showInventory(body, record, change, destination => openCatalog('item', destination), inventoryState);
    } else if (section === 'Spellbook') {
      showSpellbook(body, record.inventory, change, () => openCatalog('spell'), spellbookState);
    } else if (section === 'History') {
      showCombatHistory(body, record.inventory, change);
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
