'use strict';

/* global S, M, SVC, h, icon, call, api, ask, toast, promptText, plural, siteProfil, vueSimulation, lacherPinceau, fermerDetailJour, cacherSurvol */
// Onglet « Planning » : agents du site par équipe, semaine du lundi au
// dimanche avec un code par jour (repos, CP, maladie…), notes de la semaine,
// synthèse mensuelle par agent et gestion de la liste des agents.

// Équipes : les services du site (CPTP : matin et soir), puis responsables et autres.
const PLAN_EQUIPES = [];
const heuresEquipe = (d) => d.horaires.replace(/\s*-\s*/, d.id === 'nuit' ? ' → ' : '-');
function majPlanEquipes() {
  // Une équipe retirée du site reste affichée tant qu'un agent y est rangé.
  const svcs = M.SERVICES_TOUS.filter((d) => M.SERVICES.some((x) => x.id === d.id) || planState.agents.some((a) => a.equipe === d.id));
  PLAN_EQUIPES.splice(0, PLAN_EQUIPES.length,
    ...svcs.map((d) => ({ id: d.id, label: SVC[d.id].label, heures: heuresEquipe(SVC[d.id]), couleur: () => SVC[d.id].couleur })),
    { id: 'responsables', label: 'Responsables', heures: '', couleur: () => '#0f766e' },
    { id: 'autres', label: 'Autres', heures: '', couleur: () => '#64748b' });
}
// Rôles des agents (rôle habituel ; ponctuellement un autre en simulation).
const ROLES = [
  { id: 'Pelliste', court: 'P', couleur: '#8e6cef' },
  { id: 'Chauffeur', court: 'C', couleur: '#f28c38' },
  { id: 'Agent de quai', court: 'Q', couleur: '#3fb8c9' },
];
// Couleurs choisies par le site (petit bouton palette en bas à droite du planning).
const ROLES_DEFAUT = Object.fromEntries(ROLES.map((x) => [x.id, x.couleur]));
function majRolesCouleurs(c) {
  planState.rolesCouleurs = c || {};
  for (const x of ROLES) x.couleur = planState.rolesCouleurs[x.id] || ROLES_DEFAUT[x.id];
}
const roleInfo = (r) => ROLES.find((x) => x.id === r) || (r ? { id: r, court: r.slice(0, 1).toUpperCase(), couleur: '#94a3b8' } : null);
// Rôles d'un agent, l'habituel en premier (un agent peut en tenir plusieurs).
const rolesDe = (a) => (a.roles && a.roles.length ? a.roles : a.role ? [a.role] : []);
// Couleur d'un agent selon ses rôles (violet pelliste, orange chauffeur,
// turquoise agent de quai) ; plusieurs rôles → dégradé « arc-en-ciel ».
function fondRoles(a) {
  const c = rolesDe(a).map((r) => roleInfo(r).couleur);
  return c.length > 1 ? `linear-gradient(110deg, ${c.map((x, i) => `${x} ${Math.round((i / (c.length - 1)) * 100)}%`).join(', ')})` : c[0] || '';
}
const titreRoles = (a) => (rolesDe(a).length > 1 ? `${rolesDe(a).join(', ')} (habituel : ${a.role})` : rolesDe(a)[0] || '');
const pastillesRoles = (a) => (rolesDe(a).length ? h('i', { class: `sim-role${rolesDe(a).length > 1 ? ' multi' : ''}`, style: { '--fond': fondRoles(a) }, title: titreRoles(a) }) : null);
function setRoles(a, roles) {
  a.role = roles[0] || undefined;
  a.roles = roles.length > 1 ? roles : undefined;
}
// Petit menu des rôles d'un agent (onglet Agents) : cocher / décocher, ★ = habituel.
let rolesPop = null;
function menuRoles(bouton, a, enregistrer) {
  if (rolesPop) rolesPop.remove();
  const liste = rolesDe(a);
  rolesPop = h('div', { class: 'plan-pop roles-pop', role: 'dialog' },
    h('div', { class: 'pop-titre' }, h('b', {}, a.nom), h('span', { class: 'muted' }, ' · rôles')),
    ROLES.map((x) => {
      const on = liste.includes(x.id);
      const habituel = liste[0] === x.id;
      return h('div', { class: `roles-ligne${on ? ' on' : ''}`, style: { '--c': x.couleur } },
        h('button', { class: 'roles-coche', onclick: () => {
          setRoles(a, on ? liste.filter((r) => r !== x.id) : [...liste, x.id]);
          rolesPop.remove(); rolesPop = null; enregistrer();
        } }, h('i', {}, on ? icon('check', 12) : null), h('i', { class: 'sim-role', style: { '--c': x.couleur } }), x.id),
        on && liste.length > 1 ? h('button', { class: `roles-hab${habituel ? ' on' : ''}`, title: habituel ? 'Rôle habituel' : 'En faire le rôle habituel', disabled: habituel, onclick: () => {
          setRoles(a, [x.id, ...liste.filter((r) => r !== x.id)]);
          rolesPop.remove(); rolesPop = null; enregistrer();
        } }, habituel ? '★ habituel' : '☆') : null);
    }));
  document.body.append(rolesPop);
  const r = bouton.getBoundingClientRect();
  rolesPop.style.width = '230px';
  rolesPop.style.left = `${Math.max(8, Math.min(window.innerWidth - 238, r.left))}px`;
  rolesPop.style.top = `${r.bottom + 4 + rolesPop.offsetHeight < window.innerHeight ? r.bottom + 4 : r.top - rolesPop.offsetHeight - 4}px`;
  setTimeout(() => document.addEventListener('mousedown', function dehors(e) {
    if (!rolesPop || rolesPop.contains(e.target)) return;
    rolesPop.remove(); rolesPop = null;
    document.removeEventListener('mousedown', dehors);
  }), 0);
}

// Codes du planning. `absence` : l'agent n'est pas là (compte dans « Agents absents »).
// `signale` : l'agent est là mais apparaît aussi dans « Agents absents » (retard).
const PLAN_CODES_BASE = [
  { code: 'R', label: 'Repos', couleur: '#94a3b8', absence: true },
  { code: 'CP', label: 'Congés payés', couleur: '#1baf7a', absence: true },
  { code: 'MAL', label: 'Maladie', couleur: '#e34948', absence: true },
  { code: 'ABS', label: 'Absence', couleur: '#eb6834', absence: true },
  { code: 'CN', label: 'Naissance', couleur: '#e87ba4', absence: true },
  { code: 'FOR', label: 'Formation', couleur: '#4a3aa7', absence: true },
  { code: 'RET', label: 'Retard', couleur: '#d9480f', signale: true },
  { code: 'HS', label: 'Heures supp', couleur: '#0b7285' },
  { code: 'VM', label: 'Visite médicale', couleur: '#2a78d6' },
  { code: 'INT', label: 'Intempéries', couleur: '#5b6b7f', absence: true },
  { code: 'T', label: 'Travaille (WE)', couleur: '#0f766e' },
  { code: 'H', label: 'Horaire / note', couleur: '#eda100' },
];
// Codes affichés : ceux de base, précisés ou complétés par ceux du site
// (onglet « Codes » : abréviations du classeur comme PAT, AT, APM…).
const PLAN_CODES = [];
function majPlanCodes() {
  const site = planState.codes || [];
  const base = PLAN_CODES_BASE.map((c) => ({ ...c, ...(site.find((x) => x.code === c.code) || {}), base: true }));
  const autres = site.filter((x) => !PLAN_CODES_BASE.some((c) => c.code === x.code));
  PLAN_CODES.splice(0, PLAN_CODES.length, ...base.slice(0, -1), ...autres, base[base.length - 1]); // « H » en dernier
}
// Code inconnu (ajouté par un autre poste, retiré depuis) : affiché tel quel.
const planCode = (c) => PLAN_CODES.find((x) => x.code === c) || (c ? { code: c, label: c, couleur: '#868e96' } : undefined);
// Couleurs proposées pour les repères et les cases (celles du classeur Excel).
const PLAN_COULEURS = ['#ffff00', '#ffff99', '#ffc000', '#ff0000', '#92d050', '#99ff33', '#00b0f0', '#b8cce4', '#cc00ff', '#f078df', '#21dfbf', '#f4b183'];
// Heures supplémentaires : 1 → « +1h », 3.5 → « +3h30 ».
const fmtHs = (n) => `+${Math.floor(n)}h${Math.round((n % 1) * 60) ? String(Math.round((n % 1) * 60)).padStart(2, '0') : ''}`;
// « 2 », « 3h30 », « 1,5 » → nombre d'heures (null si illisible).
function lireHs(t) {
  const x = String(t || '').trim().replace(/^\+/, '');
  if (!x) return null;
  const m = /^(\d{1,2})\s*h\s*(\d{1,2})?$/i.exec(x);
  if (m) return Number(m[1]) + (m[2] ? Number(m[2]) / 60 : 0);
  const n = Number(x.replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
}
const JOURS_COURTS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

const planState = { dispo: (() => { try { return localStorage.getItem('liaison.planDispo') || 'agents'; } catch { return 'agents'; } })(), svcSemaine: null, vue: 'semaine', date: null, agents: [], codes: [], config: { dimanches: { debut: '', fin: '' } }, rolesCouleurs: {}, semaine: null, mois: null, loadedAt: 0 };
majPlanCodes();

const isoAjout = (iso, n) => M.addDays(iso, n);
// Arrivée / départ d'un agent (facultatifs) : il ne compte qu'entre ces dates.
// Samedi vide de l'équipe d'après-midi (13H-20H) = heures supp : calculé à
// l'affichage, rien n'est écrit dans le planning (une case saisie prime).
const HS_SAMEDI_APM = 7;
// Équipe « effective » : un responsable compte dans le service auquel il est rattaché.
// Un changement ponctuel (« service ce jour » dans la case) prime.
// Un changement ponctuel (« service ce jour » dans la case) prime, pour tous
// (ex. un agent de l'après-midi qui fait le dimanche matin ou la nuit).
const serviceHabituel = (a) => (a && a.equipe === 'responsables' ? a.service || a.equipe : a && a.equipe);
const equipeEff = (a, val) => (val && val.service) || serviceHabituel(a);
// Ouverture ponctuelle du dimanche (matin 6h-12h, nuit 20h30-2h30) sur une période.
const dimancheOuvert = (d) => {
  const p = (planState.config && planState.config.dimanches) || {};
  return M.parseISODate(d).getDay() === 0 && !!p.debut && d >= p.debut && (!p.fin || d <= p.fin);
};
const samediHs = (a, d, val) => a && equipeEff(a, val) === 'apresmidi' && M.SERVICES.some((x) => x.id === 'apresmidi') && M.parseISODate(d).getDay() === 6;
// Jour férié travaillé (case vide) : 7h rouges pour tout le monde (CTVO).
const HS_FERIE = 7;
const HS_DIMANCHE = 6; // dimanche travaillé (6H-12H) : heures rouges
const reglesHs = () => M.SERVICES.some((x) => x.id === 'apresmidi');
// Jour normalement travaillé : lundi-vendredi, plus le samedi pour l'après-midi.
const jourNormal = (a, d, val) => { const j = M.parseISODate(d).getDay(); return (j >= 1 && j <= 5) || (j === 6 && equipeEff(a, val) === 'apresmidi'); };
const equipeHs = (a, val) => !!a && reglesHs() && ['matin', 'apresmidi', 'nuit'].includes(equipeEff(a, val));
const ferieHs = (a, d, val) => equipeHs(a, val) && !!M.ferie(d) && jourNormal(a, d, val);
const regModifie = (val) => !!val && val.hsReg != null;
const valeurCase = (a, d, val) => {
  if (val && (val.code || val.texte || val.hs)) return val;
  const extra = { ...(val && val.service ? { service: val.service } : {}), ...(regModifie(val) ? { hsReg: val.hsReg } : {}) };
  const auto = (hs, hsType) => (regModifie(val) && !val.hsReg ? val : { code: 'HS', texte: '', hs: regModifie(val) ? val.hsReg : hs, hsType, auto: true, ...extra });
  if (ferieHs(a, d, val)) return auto(HS_FERIE, 'rouge');
  if (samediHs(a, d, val)) return auto(HS_SAMEDI_APM, 'bleu');
  return val;
};
// HS automatiques corrigées à la main sur le jour (« hsReg », 0 = retirées) :
// remplacent celles calculées, dans le même type d'heures.
function corrigerReg(reg, val, d) {
  if (!regModifie(val)) return reg;
  const type = HS_TYPES.find((t) => reg[t.id]) || hsType(typeHsDefaut(d));
  const out = hsVide();
  out[type.id] = val.hsReg;
  return out;
}
// Heures supp : trois types (bleues = normales, rouges = dimanche / férié,
// vertes = nuit). Régulières (calculées, CTVO) : matin et nuit +1h verte par
// jour travaillé du lundi au vendredi, après-midi +7h bleues le samedi ;
// jour férié travaillé : 7h rouges pour tout le monde (pas d'heure verte).
// Ponctuelles : saisies dans la case, type choisi (par défaut selon le jour).
const HS_TYPES = [
  { id: 'bleu', label: 'Bleues', detail: 'normales', couleur: '#1971c2' },
  { id: 'rouge', label: 'Rouges', detail: 'dimanche / férié', couleur: '#e03131' },
  { id: 'vert', label: 'Vertes', detail: 'nuit', couleur: '#2f9e44' },
];
const hsType = (id) => HS_TYPES.find((x) => x.id === id) || HS_TYPES[0];
const typeHsDefaut = (d) => (M.parseISODate(d).getDay() === 0 || M.ferie(d) ? 'rouge' : 'bleu');
const hsVide = () => ({ bleu: 0, rouge: 0, vert: 0 });
function hsDuJour(a, d, val) {
  const out = hsDuJourCalcule(a, d, val);
  out.calcule = out.reg;
  const c = val && planCode(val.code);
  if (!(c && c.absence) && a && presentLe(a, d) && regModifie(val)) {
    out.reg = corrigerReg(out.reg, val, d);
    out.corrige = true;
  }
  return out;
}
function hsDuJourCalcule(a, d, val) {
  const out = { reg: hsVide(), ponct: hsVide() };
  if (val && val.hs) out.ponct[hsType(val.hsType || typeHsDefaut(d)).id] += val.hs;
  if (!a || !presentLe(a, d) || !reglesHs()) return out;
  const c = val && planCode(val.code);
  if (c && c.absence) return out;
  // Férié : 7h rouges si c'est un jour normalement travaillé, ou si la case
  // dit qu'il a travaillé (code saisi autre qu'une absence ou des HS seules).
  if (equipeHs(a, val) && M.ferie(d)) {
    if (jourNormal(a, d, val) || (c && c.code !== 'HS')) {
      out.reg.rouge += HS_FERIE;
      out.motif = `Férié travaillé (${M.ferie(d)})`;
    }
    return out;
  }
  const j = M.parseISODate(d).getDay();
  // Dimanche travaillé (case remplie autre qu'une absence ou des HS seules) : 6h rouges.
  if (equipeHs(a, val) && j === 0) {
    if (c && c.code !== 'HS') {
      out.reg.rouge += HS_DIMANCHE;
      out.motif = 'Dimanche travaillé';
    }
    return out;
  }
  const semaine = j >= 1 && j <= 5;
  const eq = equipeEff(a, val);
  if ((eq === 'matin' || eq === 'nuit') && semaine) {
    out.reg.vert += 1;
    out.motif = `${SVC[eq] ? SVC[eq].label : eq} en semaine (+1h par jour)`;
  }
  if (samediHs(a, d, val) && !(val && (val.code || val.texte || val.hs))) {
    out.reg.bleu += HS_SAMEDI_APM;
    out.motif = 'Samedi de l\'après-midi';
  }
  return out;
}
const presentLe = (a, d) => (!a.arrivee || d >= a.arrivee) && (!a.depart || d <= a.depart);
const presentEntre = (a, debut, fin) => (!a.arrivee || a.arrivee <= fin) && (!a.depart || a.depart >= debut);
const estParti = (a) => !!a.depart && a.depart < aujourdhui();
const fmtCourt = (iso) => new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: '2-digit' }).format(M.parseISODate(iso));
const datesAgent = (a) => [a.arrivee ? `arrivé le ${fmtCourt(a.arrivee)}` : '', a.depart ? `parti le ${fmtCourt(a.depart)}` : ''].filter(Boolean).join(' · ');
const lundiDe = (iso) => {
  const d = M.parseISODate(iso);
  return isoAjout(iso, -((d.getDay() + 6) % 7));
};
const aujourdhui = () => new Date().toLocaleDateString('fr-CA');
const estWeekEnd = (iso) => [0, 6].includes(M.parseISODate(iso).getDay());
const fmtJour = (iso) => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' }).format(M.parseISODate(iso));
const fmtMois = (y, m) => new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(new Date(y, m - 1, 1));

