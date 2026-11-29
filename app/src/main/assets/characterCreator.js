import { standardWeapons, weaponChoice } from './startingWeapons.js';
import { ruleDescription } from './ruleDescription.js';
import { investigatorRitual, investigatorRitualLevel, warmageCantrips } from './classSpells.js';
import { classSaves, cohortRules, effectiveSaves } from './classRules.js';
import { spellDescription } from './spellPreview.js';
// A guided character creator — Phase 2 added leveling (subclasses, ASI,
// features to any level). Phase 3 adds spellcasting (slots, cantrips,
// known/prepared spells). Phase 4 adds multiclassing (up to two classes)
// and feats as an alternative to an ability-score improvement. Race,
// class, and background data comes from characterCreatorData.json; spells
// and feats from spellLibrary.json/featLibrary.json — all three built from
// this server's own Foundry compendiums (see ASSETS.md).
//
// Self-contained like characterSheetView.js/diceTray.js: its own dialog,
// notify, and small helpers, so it works unmodified from both the Table
// hub (styles.css) and anywhere else it's mounted later (a different
// stylesheet, different tokens).
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
let ownDialog;
function getDialog() {
  return (
    (ownDialog ||= (() => {
      const d = document.createElement("dialog");
      d.id = "character-creator-dialog";
      d.setAttribute('aria-labelledby', 'cc-title');
      document.body.append(d);
      return d;
    })())
  );
}
function notify(message) {
  const existing = document.querySelector("#notice");
  if (existing) {
    existing.textContent = message;
    return;
  }
  alert(message);
}
async function loadRules(filename) {
  const response = await fetch('/' + filename);
  if (!response.ok) throw Error('Could not load rule data');
  return response.json();
}

const ABILS = ["str", "dex", "con", "int", "wis", "cha"];
const ABIL_LABEL = { str: "STR", dex: "DEX", con: "CON", int: "INT", wis: "WIS", cha: "CHA" };
const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8];
const SKILL_ABILITY = {
  Acrobatics: "dex", "Animal Handling": "wis", Arcana: "int", Athletics: "str",
  Deception: "cha", History: "int", Insight: "wis", Intimidation: "cha",
  Investigation: "int", Medicine: "wis", Nature: "int", Perception: "wis",
  Performance: "cha", Persuasion: "cha", Religion: "int", "Sleight of Hand": "dex",
  Stealth: "dex", Survival: "wis",
};
const HIT_DIE_MAX = { d6: 6, d8: 8, d10: 10, d12: 12 };
const mod = (score) => Math.floor((score - 10) / 2);
const signed = (n) => (n >= 0 ? "+" + n : String(n));
const MAX_CLASSES = 2;

// Standard 5e slot/known/prepared tables — fixed rules, not extracted data.
// Index 0 is level 1 throughout (a plain level-indexed array, 1-20).
const FULL_CASTER_SLOTS = [
  [2,0,0,0,0,0,0,0,0],[3,0,0,0,0,0,0,0,0],[4,2,0,0,0,0,0,0,0],[4,3,0,0,0,0,0,0,0],
  [4,3,2,0,0,0,0,0,0],[4,3,3,0,0,0,0,0,0],[4,3,3,1,0,0,0,0,0],[4,3,3,2,0,0,0,0,0],
  [4,3,3,3,1,0,0,0,0],[4,3,3,3,2,0,0,0,0],[4,3,3,3,2,1,0,0,0],[4,3,3,3,2,1,0,0,0],
  [4,3,3,3,2,1,1,0,0],[4,3,3,3,2,1,1,0,0],[4,3,3,3,2,1,1,1,0],[4,3,3,3,2,1,1,1,0],
  [4,3,3,3,2,1,1,1,1],[4,3,3,3,3,1,1,1,1],[4,3,3,3,3,2,1,1,1],[4,3,3,3,3,2,2,1,1],
];
const HALF_CASTER_SLOTS = [
  [0,0,0,0,0],[2,0,0,0,0],[3,0,0,0,0],[3,0,0,0,0],[4,2,0,0,0],[4,2,0,0,0],[4,3,0,0,0],
  [4,3,0,0,0],[4,3,2,0,0],[4,3,2,0,0],[4,3,3,0,0],[4,3,3,0,0],[4,3,3,1,0],[4,3,3,1,0],
  [4,3,3,2,0],[4,3,3,2,0],[4,3,3,3,1],[4,3,3,3,1],[4,3,3,3,2],[4,3,3,3,2],
];
const PACT_MAGIC = [
  {slots:1,level:1},{slots:2,level:1},{slots:2,level:2},{slots:2,level:2},{slots:2,level:3},
  {slots:2,level:3},{slots:2,level:4},{slots:2,level:4},{slots:2,level:5},{slots:2,level:5},
  {slots:3,level:5},{slots:3,level:5},{slots:3,level:5},{slots:3,level:5},{slots:3,level:5},
  {slots:3,level:5},{slots:4,level:5},{slots:4,level:5},{slots:4,level:5},{slots:4,level:5},
];
// Third-caster (Eldritch Knight / Arcane Trickster) progression — used
// generically for any class tagged spellcasting:"third", not just those two.
const THIRD_CASTER_SLOTS = [
  [0,0,0,0],[0,0,0,0],[2,0,0,0],[3,0,0,0],[3,0,0,0],[3,0,0,0],[4,2,0,0],[4,2,0,0],
  [4,2,0,0],[4,3,0,0],[4,3,0,0],[4,3,0,0],[4,3,2,0],[4,3,2,0],[4,3,2,0],[4,3,3,0],
  [4,3,3,0],[4,3,3,0],[4,3,3,1],[4,3,3,1],
];
const THIRD_CANTRIPS_KNOWN = [0,0,2,2,2,2,2,2,2,3,3,3,3,3,3,3,3,3,3,3];
const THIRD_SPELLS_KNOWN =  [0,0,3,4,4,4,5,6,6,7,8,8,9,10,10,11,11,11,12,13];
// A generic cantrip schedule for a homebrew full-caster this app has no
// specific table for — matches the standard Wizard/Cleric shape, the most
// common one among full casters.
const GENERIC_FULL_CANTRIPS = [3,3,3,4,4,4,4,4,4,5,5,5,5,5,5,5,5,5,5,5];
const CANTRIPS_KNOWN = {
  Bard:      [2,2,2,3,3,3,3,3,3,4,4,4,4,4,4,4,4,4,4,4],
  Cleric:    [3,3,3,4,4,4,4,4,4,5,5,5,5,5,5,5,5,5,5,5],
  Druid:     [2,2,2,3,3,3,3,3,3,4,4,4,4,4,4,4,4,4,4,4],
  Sorcerer:  [4,4,4,5,5,5,5,5,5,6,6,6,6,6,6,6,6,6,6,6],
  Wizard:    [3,3,3,4,4,4,4,4,4,5,5,5,5,5,5,5,5,5,5,5],
  Warlock:   [2,2,2,3,3,3,3,3,3,4,4,4,4,4,4,4,4,4,4,4],
  Necromancer: [4,4,4,5,5,5,5,5,5,6,6,6,6,6,6,6,6,6,6,6],
  Witch:      [4,4,4,5,5,5,5,5,5,6,6,6,6,6,6,6,6,6,6,6],
  Artificer: [2,2,2,2,2,2,2,2,2,3,3,3,3,4,4,4,4,4,4,4],
};
const SPELLS_KNOWN = {
  Necromancer: [2,3,4,5,6,7,8,9,10,11,12,12,13,13,14,14,15,15,15,15],
  Witch:       [2,3,4,5,6,7,8,9,10,11,12,12,13,13,14,14,15,15,15,15],
  Bard:     [4,5,6,7,8,9,10,11,12,14,15,15,16,18,19,19,20,22,22,22],
  Sorcerer: [2,3,4,5,6,7,8,9,10,11,12,12,13,13,14,14,15,15,15,15],
  Warlock:  [2,3,4,5,6,7,8,9,10,10,11,11,12,12,13,13,14,14,15,15],
  Ranger:   [0,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11],
};
// Prepared casters: their spellcasting ability, plus which of them use half
// their class level (rounded down) rather than the full level — Paladin
// and Artificer both do, everyone else here uses the whole level.
const PREPARED_ABILITY = { Cleric: "wis", Druid: "wis", Wizard: "int", Paladin: "cha", Artificer: "int" };
const HALF_LEVEL_PREPARED = new Set(["Paladin", "Artificer"]);

function btn(text, id, cls = "") {
  return `<button type="button" id="${id}" class="${cls}">${text}</button>`;
}

