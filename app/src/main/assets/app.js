import { beyondCharacterId, importBeyondCharacter } from './beyondImport.js';
import './selectPicker.js';
import { readTradePackage, receiveTrade, tradeSummary } from './tradePackages.js';
import { backupFile, readBackupFile, characterFile, characterPdf, readCharacterFile, saveImportedCharacter } from './characterTransfer.js';
import { registerKnownBags } from './inventoryStorage.js';
import { openCharacterSheet } from './characterSheetView.js';
import { openCharacterCreator } from './characterCreator.js';
const key = 'standalone-characters-v1';
const draftKey = 'character-creator-draft-v1';
const loadDraft = () => JSON.parse(localStorage.getItem(draftKey) || 'null');

function updateDraftControls(draft) {
 document.querySelector('#create').textContent = draft ? 'Resume character' : '+ New character';
 document.querySelector('#discard-draft').hidden = !draft;
}

function saveDraft(draft) {
 if (draft) localStorage.setItem(draftKey, JSON.stringify(draft));
 else localStorage.removeItem(draftKey);
 updateDraftControls(draft);
}
const read = () => JSON.parse(localStorage.getItem(key) || '{}');
const write = (data) => localStorage.setItem(key, JSON.stringify(data));
function saveCharacter(record, randomized) {
 const characters = read();
 registerKnownBags(record.inventory);
 let name;
 if (randomized) {
  name = saveImportedCharacter(characters, record);
 } else {
  name = record.character.name;
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (!slug || Object.hasOwn(characters, slug)) throw Error('Choose a unique character name containing a letter or number.');
  characters[slug] = record;
 }
 write(characters);
 return name;
}

const transferDialog = document.querySelector('#character-transfer');
const exportDialog = document.querySelector('#character-share');
const exportPicker = document.querySelector('#export-character-picker');

function openShare() {
 exportPicker.replaceChildren();
 for (const [slug, { character }] of Object.entries(read())) {
  exportPicker.add(new Option(character.name, slug));
 }
 if (!exportPicker.length) return;
 transferDialog.close();
 exportDialog.showModal();
}

for (const button of exportDialog.querySelectorAll('[data-share]')) {
 button.onclick = () => {
  const slug = exportPicker.value;
  const record = read()[slug];
  if (!record) return;
  exportDialog.close();
  if (button.dataset.share === 'pdf') window.AndroidCharacterFiles.sharePdf(slug, characterPdf(record));
  else window.AndroidCharacterFiles.shareCharacter(slug, characterFile(record));
 };
}

document.querySelector('#character-export-back').onclick = () => {
 exportDialog.close();
 transferDialog.showModal();
};

const tradeDialog = document.querySelector('#trade-receive');
const tradeContent = document.querySelector('#trade-receive-content');
const tradeStatus = document.querySelector('#trade-receive-status');

function previewTrade(pkg) {
 tradeStatus.textContent = '';
 tradeContent.innerHTML = '<p id="trade-sender"></p><ul></ul><form><label>Receive on<select name="character" required></select></label><button>Claim package</button></form>';
 tradeContent.querySelector('#trade-sender').textContent = `From ${pkg.sender}`;
 const list = tradeContent.querySelector('ul');
 for (const line of tradeSummary(pkg)) {
  const item = document.createElement('li');
  item.textContent = line;
  list.append(item);
 }
 const form = tradeContent.querySelector('form');
 const picker = form.elements.character;
 for (const [slug, row] of Object.entries(read())) {
  if (!row.inventory.sentTrades?.some(trade => trade.id === pkg.id)) picker.add(new Option(row.character.name, slug));
 }
 if (!picker.length) {
  form.querySelector('button').disabled = true;
  tradeStatus.textContent = 'Create or choose a different character to receive this package.';
 }
 form.onsubmit = event => {
  event.preventDefault();
  try {
   const characters = read();
   const target = receiveTrade(characters, picker.value, pkg);
   registerKnownBags(target.inventory);
   write(characters);
   tradeDialog.close();
   render();
   document.querySelector('#notice').textContent = `${target.character.name} received the trade package.`;
  } catch (error) {
   tradeStatus.textContent = error.message;
  }
 };
 if (!tradeDialog.open) tradeDialog.showModal();
}