// Agents du planning (remplacent la liste « Agents absents » quand il y en a).
async function loadPlanAgents() {
  try {
    planState.agents = await call(api.planAgents());
  } catch {
    planState.agents = [];
  }
  planState.codes = await call(api.planCodes()).catch(() => planState.codes);
  planState.config = await call(api.planConfig()).catch(() => planState.config);
  majRolesCouleurs(await call(api.planRoles()).catch(() => planState.rolesCouleurs));
  majPlanCodes();
  majPlanEquipes();
  return planState.agents;
}

async function renderPlanning({ reload = true } = {}) {
  fermerPalette();
  if (planState.vue !== 'simulation') { lacherPinceau(); fermerDetailJour(); cacherSurvol(); }
  if (!planState.date) planState.date = aujourdhui();
  if (!planState.mois) {
    const d = M.parseISODate(planState.date);
    planState.mois = { y: d.getFullYear(), m: d.getMonth() + 1 };
  }
  majPlanEquipes();
  if (reload) {
    await loadPlanAgents();
    if (planState.vue === 'semaine') planState.semaine = await call(api.planSemaine(planState.date)).catch(() => null);
    planState.loadedAt = Date.now();
  }
  const root = document.getElementById('planning');
  if (reload || !planState.gants) planState.gants = await call(api.planGants()).catch(() => ({ autorises: [], distributions: [] }));
  const accesGants = planState.gants.autorises.includes(S.user);
  if (planState.vue === 'gants' && !accesGants) planState.vue = 'semaine';
  const onglets = h('div', { class: 'seg plan-seg' }, [['semaine', 'Semaine', 'list'], ['synthese', 'Synthèse', 'chart'], ['simulation', 'Simulation', 'clock'], ['agents', 'Agents', 'users'], ['codes', 'Codes', 'palette'], ['annuel', 'Heures annuelles', 'clock'], ...(accesGants ? [['gants', 'Distribution de gants', 'hand']] : [])].map(([id, label, ic]) => h('button', {
    class: planState.vue === id ? 'on' : '', onclick: () => { planState.vue = id; renderPlanning(); },
  }, icon(ic, 14), label)));
  const head = h('div', { class: 'recap-head plan-head' }, h('h2', {}, `Planning${S.siteName ? ` · ${S.siteName}` : ''}`), onglets, h('span', { class: 'spacer' }));
  let corps;
  if (!planState.agents.length && !['agents', 'codes'].includes(planState.vue)) {
    lacherPinceau();
    corps = h('div', { class: 'j-empty' }, icon('users', 32), h('p', {}, 'Aucun agent dans le planning.'),
      h('p', { class: 'muted' }, 'Commencez par ajouter vos agents et leur équipe.'),
      h('div', { class: 'row', style: { justifyContent: 'center', gap: '8px' } },
        h('button', { class: 'btn accent', onclick: () => { planState.vue = 'agents'; renderPlanning({ reload: false }); } }, icon('plus', 15), 'Ajouter les agents'), boutonImport()));
  } else if (planState.vue === 'semaine') corps = vueSemaine(head);
  else if (planState.vue === 'synthese') corps = await vueSynthese(head);
  else if (planState.vue === 'codes') corps = vueCodes();
  else if (planState.vue === 'annuel') corps = await vueAnnuelle(head);
  else if (planState.vue === 'gants') corps = vueGants();
  else if (planState.vue === 'simulation') corps = await vueSimulation(head, { reload });
  else corps = vueAgents();
  root.replaceChildren(head, corps, boutonCouleursRoles());
}

// Petit onglet discret en bas à droite : couleur de chaque rôle (pour tout le site).
function boutonCouleursRoles() {
  return h('button', { class: 'roles-couleurs-btn', title: 'Couleurs des rôles', onclick: (e) => menuCouleursRoles(e.currentTarget) },
    h('span', { class: 'roles-couleurs-apercu' }, ROLES.map((x) => h('i', { style: { background: x.couleur } }))), 'Couleurs');
}
function menuCouleursRoles(bouton) {
  if (rolesPop) rolesPop.remove();
  const enregistrer = async (c) => {
    try {
      majRolesCouleurs(await call(api.planSaveRoles(c)));
    } catch (err) {
      toast(`Non enregistré : ${err.message}`);
    }
    await renderPlanning({ reload: false });
    const b = document.querySelector('.roles-couleurs-btn');
    if (b) menuCouleursRoles(b);
  };
  rolesPop = h('div', { class: 'plan-pop roles-pop roles-couleurs-pop', role: 'dialog' },
    h('div', { class: 'pop-titre' }, h('b', {}, 'Couleurs des rôles'), h('span', { class: 'muted' }, ' · pour tout le site')),
    ROLES.map((x) => h('label', { class: 'roles-ligne on roles-couleur' },
      h('input', { type: 'color', value: x.couleur, onchange: (e) => enregistrer({ ...planState.rolesCouleurs, [x.id]: e.target.value }) }),
      h('span', {}, x.id),
      planState.rolesCouleurs[x.id] ? h('button', { class: 'roles-hab', title: 'Couleur d\'origine', onclick: (e) => {
        e.preventDefault();
        const c = { ...planState.rolesCouleurs };
        delete c[x.id];
        enregistrer(c);
      } }, 'défaut') : null)));
  document.body.append(rolesPop);
  const r = bouton.getBoundingClientRect();
  rolesPop.style.width = '240px';
  rolesPop.style.left = `${Math.max(8, r.right - 240)}px`;
  rolesPop.style.top = `${Math.max(8, r.top - rolesPop.offsetHeight - 6)}px`;
  setTimeout(() => document.addEventListener('mousedown', function dehors(e) {
    if (!rolesPop || rolesPop.contains(e.target)) return;
    rolesPop.remove(); rolesPop = null;
    document.removeEventListener('mousedown', dehors);
  }), 0);
}

/* ---------- Vue semaine ---------- */

function vueSemaine(head) {
  const lundi = lundiDe(planState.date);
  const jours = Array.from({ length: 7 }, (_, i) => isoAjout(lundi, i));
  const auj = aujourdhui();
  const sem = planState.semaine || { cases: {}, notes: '' };
  const aller = (n) => { planState.date = isoAjout(lundi, n); renderPlanning(); };
  head.append(...[
    h('button', { class: 'btn', title: 'Semaine précédente', onclick: () => aller(-7) }, icon('chevronLeft', 16)),
    h('div', { class: 'plan-periode' }, `Semaine du ${fmtJour(lundi)} au ${fmtJour(jours[6])} ${M.parseISODate(jours[6]).getFullYear()}`),
    h('button', { class: 'btn', title: 'Semaine suivante', onclick: () => aller(7) }, icon('chevronRight', 16)),
    lundi === lundiDe(auj) ? null : h('button', { class: 'btn ghost', onclick: () => { planState.date = auj; renderPlanning(); } }, 'Cette semaine')].filter(Boolean));
  // Disposition : agents en lignes (classique), ou jours en lignes et agents en
  // colonnes, par service (les 3 sur la page, ou un bouton par service).
  head.append(h('div', { class: 'seg plan-dispo', title: 'Disposition de la semaine' }, [['agents', 'Par agent'], ['page', '3 services'], ['onglets', 'Par service']].map(([id, l]) => h('button', {
    class: planState.dispo === id ? 'on' : '', onclick: () => { planState.dispo = id; try { localStorage.setItem('liaison.planDispo', id); } catch { /* sans importance */ } renderPlanning({ reload: false }); },
  }, l))));
  if (planState.dispo === 'page' || planState.dispo === 'onglets') return vueSemaineServices(jours, sem, auj, lundi);

  const colonnes = h('colgroup', {}, h('col', { class: 'c-agent' }), jours.map(() => h('col')));
  const entete = h('thead', {}, h('tr', {}, h('th', { class: 'c-agent' }, 'Agent'),
    jours.map((d, i) => h('th', { class: `${estWeekEnd(d) ? 'we' : ''}${d === auj ? ' auj' : ''}${M.ferie(d) ? ' ferie' : ''}${dimancheOuvert(d) ? ' dim-ouvert' : ''}`, title: M.ferie(d) || (dimancheOuvert(d) ? 'Dimanche ouvert : matin 6h-12h, nuit 20h30-2h30 (6h rouges)' : '') },
      h('div', { class: 'j-nom' }, M.ferie(d) ? 'Férié' : JOURS_COURTS[i]), h('div', { class: 'j-date' }, fmtJour(d)), dimancheOuvert(d) ? h('div', { class: 'j-ouvert' }, 'ouvert') : null))));
  const lignes = [];
  for (const eq of PLAN_EQUIPES) {
    const agents = planState.agents.filter((a) => a.equipe === eq.id && presentEntre(a, lundi, jours[6]));
    if (!agents.length) continue;
    // Bandeau d'équipe : présents / effectif pour chaque jour (hors arrivées / départs).
    lignes.push(h('tr', { class: 'plan-equipe', style: { '--eq': eq.couleur() } },
      h('th', { class: 'c-agent' }, h('span', { class: 'eq-pastille' }), eq.label, eq.heures ? h('small', {}, ` ${eq.heures}`) : null),
      jours.map((d) => {
        // Dimanche : on compte ceux qui tiennent ce service ce jour-là (toutes équipes).
        if (M.parseISODate(d).getDay() === 0 && ['matin', 'apresmidi', 'nuit'].includes(eq.id)) {
          const n = planState.agents.filter((a) => { const v = (sem.cases[a.id] || {})[d]; const c = v && planCode(v.code); return presentLe(a, d) && c && !c.absence && equipeEff(a, v) === eq.id; }).length;
          return h('td', { class: `we${d === auj ? ' auj' : ''}`, title: dimancheOuvert(d) ? `${plural(n, 'agent')} au ${eq.label.toLowerCase()} ce dimanche` : 'Dimanche fermé' },
            h('span', { class: `eq-compte${dimancheOuvert(d) && !n && eq.id !== 'apresmidi' ? ' manque' : ''}` }, dimancheOuvert(d) || n ? String(n) : '—'));
        }
        const effectif = agents.filter((a) => presentLe(a, d));
        const absents = effectif.filter((a) => { const c = (sem.cases[a.id] || {})[d]; return c && planCode(c.code) && planCode(c.code).absence; }).length;
        const presents = effectif.length - absents;
        return h('td', { class: `${estWeekEnd(d) ? 'we' : ''}${d === auj ? ' auj' : ''}`, title: `${presents} présent(s) sur ${effectif.length}` },
          h('span', { class: `eq-compte${absents ? ' manque' : ''}` }, `${presents}/${effectif.length}`));
      })));
    for (const a of agents) {
      const svcResp = a.equipe === 'responsables' && a.service && PLAN_EQUIPES.find((x) => x.id === a.service);
      lignes.push(h('tr', { class: 'plan-agent', style: { '--eq': eq.couleur() } },
        h('th', { class: 'c-agent', title: svcResp ? `Responsable · ${svcResp.label}` : '' }, a.nom, pastillesRoles(a), svcResp ? h('small', { class: 'ag-resp-svc', style: { '--c': svcResp.couleur() } }, svcResp.label) : null),
        jours.map((d) => (presentLe(a, d)
          ? caseAgent(a, d, valeurCase(a, d, (sem.cases[a.id] || {})[d]), { we: estWeekEnd(d), auj: d === auj, nuit: eq.id === 'nuit' })
          : h('td', { class: 'plan-case hors', title: a.arrivee && d < a.arrivee ? `${a.nom} arrive le ${fmtCourt(a.arrivee)}` : `${a.nom} est parti le ${fmtCourt(a.depart)}` })))));
    }
  }
  const legende = h('div', { class: 'plan-legende' }, PLAN_CODES.map((c) => h('span', { class: 'leg' }, h('i', { style: { background: c.couleur } }, c.code), c.label)),
    h('span', { class: 'leg muted' }, 'Case vide = travaille normalement'),
    h('span', { class: 'leg muted' }, legendeNuit()),
    reglesHs() ? h('span', { class: 'leg muted', title: `HS régulières (calculées) : matin et nuit +1h verte par jour travaillé du lundi au vendredi · après-midi : samedi = ${fmtHs(HS_SAMEDI_APM)} bleues · férié travaillé = ${fmtHs(HS_FERIE)} rouges pour tout le monde` },
      'HS ', HS_TYPES.map((t) => h('span', { class: 'hs-point leg-point', style: { '--c': t.couleur }, title: t.detail })), ' bleues · rouges · vertes — point = automatique (détail au survol)') : null);
  const notes = h('textarea', { class: 'plan-notes-txt', rows: 4, placeholder: 'Notes de la semaine (formations, travaux, remplacements…)' });
  notes.value = sem.notes || '';
  notes.addEventListener('change', async () => {
    try {
      planState.semaine = await call(api.planSetNotes(lundi, notes.value, S.user));
      toast('Notes enregistrées.');
    } catch (err) {
      toast(`Non enregistré : ${err.message}`);
    }
  });
  return h('div', { class: 'plan-semaine' },
    h('div', { class: 'card plan-grille-card' }, h('div', { class: 'plan-scroll' }, h('table', { class: 'plan-grille' }, colonnes, entete, h('tbody', {}, lignes))), legende),
    h('div', { class: 'plan-cote' }, carteReperes(lundi, sem),
      h('div', { class: 'card plan-notes' }, h('div', { class: 'card-head' }, h('span', { class: 'ch-icon' }, icon('note', 16)), 'Notes de la semaine'),
        h('div', { class: 'card-body' }, notes))));
}