function soloSlotTable(ce) {
  const kind = ce.classData.spellcasting, li = Math.min(ce.entry.level, 20) - 1;
  if (kind === "full") return FULL_CASTER_SLOTS[li];
  if (kind === "half") return HALF_CASTER_SLOTS[li];
  if (kind === "artificer") return FULL_CASTER_SLOTS[Math.ceil((li + 1) / 2) - 1];
  if (kind === "third") return THIRD_CASTER_SLOTS[li];
  return null;
}
export function characterSpellSlots(entries) {
  const casters = entries.filter(ce => !["none", "ritual"].includes(ce.classData.spellcasting));
  const nonPact = casters.filter((ce) => ce.classData.spellcasting !== "pact");
  const pactCe = casters.find((ce) => ce.classData.spellcasting === "pact");
  const slots = [];
  if (nonPact.length === 1) {
    // Sole spellcasting class: use its own table exactly, not the
    // multiclass pooling approximation below (they diverge for
    // Artificer and third-casters, whose own tables round up).
    (soloSlotTable(nonPact[0]) || []).forEach((max, i) => {
      if (max > 0) slots.push({ level: i + 1, max, used: 0, regainOnShortRest: false });
    });
  } else if (nonPact.length > 1) {
    // True multiclassing: half/artificer/third casters each contribute a
    // fraction of their level (rounded down) into one shared pool read
    // off the full-caster table — the RAW multiclass spellcaster rule.
    let combined = 0;
    for (const ce of nonPact) {
      const kind = ce.classData.spellcasting;
      if (kind === "full") combined += ce.entry.level;
      else if (kind === "half" || kind === "artificer") combined += Math.floor(ce.entry.level / 2);
      else if (kind === "third") combined += Math.floor(ce.entry.level / 3);
    }
    if (combined > 0) {
      FULL_CASTER_SLOTS[Math.min(combined, 20) - 1].forEach((max, i) => {
        if (max > 0) slots.push({ level: i + 1, max, used: 0, regainOnShortRest: false });
      });
    }
  }
  if (pactCe) {
    const p = PACT_MAGIC[Math.min(pactCe.entry.level, 20) - 1];
    if (p.slots > 0) slots.push({ level: p.level, max: p.slots, used: 0, regainOnShortRest: true });
  }
  return slots;
}

