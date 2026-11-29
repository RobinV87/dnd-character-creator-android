const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[ch]);

export function spellDescription(spell) {
  const components = Array.isArray(spell.components) ? spell.components.join(', ') : spell.components;
  const details = [
    ['School', spell.school], ['Casting time', spell.castingTime], ['Range', spell.range],
    ['Duration', spell.duration], ['Components', components], ['Materials', spell.material]
  ].filter(([, value]) => value);
  return `<div class="spell-description">
    ${details.length ? `<dl>${details.map(([name, value]) => `<div><dt>${name}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl>` : ''}
    ${spell.ritual || spell.concentration ? `<p class="muted">${[spell.ritual ? 'Ritual' : '', spell.concentration ? 'Concentration' : ''].filter(Boolean).join(' · ')}</p>` : ''}
    <p class="sheet-note">${escape(spell.description || 'No description available.')}</p>
  </div>`;
}