// Semaine « jours en lignes, agents en colonnes », un tableau par service.
function grilleService(svc, jours, sem, auj) {
  const eq = PLAN_EQUIPES.find((e) => e.id === svc);
  // Les responsables ont leur propre tableau (leur service est rappelé sous le nom).
  const agents = planState.agents.filter((a) => a.equipe === svc && presentEntre(a, jours[0], jours[6]));
  if (!agents.length) return null;
  const entete = h('thead', {}, h('tr', {},
    h('th', { class: 'c-jour' }, h('span', { class: 'eq-pastille' }), eq.label, eq.heures ? h('small', {}, eq.heures) : null),
    agents.map((a) => {
      const sv = a.equipe === 'responsables' && PLAN_EQUIPES.find((x) => x.id === a.service);
      return h('th', { class: 'c-nom', title: sv ? `${a.nom} · responsable ${sv.label.toLowerCase()}` : a.nom }, h('span', {}, a.nom), pastillesRoles(a),
        sv ? h('small', { class: 'c-nom-svc', style: { '--c': sv.couleur() } }, sv.label) : null);
    }),
    h('th', { class: 'c-compte' }, 'Présents')));
  const lignes = jours.map((d, i) => {
    const effectif = agents.filter((a) => presentLe(a, d));
    const absents = effectif.filter((a) => { const c = (sem.cases[a.id] || {})[d]; return c && planCode(c.code) && planCode(c.code).absence; }).length;
    const dimanche = M.parseISODate(d).getDay() === 0;
    const nDim = dimanche ? planState.agents.filter((a) => { const v = (sem.cases[a.id] || {})[d]; const c = v && planCode(v.code); return presentLe(a, d) && c && !c.absence && equipeEff(a, v) === svc; }).length : 0;
    return h('tr', { class: `${estWeekEnd(d) ? 'we' : ''}${d === auj ? ' auj' : ''}` },
      h('th', { class: `c-jour${M.ferie(d) ? ' ferie' : ''}${dimancheOuvert(d) ? ' dim-ouvert' : ''}`, title: M.ferie(d) || '' },
        h('b', {}, M.ferie(d) ? 'Férié' : JOURS_COURTS[i]), h('small', {}, fmtJour(d)), dimancheOuvert(d) ? h('i', { class: 'j-ouvert' }, 'ouvert') : null),
      agents.map((a) => (presentLe(a, d)
        ? caseAgent(a, d, valeurCase(a, d, (sem.cases[a.id] || {})[d]), { we: estWeekEnd(d), auj: d === auj, nuit: equipeEff(a, (sem.cases[a.id] || {})[d]) === 'nuit' })
        : h('td', { class: 'plan-case hors' }))),
      h('td', { class: 'c-compte' }, dimanche && svc !== 'responsables'
        ? h('span', { class: `eq-compte${dimancheOuvert(d) && !nDim && svc !== 'apresmidi' ? ' manque' : ''}` }, dimancheOuvert(d) || nDim ? String(nDim) : '—')
        : h('span', { class: `eq-compte${absents ? ' manque' : ''}` }, `${effectif.length - absents}/${effectif.length}`)));
  });
  return h('div', { class: 'card plan-t-card', style: { '--eq': eq.couleur() } },
    h('div', { class: 'plan-scroll' }, h('table', { class: 'plan-grille plan-t' }, entete, h('tbody', {}, lignes))));
}

function vueSemaineServices(jours, sem, auj, lundi) {
  const services = [...PLAN_EQUIPES.filter((e) => ['matin', 'apresmidi', 'nuit'].includes(e.id) && M.SERVICES.some((x) => x.id === e.id)).map((e) => e.id), 'responsables'];
  if (!services.includes(planState.svcSemaine)) planState.svcSemaine = services[0];
  const choix = planState.dispo === 'onglets' ? h('div', { class: 'plan-svc-choix' }, services.map((id) => {
    const eq = PLAN_EQUIPES.find((e) => e.id === id);
    return h('button', { class: `plan-svc-btn${planState.svcSemaine === id ? ' on' : ''}`, style: { '--c': eq.couleur() }, onclick: () => { planState.svcSemaine = id; renderPlanning({ reload: false }); } },
      h('span', { class: 'eq-pastille' }), eq.label, eq.heures ? h('small', {}, eq.heures) : null);
  })) : null;
  const grilles = (planState.dispo === 'onglets' ? [planState.svcSemaine] : services).map((id) => grilleService(id, jours, sem, auj)).filter(Boolean);
  const notes = h('textarea', { class: 'plan-notes-txt', rows: 4, placeholder: 'Notes de la semaine (formations, travaux, remplacements…)' });
  notes.value = sem.notes || '';
  notes.addEventListener('change', async () => {
    try {
      planState.semaine = await call(api.planSetNotes(lundi, notes.value, S.user));
      toast('Notes enregistrées.');
    } catch (err) {
      toast(`Non enregistré : ${err.message}`);
    }
  });
  return h('div', { class: 'plan-semaine' },
    h('div', { class: 'plan-t-col' }, choix, grilles,
      h('div', { class: 'plan-legende' }, PLAN_CODES.map((c) => h('span', { class: 'leg' }, h('i', { style: { background: c.couleur } }, c.code), c.label)), h('span', { class: 'leg muted' }, 'Case vide = travaille normalement'))),
    h('div', { class: 'plan-cote' }, carteReperes(lundi, sem),
      h('div', { class: 'card plan-notes' }, h('div', { class: 'card-head' }, h('span', { class: 'ch-icon' }, icon('note', 16)), 'Notes de la semaine'),
        h('div', { class: 'card-body' }, notes))));
}

// Repères de la semaine : textes colorés, la couleur se retrouve sur les cases
// concernées (choisie dans la palette d'une case). Changent d'une semaine à l'autre.
function carteReperes(lundi, sem) {
  const reperes = sem.reperes || [];
  const enregistrer = async (list) => {
    try {
      planState.semaine = await call(api.planSetReperes(lundi, list, S.user));
    } catch (err) {
      toast(`Non enregistré : ${err.message}`);
    }
    renderPlanning({ reload: false });
  };
  let couleur = PLAN_COULEURS.find((c) => !reperes.some((x) => x.couleur === c)) || PLAN_COULEURS[0];
  const texte = h('input', { type: 'text', placeholder: 'Ex. Formation incendie mardi 13H-16H', maxLength: 120 });
  const pastilles = h('div', { class: 'rep-couleurs' }, PLAN_COULEURS.map((c) => h('button', {
    class: `pop-couleur${c === couleur ? ' on' : ''}`, style: { '--c': c }, title: 'Couleur du repère',
    onclick: (e) => { couleur = c; pastilles.querySelectorAll('.pop-couleur').forEach((b) => b.classList.toggle('on', b === e.currentTarget)); },
  })));
  const ajouter = () => {
    const t = texte.value.trim();
    if (t) enregistrer([...reperes, { texte: t, couleur }]);
  };
  texte.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ajouter(); } });
  return h('div', { class: 'card plan-reperes' },
    h('div', { class: 'card-head' }, h('span', { class: 'ch-icon' }, icon('flag', 16)), 'Repères de la semaine'),
    h('div', { class: 'card-body' },
      reperes.length ? h('div', { class: 'rep-liste' }, reperes.map((x, i) => h('div', { class: 'rep-ligne', style: { '--c': x.couleur } },
        h('span', { class: 'rep-carre' }), h('span', { class: 'rep-texte' }, x.texte),
        h('button', { class: 'o-btn rm', title: 'Retirer ce repère', onclick: () => enregistrer(reperes.filter((_, j) => j !== i)) }, icon('x', 13)))))
        : h('p', { class: 'muted rep-vide' }, 'Aucun repère. La couleur d\'un repère se pose sur les cases depuis leur palette.'),
      h('div', { class: 'rep-ajout' }, texte, pastilles, h('button', { class: 'btn small', onclick: ajouter }, icon('plus', 13), 'Ajouter'))));
}

