import { characterFile, characterPdf, readCharacterFile, saveImportedCharacter } from './characterTransfer.js';
import { registerKnownBags } from './inventoryStorage.js';
import { openCharacterSheet } from './characterSheetView.js';
import { openCharacterCreator } from './characterCreator.js';
const key = 'standalone-characters-v1';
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
  const record = readCharacterFile(text);
  const current = read();
  const name = saveImportedCharacter(current, record);
  registerKnownBags(record.inventory);
  write(current);
  render();
  notice.textContent = `${name} imported.`;
 } catch (error) {
  notice.textContent = error.message || 'Could not import the character.';
 }
};

document.querySelector('#import-character').onclick = () => window.AndroidCharacterFiles.pickCharacter();

function render() {
 const root = document.querySelector('#characters'); root.replaceChildren();
 const all = read();
 if (!Object.keys(all).length) { const empty = document.createElement('p');
  empty.className = 'empty-state';
  empty.textContent = 'Create a character to get started.';
  root.append(empty); return; }
 for (const [slug, data] of Object.entries(all)) {
  const card = document.createElement('section'); card.className='card';
  const title=document.createElement('h2'); title.textContent=data.character.name; card.append(title);
  const summary=document.createElement('p'); summary.textContent=[data.character.race, data.character.class, 'Level ' + data.character.level].filter(Boolean).join(' · '); card.append(summary);
  const actions = document.createElement('div'); actions.className = 'card-actions'; card.append(actions);
  const view = document.createElement('button');
  view.className = 'text-button';
  view.textContent = 'Open sheet';
  view.onclick = () => {
    const current = read();
    if (registerKnownBags(current[slug].inventory)) write(current);
    openCharacterSheet(
      document.querySelector('#character-sheet'),
      () => read()[slug],
      (mutator) => {
        const latest = read();
        mutator(latest[slug]);
        registerKnownBags(latest[slug].inventory);
        write(latest);
      }
    );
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
const creator = { name: 'Player', isAdmin: false, campaignIds: [], onCreated: render, saveCharacter };
const randomDialog = document.querySelector('#random-character');
let creating = false;

async function launchCreator(mode) {
 if (creating) return;
 creating = true;
 try {
  await openCharacterCreator(creator, mode);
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
  launchCreator(button.dataset.mode);
 };
}
render();

if (window.AndroidUpdates) {
 const updates = document.querySelector('#updates');
 updates.hidden = false;
 updates.onclick = () => window.AndroidUpdates.open();
}

window.AndroidCharacterFiles?.ready?.();
