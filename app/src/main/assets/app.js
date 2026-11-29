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

function openShare(slug) {
 const dialog = document.querySelector('#character-share');
 dialog.querySelector('[data-share="pdf"]').onclick = () => {
  const record = read()[slug];
  dialog.close();
  window.AndroidCharacterFiles.sharePdf(slug, characterPdf(record));
 };
 dialog.querySelector('[data-share="file"]').onclick = () => {
  const record = read()[slug];
  dialog.close();
  window.AndroidCharacterFiles.shareCharacter(slug, characterFile(record));
 };
 dialog.showModal();
}

window.importCharacterFile = text => {
 const notice = document.querySelector('#notice');
 try {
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
  notice.textContent = error.message || 'Could not import the character.';
 }
};

window.importCharacterFileFromAndroid = () => {
 const chunks = [];
 let chunk;
 while ((chunk = window.AndroidCharacterFiles.takeImportChunk())) chunks.push(chunk);
 window.importCharacterFile(chunks.join(''));
};

document.querySelector('#import-character').onclick = () => window.AndroidCharacterFiles.pickCharacter();
document.querySelector('#backup-characters').onclick = () => {
 const characters = read();
 if (!Object.keys(characters).length) return;
 if (confirm('This backup includes private journals. Choose where to save or share it.')) {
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
 document.querySelector('#backup-characters').hidden = !Object.keys(all).length;
 if (!Object.keys(all).length) { const empty = document.createElement('p');
  empty.className = 'empty-state';
  empty.textContent = 'Create a character to get started.';
  root.append(empty); return; }
 for (const [slug, data] of Object.entries(all)) {
  const card = document.createElement('section'); card.className='card';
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
  const share = document.createElement('button');
  share.className = 'text-button';
  share.textContent = 'Share';
  share.onclick = () => openShare(slug);
  actions.append(share);
  const del=document.createElement('button'); del.className='text-button'; del.textContent='Delete'; del.onclick=()=>{if(confirm('Delete ' + data.character.name + '?')){const current=read();delete current[slug];write(current);render()}}; actions.append(del); root.append(card);
 }
}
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
}

window.AndroidCharacterFiles?.ready?.();
