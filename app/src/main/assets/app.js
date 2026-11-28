import { characterFile, characterPdf, readCharacterFile, saveImportedCharacter } from './characterTransfer.js';
import { registerKnownBags } from './inventoryStorage.js';
import { openCharacterSheet } from './characterSheetView.js';
import { openCharacterCreator } from './characterCreator.js';
const key = 'standalone-characters-v1';
const read = () => JSON.parse(localStorage.getItem(key) || '{}');
const write = (data) => localStorage.setItem(key, JSON.stringify(data));
window.localApi = async (url, method, body) => {
 const all = read();
 if (url === '/api/campaign/characters' && method === 'POST') {
  const slug = body.name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  if (!slug || all[slug]) throw Error('A character with this name already exists. Choose another name.');
  all[slug] = { character: body, inventory: { items: [], spells: [] } }; write(all); return body;
 }
 const match = url.match(/^\/api\/inventory\/([^/]+)(?:\/(items|spells\/bulk))?$/);
 if (!match || !all[match[1]]) throw Error('Unsupported local operation: ' + url);
 const inv = all[match[1]].inventory;
 if (method === 'PUT' && !match[2]) Object.assign(inv, body);
 else if (method === 'POST' && match[2] === 'items') {
  inv.items.push(body);
  registerKnownBags(inv);
 }
 else if (method === 'POST' && match[2] === 'spells/bulk') inv.spells.push(...body.spells);
 else throw Error('Unsupported local operation');
 write(all); return inv;
};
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
document.querySelector('#create').onclick=async()=>{try{await openCharacterCreator({name:'Player',isAdmin:false,campaignIds:[],onCreated:render})}catch(e){document.querySelector('#notice').textContent=e.message}};
render();

if (window.AndroidUpdates) {
 const updates = document.querySelector('#updates');
 updates.hidden = false;
 updates.onclick = () => window.AndroidUpdates.open();
}

window.AndroidCharacterFiles?.ready?.();