// Import d'un classeur Excel de planning (format du CTVO), à partir d'une date :
// les cases identiques ne bougent pas, les cases vides de Liaison sont remplies,
// et tout ce qui est douteux est proposé au choix (par défaut : garder Liaison).
async function importerPlanningExcel() {
  let ap;
  try {
    ap = await call(api.planImportChoisir());
  } catch (err) {
    toast(`Lecture impossible : ${err.message}`);
    return;
  }
  if (!ap) return;
  const nomEq = (id) => (PLAN_EQUIPES.find((e) => e.id === id) || { label: id }).label;
  const lundiProchain = (() => { const l = lundiDe(aujourdhui()); return l === aujourdhui() ? l : isoAjout(l, 7); })();
  const st = { depuis: lundiProchain, noms: {}, incomprises: {}, conflits: {}, equipes: {}, absents: {}, ana: null };
  const corps = h('div', { class: 'imp-xl-corps' });
  const date = h('input', { type: 'date', value: st.depuis, id: 'imp-xl-depuis', onchange: () => { if (date.value) { st.depuis = date.value; analyser(); } } });
  const bouton = h('button', { class: 'btn primary', onclick: () => appliquer() }, 'Importer');
  const fmtV = (v) => (v ? `${v.code === 'H' ? v.texte : v.code}${v.texte && v.code !== 'H' ? ` ${v.texte}` : ''}${v.hs ? ` (+${v.hs})` : ''}` : '(vide)');
  const jourTxt = (iso) => new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: '2-digit', month: '2-digit' }).format(M.parseISODate(iso));
  const seg = (valeur, options, change) => h('div', { class: 'imp-xl-seg' }, options.map(([v, label]) => h('button', { class: v === valeur ? 'on' : '', onclick: () => change(v) }, label)));
  const groupe = (titre, n, actions, lignes) => (n ? h('div', { class: 'imp-xl-groupe' }, h('div', { class: 'imp-xl-gh' }, titre, h('small', {}, String(n)), h('span', { class: 'spacer' }), actions), lignes) : null);
  async function analyser() {
    corps.replaceChildren(h('p', { class: 'muted' }, 'Analyse du fichier…'));
    try {
      st.ana = await call(api.planImportAnalyser(st.depuis, st.noms));
    } catch (err) {
      corps.replaceChildren(h('p', { class: 'muted' }, `Analyse impossible : ${err.message}`));
      return;
    }
    rendu();
  }
  function rendu() {
    const a = st.ana;
    const nDoutes = a.noms.length + a.incomprises.length + a.conflits.length + a.equipes.length + a.absents.length;
    const tous = (val) => { a.conflits.forEach((c) => { st.conflits[c.cle] = val; }); rendu(); };
    corps.replaceChildren(...[
      h('div', { class: 'imp-xl-resume' },
        h('div', {}, h('b', {}, String(a.aRemplir)), h('span', {}, 'cases vides remplies')),
        h('div', {}, h('b', {}, String(a.identiques)), h('span', {}, 'cases déjà identiques')),
        h('div', { class: nDoutes ? 'doute' : '' }, h('b', {}, String(nDoutes)), h('span', {}, 'points à vérifier'))),
      nDoutes ? null : h('p', { class: 'imp-xl-ok' }, icon('check', 14), ' Rien à vérifier : tout peut être importé.'),
      groupe('Noms inconnus dans Liaison', a.noms.length, null, a.noms.map((x) => h('div', { class: 'imp-xl-it' },
        h('div', { class: 'q' }, h('b', {}, `« ${x.nom} »`), h('small', {}, `dans le fichier · ${nomEq(x.equipe)}`)),
        h('select', { onchange: (e) => { st.noms[x.nom] = e.target.value; analyser(); } },
          x.suggestions.map((s) => h('option', { value: `id:${s.id}`, selected: x.choix === `id:${s.id}` }, `= ${s.nom} (agent existant)`)),
          h('option', { value: 'nouveau', selected: x.choix === 'nouveau' }, 'Nouvel agent'),
          h('optgroup', { label: 'Autre agent existant' }, planState.agents.filter((g) => !x.suggestions.some((s) => s.id === g.id)).map((g) => h('option', { value: `id:${g.id}`, selected: x.choix === `id:${g.id}` }, `= ${g.nom}`))),
          h('option', { value: 'ignorer', selected: x.choix === 'ignorer' }, 'Ignorer'))))),
      groupe('Cases que Liaison n\'a pas comprises', a.incomprises.length, null, a.incomprises.map((x) => h('div', { class: 'imp-xl-it' },
        h('div', { class: 'q' }, h('b', {}, `« ${x.texte} »`), x.nb > 1 ? h('span', { class: 'imp-xl-nb' }, `× ${x.nb}`) : null,
          h('small', {}, `${x.exemples.map((e) => `${e.nom} ${jourTxt(e.date)}`).join(', ')}${x.nb > x.exemples.length ? '…' : ''}`)),
        h('select', { title: x.nb > 1 ? `S'applique aux ${x.nb} cases` : '', onchange: (e) => { st.incomprises[x.texte] = e.target.value; } },
          h('option', { value: 'note', selected: !st.incomprises[x.texte] }, x.nb > 1 ? `Garder comme note (les ${x.nb})` : 'Garder comme note'),
          PLAN_CODES.filter((c) => c.code !== 'H').map((c) => h('option', { value: `code:${c.code}`, selected: st.incomprises[x.texte] === `code:${c.code}` }, `${c.label} (${c.code})`)),
          h('option', { value: 'ignorer', selected: st.incomprises[x.texte] === 'ignorer' }, 'Ignorer'))))),
      groupe('Différences avec ce qui est déjà dans Liaison', a.conflits.length,
        h('span', { class: 'imp-xl-tous' }, h('button', { onclick: () => tous('excel') }, 'Tout prendre de l\'Excel'), ' · ', h('button', { onclick: () => tous('liaison') }, 'Tout garder')),
        a.conflits.map((x) => h('div', { class: 'imp-xl-it' },
          h('div', { class: 'q' }, h('b', {}, x.agent), h('small', {}, jourTxt(x.date))),
          h('span', { class: 'imp-xl-pill liaison' }, `Liaison : ${fmtV(x.liaison)}`), h('span', { class: 'imp-xl-pill excel' }, `Excel : ${fmtV(x.excel)}`),
          seg(st.conflits[x.cle] || 'liaison', [['liaison', 'Garder Liaison'], ['excel', 'Prendre l\'Excel']], (v) => { st.conflits[x.cle] = v; rendu(); })))),
      groupe('Équipe différente', a.equipes.length, null, a.equipes.map((x) => h('div', { class: 'imp-xl-it' },
        h('div', { class: 'q' }, h('b', {}, x.agent), h('small', {}, `Liaison : ${nomEq(x.liaison)} · Excel : ${nomEq(x.excel)}`)),
        seg(st.equipes[x.nom] || 'liaison', [['liaison', `Garder ${nomEq(x.liaison)}`], ['excel', `Passer en ${nomEq(x.excel)}`]], (v) => { st.equipes[x.nom] = v; rendu(); })))),
      groupe('Agents de Liaison absents du fichier', a.absents.length, null, a.absents.map((x) => h('div', { class: 'imp-xl-it' },
        h('div', { class: 'q' }, h('b', {}, x.nom), h('small', {}, `${nomEq(x.equipe)} · plus dans le fichier à partir du ${fmtCourt(st.depuis)}`)),
        seg(st.absents[x.id] || 'laisser', [['laisser', 'Laisser'], ['parti', `Parti le ${fmtCourt(isoAjout(st.depuis, -1))}`]], (v) => { st.absents[x.id] = v; rendu(); })))),
    ].filter(Boolean));
    bouton.textContent = `Importer à partir du ${fmtCourt(st.depuis)}`;
  }
  async function appliquer() {
    bouton.disabled = true;
    try {
      const r = await call(api.planImportAppliquer(st.depuis, { noms: st.noms, incomprises: st.incomprises, conflits: st.conflits, equipes: st.equipes, absents: st.absents }, S.user));
      dlg.close();
      planState.agents = r.agents;
      planState.codes = r.codes || planState.codes;
      majPlanCodes();
      planSemCache.clear();
      await rafraichirAgentsAbsents();
      toast(`Import à partir du ${fmtCourt(st.depuis)} : ${plural(r.remplies, 'case')} remplie(s), ${plural(r.remplacees, 'case')} remplacée(s), ${plural(r.gardees, 'case')} gardée(s)${r.ajoutes ? `, ${plural(r.ajoutes, 'agent')} ajouté(s)` : ''}.`);
      planState.vue = 'semaine';
      renderPlanning();
    } catch (err) {
      bouton.disabled = false;
      toast(`Import impossible : ${err.message}`);
    }
  }
  const dlg = h('dialog', { class: 'plan-detail imp-xl' }, h('div', { class: 'dialog-body' },
    h('h2', {}, 'Importer le planning Excel'),
    h('p', { class: 'muted imp-xl-sous' }, `${ap.fichier} · ${ap.nbSemaines} semaines, du ${fmtCourt(ap.debut)} au ${fmtCourt(isoAjout(ap.fin, 6))} · ${ap.nbAgents} agents`),
    h('label', { class: 'imp-xl-date' }, 'Importer à partir du', date, h('small', {}, 'Rien n\'est modifié avant cette date. Les cases identiques ne bougent pas, les cases vides sont remplies ; le reste est à choisir ci-dessous (par défaut, ce qui est dans Liaison est gardé).')),
    corps,
    h('div', { class: 'dialog-actions' }, h('span', { class: 'spacer' }), h('button', { class: 'btn ghost', onclick: () => dlg.close() }, 'Annuler'), bouton)));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
  analyser();
}
const importPossible = () => !M.deuxServices(siteProfil());
const boutonImport = (cls = 'btn') => (importPossible() ? h('button', { class: cls, onclick: importerPlanningExcel, title: 'Reprendre les agents et les semaines d\'un classeur Excel' }, icon('upload', 15), 'Importer un planning Excel') : null);

// Nuit (ou soir au CPTP) : une seule vacation, rattachée au jour où elle commence (20H → 4H le lendemain).
const libelleJour = (date, nuit) => (nuit ? `${SVC.nuit.label.toLowerCase()} du ${fmtJourCourt(date)} au ${fmtJourCourt(isoAjout(date, 1))}` : fmtJour(date));
function legendeNuit() {
  const [debut, fin] = SVC.nuit.horaires.split(/\s*-\s*/);
  return `${SVC.nuit.label} : une case = une vacation, de ${debut} au lendemain ${fin}`;
}
// Durée d'un retard : « 30 » → « 30 min ».
const dureeRetard = (t) => (/^\d+$/.test(t) ? `${t} min` : t);
const fmtJourCourt = (iso) => new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric' }).format(M.parseISODate(iso));

function caseAgent(agent, date, val, { we, auj, nuit = false }) {
  const c = val && planCode(val.code);
  const td = h('td', {
    class: `plan-case${we ? ' we' : ''}${auj ? ' auj' : ''}${c ? ' rempli' : ''}${val && val.couleur ? ' colore' : ''}${val && val.auto ? ' auto' : ''}`,
    style: val && val.couleur ? { '--fond': val.couleur } : null,
    tabIndex: 0, title: `${agent.nom} — ${libelleJour(date, nuit)}${c ? ` : ${c.label}` : ''}${val && val.texte ? ` (${val.texte})` : ''}${val && val.hs ? ` · ${fmtHs(val.hs)} supp` : ''}${val && val.auto ? ` ${hsType(val.hsType).label.toLowerCase()} (automatique)` : ''}`,
    onclick: (e) => ouvrirPalette(e.currentTarget, agent, date, val, nuit),
    onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ouvrirPalette(e.currentTarget, agent, date, val, nuit); } },
  });
  const couleurHs = val && val.hs ? (reglesHs() ? hsType(val.hsType || typeHsDefaut(date)).couleur : '#0b7285') : null;
  // Responsable qui change ponctuellement de service : petite étiquette.
  const autreSvc = val && val.service && val.service !== serviceHabituel(agent) && PLAN_EQUIPES.find((x) => x.id === val.service);
  if (autreSvc) td.append(h('span', { class: 'case-svc', style: { '--c': autreSvc.couleur() }, title: `Ce jour : ${autreSvc.label}` }, autreSvc.label));
  // Heures supp automatiques : un simple point de couleur (détail au survol).
  if (val && val.auto) {
    td.append(h('span', { class: `hs-point${regModifie(val) ? ' modif' : ''}`, style: { '--c': couleurHs } }));
    if (regModifie(val)) td.title += ' · corrigées à la main';
    return td;
  }
  if (c) td.append(h('span', { class: 'plan-code', style: { '--c': val.code === 'HS' && couleurHs ? couleurHs : c.couleur } }, val.code === 'H' && val.texte ? val.texte : val.code === 'HS' && val.hs ? fmtHs(val.hs) : c.code));
  else if (val && val.texte) td.append(h('span', { class: 'plan-texte' }, val.texte));
  if (c && val.texte && val.code !== 'H') td.append(h('small', { class: 'plan-texte' }, val.texte));
  if (val && val.hs && val.code !== 'HS') td.append(h('span', { class: 'plan-hs', style: { background: couleurHs }, title: 'Heures supplémentaires' }, fmtHs(val.hs)));
  // HS automatiques corrigées à la main : petit point cerclé (barré si retirées).
  if (regModifie(val)) {
    const t = HS_TYPES.find((x) => hsDuJour(agent, date, val).reg[x.id]);
    td.append(h('span', { class: `hs-point modif${val.hsReg ? '' : ' zero'}`, style: { '--c': t ? t.couleur : '#94a3b8' } }));
    td.title += val.hsReg ? ` · HS automatiques corrigées : ${fmtHs(val.hsReg)}` : ' · HS automatiques retirées';
  }
  return td;
}

let planPop = null;
function fermerPalette() {
  if (planPop) planPop.remove();
  planPop = null;
}