document.querySelector('#receive-trade').onclick = () => {
 tradeStatus.textContent = '';
 tradeContent.innerHTML = `<form><label>Package message<textarea name="message" rows="5" maxlength="200024" required></textarea></label>
  <button>Preview package</button></form><button type="button" data-pick-trade>Choose package file</button>`;
 tradeContent.querySelector('[data-pick-trade]').onclick = () => window.AndroidCharacterFiles.pickCharacter();
 const form = tradeContent.querySelector('form');
 form.onsubmit = event => {
  event.preventDefault();
  try {
   const pkg = readTradePackage(form.elements.message.value);
   if (!pkg) throw Error('Paste the full Character Creator package message.');
   previewTrade(pkg);
  } catch (error) {
   tradeStatus.textContent = error.message;
  }
 };
 tradeDialog.showModal();
};

window.importCharacterFile = text => {
 const notice = document.querySelector('#notice');
 try {
  const pkg = readTradePackage(text);
  if (pkg) {
   previewTrade(pkg);
   return;
  }
  const backup = readBackupFile(text);
  const current = read();
  if (backup) {
   const records = Object.values(backup.characters);
   if (!confirm(`Restore ${records.length} characters from this backup? Existing characters will be kept.`)) return;
   for (const record of records) {
    saveImportedCharacter(current, record);
    registerKnownBags(record.inventory);
   }
   write(current);
   render();
   notice.textContent = `Restored ${records.length} characters.`;
   return;
  }
  const record = readCharacterFile(text);
  const name = saveImportedCharacter(current, record);
  registerKnownBags(record.inventory);
  write(current);
  render();
  notice.textContent = `${name} imported.`;
 } catch (error) {
  const status = tradeDialog.open ? tradeStatus : notice;
  status.textContent = error.message || 'Could not import the file.';
 }
};

function readAndroidImport() {
 const chunks = [];
 let chunk;
 while ((chunk = window.AndroidCharacterFiles.takeImportChunk())) chunks.push(chunk);
 return chunks.join('');
}
window.importCharacterFileFromAndroid = () => {
 const payload = readAndroidImport();
 if (beyondDialog.open) void saveBeyond(payload);
 else window.importCharacterFile(payload);
};

document.querySelector('#character-transfer-menu').onclick = () => transferDialog.showModal();
document.querySelector('#import-character').onclick = () => {
 transferDialog.close();
 window.AndroidCharacterFiles.pickCharacter();
};
const beyondDialog = document.querySelector('#beyond-import');
const beyondForm = document.querySelector('#beyond-link-form');
const beyondStatus = document.querySelector('#beyond-status');
const beyondSubmit = beyondForm.querySelector('button');
const beyondFile = document.querySelector('#beyond-file');

function setBeyondBusy(busy) {
 beyondSubmit.disabled = busy;
 beyondFile.disabled = busy;
}

async function saveBeyond(payload) {
 setBeyondBusy(true);
 try {
  const record = importBeyondCharacter(JSON.parse(payload.replace(/^\uFEFF/, '')), await loadSheetRules());
  if (!beyondDialog.open) return;
  const current = read();
  const name = saveImportedCharacter(current, record);
  registerKnownBags(record.inventory);
  write(current);
  beyondDialog.close();
  document.querySelector('#party-item-search').value = '';
  render();
  document.querySelector('#notice').textContent = `${name} imported from D&D Beyond.`;
 } catch (error) {
  beyondStatus.textContent = error instanceof SyntaxError ? 'Choose a D&D Beyond character JSON file.' : error.message;
 } finally {
  setBeyondBusy(false);
 }
}