export async function openCharacterCreator(viewer, randomMode, requestedLevel) {
  if (requestedLevel !== undefined && (!Number.isInteger(requestedLevel) || requestedLevel < 1 || requestedLevel > 20)) {
    throw Error('Choose a level from 1 to 20.');
  }
  const [data, spellLibrary, featLibrary, itemLibrary] = await Promise.all([
    loadRules("characterCreatorData.json"),
    loadRules("spellLibrary.json"),
    loadRules("featLibrary.json"),
    loadRules("itemLibrary.json"),
  ]);
  const residents = [viewer.name];

  const newClassEntry = () => ({
    classIdx: null,
    level: 1,
    skillPicks: [],
    classChoicePicks: {},
    subclassIdx: null,
    extraChoicePicks: {},
    asiPicks: {}, // { [level]: { mode: "asi"|"feat", a1, a2, featIdx } }
    cantripPicks: [],
    spellPicks: [],
    startingRituals: [],
    learnedRituals: [],
  });

  const draft = {
    name: "",
    player: viewer.isAdmin ? "" : viewer.name,
    scoreMethod: "standard", // "standard" | "roll" | "manual"
    scores: {},
    scoreAssignedIdx: {}, // ability -> index into the active pool (standard array or rolledScores) — indices, not values, so two equal rolls don't collide
    rolledScores: [],
    rollDetails: [], // parallel to rolledScores: the 4 dice behind each total, for a "13 (6+4+3, dropped 2)" style readout
    raceIdx: null,
    raceChoicePicks: [],
    raceFeatureChoicePicks: {}, // choice index -> option index, for a race-level pick like Mousefolk's lineage
    classes: [newClassEntry()],
    backgroundIdx: null,
    equipmentPicks: {},
    weaponPicks: {},
  };
  const resume = !randomMode && viewer.loadDraft?.();
  if (resume?.draft) {
    Object.assign(draft, resume.draft);
    draft.classes = draft.classes.map(entry => ({ ...newClassEntry(), ...entry }));
  }
  let step = Math.max(0, Math.min(STEPS().length - 1, resume?.step ?? 0));
  const dialog = getDialog();

  function persistDraft() {
    if (randomMode) return;
    try {
      viewer.saveDraft?.({ draft, step });
    } catch {
      dialog.querySelector('#cc-error').textContent = 'This draft could not be saved. Check available storage.';
    }
  }

  function activeScorePool() {
    return draft.scoreMethod === "roll" ? draft.rolledScores : STANDARD_ARRAY;
  }
  function rollAbilityScores() {
    draft.rolledScores = [];
    draft.rollDetails = [];
    for (let i = 0; i < 6; i++) {
      const dice = Array.from({ length: 4 }, () => 1 + Math.floor(Math.random() * 6)).sort((a, b) => a - b);
      draft.rollDetails.push(dice);
      draft.rolledScores.push(dice[1] + dice[2] + dice[3]);
    }
    draft.scoreAssignedIdx = {};
    draft.scores = {};
  }

  function race() {
    return draft.raceIdx == null ? null : data.races[draft.raceIdx];
  }
  function background() {
    return draft.backgroundIdx == null ? null : data.backgrounds[draft.backgroundIdx];
  }
  // Every populated class slot, paired with its resolved class/subclass data
  // — the unit everything from here on works with instead of a single class.
  function classEntries() {
    return draft.classes
      .map((entry, idx) => (entry.classIdx == null ? null : { entry, idx, classData: data.classes[entry.classIdx] }))
      .filter(Boolean)
      .map((ce) => ({ ...ce, subclassData: subclassFor(ce) }));
  }
  function hasSubclassChoice(ce) {
    return !!(ce.classData.subclassLevel && ce.entry.level >= ce.classData.subclassLevel && ce.classData.subclasses.length);
  }
  function subclassFor(ce) {
    if (!hasSubclassChoice(ce)) return null;
    return ce.entry.subclassIdx == null ? ce.classData.subclasses[0] : ce.classData.subclasses[ce.entry.subclassIdx];
  }
  function totalLevel() {
    return draft.classes.reduce((s, c) => s + (c.classIdx == null ? 0 : c.level), 0) || 1;
  }
  function primary() {
    return classEntries()[0] || null;
  }
  // Every ItemChoice a class/subclass grants above level 1 of THAT class,
  // up to the level being built to — e.g. Champion's second Fighting Style
  // pick at level 10. Level-1 choices are handled separately (existing UI).
  function extraChoiceEntries(ce) {
    const entries = [];
    const collect = (source, choicesByLevel) => {
      for (const [lvlStr, list] of Object.entries(choicesByLevel || {})) {
        const lvl = Number(lvlStr);
        if (lvl <= 1 || lvl > ce.entry.level) continue;
        list.forEach((choice, idx) => entries.push({ key: `${source}-${lvl}-${idx}`, level: lvl, choice }));
      }
    };
    collect("class", ce.classData.choicesByLevel);
    collect("subclass", ce.subclassData?.choicesByLevel);
    return entries.sort((a, b) => a.level - b.level);
  }
  function asiLevelsToShow(ce) {
    return (ce.classData.asiLevels || []).filter((l) => l <= ce.entry.level);
  }
  // Read-only feature list for a class's levels above 1 (level 1 is shown
  // inline with its own choices already). Extra-choice levels show the
  // *picked* option here instead of the raw feature name, once made.
  function higherLevelFeatures(ce) {
    const out = [];
    const collect = (byLevel) => {
      for (const [lvlStr, list] of Object.entries(byLevel || {})) {
        const lvl = Number(lvlStr);
        if (lvl <= 1 || lvl > ce.entry.level) continue;
        list.forEach((f) => out.push({ level: lvl, name: f.name, description: f.description }));
      }
    };
    collect(ce.classData.featuresByLevel);
    if (ce.subclassData) collect(ce.subclassData.featuresByLevel);
    for (const entry of extraChoiceEntries(ce)) {
      const optIdx = ce.entry.extraChoicePicks[entry.key];
      if (optIdx != null) {
        const picked = entry.choice.options[optIdx];
        out.push({ level: entry.level, name: `${entry.choice.label}: ${picked.name}`, description: picked.description });
      }
    }
    for (const [lvlStr, pick] of Object.entries(ce.entry.asiPicks)) {
      if (pick.mode === "feat" && pick.featIdx != null) {
        const feat = featLibrary[pick.featIdx];
        if (feat) out.push({ level: Number(lvlStr), name: `Feat: ${feat.name}`, description: feat.description });
      }
    }
    return out.sort((a, b) => a.level - b.level);
  }
  function scaleValueSummaries(ce) {
    const tables = [...(ce.classData.scaleValues || []), ...(ce.subclassData?.scaleValues || [])];
    return tables
      .map((t) => {
        const levels = Object.keys(t.scale).map(Number).filter((l) => l <= ce.entry.level);
        if (!levels.length) return null;
        const best = Math.max(...levels);
        return { title: t.title, value: t.scale[best] };
      })
      .filter(Boolean);
  }
  const hitDieAvg = (die) => Math.ceil((((HIT_DIE_MAX[die] || 8) + 1) / 2));
  // Multiclass HP (RAW): only the very first level your character ever
  // took uses the max die; every level after — in any class — uses that
  // class's fixed average. Single-class is just the level-1 case of this.
  function computeHpMax(scores) {
    const cm = mod(scores.con || 10);
    let hp = 0, first = true;
    for (const ce of classEntries()) {
      for (let l = 1; l <= ce.entry.level; l++) {
        if (first) {
          hp += (HIT_DIE_MAX[ce.classData.hitDie] || 8) + cm;
          first = false;
        } else {
          hp += Math.max(1, hitDieAvg(ce.classData.hitDie) + cm);
        }
      }
    }
    return Math.max(totalLevel(), hp);
  }
  // Starting equipment only ever comes from your first class taken, plus
  // your background — a second (multiclass) class grants no equipment.
  function equipmentBundles() {
    const p = primary(), b = background();
    const list = [];
    (p?.classData.equipment || []).forEach((bundle, i) => list.push({ key: `class-${i}`, source: p.classData.name, bundle }));
    (b?.equipment || []).forEach((bundle, i) => list.push({ key: `bg-${i}`, source: b.name, bundle }));
    return list;
  }
  function finalScores() {
    const scores = { ...draft.scores };
    const r = race();
    if (r) {
      for (const [k, v] of Object.entries(r.abilityFixed || {})) scores[k] = (scores[k] || 0) + v;
      draft.raceChoicePicks.forEach((k) => k && (scores[k] = (scores[k] || 0) + 1));
    }
    for (const ce of classEntries()) {
      for (const lvl of asiLevelsToShow(ce)) {
        const pick = ce.entry.asiPicks[lvl];
        if (!pick || pick.mode !== "asi" || !pick.a1) continue;
        scores[pick.a1] = (scores[pick.a1] || 0) + (pick.a2 ? 1 : 2);
        if (pick.a2) scores[pick.a2] = (scores[pick.a2] || 0) + 1;
      }
    }
    return scores;
  }
  function startingWeaponState() {
    const weapons = standardWeapons(itemLibrary, primary()?.classData.weapons);
    const lines = [];
    const choices = [];
    for (const { key, bundle } of equipmentBundles()) {
      const index = draft.equipmentPicks[key] ?? 0;
      const option = bundle.options[index] ?? bundle.options[0] ?? [];
      for (const [lineIndex, line] of option.entries()) {
        const eligible = weaponChoice(line.name, weapons);
        if (eligible?.length) {
          const id = `${key}-${index}-${lineIndex}`;
          const pick = eligible.find(weapon => weapon.name === draft.weaponPicks[id]) ??
            eligible.find(weapon => weapon.trained) ?? eligible[0];
          choices.push({ id, label: line.name, weapons: eligible, selected: pick.name });
          lines.push({ ...pick, quantity: line.quantity });
        } else {
          const catalogWeapon = weapons.find(weapon => weapon.name.toLowerCase() === line.name.toLowerCase());
          lines.push(catalogWeapon ? { ...catalogWeapon, ...line } : line);
        }
      }
    }
    const hasWeapon = lines.some(line => line.category === 'weapon');
    const selected = (draft.weaponPicks.standard || (hasWeapon ? "" : undefined)) ?? (!hasWeapon
      ? (weapons.find(weapon => weapon.trained) ?? weapons.find(weapon => weapon.name === 'Dagger'))?.name : '');
    choices.push({ id: 'standard', label: 'Standard weapon', weapons, selected, optional: hasWeapon });
    const weapon = weapons.find(weapon => weapon.name === selected);
    if (weapon) lines.push(weapon);
    return { lines, choices };
  }
  function chosenEquipmentLines() {
    return startingWeaponState().lines;
  }
  function finalSkills() {
    const set = new Set([...(background()?.skillsFixed || []), ...(race()?.skillsFixed || [])]);
    for (const skill of [...primary()?.entry.skillPicks ?? [], ...cohortRules(primary()?.classData)?.skills ?? []]) set.add(skill);
    return [...set];
  }
  function chosenFeats() {
    const out = [];
    for (const ce of classEntries()) {
      for (const pick of Object.values(ce.entry.asiPicks)) {
        if (pick.mode === "feat" && pick.featIdx != null) out.push(featLibrary[pick.featIdx]);
      }
    }
    return out;
  }
  // A class's caster progression measured at its OWN level, for choosing
  // how many cantrips/spells it knows or can prepare and what its highest
  // reachable slot level is — used both to size the pickers and to send
  // the right spell slots to the server.
  // A single class's own spell-slot row at its own level, as if it were
  // your only spellcasting class — Artificer and third-casters round their
  // level UP for this table, which only matches the multiclass pooling
  // rule (round down into a shared full-caster table) by coincidence at
  // some levels, so this must stay separate from that pooling logic.
  function casterInfo(ce) {
    const name = ce.classData.name, kind = ce.classData.spellcasting, lvl = ce.entry.level;
    if (kind === "ritual") return { kind, cantripCount: 0, spellCount: 0 };
    if (name === "Warmage") return { kind, cantripCount: warmageCantrips(lvl), spellCount: 0 };
    if (kind === "none") return null;
    const li = Math.min(lvl, 20) - 1;
    let maxSlotLevel = 0;
    const table = soloSlotTable(ce);
    if (kind === "pact") maxSlotLevel = PACT_MAGIC[li].level;
    if (table) table.forEach((n, i) => { if (n > 0) maxSlotLevel = i + 1; });
    let cantripCount = CANTRIPS_KNOWN[name]?.[li];
    if (cantripCount == null) cantripCount = kind === "third" ? THIRD_CANTRIPS_KNOWN[li] : kind === "full" ? GENERIC_FULL_CANTRIPS[li] : 0;
    let spellCount = 0, mode = "known";
    if (SPELLS_KNOWN[name]) {
      spellCount = SPELLS_KNOWN[name][li] || 0;
    } else if (kind === "third") {
      spellCount = THIRD_SPELLS_KNOWN[li] || 0;
    } else if (PREPARED_ABILITY[name] || (kind === "full" && ce.classData.spellAbility)) {
      mode = "prepared";
      const ability = PREPARED_ABILITY[name] || ce.classData.spellAbility;
      const scores = finalScores();
      const abilityMod = mod(scores[ability] || 10);
      const classLevel = HALF_LEVEL_PREPARED.has(name) ? Math.floor(lvl / 2) : lvl;
      spellCount = Math.max(1, classLevel + abilityMod);
    }
    return { kind, maxSlotLevel, cantripCount, spellCount, mode };
  }
  function casterEntries() {
    return classEntries().filter((ce) => {
      const info = casterInfo(ce);
      return info && (info.kind === "ritual" || info.cantripCount || info.spellCount);
    });
  }
  function finalSpellPicks() {
    // { name, level, ... } records for every chosen cantrip/spell, deduped
    // by name (two casters could otherwise pick the same spell twice).
    const byName = new Map();
    for (const ce of classEntries()) {
      for (const name of ce.classData.spellcasting === "ritual" ? [] : [...ce.entry.cantripPicks, ...ce.entry.spellPicks]) {
        const rec = spellLibrary.find((s) => s.name === name);
        if (rec) byName.set(rec.name, rec);
      }
      for (const name of [...ce.entry.startingRituals, ...ce.entry.learnedRituals]) {
        const rec = spellLibrary.find(spell => spell.name === name);
        if (rec && !byName.has(name)) byName.set(name, { ...rec, ritual: true, ritualOnly: true });
      }
      // Foundry's exact subclass advancement grants are stored separately
      // from selectable class spell lists. Add them automatically once the
      // relevant subclass and class level have been chosen.
      for (const rec of spellLibrary) {
        if ((rec.grantedBy || []).some((grant) => grant.classIdentifier === ce.classData.identifier && grant.subclass === ce.subclassData?.name && grant.level <= ce.entry.level)) byName.set(rec.name, rec);
      }
    }
    return [...byName.values()];
  }

  let renderedStep = -1;
  const stepTitles = {
    basics: "Basics",
    race: "Species",
    class: "Class",
    spells: "Spells",
    background: "Background",
    equipment: "Equipment",
    review: "Review character",
  };

  let selectedGroup = null;

  function collapseChoiceLists() {
    const groups = new Map();
    for (const radio of dialog.querySelectorAll('#cc-form input[type="radio"]')) {
      const label = radio.closest('label');
      if (!label || (!label.classList.contains('panel') && !radio.name.startsWith('equip-'))) continue;
      if (!groups.has(radio.name)) groups.set(radio.name, []);
      groups.get(radio.name).push({ radio, label });
    }

    for (const [name, choices] of groups) {
      if (choices.length < 2) continue;
      const first = choices[0].label;
      const group = document.createElement('div');
      group.className = 'cc-choice-list';
      group.id = 'cc-choices-' + name;
      first.before(group);
      group.append(...choices.map(({ label }) => label));

      const change = document.createElement('button');
      change.type = 'button';
      change.className = 'cc-change-choice';
      change.setAttribute('aria-controls', group.id);
      group.after(change);

      function setExpanded(expanded) {
        for (const { radio, label } of choices) label.hidden = !expanded && !radio.checked;
        change.textContent = expanded ? 'Show selection' : 'Change';
        change.setAttribute('aria-expanded', String(expanded));
      }

      change.hidden = !choices.some(({ radio }) => radio.checked);
      setExpanded(change.hidden);
      change.onclick = () => setExpanded(change.getAttribute('aria-expanded') === 'false');

      for (const { radio } of choices) {
        const update = radio.onchange;
        radio.onchange = event => {
          selectedGroup = name;
          update?.call(radio, event);
          if (group.isConnected) {
            selectedGroup = null;
            change.hidden = false;
            setExpanded(false);
            group.scrollIntoView({ block: 'nearest' });
            change.focus({ preventScroll: true });
          }
        };
      }
    }

    if (selectedGroup !== null) {
      const group = document.getElementById('cc-choices-' + selectedGroup);
      selectedGroup = null;
      if (group) {
        group.scrollIntoView({ block: 'nearest' });
        group.nextElementSibling.focus({ preventScroll: true });
      }
    }
  }

  function render() {
    const stepsList = STEPS();
    const changedStep = renderedStep !== step;
    const scrollTop = changedStep ? 0 : (dialog.querySelector('.cc-workspace')?.scrollTop || 0);
    renderedStep = step;
    dialog.innerHTML = `
      <header class="cc-banner">
        <div>
          <p>Step ${step + 1} of ${stepsList.length}</p>
          <h2 id="cc-title" tabindex="-1">${stepTitles[stepsList[step]]}</h2>
        </div>
        <button type="button" id="cc-close" aria-label="Close character creator">×</button>
      </header>
      <progress class="cc-progress" aria-label="Character creation progress"
        max="${stepsList.length}" value="${step + 1}"></progress>
      <div class="cc-workspace">
        <div class="cc-editor">
          <form id="cc-form">${renderStep(stepsList)}</form>
        </div>
      </div>
      <footer class="cc-footer">
        <p id="cc-error" role="alert"></p>
        <div class="cc-actions">
          ${step > 0 ? btn("Back", "cc-back") : ''}
          ${step < stepsList.length - 1
            ? '<button class="primary" id="cc-next">Continue</button>'
            : '<button class="primary" id="cc-create">Save character</button>'}
        </div>
      </footer>`;

    dialog.querySelector('#cc-form').onsubmit = (event) => {
      event.preventDefault();
      dialog.querySelector('#cc-next, #cc-create')?.click();
    };
    if (!dialog.open) dialog.showModal();
    bindStep(stepsList);
    dialog.oninput = persistDraft;
    dialog.onchange = persistDraft;
    persistDraft();
    dialog.querySelector('.cc-workspace').scrollTop = scrollTop;
    collapseChoiceLists();
    if (changedStep) dialog.querySelector('#cc-title').focus({ preventScroll: true });

    dialog.querySelector('#cc-close').onclick = () => dialog.close();
    dialog.querySelector('#cc-back')?.addEventListener('click', () => {
      step--;
      render();
    });
    dialog.querySelector('#cc-next')?.addEventListener('click', () => {
      const error = validateStep(stepsList);
      if (error) {
        dialog.querySelector('#cc-error').textContent = error;
        return;
      }
      step++;
      render();
    });
    dialog.querySelector('#cc-create')?.addEventListener('click', () => {
      try {
        create();
      } catch (error) {
        dialog.querySelector('#cc-error').textContent = error.message;
      }
    });
  }

  // Steps are computed fresh each render since a "spells" step only makes
  // sense once at least one chosen class actually casts spells.
  function STEPS() {
    const base = ["basics", "race", "class"];
    if (casterEntries().length) base.push("spells");
    base.push("background", "equipment", "review");
    return base;
  }

  function renderAsiOrFeat(ce, lvl) {
    const pick = ce.entry.asiPicks[lvl] || { mode: "asi" };
    const feats = featLibrary
      .map((f, i) => ({ f, i }))
      .filter(({ f }) => f.category === "General" || (f.category === "Epic Boon" && totalLevel() >= 19));
    return `<div class="panel spacer"><div class="row"><span class="badge">Level ${lvl}</span><label style="width:auto"><input type="radio" name="asimode-${ce.idx}-${lvl}" value="asi" ${pick.mode !== "feat" ? "checked" : ""}> Ability score improvement</label><label style="width:auto"><input type="radio" name="asimode-${ce.idx}-${lvl}" value="feat" ${pick.mode === "feat" ? "checked" : ""}> Feat</label></div>${
      pick.mode === "feat"
        ? `<label>Feat<select name="asifeat-${ce.idx}-${lvl}"><option value="">— choose —</option>${feats.map(({ f, i }) => `<option value="${i}" ${pick.featIdx === i ? "selected" : ""}>${esc(f.name)}</option>`).join("")}</select></label>${pick.featIdx != null && featLibrary[pick.featIdx] ? `<p class="muted">${esc(featLibrary[pick.featIdx].description)}</p>` : ""}`
        : `<p class="muted">+2 to one ability, or +1 to two — leave the second as "—" for a straight +2.</p><div class="row"><select name="asi-a1-${ce.idx}-${lvl}">${["", ...ABILS].map((a) => `<option value="${a}" ${pick.a1 === a ? "selected" : ""}>${a ? ABIL_LABEL[a] : "— choose —"}</option>`).join("")}</select><select name="asi-a2-${ce.idx}-${lvl}"><option value="">— (or +2 to first) —</option>${ABILS.map((a) => `<option value="${a}" ${pick.a2 === a ? "selected" : ""}>${ABIL_LABEL[a]}</option>`).join("")}</select></div>`
    }</div>`;
  }

  // The rest of building a class to a level above 1: subclass (if reached),
  // any further choices it grants along the way, ASI-or-feat, and a
  // read-only rundown of everything else gained.
  function renderLeveledClassExtras(ce) {
    let html = "";
    if (hasSubclassChoice(ce)) {
      html += `<h3 class="spacer">${esc(ce.classData.name)} archetype (level ${ce.classData.subclassLevel})</h3>${ce.classData.subclasses
        .map(
          (s, si) =>
            `<label class="panel" style="cursor:pointer;margin-bottom:6px"><input type="radio" name="subclass-${ce.idx}" value="${si}" ${(ce.entry.subclassIdx ?? 0) === si ? "checked" : ""}> <strong>${esc(s.name)}</strong><p class="muted cc-choice-description">${esc(s.description)}</p></label>`,
        )
        .join("")}`;
    }
    for (const entry of extraChoiceEntries(ce)) {
      html += `<h3 class="spacer">Level ${entry.level} — ${esc(entry.choice.label.replace(/([A-Z])/g, " $1").trim())}</h3>${entry.choice.options
        .map(
          (o, oi) =>
            `<label class="panel" style="cursor:pointer;margin-bottom:6px"><input type="radio" name="extra-${ce.idx}-${entry.key}" value="${oi}" ${ce.entry.extraChoicePicks[entry.key] === oi ? "checked" : ""}> <strong>${esc(o.name)}</strong><p class="muted cc-choice-description">${esc(o.description)}</p></label>`,
        )
        .join("")}`;
    }
    const asiLevels = asiLevelsToShow(ce);
    if (asiLevels.length) {
      html += `<h3 class="spacer">Ability score improvements</h3>${asiLevels.map((lvl) => renderAsiOrFeat(ce, lvl)).join("")}`;
    }
    const scales = scaleValueSummaries(ce);
    if (scales.length) html += `<h3 class="spacer">Class resources at level ${ce.entry.level}</h3><p class="muted">${scales.map((s) => `${esc(s.title)}: ${esc(String(s.value))}`).join(" · ")}</p>`;
    const higher = higherLevelFeatures(ce);
    if (higher.length) html += `<h3 class="spacer">Features gained by level ${ce.entry.level}</h3>${higher.map((f) => `<details><summary>Lv${f.level} ${esc(f.name)}</summary>${ruleDescription(f.description)}</details>`).join("")}`;
    return html;
  }

  function renderClassSlot(idx) {
    const entry = draft.classes[idx];
    const ce = classEntries().find((c) => c.idx === idx);
    const takenElsewhere = new Set(draft.classes.filter((e, i) => i !== idx && e.classIdx != null).map((e) => e.classIdx));
    return `<div class="panel spacer">${idx > 0 ? `<div class="row between">${btn("Remove this class", `remove-class-${idx}`, "danger")}</div>` : ""}<div class="grid two">${data.classes
      .map(
        (cl, i) =>
          `<label class="panel" style="cursor:pointer;${takenElsewhere.has(i) ? "opacity:.4" : ""}"><input type="radio" name="class-${idx}" value="${i}" ${entry.classIdx === i ? "checked" : ""} ${takenElsewhere.has(i) ? "disabled" : ""}> <strong>${esc(cl.name)}</strong><p class="muted">Hit die ${esc(cl.hitDie)} · ${classSaves(cl).length ? 'Save proficiencies ' + classSaves(cl).join('/') : 'No listed save proficiencies'}${cohortRules(cl) ? ' · Captain cohort' : ''}</p></label>`,
      )
      .join("")}</div>${
      ce
        ? `<label style="max-width:160px">${esc(ce.classData.name)} level<input name="classlevel-${idx}" type="number" min="1" max="20" value="${entry.level}"></label><div class="spacer">${
            idx === 0
              ? cohortRules(ce.classData)
                ? `<h3>Captain cohort</h3><p>${esc(ce.classData.description)}</p>
                  <p>Fixed skills: ${esc(cohortRules(ce.classData).skills.join(', ') || 'None listed')}</p>
                  <p class="muted">Cohort features are listed by the Captain level that unlocks them.</p>`
                : `<h3>Skill proficiencies</h3><p class="muted">Choose ${ce.classData.skillChoice?.count || 0}.</p><div class="row">${(ce.classData.skillChoice?.options || [])
                  .map(
                    (s) =>
                      `<label style="display:inline-flex;gap:6px;align-items:center;width:auto"><input type="checkbox" name="skill" value="${esc(s)}" ${entry.skillPicks.includes(s) ? "checked" : ""}> ${esc(s)}</label>`,
                  )
                  .join("")}</div>`
              : ""
          }${ce.classData.choices
              .map(
                (ch, ci) =>
                  `<h3 class="spacer">${esc(ch.label.replace(/([A-Z])/g, " $1").trim())}</h3>${ch.options
                    .map(
                      (o, oi) =>
                        `<label class="panel" style="cursor:pointer;margin-bottom:6px"><input type="radio" name="classchoice-${idx}-${ci}" value="${oi}" ${entry.classChoicePicks[ci] === oi ? "checked" : ""}> <strong>${esc(o.name)}</strong><p class="muted cc-choice-description">${esc(o.description)}</p></label>`,
                    )
                    .join("")}`,
              )
              .join("")}<h3 class="spacer">Level 1 features</h3>${ce.classData.level1Features.map((f) => `<details><summary>${esc(f.name)}</summary>${ruleDescription(f.description)}</details>`).join("")}${renderLeveledClassExtras(ce)}</div>`
        : ""
    }</div>`;
  }

  function renderSpellPicker(ce, info) {
    // spellLibrary records carry the 2014 SRD class lists where that source
    // has them. Valda entries do not expose an equivalent structured list,
    // so they stay available in an explicitly-labelled optional section
    // instead of being incorrectly assigned to a class or silently lost.
    const eligible = (predicate) => spellLibrary.filter((s) => predicate(s) && (s.classes || []).includes(ce.classData.name));
    const unclassified = (predicate) => spellLibrary.filter((s) => predicate(s) && !(s.classes || []).length);
    const cantrips = eligible((s) => s.level === 0);
    const known = eligible((s) => s.level >= 1 && s.level <= info.maxSlotLevel);
    const checklist = (list, picks, name, cap) =>
      `<div class="spellsearch"><input type="search" aria-label="Filter spells by name" placeholder="Filter by name…" data-filter-for="${name}"></div><div class="grid two" data-checklist="${name}">${list
        .map(
          (s) =>
            `<div class="cc-spell-choice" data-spell-name="${esc(s.name.toLowerCase())}">
              <label><input type="checkbox" name="${name}" value="${esc(s.name)}" aria-label="Choose ${esc(s.name)}" ${picks.includes(s.name) ? "checked" : ""}></label>
              <details><summary>${esc(s.name)} <small class="muted">(${s.level === 0 ? "cantrip" : "lvl " + s.level})</small></summary>
              ${spellDescription(s)}</details></div>`,
        )
        .join("")}</div><p class="muted" data-spell-count="${name}" aria-live="polite">Chosen ${picks.length} / ${cap}.</p>`;
    const picker = (predicate, picks, name, cap) => {
      const filtered = eligible(predicate);
      const unknown = ["Warmage", "Witch", "Necromancer"].includes(ce.classData.name) ? [] : unclassified(predicate);
      return checklist(filtered, picks, name, cap) + (unknown.length
        ? `<details class="spacer"><summary class="muted">${unknown.length} unclassified Valda spell${unknown.length === 1 ? "" : "s"} (optional)</summary><p class="muted">These imported spells have no source class-list metadata, so they are not included in the SRD class filter.</p>${checklist(unknown, picks, name, cap)}</details>`
        : "");
    };
    if (info.kind === "ritual") {
      const level = ce.entry.level;
      const starting = spellLibrary.filter(spell => investigatorRitual(spell, 1, true));
      const learned = spellLibrary.filter(spell => investigatorRitual(spell, level));
      return `<div class="panel spacer"><h3>Investigator grimoire</h3>
        <p class="muted">Grimoire spells are cast as rituals without spell slots.</p>
        <h4>Starting rituals (choose 4)</h4>
        ${checklist(starting, ce.entry.startingRituals, `starting-ritual-${ce.idx}`, 4)}
        ${level > 1 ? `<h4>Additional Investigator rituals (choose ${level - 1}, up to level ${investigatorRitualLevel(level)})</h4>
          ${checklist(learned, ce.entry.learnedRituals, `learned-ritual-${ce.idx}`, level - 1)}` : ''}</div>`;
    }
    return `<div class="panel spacer"><h3>${esc(ce.classData.name)} (level ${ce.entry.level}) — ${info.mode === "prepared" ? "prepared spells" : "spells known"}</h3>${
      info.cantripCount ? `<h4>Cantrips (choose ${info.cantripCount})</h4>${picker((s) => s.level === 0, ce.entry.cantripPicks, `cantrip-${ce.idx}`, info.cantripCount)}` : ""
    }${info.spellCount ? `<h4 class="spacer">${info.mode === "prepared" ? "Prepared" : "Known"} spells, level 1–${info.maxSlotLevel} (choose ${info.spellCount})</h4>${picker((s) => s.level >= 1 && s.level <= info.maxSlotLevel, ce.entry.spellPicks, `spell-${ce.idx}`, info.spellCount)}` : ""}</div>`;
  }

  function renderStep(stepsList) {
    const name = stepsList[step];
    if (name === "basics") {
      const pool = activeScorePool();
      const usedIdx = new Set(Object.values(draft.scoreAssignedIdx).filter((i) => i != null));
      return `<label>Character name<input name="name" value="${esc(draft.name)}" maxlength="60" required></label>${
        viewer.isAdmin
          ? `<label>Player<select name="player">${["", ...residents].map((r) => `<option value="${esc(r)}" ${draft.player === r ? "selected" : ""}>${r ? esc(r) : "— choose —"}</option>`).join("")}</select></label>`
          : ""
      }<p class="muted spacer">Set each class's level on the Class step (add a second class there to multiclass).</p><div class="row spacer"><label style="width:auto"><input type="radio" name="scoremethod" value="standard" ${draft.scoreMethod === "standard" ? "checked" : ""}> Standard array</label><label style="width:auto"><input type="radio" name="scoremethod" value="roll" ${draft.scoreMethod === "roll" ? "checked" : ""}> Roll (4d6, drop lowest)</label><label style="width:auto"><input type="radio" name="scoremethod" value="manual" ${draft.scoreMethod === "manual" ? "checked" : ""}> Enter my own scores</label></div>${
        draft.scoreMethod === "roll"
          ? `<div class="row spacer" style="align-items:center">${btn(draft.rolledScores.length ? "Reroll all" : "Roll scores", "roll-scores", "gold")}${
              draft.rolledScores.length
                ? `<p class="muted">${draft.rolledScores.map((v, i) => `${v} (${draft.rollDetails[i].slice(1).join("+")}, dropped ${draft.rollDetails[i][0]})`).join(" · ")}</p>`
                : `<p class="muted">Roll six sets of 4d6, drop the lowest die each time, then assign the totals below.</p>`
            }</div>`
          : draft.scoreMethod === "manual"
            ? `<p class="muted spacer">Enter six base scores from 1 to 30. Repeated scores are allowed.</p>`
            : `<p class="muted spacer">Assign each of these six scores to an ability once.</p>`
      }<div class="grid cc-abilities">${ABILS.map((a) => {
        if (draft.scoreMethod === "manual") {
          return `<label>${ABIL_LABEL[a]}<input name="score-${a}" type="number" min="1" max="30" step="1" inputmode="numeric" value="${esc(draft.scores[a] ?? "")}" required></label>`;
        }
        const selected = draft.scoreAssignedIdx[a];
        const options = pool
          .map((v, i) => ({ v, i }))
          .filter(({ i }) => i === selected || !usedIdx.has(i));
        return `<label>${ABIL_LABEL[a]}<select name="score-${a}" ${pool.length ? "" : "disabled"}><option value="">—</option>${options.map(({ v, i }) => `<option value="${i}" ${selected === i ? "selected" : ""}>${v}</option>`).join("")}</select></label>`;
      }).join("")}</div>`;
    }
    if (name === "race") {
      return `<div class="grid two">${data.races
        .map(
          (r, i) =>
            `<label class="panel" style="cursor:pointer"><input type="radio" name="race" value="${i}" ${draft.raceIdx === i ? "checked" : ""}> <strong>${esc(r.name)}</strong><p class="muted cc-choice-description">${esc(r.description)}</p><p class="muted">Speed ${r.speed} ft${r.darkvision ? " · Darkvision " + r.darkvision + " ft" : ""}${Object.keys(r.abilityFixed).length ? " · " + Object.entries(r.abilityFixed).map(([k, v]) => ABIL_LABEL[k] + " " + signed(v)).join(", ") : ""}${r.abilityChoicePoints ? ` · +1 to ${r.abilityChoicePoints} ${r.abilityChoicePoints === 1 ? "ability" : "abilities"} of choice` : ""}</p></label>`,
        )
        .join("")}</div>${
        race()?.abilityChoicePoints
          ? `<div class="spacer">${Array.from({ length: race().abilityChoicePoints }, (_, i) => `<label>Bonus ability ${i + 1}<select name="racechoice-${i}">${["", ...ABILS.filter((a) => !(race().abilityFixed || {})[a])].map((a) => `<option value="${a}" ${draft.raceChoicePicks[i] === a ? "selected" : ""}>${a ? ABIL_LABEL[a] : "— choose —"}</option>`).join("")}</select></label>`).join("")}</div>`
          : ""
      }${race() && race().traits.length ? `<div class="spacer"><h3>Traits</h3>${race().traits.map((t) => `<p><strong>${esc(t.name)}.</strong> ${esc(t.description)}</p>`).join("")}</div>` : ""}${(race()?.choices || [])
        .map(
          (ch, ci) =>
            `<h3 class="spacer">${esc(ch.label)}</h3>${ch.options
              .map(
                (o, oi) =>
                  `<label class="panel" style="cursor:pointer;margin-bottom:6px"><input type="radio" name="racefeaturechoice-${ci}" value="${oi}" ${draft.raceFeatureChoicePicks[ci] === oi ? "checked" : ""}> <strong>${esc(o.name)}</strong><p class="muted cc-choice-description">${esc(o.description)}</p></label>`,
              )
              .join("")}`,
        )
        .join("")}`;
    }
    if (name === "class") {
      return `${draft.classes.map((_, idx) => renderClassSlot(idx)).join("")}${
        draft.classes.length < MAX_CLASSES && draft.classes[draft.classes.length - 1].classIdx != null
          ? btn("+ Add a second class (multiclass)", "add-class", "gold")
          : ""
      }`;
    }
    if (name === "spells") {
      return casterEntries()
        .map((ce) => renderSpellPicker(ce, casterInfo(ce)))
        .join("") || '<p class="muted">No spellcasting classes chosen.</p>';
    }
    if (name === "background") {
      return `<div class="grid two">${data.backgrounds
        .map(
          (b, i) =>
            `<label class="panel" style="cursor:pointer"><input type="radio" name="background" value="${i}" ${draft.backgroundIdx === i ? "checked" : ""}> <strong>${esc(b.name)}</strong><p class="muted cc-choice-description">${esc(b.description)}</p><p class="muted">Skills: ${b.skillsFixed.join(", ") || "—"}${b.tools.length ? " · Tools: " + b.tools.join(", ") : ""}</p></label>`,
        )
        .join("")}</div>${background()?.feature ? `<div class="spacer"><h3>${esc(background().feature.name)}</h3><p class="muted">${esc(background().feature.description)}</p></div>` : ""}`;
    }
    if (name === "equipment") {
      return equipmentBundles()
        .map((b) =>
          b.bundle.choice
            ? `<div class="panel spacer"><p class="muted">From ${esc(b.source)} — choose one</p>${b.bundle.options
                .map(
                  (opt, oi) =>
                    `<label style="display:block;margin-bottom:6px"><input type="radio" name="equip-${b.key}" value="${oi}" ${(draft.equipmentPicks[b.key] ?? 0) === oi ? "checked" : ""}> ${opt.map((l) => `${esc(l.name)}${l.quantity > 1 ? " ×" + l.quantity : ""}`).join(", ")}</label>`,
                )
                .join("")}</div>`
            : `<div class="panel spacer"><p class="muted">From ${esc(b.source)}</p><p>${b.bundle.options[0].map((l) => `${esc(l.name)}${l.quantity > 1 ? " ×" + l.quantity : ""}`).join(", ")}</p></div>`,
        )
        .join("") + `<div class="panel spacer"><h3>Starting weapons</h3>
          ${startingWeaponState().choices.map(choice => `<label>${esc(choice.label)}
            <select name="weapon-${choice.id}">
              ${choice.optional ? '<option value="">Keep current equipment</option>' : ''}
              ${[...choice.weapons].sort((a, b) => Number(b.trained) - Number(a.trained) || a.name.localeCompare(b.name))
                .map(weapon => `<option value="${esc(weapon.name)}"${weapon.name === choice.selected ? " selected" : ""}>
                  ${esc(weapon.name)}${weapon.trained ? ' · Proficient' : ''}</option>`).join('')}
            </select></label>`).join('')}
        </div>`;
    }
    // review
    const scores = finalScores();
    const r = race(), b = background();
    const entries = classEntries();
    const hpMax = computeHpMax(scores);
    const prof = 2 + Math.floor((totalLevel() - 1) / 4);
    const ac = 10 + mod(scores.dex || 10) + (chosenEquipmentLines().some((l) => /shield/i.test(l.name)) ? 2 : 0);
    const classLabel =
      entries.length === 1
        ? entries[0].subclassData
          ? `${esc(entries[0].classData.name)} (${esc(entries[0].subclassData.name)})`
          : esc(entries[0].classData.name)
        : entries.map((ce) => `${esc(ce.classData.name)} ${ce.entry.level}`).join(" / ");
    const allHigher = entries.flatMap((ce) => higherLevelFeatures(ce).map((f) => ({ ...f, cls: ce.classData.name })));
    const allScales = entries.flatMap((ce) => scaleValueSummaries(ce));
    const spellPicks = finalSpellPicks();
    const slots = characterSpellSlots(classEntries());
    return `<div class="grid two"><div><h3>${esc(draft.name || "Unnamed")}</h3><p class="muted">${esc(r.name)} ${classLabel} · Level ${totalLevel()} · ${esc(b.name)}</p><div class="row spacer" style="gap:14px">${ABILS.map((a) => `<span class="badge">${ABIL_LABEL[a]} ${scores[a] || 10} (${signed(mod(scores[a] || 10))})</span>`).join("")}</div><p class="spacer">HP ${hpMax} / ${hpMax} · AC ${ac} · Speed ${r.speed} ft · Proficiency ${signed(prof)}</p>${allScales.length ? `<p class="muted">${allScales.map((s) => `${esc(s.title)}: ${esc(String(s.value))}`).join(" · ")}</p>` : ""}${slots.length ? `<p class="muted">Spell slots: ${slots.map((s) => `Lv${s.level}×${s.max}`).join(" · ")}</p>` : ""}</div><div><h3>Skills</h3><p class="muted">${finalSkills().map((s) => `${esc(s)} ${signed(mod(scores[SKILL_ABILITY[s]] || 10) + prof)}`).join(" · ") || "None"}</p><h3 class="spacer">Equipment</h3><p class="muted">${chosenEquipmentLines().map((l) => `${esc(l.name)}${l.quantity > 1 ? " ×" + l.quantity : ""}`).join(", ") || "None"}</p>${allHigher.length ? `<h3 class="spacer">Features above level 1</h3><p class="muted">${allHigher.map((f) => `Lv${f.level} ${esc(f.name)}`).join(" · ")}</p>` : ""}${spellPicks.length ? `<h3 class="spacer">Spells</h3><p class="muted">${spellPicks.map((s) => esc(s.name)).join(", ")}</p>` : ""}</div></div>`;
  }

  function bindStep(stepsList) {
    const name = stepsList[step];
    if (name === "basics") {
      dialog.querySelector('[name="name"]').oninput = (e) => { draft.name = e.target.value; };
      const playerSel = dialog.querySelector('[name="player"]');
      if (playerSel) playerSel.onchange = (e) => (draft.player = e.target.value);
      dialog.querySelectorAll('[name="scoremethod"]').forEach(
        (r) =>
          (r.onchange = () => {
            draft.scoreMethod = r.value;
            draft.scoreAssignedIdx = {};
            draft.scores = {};
            render();
          }),
      );
      dialog.querySelector("#roll-scores")?.addEventListener("click", () => {
        rollAbilityScores();
        render();
      });
      for (const ability of ABILS) {
        const field = dialog.querySelector(`[name="score-${ability}"]`);
        if (draft.scoreMethod === "manual") {
          field.oninput = () => { draft.scores[ability] = field.value === "" ? undefined : field.valueAsNumber; };
        } else {
          field.onchange = () => {
            const index = field.value === "" ? undefined : Number(field.value);
            draft.scoreAssignedIdx[ability] = index;
            draft.scores[ability] = index == null ? undefined : activeScorePool()[index];
            render();
          };
        }
      }
    } else if (name === "race") {
      dialog.querySelectorAll('[name="race"]').forEach((r) => (r.onchange = () => { draft.raceIdx = Number(r.value); draft.raceChoicePicks = []; draft.raceFeatureChoicePicks = {}; render(); }));
      dialog.querySelectorAll('[name^="racechoice-"]').forEach((s) => (s.onchange = (e) => { draft.raceChoicePicks[Number(s.name.split("-")[1])] = e.target.value; }));
      dialog.querySelectorAll('[name^="racefeaturechoice-"]').forEach((r) => (r.onchange = () => (draft.raceFeatureChoicePicks[Number(r.name.slice("racefeaturechoice-".length))] = Number(r.value))));
    } else if (name === "class") {
      draft.classes.forEach((entry, idx) => {
        dialog.querySelectorAll(`[name="class-${idx}"]`).forEach(
          (r) =>
            (r.onchange = () => {
              Object.assign(entry, newClassEntry(), { classIdx: Number(r.value), level: entry.level || 1 });
              render();
            }),
        );
        const lvlInput = dialog.querySelector(`[name="classlevel-${idx}"]`);
        if (lvlInput) {
          const applyLevel = (e) => { entry.level = Math.max(1, Math.min(20, parseInt(e.target.value, 10) || 1)); };
          lvlInput.oninput = applyLevel;
          // Re-render on blur/Enter (not every keystroke) so subclass,
          // ASI, and spell pickers update to the new level without
          // yanking focus out from under someone still typing "10".
          lvlInput.onchange = (e) => { applyLevel(e); render(); };
        }
        if (idx === 0) {
          dialog.querySelectorAll('[name="skill"]').forEach(
            (cb) =>
              (cb.onchange = () => {
                const ce = classEntries().find((c) => c.idx === 0);
                const max = ce?.classData.skillChoice?.count || 0;
                const checked = [...dialog.querySelectorAll('[name="skill"]:checked')];
                if (checked.length > max) {
                  cb.checked = false;
                  return notify(`You can only choose ${max}.`);
                }
                entry.skillPicks = checked.map((c) => c.value);
              }),
          );
        }
        dialog.querySelectorAll(`[name^="classchoice-${idx}-"]`).forEach((r) => (r.onchange = () => (entry.classChoicePicks[Number(r.name.split("-")[2])] = Number(r.value))));
        dialog.querySelectorAll(`[name="subclass-${idx}"]`).forEach((r) => (r.onchange = () => { entry.subclassIdx = Number(r.value); entry.extraChoicePicks = {}; render(); }));
        dialog.querySelectorAll(`[name^="extra-${idx}-"]`).forEach((r) => (r.onchange = () => (entry.extraChoicePicks[r.name.slice(`extra-${idx}-`.length)] = Number(r.value))));
        const ce = classEntries().find((c) => c.idx === idx);
        if (ce) {
          asiLevelsToShow(ce).forEach((lvl) => {
            const modeRadios = dialog.querySelectorAll(`[name="asimode-${idx}-${lvl}"]`);
            const a1 = dialog.querySelector(`[name="asi-a1-${idx}-${lvl}"]`), a2 = dialog.querySelector(`[name="asi-a2-${idx}-${lvl}"]`);
            const featSel = dialog.querySelector(`[name="asifeat-${idx}-${lvl}"]`);
            modeRadios.forEach((r) => (r.onchange = () => { entry.asiPicks[lvl] = { mode: r.value }; render(); }));
            if (a1) a1.onchange = () => { entry.asiPicks[lvl] = { mode: "asi", a1: a1.value, a2: a2.value }; };
            if (a2) a2.onchange = () => { entry.asiPicks[lvl] = { mode: "asi", a1: a1.value, a2: a2.value }; };
            if (featSel) featSel.onchange = () => { entry.asiPicks[lvl] = { mode: "feat", featIdx: featSel.value === "" ? null : Number(featSel.value) }; render(); };
          });
        }
        dialog.querySelector(`#remove-class-${idx}`)?.addEventListener("click", () => {
          draft.classes.splice(idx, 1);
          render();
        });
      });
      dialog.querySelector("#add-class")?.addEventListener("click", () => {
        draft.classes.push(newClassEntry());
        render();
      });
    } else if (name === "spells") {
      casterEntries().forEach((ce) => {
        const info = casterInfo(ce);
        if (info.kind === "ritual") {
          bindSpellChecklist(`starting-ritual-${ce.idx}`, 4, ce.entry.startingRituals);
          bindSpellChecklist(`learned-ritual-${ce.idx}`, ce.entry.level - 1, ce.entry.learnedRituals);
        }
        if (info.cantripCount) bindSpellChecklist(`cantrip-${ce.idx}`, info.cantripCount, ce.entry.cantripPicks);
        if (info.spellCount) bindSpellChecklist(`spell-${ce.idx}`, info.spellCount, ce.entry.spellPicks);
      });
      dialog.querySelectorAll("[data-filter-for]").forEach((input) => {
        input.oninput = () => {
          const q = input.value.trim().toLowerCase();
          const list = input.closest(".spellsearch").nextElementSibling;
          list.querySelectorAll("[data-spell-name]").forEach((row) => {
            row.style.display = row.dataset.spellName.includes(q) ? "" : "none";
          });
        };
      });
    } else if (name === "background") {
      dialog.querySelectorAll('[name="background"]').forEach((r) => (r.onchange = () => { draft.backgroundIdx = Number(r.value); render(); }));
    } else if (name === "equipment") {
      dialog.querySelectorAll('[name^="equip-"]').forEach(radio => {
        radio.onchange = () => {
          draft.equipmentPicks[radio.name.slice(6)] = Number(radio.value);
          render();
        };
      });
      dialog.querySelectorAll('[name^="weapon-"]').forEach(select => {
        select.onchange = () => { draft.weaponPicks[select.name.slice(7)] = select.value; };
      });
    }
  }

  function bindSpellChecklist(name, cap, target) {
    const counters = dialog.querySelectorAll(`[data-spell-count="${name}"]`);
    dialog.querySelectorAll(`[name="${name}"]`).forEach(
      (cb) =>
        (cb.onchange = () => {
          const checked = [...dialog.querySelectorAll(`[name="${name}"]:checked`)];
          if (checked.length > cap) {
            cb.checked = false;
            return notify(`You can only choose ${cap}.`);
          }
          target.length = 0;
          target.push(...checked.map((c) => c.value));
          for (const counter of counters) counter.textContent = `Chosen ${target.length} / ${cap}.`;
        }),
    );
  }

  function validateStep(stepsList) {
    const name = stepsList[step];
    if (name === "basics") {
      if (!draft.name.trim()) return "Give your character a name.";
      if (viewer.isAdmin && !draft.player) return "Choose which player this character belongs to.";
      if (draft.scoreMethod === "manual") {
        return ABILS.every(ability => {
          const score = draft.scores[ability];
          return Number.isInteger(score) && score >= 1 && score <= 30;
        }) ? undefined : "Enter a whole number from 1 to 30 for each ability score.";
      }
      if (draft.scoreMethod === "roll" && draft.rolledScores.length !== 6) return "Roll your ability scores first.";
      const usedIdx = ABILS.map((a) => draft.scoreAssignedIdx[a]).filter((i) => i != null);
      if (usedIdx.length !== 6 || new Set(usedIdx).size !== 6) return `Assign all six ${draft.scoreMethod === "roll" ? "rolled" : "standard-array"} scores, each to a different ability.`;
    } else if (name === "race") {
      if (draft.raceIdx == null) return "Choose a race.";
      if (race().abilityChoicePoints && draft.raceChoicePicks.filter(Boolean).length !== race().abilityChoicePoints) return "Choose which abilities get your racial bonus.";
      for (let ci = 0; ci < (race().choices || []).length; ci++) {
        if (draft.raceFeatureChoicePicks[ci] == null) return `Make your ${race().choices[ci].label} choice.`;
      }
    } else if (name === "class") {
      if (draft.classes[0].classIdx == null) return "Choose a class.";
      if (totalLevel() > 20) return "Combined class levels can't exceed 20.";
      for (const ce of classEntries()) {
        if (ce.idx === 0 && (ce.entry.skillPicks || []).length !== (ce.classData.skillChoice?.count || 0)) {
          return `Choose ${ce.classData.skillChoice?.count || 0} skill${ce.classData.skillChoice?.count === 1 ? "" : "s"}.`;
        }
        if (ce.classData.choices.some((_, ci) => ce.entry.classChoicePicks[ci] == null)) return `Make ${ce.classData.name}'s class choice.`;
        for (const entry of extraChoiceEntries(ce)) {
          if (ce.entry.extraChoicePicks[entry.key] == null) {
            const first = dialog.querySelector(`[name="extra-${ce.idx}-${entry.key}"]`);
            first?.closest('label')?.scrollIntoView({ block: 'center' });
            return `Make your ${ce.classData.name} level ${entry.level} choice (${entry.choice.label}).`;
          }
        }
        for (const lvl of asiLevelsToShow(ce)) {
          const pick = ce.entry.asiPicks[lvl];
          if (!pick) return `Choose an ability score improvement or feat for ${ce.classData.name} level ${lvl}.`;
          if (pick.mode === "feat" && pick.featIdx == null) return `Choose a feat for ${ce.classData.name} level ${lvl}.`;
          if (pick.mode === "asi") {
            if (!pick.a1) return `Choose an ability score improvement for ${ce.classData.name} level ${lvl}.`;
            if (pick.a2 && pick.a2 === pick.a1) return `${ce.classData.name} level ${lvl}'s two ability bonuses must be different abilities.`;
          }
        }
      }
    } else if (name === "spells") {
      for (const ce of casterEntries()) {
        const info = casterInfo(ce);
        if (info.kind === "ritual") {
          const { startingRituals, learnedRituals, level } = ce.entry;
          if (startingRituals.length !== 4 || learnedRituals.length !== level - 1) return "Fill all Investigator grimoire choices.";
          if (new Set([...startingRituals, ...learnedRituals]).size !== level + 3) return "Choose different rituals for each grimoire slot.";
          if (!startingRituals.every(name => spellLibrary.some(spell => spell.name === name && investigatorRitual(spell, 1, true)))) {
            return "Choose four eligible starting rituals.";
          }
          const eligible = learnedRituals.map(name => spellLibrary.find(spell => spell.name === name))
            .sort((a, b) => (a?.level ?? 0) - (b?.level ?? 0));
          if (eligible.some((spell, index) => !investigatorRitual(spell, index + 2))) {
            return "Choose some lower-level rituals for the Investigator levels you already passed.";
          }
        }
        if (info.cantripCount && ce.entry.cantripPicks.length !== info.cantripCount) return `Choose ${info.cantripCount} cantrips for ${ce.classData.name}.`;
        if (info.spellCount && ce.entry.spellPicks.length !== info.spellCount) return `Choose ${info.spellCount} ${info.mode === "prepared" ? "prepared spells" : "spells known"} for ${ce.classData.name}.`;
      }
    } else if (name === "background") {
      if (draft.backgroundIdx == null) return "Choose a background.";
    }
    return null;
  }

  function buildCharacter() {
    const scores = finalScores();
    const r = race(), b = background();
    const entries = classEntries();
    const hpMax = computeHpMax(scores);
    const prof = 2 + Math.floor((totalLevel() - 1) / 4);
    const feats = chosenFeats();
    const saves = effectiveSaves(undefined, entries);
    const raceFeaturePicks = (r.choices || []).map((ch, ci) => ch.options[draft.raceFeatureChoicePicks[ci]]?.name).filter(Boolean);
    const cleanedHighlights = [
      ...finalSkills().map((s) => `${s} ${signed(mod(scores[SKILL_ABILITY[s]] || 10) + prof)}`),
      r.darkvision ? `Darkvision ${r.darkvision} ft` : "",
      saves.length ? `${saves.map((s) => s.toUpperCase()).join(" & ")} saving throws` : "",
      ...entries.flatMap((ce) => scaleValueSummaries(ce)).map((s) => `${s.title} ${s.value}`),
      ...feats.map((f) => `Feat: ${f.name}`),
      ...raceFeaturePicks,
    ].filter(Boolean);
    const classLabel =
      entries.length === 1
        ? entries[0].subclassData
          ? `${entries[0].classData.name} (${entries[0].subclassData.name})`
          : entries[0].classData.name
        : entries.map((ce) => ce.classData.name).join(" / ");
    return {
      character: {
        name: draft.name.trim(),
        player: draft.player,
        race: r.name,
        background: b.name,
        class: classLabel,
        level: totalLevel(),
        // Keep the machine-readable class history alongside the display
        // label. The sheet can use this for a real level-up flow later;
        // parsing "Wizard (Evoker) / Fighter" back out of prose would be
        // brittle and loses multiclass levels.
        progression: {
          classes: entries.map((ce) => ({
            identifier: ce.classData.identifier,
            name: ce.classData.name,
            level: ce.entry.level,
            subclass: ce.subclassData ? ce.subclassData.name : null,
          })),
        },
        hp: `${hpMax} / ${hpMax}`,
        speed: String(r.speed),
        // The API expects uppercase ability keys (STR/DEX/...); everything
        // in this module works in Foundry's own lowercase (str/dex/...) —
        // convert only at the boundary.
        stats: Object.fromEntries(ABILS.map((a) => [a.toUpperCase(), scores[a] || 10])),
        highlights: cleanedHighlights,
        // Only Darkvision comes from race data here — Blindsight/
        // Tremorsense/Truesight are rare enough (mostly monster or
        // high-level class features) that the DM or player fills those in
        // by hand on the sheet rather than the creator trying to derive
        // them from race/class/feat data.
        senses: { darkvision: r.darkvision || 0, blindsight: 0, tremorsense: 0, truesight: 0 },
        // Race data uses Foundry's own abbreviations ('sm'/'med'); every
        // race in this compendium is one of those two, but fall back to
        // Medium for anything unrecognized rather than send junk.
        size: { sm: "Small", med: "Medium", lg: "Large" }[r.size] || "Medium",
        skillProficiencies: finalSkills(),
        saveProficiencies: saves,
        // Home opens this creator with campaignIds: [] so a personal
        // character is not quietly added to whichever campaign happens to
        // be active in the current session. The Table leaves this undefined
        // and therefore adds a new PC to its active campaign as usual.
        ...(Array.isArray(viewer.campaignIds) ? { campaignIds: viewer.campaignIds } : {}),
      },
      inventory: {
        currency: { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 },
        hpMax,
        spellSlots: characterSpellSlots(classEntries()),
        items: chosenEquipmentLines().map(line => ({
          name: line.name,
          description: line.description ?? "",
          ...(line.category ? { category: line.category } : {}),
          quantity: line.quantity || 1,
          weight: line.weight || 0,
          value: line.value || 0,
        })),
        spells: finalSpellPicks().map(spell => ({ ...spell })),
      },
    };
  }

  function create() {
    const name = viewer.saveCharacter(buildCharacter(), Boolean(randomMode));
    if (!randomMode) viewer.saveDraft?.(null);
    if (dialog.open) dialog.close();
    viewer.onCreated?.();
    notify(`${name} is ready.`);
  }

  function fillRandomDraft(mode) {
    const safe = mode === "safe";
    const randomIndex = size => Math.floor(Math.random() * size);
    const pick = values => values[randomIndex(values.length)];
    const shuffled = values => {
      const result = [...values];
      for (let i = result.length - 1; i > 0; i--) {
        const j = randomIndex(i + 1);
        [result[i], result[j]] = [result[j], result[i]];
      }
      return result;
    };
    const safeSpecies = ["Human", "Hill Dwarf", "High Elf", "Lightfoot Halfling", "Half-Orc"];
    const safeClasses = {
      Barbarian: ["str", "con", "dex"],
      Fighter: ["str", "con", "dex"],
      Monk: ["dex", "wis", "con"],
      Rogue: ["dex", "con", "wis"],
      Warlock: ["cha", "con", "dex"]
    };
    const indices = (list, allowed) => list.flatMap((value, index) =>
      !safe || allowed.includes(value.name) ? [index] : []);
    draft.raceIdx = pick(indices(data.races, safeSpecies));
    draft.backgroundIdx = randomIndex(data.backgrounds.length);
    const entry = draft.classes[0];
    entry.classIdx = pick(indices(data.classes, Object.keys(safeClasses)));
    entry.level = requestedLevel ?? (safe ? 1 : randomIndex(20) + 1);

    const species = race(), cls = data.classes[entry.classIdx];
    draft.name = `${pick(["Alden", "Bryn", "Cora", "Dain", "Eira", "Finn", "Iris", "Jory", "Kael", "Lark", "Mira", "Orin", "Rowan", "Tamsin", "Vesper"])} ${pick(["Ashbrook", "Brightwater", "Copperleaf", "Dawntrail", "Emberfall", "Frostvale", "Ironwood", "Moonridge", "Ravenhill", "Stonewind", "Thornfield", "Willowmere"])}`;
    if (!safe) {
      draft.scoreMethod = "roll";
      rollAbilityScores();
    }
    const priorities = safe ? safeClasses[cls.name] : [];
    const abilityOrder = [...priorities, ...shuffled(ABILS.filter(ability => !priorities.includes(ability)))];
    const scorePool = activeScorePool();
    abilityOrder.forEach((ability, index) => {
      draft.scoreAssignedIdx[ability] = index;
      draft.scores[ability] = scorePool[index];
    });

    const bonusOptions = abilityOrder.filter(ability => !(ability in (species.abilityFixed ?? {})));
    draft.raceChoicePicks = bonusOptions.slice(0, species.abilityChoicePoints ?? 0);
    (species.choices ?? []).forEach((choice, index) => {
      draft.raceFeatureChoicePicks[index] = randomIndex(choice.options.length);
    });
    const fixedSkills = new Set([...(species.skillsFixed ?? []), ...(background().skillsFixed ?? [])]);
    const skills = shuffled(cls.skillChoice?.options ?? []);
    entry.skillPicks = [...skills.filter(skill => !fixedSkills.has(skill)), ...skills.filter(skill => fixedSkills.has(skill))]
      .slice(0, cls.skillChoice?.count ?? 0);
    cls.choices.forEach((choice, index) => {
      entry.classChoicePicks[index] = randomIndex(choice.options.length);
    });
    if (hasSubclassChoice(classEntries()[0])) entry.subclassIdx = randomIndex(cls.subclasses.length);
    const ce = classEntries()[0];
    for (const choice of extraChoiceEntries(ce)) {
      entry.extraChoicePicks[choice.key] = randomIndex(choice.choice.options.length);
    }
    for (const level of asiLevelsToShow(ce)) {
      const scores = finalScores();
      const available = shuffled(ABILS.filter(ability => scores[ability] < 20));
      const double = available.find(ability => scores[ability] <= 18);
      if (double) entry.asiPicks[level] = { mode: "asi", a1: double };
      else if (available.length > 1) entry.asiPicks[level] = { mode: "asi", a1: available[0], a2: available[1] };
      else entry.asiPicks[level] = { mode: "feat", featIdx: featLibrary.findIndex(feat => feat.name === "Tough") };
    }

    const caster = casterInfo(ce);
    if (caster?.kind === "ritual") {
      entry.startingRituals = shuffled(spellLibrary.filter(spell => investigatorRitual(spell, 1, true)))
        .slice(0, 4).map(spell => spell.name);
      const picked = new Set(entry.startingRituals);
      for (let level = 2; level <= entry.level; level++) {
        const spell = shuffled(spellLibrary.filter(spell => !picked.has(spell.name) && investigatorRitual(spell, level)))[0];
        if (!spell) break;
        entry.learnedRituals.push(spell.name);
        picked.add(spell.name);
      }
    } else if (caster) {
      function chooseSpells(matchesLevel, count) {
        const candidates = spellLibrary.filter(matchesLevel);
        const classList = shuffled(candidates.filter(spell => spell.classes?.includes(cls.name)));
        const unclassified = shuffled(candidates.filter(spell => !spell.classes?.length));
        return [...classList, ...unclassified].slice(0, count).map(spell => spell.name);
      }
      entry.cantripPicks = chooseSpells(spell => spell.level === 0, caster.cantripCount);
      entry.spellPicks = chooseSpells(spell => spell.level >= 1 && spell.level <= caster.maxSlotLevel, caster.spellCount);
    }
    for (const bundle of equipmentBundles()) draft.equipmentPicks[bundle.key] = randomIndex(bundle.bundle.options.length);
    for (const [index, title] of STEPS().entries()) {
      step = index;
      const error = validateStep(STEPS());
      if (error) throw Error(`Unable to generate ${title}: ${error}`);
    }
  }

  if (randomMode) {
    fillRandomDraft(randomMode);
    create();
  } else {
    render();
  }
}