// Petite palette posée sous la case : un clic sur un code l'enregistre.
function ouvrirPalette(td, agent, date, val, nuit = false) {
  fermerPalette();
  // Case automatique (samedi après-midi, férié) : vide en réalité, sauf service / HS corrigées.
  if (val && val.auto) val = { code: '', texte: '', ...(val.service ? { service: val.service } : {}), ...(regModifie(val) ? { hsReg: val.hsReg } : {}) };
  // HS automatiques du jour (calculées) et correction éventuelle.
  const calc = reglesHs() ? hsDuJourCalcule(agent, date, val).reg : hsVide();
  const calcTot = HS_TYPES.reduce((t, x) => t + calc[x.id], 0);
  const calcType = HS_TYPES.find((x) => calc[x.id]);
  const regInput = h('input', { type: 'text', class: 'pop-hs-input', value: String(regModifie(val) ? val.hsReg : calcTot).replace('.', ','), maxLength: 5, inputMode: 'decimal', title: 'HS automatiques de ce jour (0 pour les retirer)' });
  const lireReg = () => {
    const x = regInput.value.trim().replace(',', '.');
    if (!x) return { ok: true, v: null };
    const m = /^(\d{1,2})\s*h\s*(\d{1,2})?$/i.exec(x);
    const n = m ? Number(m[1]) + (m[2] ? Number(m[2]) / 60 : 0) : Number(x);
    if (!Number.isFinite(n) || n < 0 || n > 24) return { ok: false };
    return { ok: true, v: Math.abs(n - calcTot) < 0.001 ? null : n };
  };
  const texte = h('input', { type: 'text', placeholder: val && val.code === 'RET' ? 'Durée du retard (ex. 30 min)' : 'Horaire ou note (ex. 13H-18H, +3h30)', value: (val && val.texte) || '', maxLength: 40 });
  const heures = h('input', { type: 'text', class: 'pop-hs-input', placeholder: 'ex. 1, 3h30', value: val && val.hs ? fmtHs(val.hs).slice(1) : '', maxLength: 6, inputMode: 'decimal' });
  let couleurChoisie = (val && val.couleur) || '';
  let typeHs = (val && val.hsType) || typeHsDefaut(date);
  let serviceJour = (val && val.service) || '';
  let enAttente = null; // code choisi qui attend sa précision (retard → durée, heures supp → nombre)
  const choisir = async (code) => {
    let t = texte.value.trim();
    const hs = lireHs(heures.value);
    if (heures.value.trim() && hs == null) { toast('Heures supp : nombre d\'heures, ex. 1, 2,5 ou 3h30.'); heures.focus(); return; }
    const reg = lireReg();
    if (!reg.ok) { toast('HS automatiques : nombre d\'heures, ex. 0, 1 ou 0,5.'); regInput.focus(); return; }
    // Heures supp seules : on demande le nombre d'heures.
    if (code === 'HS' && !hs) {
      enAttente = 'HS';
      planPop.querySelectorAll('.pop-code').forEach((b) => b.classList.toggle('on', b.dataset.code === 'HS'));
      heures.focus();
      return;
    }
    // Retard : on demande la durée avant d'enregistrer.
    if (code === 'RET' && !t) {
      enAttente = 'RET';
      planPop.querySelectorAll('.pop-code').forEach((b) => b.classList.toggle('on', b.dataset.code === 'RET'));
      texte.placeholder = 'Durée du retard (ex. 30 min), puis OK';
      texte.focus();
      return;
    }
    if (code === 'RET') t = dureeRetard(t);
    fermerPalette();
    // Seules les heures supp saisies : case « HS ».
    const codeFinal = code === null ? '' : code || (t ? 'H' : hs ? 'HS' : '');
    try {
      planState.semaine = await call(api.planSetCase(agent.id, date, { code: codeFinal, texte: code === null ? '' : t, hs: code === null ? null : hs, hsType: typeHs, couleur: code === null ? '' : couleurChoisie, service: code === null ? '' : serviceJour, hsReg: code === null ? null : reg.v }, S.user));
      planSemCache.delete(lundiDe(date));
    } catch (err) {
      toast(`Non enregistré : ${err.message}`);
    }
    renderPlanning({ reload: false });
  };
  // Couleur de la case (renvoie à un repère de la semaine) : appliquée tout de
  // suite si la case a déjà un contenu, sinon avec le code choisi ensuite.
  function paletteCouleurs() {
    const reperes = (planState.semaine && planState.semaine.reperes) || [];
    const titres = new Map();
    for (const x of reperes) if (!titres.has(x.couleur)) titres.set(x.couleur, x.texte);
    const couleurs = [...new Set([...titres.keys(), ...PLAN_COULEURS])];
    const ligne = h('div', { class: 'pop-couleurs' }, h('span', { class: 'muted' }, 'Couleur'),
      ['', ...couleurs].map((c) => h('button', {
        class: `pop-couleur${c === couleurChoisie ? ' on' : ''}${c ? '' : ' aucune'}${titres.has(c) ? ' repere' : ''}`, style: c ? { '--c': c } : null,
        title: c ? (titres.get(c) || 'Couleur') : 'Sans couleur',
        onclick: (e) => {
          couleurChoisie = c;
          ligne.querySelectorAll('.pop-couleur').forEach((b) => b.classList.toggle('on', b === e.currentTarget));
          if (val && (val.code || val.texte || val.hs)) choisir(val.code || '');
        },
      })));
    return ligne;
  }
  const valider = () => choisir(enAttente || ((val && val.code && !['H', 'HS'].includes(val.code)) ? val.code : texte.value.trim() ? 'H' : ''));
  const codeActuel = () => (val && val.code) || '';
  const ligneReg = !reglesHs() || (!calcTot && !regModifie(val)) ? null : h('div', { class: 'pop-hs-types pop-reg' },
    h('span', { class: 'muted' }, 'HS auto'),
    h('label', { class: 'pop-hs', title: calcTot ? `Calculé : ${fmtHs(calcTot)} ${calcType.label.toLowerCase()}` : 'Pas d\'HS automatiques ce jour' }, regInput, h('span', {}, 'h')),
    h('small', { class: 'muted' }, calcTot ? `calculé ${fmtHs(calcTot)} ${calcType.label.toLowerCase()}` : ''),
    h('span', { class: 'spacer' }),
    calcTot && !(regModifie(val) && !val.hsReg) ? h('button', { class: 'btn ghost small', title: 'Retirer les HS automatiques de ce jour', onclick: () => { regInput.value = '0'; choisir(codeActuel()); } }, 'Retirer') : null,
    regModifie(val) ? h('button', { class: 'btn ghost small', title: 'Revenir au calcul automatique', onclick: () => { regInput.value = String(calcTot).replace('.', ','); choisir(codeActuel()); } }, 'Auto') : null);
  for (const champ of [texte, heures, regInput]) champ.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); valider(); } if (e.key === 'Escape') fermerPalette(); });
  planPop = h('div', { class: 'plan-pop', role: 'dialog' },
    h('div', { class: 'pop-titre' }, h('b', {}, agent.nom), h('span', { class: 'muted' }, ` · ${libelleJour(date, nuit)}`)),
    h('div', { class: 'pop-codes' }, PLAN_CODES.map((c) => h('button', {
      class: `pop-code${val && val.code === c.code ? ' on' : ''}`, style: { '--c': c.couleur }, title: c.label, 'data-code': c.code, onclick: () => choisir(c.code),
    }, h('b', {}, c.code), h('span', {}, c.label)))),
    paletteCouleurs(),
    !['matin', 'apresmidi', 'nuit'].includes(serviceHabituel(agent)) && agent.equipe !== 'responsables' ? null : h('div', { class: 'pop-hs-types' }, h('span', { class: 'muted' }, 'Service ce jour'),
      PLAN_EQUIPES.filter((x) => ['matin', 'apresmidi', 'nuit'].includes(x.id)).map((x) => h('button', {
        class: `pop-hs-type${x.id === (serviceJour || serviceHabituel(agent)) ? ' on' : ''}`, style: { '--c': x.couleur() },
        title: x.id === serviceHabituel(agent) ? 'Service habituel' : 'Changement ponctuel pour ce jour (dimanche, remplacement…)',
        onclick: () => {
          serviceJour = x.id === serviceHabituel(agent) ? '' : x.id;
          // Dimanche : poser « T » si la case est vide, sinon on garde le code.
          choisir((val && val.code) || (M.parseISODate(date).getDay() === 0 && serviceJour ? 'T' : ''));
        },
      }, x.label, x.id === serviceHabituel(agent) ? ' ·' : ''))),
    !reglesHs() ? null : h('div', { class: 'pop-hs-types' }, h('span', { class: 'muted' }, 'Type d\'h supp'), HS_TYPES.map((t) => h('button', {
      class: `pop-hs-type${t.id === typeHs ? ' on' : ''}`, style: { '--c': t.couleur }, title: t.detail,
      onclick: (e) => { typeHs = t.id; e.currentTarget.parentNode.querySelectorAll('.pop-hs-type').forEach((b) => b.classList.toggle('on', b === e.currentTarget)); },
    }, t.label))),
    ligneReg,
    h('div', { class: 'pop-texte' }, texte, h('label', { class: 'pop-hs', title: 'Heures supplémentaires' }, h('span', {}, '+'), heures, h('span', {}, 'h supp')), h('button', { class: 'btn small', onclick: valider }, 'OK')),
    h('button', { class: 'btn ghost small pop-effacer', onclick: () => choisir(null) }, icon('x', 13), 'Effacer (travaille normalement)'));
  document.body.append(planPop);
  const r = td.getBoundingClientRect();
  const w = 380;
  planPop.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px`;
  const bas = r.bottom + 6 + planPop.offsetHeight < window.innerHeight;
  planPop.style.top = `${bas ? r.bottom + 6 : Math.max(8, r.top - planPop.offsetHeight - 6)}px`;
  setTimeout(() => document.addEventListener('mousedown', function dehors(e) {
    if (!planPop || planPop.contains(e.target)) return;
    fermerPalette();
    document.removeEventListener('mousedown', dehors);
  }), 0);
}

/* ---------- Synthèse mensuelle par agent ---------- */

// Jours travaillés : lundi-vendredi sans code d'absence, plus T/H et VM.
function syntheseAgent(cases, debut, fin, agent = null) {
  const r = { travailles: 0, codes: {}, hs: 0, reg: hsVide(), ponct: hsVide(), parType: hsVide() };
  for (let d = debut; d <= fin; d = isoAjout(d, 1)) {
    const v = valeurCase(agent, d, cases[d]);
    const c = v && planCode(v.code);
    const hj = hsDuJour(agent, d, cases[d]);
    for (const t of HS_TYPES) {
      r.reg[t.id] += hj.reg[t.id];
      r.ponct[t.id] += hj.ponct[t.id];
      r.parType[t.id] += hj.reg[t.id] + hj.ponct[t.id];
      r.hs += hj.reg[t.id] + hj.ponct[t.id];
    }
    if (c) r.codes[c.code] = (r.codes[c.code] || 0) + 1;
    if (c ? !c.absence : !estWeekEnd(d)) r.travailles += 1;
  }
  return r;
}

// Cellule « H. supp » : total + mini barre des trois types, détail au survol.
function celluleHs(s, ouvrir = null) {
  if (!s.hs) return h('td', { class: 'num syn-hs' }, h('span', { class: 'muted' }, '·'));
  const detail = HS_TYPES.filter((t) => s.parType[t.id]).map((t) => `${t.label} (${t.detail}) : ${fmtHs(s.parType[t.id])}  —  régulières ${fmtHs(s.reg[t.id])}, ponctuelles ${fmtHs(s.ponct[t.id])}`).join('\n');
  return h('td', { class: `num syn-hs${ouvrir ? ' cliquable' : ''}`, title: ouvrir ? `${detail}\n\nCliquer pour le détail du calcul` : detail, onclick: ouvrir ? (e) => { e.stopPropagation(); ouvrir(); } : null },
    h('b', {}, fmtHs(s.hs)),
    reglesHs() ? h('span', { class: 'hs-barre' }, HS_TYPES.filter((t) => s.parType[t.id]).map((t) => h('i', { style: { flex: s.parType[t.id], background: t.couleur } }))) : null);
}

async function vueSynthese(head) {
  const { y, m } = planState.mois;
  const debut = `${y}-${String(m).padStart(2, '0')}-01`;
  const fin = isoAjout(`${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}-01`, -1);
  const allerMois = (n) => {
    const d = new Date(y, m - 1 + n, 1);
    planState.mois = { y: d.getFullYear(), m: d.getMonth() + 1 };
    renderPlanning({ reload: false });
  };
  head.append(
    h('button', { class: 'btn', title: 'Mois précédent', onclick: () => allerMois(-1) }, icon('chevronLeft', 16)),
    h('div', { class: 'plan-periode mois' }, fmtMois(y, m)),
    h('button', { class: 'btn', title: 'Mois suivant', onclick: () => allerMois(1) }, icon('chevronRight', 16)));
  const cases = await call(api.planEntre(debut, fin)).catch(() => ({}));
  const nbJours = Number(fin.slice(8));
  const codesUtiles = PLAN_CODES.filter((c) => planState.agents.some((a) => Object.values(cases[a.id] || {}).some((v) => v.code === c.code)));
  const lignes = [];
  const totaux = { travailles: 0, codes: {}, hs: 0, parType: hsVide(), reg: hsVide(), ponct: hsVide() };
  for (const eq of PLAN_EQUIPES) {
    const agents = planState.agents.filter((a) => a.equipe === eq.id && presentEntre(a, debut, fin));
    if (!agents.length) continue;
    lignes.push(h('tr', { class: 'syn-equipe', style: { '--eq': eq.couleur() } }, h('td', { colSpan: 4 + codesUtiles.length }, h('span', { class: 'eq-pastille' }), eq.label, eq.heures ? h('small', {}, ` ${eq.heures}`) : null)));
    for (const a of agents) {
      // Seulement sa période de présence dans le mois.
      const deb = a.arrivee && a.arrivee > debut ? a.arrivee : debut;
      const fn = a.depart && a.depart < fin ? a.depart : fin;
      const s = syntheseAgent(cases[a.id] || {}, deb, fn, a);
      const nbJoursAgent = Math.round((M.parseISODate(fn) - M.parseISODate(deb)) / 864e5) + 1;
      totaux.travailles += s.travailles;
      totaux.hs += s.hs;
      for (const t of HS_TYPES) {
        totaux.parType[t.id] += s.parType[t.id];
        totaux.reg[t.id] += s.reg[t.id];
        totaux.ponct[t.id] += s.ponct[t.id];
      }
      for (const [c, n] of Object.entries(s.codes)) totaux.codes[c] = (totaux.codes[c] || 0) + n;
      // Barre : composition du mois (travaillé + chaque code).
      const barre = h('div', { class: 'syn-barre', title: `${s.travailles} jour(s) travaillé(s)` },
        h('i', { style: { flex: s.travailles, background: eq.couleur() } }),
        PLAN_CODES.filter((c) => s.codes[c.code]).map((c) => h('i', { style: { flex: s.codes[c.code], background: c.couleur }, title: `${c.label} : ${s.codes[c.code]}` })),
        h('i', { class: 'vide', style: { flex: Math.max(0, nbJoursAgent - s.travailles - Object.values(s.codes).reduce((x, n) => x + n, 0)) } }));
      lignes.push(h('tr', { class: 'syn-agent', onclick: () => detailAgent(a, cases[a.id] || {}, debut, fin) },
        h('th', { title: datesAgent(a) }, a.nom, pastillesRoles(a), datesAgent(a) ? h('small', { class: 'ag-dates' }, datesAgent(a)) : null),
        h('td', { class: 'num' }, h('b', {}, s.travailles)),
        celluleHs(s, () => detailHs(a, cases[a.id] || {}, deb, fn)),
        codesUtiles.map((c) => h('td', { class: 'num' }, s.codes[c.code] ? h('span', { class: 'syn-badge', style: { '--c': c.couleur } }, s.codes[c.code]) : h('span', { class: 'muted' }, '·'))),
        h('td', {}, barre)));
    }
  }
  return h('div', { class: 'card plan-synthese' },
    h('div', { class: 'card-head' }, h('span', { class: 'ch-icon' }, icon('chart', 16)), `Synthèse par agent · ${fmtMois(y, m)}`,
      h('span', { class: 'hint' }, 'Cliquer sur un agent pour le détail du mois')),
    h('div', { class: 'card-body plan-scroll' }, h('table', { class: 'grid syn-table' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Agent'), h('th', { class: 'num', title: 'Du lundi au vendredi sans absence, plus les jours codés T, H ou VM' }, 'Travaillés'),
        h('th', { class: 'num syn-hs', title: reglesHs() ? 'Heures supp du mois (bleues, rouges, vertes) : détail au survol' : 'Heures supp du mois' }, 'H. supp'),
        codesUtiles.map((c) => h('th', { class: 'num', title: c.label }, h('span', { class: 'syn-badge', style: { '--c': c.couleur } }, c.code))), h('th', {}, 'Répartition du mois'))),
      h('tbody', {}, lignes),
      h('tfoot', {}, h('tr', {}, h('th', {}, 'Total'), h('td', { class: 'num' }, h('b', {}, totaux.travailles)), celluleHs(totaux),
        codesUtiles.map((c) => h('td', { class: 'num' }, h('b', {}, totaux.codes[c.code] || 0))), h('td', {})))),
    codesUtiles.length ? null : h('p', { class: 'muted syn-vide' }, 'Aucun code saisi ce mois-ci : tout le monde travaille normalement.')));
}

// Distribution de gants : dernière date par type pour chaque agent, et
// une ligne pour en distribuer (type au choix, date du jour par défaut).
const GANTS = [
  { id: 'pluie', label: 'Gants de pluie', couleur: '#1971c2' },
  { id: 'fourres', label: 'Gants fourrés', couleur: '#c2410c' },
  { id: 'gants', label: 'Gants', couleur: '#475569' },
];
function vueGants() {
  const g = planState.gants;
  const derniere = (agentId, type) => g.distributions.find((x) => x.agentId === agentId && x.type === type);
  const effacer = async (agent, x) => {
    const t = GANTS.find((y) => y.id === x.type);
    if (await ask('Effacer cette date ?', `${t.label} du ${fmtCourt(x.date)} pour ${agent.nom}.`, [{ label: 'Non', value: 'no' }, { label: 'Effacer', value: 'yes', cls: 'danger' }]) !== 'yes') return;
    try {
      planState.gants = await call(api.planGantsAnnuler(x.id));
      renderPlanning({ reload: false });
    } catch (err) {
      toast(err.message);
    }
  };
  const distribuer = async (agent, type, date) => {
    try {
      planState.gants = await call(api.planGantsDistribuer(agent.id, type, date, S.user));
      toast(`${GANTS.find((x) => x.id === type).label} : ${agent.nom}, le ${fmtCourt(date)}`);
      renderPlanning({ reload: false });
    } catch (err) {
      toast(`Non enregistré : ${err.message}`);
    }
  };
  // Un service à la fois (comme la semaine « par service »).
  const equipes = PLAN_EQUIPES.filter((eq) => planState.agents.some((a) => a.equipe === eq.id && !estParti(a)));
  if (!equipes.some((eq) => eq.id === planState.gantsSvc)) planState.gantsSvc = equipes.length ? equipes[0].id : null;
  const eq = equipes.find((x) => x.id === planState.gantsSvc);
  const agents = eq ? planState.agents.filter((a) => a.equipe === eq.id && !estParti(a)) : [];
  const lignes = agents.map((a) => {
    const type = h('select', { class: 'gt-type', 'aria-label': `Type de gants pour ${a.nom}` }, GANTS.map((t) => h('option', { value: t.id }, t.label)));
    const date = h('input', { type: 'date', class: 'gt-date', value: aujourdhui(), max: aujourdhui(), 'aria-label': 'Date de distribution' });
    return h('tr', { class: 'gt-ligne' },
      h('th', {}, a.nom),
      GANTS.map((t) => {
        const d = derniere(a.id, t.id);
        return h('td', { class: 'gt-cell' }, d ? [h('b', { style: { color: t.couleur } }, fmtCourt(d.date)),
          h('button', { class: 'o-btn rm gt-effacer', title: 'Effacer cette date (erreur de saisie)', 'aria-label': `Effacer ${t.label} de ${a.nom}`, onclick: () => effacer(a, d) }, icon('x', 12))] : h('span', { class: 'muted' }, '—'));
      }),
      h('td', { class: 'gt-action' }, type, date,
        h('button', { class: 'btn small primary', onclick: () => { if (date.value) distribuer(a, type.value, date.value); } }, icon('check', 13), 'Distribuer')));
  });
  // Dernières distributions du service : à qui, quel jour, quels gants (le plus récent en haut).
  const ids = new Set(agents.map((a) => a.id));
  const parJour = new Map();
  for (const x of g.distributions.filter((y) => ids.has(y.agentId)).sort((p, q) => q.date.localeCompare(p.date) || q.le.localeCompare(p.le))) {
    if (!parJour.has(x.date)) parJour.set(x.date, []);
    parJour.get(x.date).push(x);
  }
  const jourLong = (iso) => new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(M.parseISODate(iso));
  const journal = h('div', { class: 'card gt-journal', style: eq ? { '--eq': eq.couleur() } : null },
    h('div', { class: 'card-head' }, h('span', { class: 'ch-icon' }, icon('list', 16)), `Dernières distributions · ${eq ? eq.label : ''}`),
    h('div', { class: 'card-body' }, parJour.size ? [...parJour].map(([d, xs]) => h('div', { class: 'gt-jour' },
      h('div', { class: 'gt-jour-date' }, jourLong(d)),
      xs.map((x) => {
        const t = GANTS.find((y) => y.id === x.type);
        const a = agents.find((y) => y.id === x.agentId);
        return h('div', { class: 'gt-jour-ligne' }, h('span', { class: 'gt-pastille', style: { background: t.couleur } }), h('b', {}, a ? a.nom : '?'), h('span', {}, t.label));
      }))) : h('p', { class: 'muted' }, 'Aucune distribution pour ce service.')));
  return h('div', { class: 'gt-vue' },
    h('div', { class: 'seg gt-seg' }, equipes.map((x) => h('button', { class: x.id === planState.gantsSvc ? 'on' : '', style: { '--eq': x.couleur() }, onclick: () => { planState.gantsSvc = x.id; renderPlanning({ reload: false }); } },
      h('span', { class: 'eq-pastille' }), x.label))),
    h('div', { class: 'gt-grille' },
      h('div', { class: 'card plan-synthese' },
        h('div', { class: 'card-head' }, h('span', { class: 'ch-icon' }, icon('hand', 16)), `Distribution de gants · ${eq ? eq.label : ''}`,
          h('span', { class: 'hint' }, 'Une date par type : une nouvelle distribution remplace la précédente')),
        h('div', { class: 'card-body plan-scroll' }, h('table', { class: 'grid syn-table gt-table' },
          h('thead', {}, h('tr', {}, h('th', {}, 'Agent'), GANTS.map((t) => h('th', {}, h('span', { class: 'gt-pastille', style: { background: t.couleur } }), t.label)), h('th', {}, 'Distribuer'))),
          h('tbody', {}, lignes)))),
      journal));
}

// Heures supp de l'année par agent, face au plafond annuel.
const PLAFOND_HS = 400;
async function vueAnnuelle(head) {
  if (!planState.annee) planState.annee = Number(aujourdhui().slice(0, 4));
  const y = planState.annee;
  const allerAn = (n) => { planState.annee = y + n; renderPlanning({ reload: false }); };
  head.append(
    h('button', { class: 'btn', title: 'Année précédente', onclick: () => allerAn(-1) }, icon('chevronLeft', 16)),
    h('div', { class: 'plan-periode mois' }, String(y)),
    h('button', { class: 'btn', title: 'Année suivante', onclick: () => allerAn(1) }, icon('chevronRight', 16)));
  const debut = `${y}-01-01`;
  const fin = `${y}-12-31`;
  const cases = await call(api.planEntre(debut, fin)).catch(() => ({}));
  const moisCourant = aujourdhui().slice(0, 4) === String(y) ? Number(aujourdhui().slice(5, 7)) : 12;
  const MOIS_COURTS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  const lignes = [];
  for (const eq of PLAN_EQUIPES) {
    const agents = planState.agents.filter((a) => a.equipe === eq.id && presentEntre(a, debut, fin));
    if (!agents.length) continue;
    lignes.push(h('tr', { class: 'syn-equipe', style: { '--eq': eq.couleur() } }, h('td', { colSpan: 16 }, h('span', { class: 'eq-pastille' }), eq.label)));
    for (const a of agents) {
      const deb = a.arrivee && a.arrivee > debut ? a.arrivee : debut;
      const fn = a.depart && a.depart < fin ? a.depart : fin;
      // Total à ce jour (l'année en cours n'est pas finie) ; projection jusqu'au 31/12 à côté.
      const jusqua = aujourdhui() < fn ? aujourdhui() : fn;
      const s = jusqua >= deb ? syntheseAgent(cases[a.id] || {}, deb, jusqua, a) : syntheseAgent({}, deb, deb, null);
      const projete = jusqua < fn ? syntheseAgent(cases[a.id] || {}, deb, fn, a).hs : null;
      const parMois = MOIS_COURTS.map((_, i) => {
        const d1 = `${y}-${String(i + 1).padStart(2, '0')}-01`;
        const d2 = isoAjout(i === 11 ? `${y + 1}-01-01` : `${y}-${String(i + 2).padStart(2, '0')}-01`, -1);
        const a1 = d1 < deb ? deb : d1;
        // Mois passés et en cours : à ce jour ; mois à venir : prévision (grisée).
        const borne = i + 1 <= moisCourant && jusqua < fn ? jusqua : fn;
        const a2 = d2 > borne ? borne : d2;
        return a1 <= a2 ? syntheseAgent(cases[a.id] || {}, a1, a2, a).hs : 0;
      });
      const pct = s.hs / PLAFOND_HS;
      const niveau = pct >= 1 ? 'depasse' : pct >= 0.8 ? 'proche' : 'ok';
      lignes.push(h('tr', { class: `syn-agent an-${niveau}`, onclick: () => detailHs(a, cases[a.id] || {}, deb, jusqua >= deb ? jusqua : deb) },
        h('th', { title: datesAgent(a) }, a.nom, pastillesRoles(a), datesAgent(a) ? h('small', { class: 'ag-dates' }, datesAgent(a)) : null),
        parMois.map((v, i) => h('td', { class: `num an-mois${i + 1 > moisCourant ? ' futur' : ''}` }, v ? fmtHs(v).replace('+', '') : h('span', { class: 'muted' }, '·'))),
        h('td', { class: 'num' }, h('b', {}, `${fmtHs(s.hs).replace('+', '')}`)),
        h('td', { class: 'an-plafond' },
          h('div', { class: 'an-barre', title: HS_TYPES.filter((t) => s.parType[t.id]).map((t) => `${t.label} : ${fmtHs(s.parType[t.id])}`).join(' · ') },
            HS_TYPES.filter((t) => s.parType[t.id]).map((t) => h('i', { style: { width: `${Math.min(100, (s.parType[t.id] / PLAFOND_HS) * 100)}%`, background: t.couleur } }))),
          h('span', { class: 'an-reste' }, pct >= 1 ? `dépassé de ${fmtHs(s.hs - PLAFOND_HS).replace('+', '')}` : `reste ${fmtHs(PLAFOND_HS - s.hs).replace('+', '')}`,
            projete != null ? h('small', { class: projete > PLAFOND_HS ? 'alerte' : '', title: 'Si le planning reste tel quel jusqu\'au 31 décembre' }, `fin d'année ≈ ${fmtHs(projete).replace('+', '')}`) : null))));
    }
  }
  return h('div', { class: 'card plan-synthese' },
    h('div', { class: 'card-head' }, h('span', { class: 'ch-icon' }, icon('clock', 16)), `Heures supp · ${y}`,
      h('span', { class: 'hint' }, `Plafond ${PLAFOND_HS} h par an · orange à 80 % · cliquer sur un agent pour le détail`)),
    h('div', { class: 'card-body plan-scroll' }, h('table', { class: 'grid syn-table an-table' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Agent'), MOIS_COURTS.map((m) => h('th', { class: 'num' }, m)), h('th', { class: 'num', title: 'Heures supp à ce jour' }, 'Total'), h('th', {}, `Plafond ${PLAFOND_HS} h`))),
      h('tbody', {}, lignes))));
}