window.receiveBeyondCharacter = () => {
 const payload = readAndroidImport();
 if (beyondDialog.open) void saveBeyond(payload);
 else setBeyondBusy(false);
};
window.showBeyondImportError = () => {
 beyondStatus.textContent = 'D&D Beyond could not load this sheet. Check the link, set the sheet to Public, or choose its character JSON.';
 setBeyondBusy(false);
};

document.querySelector('#import-beyond').onclick = () => {
 transferDialog.close();
 beyondStatus.textContent = '';
 beyondDialog.showModal();
};
beyondFile.onclick = () => window.AndroidCharacterFiles.pickCharacter();
beyondForm.onsubmit = event => {
 event.preventDefault();
 try {
  const id = beyondCharacterId(beyondForm.elements.link.value);
  setBeyondBusy(true);
  beyondStatus.textContent = 'Loading character…';
  window.AndroidCharacterFiles.fetchBeyondCharacter(id);
 } catch (error) {
  beyondStatus.textContent = error.message;
  setBeyondBusy(false);
 }
};

document.querySelector('#export-character').onclick = openShare;
document.querySelector('#backup-characters').onclick = () => {
 const characters = read();
 if (!Object.keys(characters).length) return;
 if (confirm('This backup includes private journals. Choose where to save or share it.')) {
  transferDialog.close();
  window.AndroidCharacterFiles.shareCharacter('character-creator-backup', backupFile(characters));
 }
};
document.querySelector('#discard-draft').onclick = () => {
 if (confirm('Discard the unfinished character?')) saveDraft(null);
};

let sheetRules;
async function loadSheetRules() {
 if (!sheetRules) {
  const files = ['characterCreatorData.json', 'featLibrary.json', 'spellLibrary.json'];
  const [rules, feats, spells] = await Promise.all(files.map(async file => {
   const response = await fetch('/' + file);
   if (!response.ok) throw Error('Could not load character rules.');
   return response.json();
  }));
  sheetRules = { ...rules, feats, spells };
 }
 return sheetRules;
}