// Détail d'un agent : mini calendrier du mois.
function detailAgent(agent, cases, debut, fin) {
  const eq = PLAN_EQUIPES.find((e) => e.id === agent.equipe) || PLAN_EQUIPES[PLAN_EQUIPES.length - 1];
  const premier = M.parseISODate(debut);
  const decal = (premier.getDay() + 6) % 7;
  const cellules = [...Array(decal).fill(null)];
  for (let d = debut; d <= fin; d = isoAjout(d, 1)) cellules.push(d);
  const s = syntheseAgent(cases, debut, fin, agent);
  const dlg = h('dialog', { class: 'plan-detail' }, h('div', { class: 'dialog-body' },
    h('h2', {}, agent.nom, h('small', { class: 'muted' }, ` · ${eq.label}${eq.heures ? ` ${eq.heures}` : ''}`)),
    h('div', { class: 'det-resume' }, h('span', { class: 'syn-badge', style: { '--c': eq.couleur() } }, `${s.travailles} travaillés`),
      HS_TYPES.filter((t) => s.parType[t.id]).map((t) => h('button', { class: 'syn-badge det-hs-btn', style: { '--c': t.couleur }, title: `régulières ${fmtHs(s.reg[t.id])}, ponctuelles ${fmtHs(s.ponct[t.id])} · cliquer pour le détail`, onclick: () => detailHs(agent, cases, debut, fin) }, `${fmtHs(s.parType[t.id])} ${t.label.toLowerCase()}`)),
      PLAN_CODES.filter((c) => s.codes[c.code]).map((c) => h('span', { class: 'syn-badge', style: { '--c': c.couleur } }, `${s.codes[c.code]} ${c.label.toLowerCase()}`))),
    h('div', { class: 'det-cal' }, JOURS_COURTS.map((j) => h('div', { class: 'det-j' }, j)), cellules.map((d) => {
      if (!d) return h('div', { class: 'det-vide' });
      const v = valeurCase(agent, d, cases[d]);
      const c = v && planCode(v.code);
      return h('div', { class: `det-case${estWeekEnd(d) ? ' we' : ''}`, style: c ? { '--c': c.couleur } : null, title: c ? `${c.label}${v.texte ? ` (${v.texte})` : ''}` : '' },
        h('span', { class: 'det-num' }, Number(d.slice(8))), c ? h('b', {}, v.code === 'H' && v.texte ? v.texte : v.code === 'HS' && v.hs ? fmtHs(v.hs) : c.code) : null,
        v && v.hs && v.code !== 'HS' ? h('small', { class: 'det-hs' }, fmtHs(v.hs)) : null);
    })),
    h('div', { class: 'dialog-actions' }, h('span', { class: 'spacer' }), h('button', { class: 'btn primary', onclick: () => dlg.close() }, 'Fermer'))));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

// Détail du calcul des heures supp d'un agent sur une période : automatiques
// regroupées par motif, saisies et corrections jour par jour.
function detailHs(agent, cases, debut, fin) {
  const auto = new Map();
  const saisies = [];
  const corrections = [];
  const tot = hsVide();
  const jourTxt = (d) => new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }).format(M.parseISODate(d));
  const heures = (r) => HS_TYPES.map((t) => h('td', { class: 'num' }, r[t.id] ? h('b', { style: { color: t.couleur } }, fmtHs(r[t.id])) : h('span', { class: 'muted' }, '·')));
  for (let d = debut; d <= fin; d = isoAjout(d, 1)) {
    const val = cases[d];
    const hj = hsDuJour(agent, d, val);
    for (const t of HS_TYPES) tot[t.id] += hj.reg[t.id] + hj.ponct[t.id];
    if (hj.corrige) {
      const avant = HS_TYPES.reduce((x, t) => x + hj.calcule[t.id], 0);
      corrections.push({ d, reg: hj.reg, texte: val.hsReg ? `Corrigées à la main (calculé ${fmtHs(avant)})` : `Retirées à la main (calculé ${fmtHs(avant)})` });
    } else if (hj.motif) {
      const g = auto.get(hj.motif) || { motif: hj.motif, jours: [], reg: hsVide() };
      g.jours.push(d);
      for (const t of HS_TYPES) g.reg[t.id] += hj.reg[t.id];
      auto.set(hj.motif, g);
    }
    if (HS_TYPES.some((t) => hj.ponct[t.id])) {
      const c = val && planCode(val.code);
      saisies.push({ d, reg: hj.ponct, texte: `${c && c.code !== 'HS' ? `${c.label} + heures` : 'Heures'} saisies dans la case${val.texte ? ` (${val.texte})` : ''}` });
    }
  }
  const section = (titre, lignes) => (lignes.length ? [h('tr', { class: 'dhs-section' }, h('td', { colSpan: 5 }, titre)), lignes] : null);
  const total = HS_TYPES.reduce((x, t) => x + tot[t.id], 0);
  const dlg = h('dialog', { class: 'plan-detail dhs' }, h('div', { class: 'dialog-body' },
    h('h2', {}, 'Heures supp', h('small', { class: 'muted' }, ` · ${agent.nom} · ${fmtJour(debut)} → ${fmtJour(fin)}`)),
    h('div', { class: 'det-resume' }, HS_TYPES.filter((t) => tot[t.id]).map((t) => h('span', { class: 'syn-badge', style: { '--c': t.couleur } }, `${fmtHs(tot[t.id])} ${t.label.toLowerCase()}`))),
    h('table', { class: 'grid dhs-table' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Jour(s)'), h('th', {}, 'Motif'), HS_TYPES.map((t) => h('th', { class: 'num', style: { color: t.couleur } }, t.label)))),
      h('tbody', {},
        section('Automatiques', [...auto.values()].map((g) => h('tr', {},
          h('td', { class: 'dhs-jours', title: g.jours.map(jourTxt).join(', ') }, g.jours.length > 1 ? `${g.jours.length} jours` : jourTxt(g.jours[0]),
            g.jours.length > 1 ? h('small', {}, g.jours.map((d) => Number(d.slice(8))).join(', ')) : null),
          h('td', {}, g.motif), heures(g.reg)))),
        section('Corrigées à la main', corrections.map((x) => h('tr', {}, h('td', {}, jourTxt(x.d)), h('td', {}, x.texte), heures(x.reg)))),
        section('Saisies', saisies.map((x) => h('tr', {}, h('td', {}, jourTxt(x.d)), h('td', {}, x.texte), heures(x.reg))))),
      h('tfoot', {}, h('tr', {}, h('th', {}, 'Total'), h('th', {}, fmtHs(total)), heures(tot)))),
    total ? null : h('p', { class: 'muted' }, 'Aucune heure supp sur la période.'),
    h('div', { class: 'dialog-actions' }, h('span', { class: 'spacer' }), h('button', { class: 'btn primary', onclick: () => dlg.close() }, 'Fermer'))));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

/* ---------- Gestion des agents ---------- */

function vueAgents() {
  const liste = planState.agents.map((a) => ({ ...a }));
  const enregistrer = async () => {
    try {
      planState.agents = await call(api.planSaveAgents(liste));
      await rafraichirAgentsAbsents();
      renderPlanning({ reload: false });
    } catch (err) {
      toast(`Non enregistré : ${err.message}`);
    }
  };
  const groupes = PLAN_EQUIPES.map((eq) => {
    const agents = liste.filter((a) => a.equipe === eq.id && !estParti(a));
    const nom = h('input', { type: 'text', placeholder: `Ajouter un agent ${eq.id === 'autres' ? '' : `(${eq.label.toLowerCase()})`}`, maxLength: 40 });
    const ajouter = () => {
      const n = nom.value.trim();
      if (!n) return;
      if (liste.some((x) => x.nom.toLowerCase() === n.toLowerCase())) return toast(`« ${n} » est déjà dans le planning.`);
      liste.push({ nom: n, equipe: eq.id });
      return enregistrer();
    };
    nom.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ajouter(); } });
    return h('div', { class: 'card ag-groupe', style: { '--eq': eq.couleur() } },
      h('div', { class: 'card-head' }, h('span', { class: 'eq-pastille' }), eq.label, eq.heures ? h('span', { class: 'hint' }, eq.heures) : null, h('span', { class: 'hint' }, plural(agents.length, 'agent'))),
      h('div', { class: 'card-body' },
        agents.length ? h('div', { class: 'ag-liste' }, agents.map((a) => {
          const i = liste.indexOf(a);
          const memes = liste.filter((x) => x.equipe === a.equipe && !estParti(x));
          const pos = memes.indexOf(a);
          const deplacer = (sens) => {
            const autre = memes[pos + sens];
            if (!autre) return;
            const j = liste.indexOf(autre);
            [liste[i], liste[j]] = [liste[j], liste[i]];
            enregistrer();
          };
          return h('div', { class: 'ag-ligne' },
            h('span', { class: 'ag-nom', title: datesAgent(a) }, a.nom,
              a.equipe !== 'responsables' ? h('button', { class: `ag-role${a.role ? ' defini' : ''}`, title: rolesDe(a).length > 1 ? `Rôles : ${rolesDe(a).join(', ')} (habituel : ${a.role}) · cliquer pour changer` : 'Rôle(s) de l\'agent (cliquer pour changer)', onclick: (e) => menuRoles(e.currentTarget, a, enregistrer) }, rolesDe(a).length ? h('span', { class: 'ag-role-pill', style: { '--fond': fondRoles(a) } }, rolesDe(a).join(' · ')) : '+ rôle') : null,
              datesAgent(a) ? h('small', { class: 'ag-dates' }, datesAgent(a)) : null),
            a.equipe === 'responsables'
              ? h('select', { title: 'Service du responsable (ou « Changer d\'équipe »)', class: 'ag-service', onchange: (e) => {
                if (e.target.value.startsWith('eq:')) a.equipe = e.target.value.slice(3);
                else a.service = e.target.value || undefined;
                enregistrer();
              } },
              h('option', { value: '', selected: !a.service }, 'Service…'),
              PLAN_EQUIPES.filter((x) => ['matin', 'apresmidi', 'nuit'].includes(x.id)).map((x) => h('option', { value: x.id, selected: x.id === a.service }, x.label)),
              h('optgroup', { label: 'Changer d\'équipe' }, PLAN_EQUIPES.filter((x) => x.id !== 'responsables').map((x) => h('option', { value: `eq:${x.id}` }, x.label))))
              : h('select', { title: 'Équipe', onchange: (e) => { a.equipe = e.target.value; enregistrer(); } }, PLAN_EQUIPES.map((x) => h('option', { value: x.id, selected: x.id === a.equipe }, x.label))),
            h('button', { class: 'o-btn haut', title: 'Monter', disabled: pos === 0, onclick: () => deplacer(-1) }, icon('chevronLeft', 14)),
            h('button', { class: 'o-btn bas', title: 'Descendre', disabled: pos === memes.length - 1, onclick: () => deplacer(1) }, icon('chevronRight', 14)),
            h('button', { class: 'o-btn', title: 'Renommer', onclick: async () => {
              const n = ((await promptText('Renommer l’agent', a.nom)) || '').trim();
              if (n && n !== a.nom) { a.nom = n; enregistrer(); }
            } }, icon('edit', 14)),
            h('button', { class: 'o-btn', title: 'Arrivée / départ', onclick: () => datesAgentDialog(a, enregistrer) }, icon('clock', 14)),
            h('button', { class: 'o-btn ag-discret', title: 'Fusionner avec un autre agent (même personne, autre orthographe)', onclick: () => fusionnerAgent(a) }, icon('users', 14)),
            h('button', { class: 'o-btn rm', title: 'Retirer (départ de l\'agent)', onclick: () => retirerAgent(a, liste, enregistrer) }, icon('x', 14)));
        })) : h('div', { class: 'muted ag-vide' }, 'Aucun agent.'),
        h('div', { class: 'row ag-ajout' }, nom, h('button', { class: 'btn small', onclick: ajouter }, icon('plus', 13), 'Ajouter'))));
  });
  return h('div', { class: 'plan-agents' },
    reglageDimanche(),
    h('div', { class: 'row plan-info-ligne' }, h('p', { class: 'muted plan-info' }, icon('users', 14), ' Ces agents sont aussi ceux proposés dans « Agents absents » de la main courante.'), h('span', { class: 'spacer' }), boutonImport('btn small')),
    h('div', { class: 'ag-grille' }, groupes),
    anciensAgents(liste, enregistrer),
    liste.length ? h('div', { class: 'plan-vider' }, h('button', { class: 'lien-discret', onclick: viderPlanning }, 'Vider le planning…')) : null);
}

// Ouverture ponctuelle du dimanche : période (début, fin facultative).
function reglageDimanche() {
  const p = (planState.config && planState.config.dimanches) || { debut: '', fin: '' };
  const enregistrer = async (champ, v) => {
    try {
      planState.config = await call(api.planSaveConfig({ ...planState.config, dimanches: { ...p, [champ]: v } }));
    } catch (err) {
      toast(`Non enregistré : ${err.message}`);
    }
    renderPlanning({ reload: false });
  };
  return h('div', { class: 'card dim-reglage' }, h('div', { class: 'card-body row' },
    h('b', {}, 'Dimanches ouverts'), h('span', { class: 'muted' }, 'matin 6h-12h · nuit 20h30-2h30 (6h rouges)'),
    h('span', { class: 'spacer' }),
    h('label', {}, 'du ', h('input', { type: 'date', value: p.debut, onchange: (e) => enregistrer('debut', e.target.value) })),
    h('label', {}, ' au ', h('input', { type: 'date', value: p.fin, onchange: (e) => enregistrer('fin', e.target.value) })),
    h('span', { class: 'muted' }, p.debut ? (p.fin ? '' : '(sans fin)') : '(fermés)')));
}

// Agents partis : repliés en bas de l'onglet, leurs anciennes cases restent visibles.
function anciensAgents(liste, enregistrer) {
  const partis = liste.filter(estParti).sort((a, b) => b.depart.localeCompare(a.depart));
  if (!partis.length) return null;
  return h('details', { class: 'card ag-anciens' },
    h('summary', { class: 'card-head' }, icon('users', 15), `Anciens agents (${partis.length})`, h('span', { class: 'hint' }, 'Partis : visibles seulement sur les semaines où ils étaient là')),
    h('div', { class: 'card-body ag-liste' }, partis.map((a) => h('div', { class: 'ag-ligne' },
      h('span', { class: 'ag-nom' }, a.nom, h('small', { class: 'ag-dates' }, `${(PLAN_EQUIPES.find((e) => e.id === a.equipe) || { label: a.equipe }).label} · ${datesAgent(a)}`)),
      h('button', { class: 'o-btn', title: 'Arrivée / départ', onclick: () => datesAgentDialog(a, enregistrer) }, icon('clock', 14)),
      h('button', { class: 'o-btn ag-discret', title: 'Fusionner avec un autre agent', onclick: () => fusionnerAgent(a) }, icon('users', 14)),
      h('button', { class: 'o-btn rm', title: 'Supprimer complètement', onclick: () => retirerAgent(a, liste, enregistrer, { definitif: true }) }, icon('x', 14))))));
}