function render() {
 const root = document.querySelector('#characters'); root.replaceChildren();
 const all = read();
 const hasCharacters = Object.keys(all).length > 0;
 document.querySelector('#backup-characters').disabled = !hasCharacters;
 document.querySelector('#export-character').disabled = !hasCharacters;
 if (!Object.keys(all).length) { const empty = document.createElement('p');
  empty.className = 'empty-state';
  empty.textContent = 'Create a character to get started.';
  root.append(empty); return; }
 for (const [slug, data] of Object.entries(all)) {
  const card = document.createElement('section'); card.className='card';
  card.dataset.characterName = data.character.name.toLowerCase();
  const identity = document.createElement('div');
  identity.className = 'card-identity';
  const crest = document.createElement('span');
  crest.className = 'character-crest';
  crest.setAttribute('aria-hidden', 'true');
  crest.textContent = Array.from(data.character.name.trim())[0]?.toUpperCase() ?? '◆';
  const info = document.createElement('div');
  const title = document.createElement('h2');
  title.textContent = data.character.name;
  const summary = document.createElement('p');
  summary.textContent = [data.character.race, data.character.class].filter(Boolean).join(' · ');
  const level = document.createElement('p');
  level.textContent = 'Level ' + data.character.level;
  info.append(title, summary, level);
  identity.append(crest, info);
  card.append(identity);
  const actions = document.createElement('div'); actions.className = 'card-actions'; card.append(actions);
  const view = document.createElement('button');
  view.className = 'text-button';
  view.textContent = 'Open sheet';
  view.onclick = async () => {
   view.disabled = true;
   try {
    const rules = await loadSheetRules();
    const current = read();
    if (!view.isConnected || !current[slug]) return;
    if (registerKnownBags(current[slug].inventory)) write(current);
    openCharacterSheet(
      document.querySelector('#character-sheet'),
      () => read()[slug],
      (mutator) => {
        const latest = read();
        mutator(latest[slug]);
        registerKnownBags(latest[slug].inventory);
        write(latest);
        render();
      },
      rules
    );
   } catch (error) {
    document.querySelector('#notice').textContent = error.message;
   } finally {
    view.disabled = false;
   }
  };
  actions.append(view);
  const del=document.createElement('button'); del.className='text-button'; del.textContent='Delete'; del.onclick=()=>{if(confirm('Delete ' + data.character.name + '?')){const current=read();delete current[slug];write(current);render()}}; actions.append(del); root.append(card);
 }
 partySearch.oninput();
}
const partySearch = document.querySelector('#party-item-search');
partySearch.oninput = () => {
 const root = document.querySelector('#party-item-results');
 root.replaceChildren();
 const query = partySearch.value.trim().toLowerCase();
 const cards = [...document.querySelectorAll('#characters [data-character-name]')];
 for (const card of cards) card.hidden = !card.dataset.characterName.includes(query);
 if (!query) return;
 for (const row of Object.values(read())) {
  const inventory = row.inventory;
  const locations = new Map((inventory.storage ?? []).map(location => [location.id, location]));
  function path(id) {
   const parts = [];
   const seen = new Set();
   while (id && locations.has(id) && !seen.has(id)) {
    seen.add(id);
    parts.unshift(locations.get(id).name);
    id = (inventory.items ?? []).find(item => item.bagId === id)?.locationId;
   }
   return parts.length ? parts.join(' › ') : 'On your person';
  }
  const results = [
   ...(inventory.items ?? []).map(item => ({ name: item.name, place: path(item.locationId), quantity: item.quantity ?? 1 })),
   ...(inventory.businesses ?? []).flatMap(shop => shop.stock.map(item => ({
    name: item.name, place: shop.name + ' › Stock', quantity: item.quantity
   })))
  ];
  for (const result of results.filter(item => item.name.toLowerCase().includes(query))) {
   const line = document.createElement('p');
   line.textContent = `${row.character.name} › ${result.place} › ${result.name} × ${result.quantity}`;
   root.append(line);
  }
 }
 if (!root.childElementCount && !cards.some(card => !card.hidden)) root.textContent = 'No matching characters or items.';
};
const creator = { name: 'Player', isAdmin: false, campaignIds: [], onCreated: render, saveCharacter, loadDraft, saveDraft };
const randomDialog = document.querySelector('#random-character');
const levelPicker = randomDialog.querySelector('#random-level');
for (let level = 1; level <= 20; level++) {
 levelPicker.add(new Option(`Level ${level}`, String(level)));
}
let creating = false;

async function launchCreator(mode, level) {
 if (creating) return;
 creating = true;
 try {
  await openCharacterCreator(creator, mode, level);
 } catch (error) {
  document.querySelector('#notice').textContent = error.message;
 } finally {
  creating = false;
 }
}

document.querySelector('#create').onclick = () => launchCreator();
document.querySelector('#random-create').onclick = () => randomDialog.showModal();
for (const button of randomDialog.querySelectorAll('[data-mode]')) {
 button.onclick = () => {
  randomDialog.close();
  launchCreator(button.dataset.mode, levelPicker.value ? Number(levelPicker.value) : undefined);
 };
}
render();
updateDraftControls(loadDraft());

if (window.AndroidUpdates) {
 const updates = document.querySelector('#updates');
 updates.hidden = false;
 updates.onclick = () => window.AndroidUpdates.open();
 window.setAndroidUpdateAvailable = available => {
  updates.classList.toggle('update-available', available);
  updates.setAttribute('aria-label', available ? 'Android updates, update available' : 'Android updates');
 };
 window.AndroidUpdates.checkOnLaunch?.();
}

window.AndroidCharacterFiles?.ready?.();