// Retirer un agent = noter son dernier jour : il reste affiché dans le
// planning jusqu'à cette date, puis passe dans « Anciens agents ».
// La suppression complète (plus aucune trace dans le planning) reste possible.
function retirerAgent(a, liste, enregistrer, { definitif = false } = {}) {
  const veille = isoAjout(aujourdhui(), -1);
  const date = h('input', { type: 'date', value: a.depart || (a.arrivee && a.arrivee > veille ? a.arrivee : veille) });
  const supprimer = async () => {
    dlg.close();
    if (await ask('Supprimer complètement ?', `« ${a.nom} » disparaîtra de toutes les semaines du planning (ses cases restent dans les fichiers mais ne sont plus affichées).`,
      [{ label: 'Annuler', value: 'no' }, { label: 'Supprimer', value: 'yes', cls: 'danger' }]) !== 'yes') return;
    liste.splice(liste.indexOf(a), 1);
    enregistrer();
  };
  const dlg = h('dialog', { class: 'plan-fusion' }, h('div', { class: 'dialog-body' },
    h('h2', {}, definitif ? `Supprimer ${a.nom} ?` : `Retirer ${a.nom}`),
    definitif ? h('p', {}, 'Cet agent est déjà parti. Vous pouvez corriger son dernier jour ou le supprimer complètement du planning.')
      : h('p', {}, 'L\'agent reste affiché dans le planning jusqu\'à son dernier jour (historique, synthèse), puis passe dans « Anciens agents ». Il n\'est plus proposé dans « Agents absents » après cette date.'),
    h('label', { class: 'field' }, h('span', {}, 'Dernier jour'), date),
    h('div', { class: 'dialog-actions' },
      h('button', { class: 'btn ghost danger-text', onclick: supprimer, title: 'Plus aucune trace dans le planning' }, 'Supprimer complètement'),
      h('span', { class: 'spacer' }),
      h('button', { class: 'btn ghost', onclick: () => dlg.close() }, 'Annuler'),
      h('button', { class: 'btn primary', onclick: () => {
        if (!date.value) { toast('Indiquez le dernier jour.'); return; }
        if (a.arrivee && date.value < a.arrivee) { toast('Le dernier jour doit être après l\'arrivée.'); return; }
        a.depart = date.value;
        dlg.close();
        enregistrer();
      } }, definitif ? 'Enregistrer' : 'Retirer'))));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

// Dates d'arrivée et de départ d'un agent.
function datesAgentDialog(a, enregistrer) {
  const arrivee = h('input', { type: 'date', value: a.arrivee || '' });
  const depart = h('input', { type: 'date', value: a.depart || '' });
  const dlg = h('dialog', { class: 'plan-fusion' }, h('div', { class: 'dialog-body' },
    h('h2', {}, a.nom),
    h('p', { class: 'muted' }, 'Laisser vide si l\'agent est là depuis le début ou toujours présent. En dehors de ces dates, il n\'apparaît pas et ne compte pas dans l\'effectif.'),
    h('div', { class: 'row', style: { gap: '12px' } },
      h('label', { class: 'field' }, h('span', {}, 'Arrivé le'), arrivee),
      h('label', { class: 'field' }, h('span', {}, 'Parti le (dernier jour)'), depart)),
    h('div', { class: 'dialog-actions' }, h('span', { class: 'spacer' }),
      h('button', { class: 'btn ghost', onclick: () => dlg.close() }, 'Annuler'),
      h('button', { class: 'btn primary', onclick: () => {
        if (arrivee.value && depart.value && depart.value < arrivee.value) { toast('Le départ doit être après l\'arrivée.'); return; }
        a.arrivee = arrivee.value || undefined;
        a.depart = depart.value || undefined;
        dlg.close();
        enregistrer();
      } }, 'Enregistrer'))));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

// Fusion discrète : l'agent choisi récupère les cases de `a`, qui disparaît.
function fusionnerAgent(a) {
  const autres = planState.agents.filter((x) => x.id !== a.id).sort((x, y) => x.nom.localeCompare(y.nom, 'fr'));
  if (!autres.length) return;
  const choix = h('select', {}, autres.map((x) => h('option', { value: x.id }, `${x.nom} · ${(PLAN_EQUIPES.find((e) => e.id === x.equipe) || { label: x.equipe }).label}`)));
  const dlg = h('dialog', { class: 'plan-fusion' }, h('div', { class: 'dialog-body' },
    h('h2', {}, 'Fusionner deux agents'),
    h('p', {}, `Même personne écrite autrement ? Les cases de « ${a.nom} » rejoignent l'agent choisi (ses propres cases priment), puis « ${a.nom} » est retiré.`),
    h('label', { class: 'field' }, h('span', {}, 'Garder'), choix),
    h('div', { class: 'dialog-actions' }, h('span', { class: 'spacer' }),
      h('button', { class: 'btn ghost', onclick: () => dlg.close() }, 'Annuler'),
      h('button', { class: 'btn primary', onclick: async () => {
        dlg.close();
        try {
          const r = await call(api.planFusionner(a.id, choix.value, S.user));
          planState.agents = r.agents;
          planSemCache.clear();
          await rafraichirAgentsAbsents();
          toast(`« ${a.nom} » fusionné avec « ${autres.find((x) => x.id === choix.value).nom} ».`);
        } catch (err) {
          toast(`Fusion impossible : ${err.message}`);
        }
        renderPlanning();
      } }, 'Fusionner'))));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

// Vider le planning (agents et semaines) avant de réimporter un classeur propre.
async function viderPlanning() {
  if (await ask('Vider le planning ?', 'Tous les agents et toutes les semaines (cases, notes, repères) du planning de ce site seront supprimés, pour tous les postes. Les codes de l\'onglet « Codes » sont gardés.\n\nVous pourrez ensuite réimporter le classeur Excel.',
    [{ label: 'Annuler', value: 'no' }, { label: 'Continuer', value: 'yes', cls: 'danger' }]) !== 'yes') return;
  const mot = await promptText('Confirmer', 'Tapez VIDER', { text: 'Pour confirmer, tapez VIDER en majuscules.' });
  if (mot !== 'VIDER') {
    if (mot != null) toast('Planning conservé (confirmation incorrecte).');
    return;
  }
  try {
    await call(api.planVider());
    planState.agents = [];
    planState.semaine = null;
    planSemCache.clear();
    S.agentsPlanning = false;
    S.agents = await call(api.loadAgents()).catch(() => []);
    toast('Planning vidé.');
  } catch (err) {
    toast(`Non vidé : ${err.message}`);
  }
  renderPlanning();
}

/* ---------- Codes (abréviations) ---------- */

// Chaque abréviation peut être détaillée : libellé, couleur, compte comme absence.
function vueCodes() {
  const site = (planState.codes || []).map((c) => ({ ...c }));
  const enregistrer = async (list) => {
    try {
      planState.codes = await call(api.planSaveCodes(list));
      majPlanCodes();
      planSemCache.clear();
    } catch (err) {
      toast(`Non enregistré : ${err.message}`);
    }
    await renderPlanning({ reload: false });
    const b = document.querySelector('.roles-couleurs-btn');
    if (b) menuCouleursRoles(b);
  };
  // Modifie (ou crée) l'entrée du site pour ce code.
  const modifier = (c, champ, valeur) => {
    const list = site.filter((x) => x.code !== c.code);
    const actuel = site.find((x) => x.code === c.code) || { code: c.code, label: c.label, couleur: c.couleur, absence: !!c.absence };
    enregistrer([...list, { ...actuel, [champ]: valeur }]);
  };
  const ligne = (c) => {
    const perso = site.some((x) => x.code === c.code);
    const fixe = ['H', 'HS', 'RET'].includes(c.code);
    const label = h('input', { type: 'text', value: c.label, maxLength: 40, 'aria-label': `Libellé de ${c.code}` });
    label.addEventListener('change', () => modifier(c, 'label', label.value.trim() || c.code));
    const couleur = h('input', { type: 'color', value: c.couleur, title: 'Couleur', 'aria-label': `Couleur de ${c.code}` });
    couleur.addEventListener('change', () => modifier(c, 'couleur', couleur.value));
    return h('div', { class: 'code-ligne' },
      h('span', { class: 'plan-code', style: { '--c': c.couleur } }, c.code),
      label, couleur,
      h('label', { class: 'code-abs', title: fixe ? '' : 'L\'agent apparaît dans « Agents absents » et n\'est pas compté présent' },
        h('input', { type: 'checkbox', checked: !!c.absence, disabled: fixe, onchange: (e) => modifier(c, 'absence', e.target.checked) }), 'Absence'),
      c.base
        ? (perso ? h('button', { class: 'o-btn', title: 'Rétablir le réglage d\'origine', onclick: () => enregistrer(site.filter((x) => x.code !== c.code)) }, icon('arrowLeft', 14)) : h('span', { class: 'code-vide' }))
        : h('button', { class: 'o-btn rm', title: 'Retirer ce code', onclick: async () => {
          if (await ask('Retirer ce code ?', `« ${c.code} » ne sera plus proposé. Les cases qui le portent l'afficheront toujours, en gris.`,
            [{ label: 'Annuler', value: 'no' }, { label: 'Retirer', value: 'yes', cls: 'danger' }]) !== 'yes') return;
          enregistrer(site.filter((x) => x.code !== c.code));
        } }, icon('x', 14)));
  };
  const code = h('input', { type: 'text', placeholder: 'Code (ex. PAT)', maxLength: 5, style: { width: '110px', textTransform: 'uppercase' } });
  const label = h('input', { type: 'text', placeholder: 'Libellé (ex. Paternité)', maxLength: 40 });
  const absence = h('input', { type: 'checkbox' });
  const ajouter = () => {
    const c = code.value.trim().toUpperCase();
    if (!/^[A-Z0-9]{1,5}$/.test(c)) return toast('Code : 1 à 5 lettres ou chiffres.');
    if (PLAN_CODES.some((x) => x.code === c)) return toast(`« ${c} » existe déjà.`);
    return enregistrer([...site, { code: c, label: label.value.trim() || c, couleur: PLAN_COULEURS[site.length % PLAN_COULEURS.length], absence: absence.checked }]);
  };
  label.addEventListener('keydown', (e) => { if (e.key === 'Enter') ajouter(); });
  const base = PLAN_CODES.filter((c) => c.base);
  const autres = PLAN_CODES.filter((c) => !c.base);
  return h('div', { class: 'plan-codes' },
    h('p', { class: 'muted plan-info' }, icon('palette', 14), ' Détaillez les abréviations : libellé, couleur, et si elles comptent comme absence (« Agents absents », présents par équipe).'),
    h('div', { class: 'ag-grille' },
      h('div', { class: 'card' }, h('div', { class: 'card-head' }, 'Abréviations du site', h('span', { class: 'hint' }, plural(autres.length, 'code'))),
        h('div', { class: 'card-body' },
          autres.length ? h('div', { class: 'code-liste' }, autres.map(ligne)) : h('p', { class: 'muted' }, 'Aucune. Elles s\'ajoutent ici ou à l\'import d\'un planning Excel.'),
          h('div', { class: 'row code-ajout' }, code, label, h('label', { class: 'code-abs' }, absence, 'Absence'), h('button', { class: 'btn small', onclick: ajouter }, icon('plus', 13), 'Ajouter')))),
      h('div', { class: 'card' }, h('div', { class: 'card-head' }, 'Codes de base'),
        h('div', { class: 'card-body' }, h('div', { class: 'code-liste' }, base.map(ligne))))));
}

// La liste « Agents absents » de la saisie suit le planning quand il a des agents.
async function rafraichirAgentsAbsents() {
  if (!planState.agents.length) return;
  S.agents = planState.agents.filter((a) => !estParti(a)).map((a) => a.nom).sort((a, b) => a.localeCompare(b, 'fr'));
  S.agentsPlanning = true;
}

// Absents d'un service d'après le planning : agents de l'équipe du service
// dont la case du jour porte un code d'absence (ou un retard). null si pas de planning.
const planSemCache = new Map(); // lundi → { at, sem }
async function absentsPlanning(date, service) {
  if (!planState.agents.length) return null;
  const lundi = lundiDe(date);
  let entree = planSemCache.get(lundi);
  if (!entree || Date.now() - entree.at > 5000) {
    const sem = await call(api.planSemaine(date)).catch(() => null);
    entree = { at: Date.now(), sem: sem || { cases: {} } };
    planSemCache.set(lundi, entree);
  }
  const out = [];
  for (const a of planState.agents.filter((x) => equipeEff(x, (entree.sem.cases[x.id] || {})[date]) === service && presentLe(x, date))) {
    const v = (entree.sem.cases[a.id] || {})[date];
    const c = v && planCode(v.code);
    if (c && (c.absence || c.signale)) out.push({ nom: a.nom, motif: v.texte ? `${c.label} · ${v.texte}` : c.label, code: c.code });
  }
  return out;
}
const couleurMotif = (motif) => {
  const c = PLAN_CODES.find((x) => String(motif || '').startsWith(x.label));
  return c ? c.couleur : '#94a3b8';
};
