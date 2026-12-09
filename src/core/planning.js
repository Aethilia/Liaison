'use strict';

// Planning des agents d'un site : liste des agents (par équipe) et, pour
// chaque semaine (du lundi au dimanche), le code de chaque agent par jour.
// Rangé dans <données>/planning/ : agents.json et semaines/AAAA-MM-JJ.json
// (date du lundi). Chaque modification relit le fichier avant d'écrire, pour
// ne pas écraser ce qu'un autre poste vient de saisir dans la même semaine.

const fs = require('fs');
const path = require('path');

const EQUIPES = ['matin', 'apresmidi', 'nuit', 'responsables', 'autres'];
const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

function lundiDe(iso) {
  const d = new Date(`${iso}T12:00:00Z`);
  const j = (d.getUTCDay() + 6) % 7; // 0 = lundi
  d.setUTCDate(d.getUTCDate() - j);
  return d.toISOString().slice(0, 10);
}

function ajouterJours(iso, n) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function nettoyerCase(valeur) {
  const code = String((valeur && valeur.code) || '').trim();
  const texte = String((valeur && valeur.texte) || '').trim();
  const hs = Number(valeur && valeur.hs);
  const v = { code, texte };
  if (Number.isFinite(hs) && hs > 0) {
    v.hs = Math.round(hs * 100) / 100;
    // Type d'heures supp ponctuelles : bleues (normales), rouges (dimanche /
    // férié), vertes (nuit). Absent : déduit du jour à l'affichage.
    if (['bleu', 'rouge', 'vert'].includes(valeur.hsType)) v.hsType = valeur.hsType;
  }
  const couleur = couleurValide(valeur && valeur.couleur);
  if (couleur) v.couleur = couleur;
  // Responsable : service ponctuel ce jour-là (matin, après-midi, nuit).
  if (valeur && ['matin', 'apresmidi', 'nuit'].includes(valeur.service)) v.service = valeur.service;
  // HS automatiques du jour corrigées à la main (0 = retirées).
  const reg = valeur && valeur.hsReg != null && valeur.hsReg !== '' ? Number(valeur.hsReg) : NaN;
  if (Number.isFinite(reg) && reg >= 0) v.hsReg = Math.round(reg * 100) / 100;
  return code || texte || v.hs || v.service || v.hsReg != null ? v : null;
}

// Textes de case connus, gardés comme note sans rien demander : horaire, service
// du jour (NUIT, MATIN…), travail le dimanche T(M) / T(N).
const texteCompris = (t) => /^\s*\d{1,2}\s*h/i.test(t) || /^(NUIT|MATIN|APM|AM|SOIR)\b/i.test(t) || /^T\s*\((N|M|S|AM|APM)\)/i.test(t);

// Comparaison de deux cases (code, texte, HS) ; la couleur et ce qui n'existe que
// dans Liaison (service du jour, HS corrigées) ne comptent pas.
const caseRemplie = (v) => !!v && !!(v.code || v.texte || v.hs);
const memeCase = (a, b) => {
  if (!caseRemplie(a) && !caseRemplie(b)) return true;
  if (!caseRemplie(a) || !caseRemplie(b)) return false;
  return a.code === b.code && a.texte.toLowerCase() === b.texte.toLowerCase() && (a.hs || 0) === (b.hs || 0);
};

// Distance entre deux noms (sans accents, tirets ni espaces) : 0 = même nom écrit
// autrement, 1-2 = faute de frappe probable (LAMRANI / LAMRINI).
function distanceNoms(a, b) {
  const n = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\(RESP\.\)/, '').replace(/[^A-Z]/g, '');
  const x = n(a);
  const y = n(b);
  if (!x || !y) return 99;
  if (x === y) return 0;
  if (Math.min(x.length, y.length) < 4) return 99;
  if ((x.includes(y) || y.includes(x)) && Math.min(x.length, y.length) >= 5) return 1;
  const m = Array.from({ length: x.length + 1 }, (_, i) => [i, ...Array(y.length).fill(0)]);
  for (let j = 1; j <= y.length; j++) m[0][j] = j;
  for (let i = 1; i <= x.length; i++) {
    for (let j = 1; j <= y.length; j++) m[i][j] = Math.min(m[i - 1][j] + 1, m[i][j - 1] + 1, m[i - 1][j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
  }
  return m[x.length][y.length];
}

const couleurValide = (c) => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : '');

// Repères de la semaine : textes colorés (ex. « Congé de naissance du 14/10 au 14/11 »),
// la même couleur se retrouve sur les cases des agents concernés.
function nettoyerReperes(list) {
  const out = [];
  for (const x of Array.isArray(list) ? list : []) {
    const texte = String((x && x.texte) || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (texte && !out.some((y) => y.texte === texte)) out.push({ texte, couleur: couleurValide(x.couleur) || '#ffd43b' });
  }
  return out;
}

function nettoyerConfig(c) {
  const d = (c && c.dimanches) || {};
  const debut = ISO.test(d.debut || '') ? d.debut : '';
  const fin = ISO.test(d.fin || '') && (!debut || d.fin >= debut) ? d.fin : '';
  return { dimanches: { debut, fin } };
}

// Distribution de gants : qui y a accès (noms d'utilisateurs) et, pour chaque
// agent et chaque type, la dernière distribution { id, agentId, type, date, par, le }
// (pas d'historique : une nouvelle distribution remplace la précédente).
const TYPES_GANTS = ['pluie', 'fourres', 'gants'];
function nettoyerGants(g) {
  const autorises = [...new Set((Array.isArray(g && g.autorises) ? g.autorises : []).map((n) => String(n || '').trim()).filter(Boolean))];
  const distributions = (Array.isArray(g && g.distributions) ? g.distributions : [])
    .filter((x) => x && x.id && x.agentId && TYPES_GANTS.includes(x.type) && ISO.test(x.date || ''))
    .map((x) => ({ id: String(x.id), agentId: String(x.agentId), type: x.type, date: x.date, par: String(x.par || ''), le: String(x.le || '') }));
  const derniere = new Map();
  for (const x of distributions) {
    const k = `${x.agentId}|${x.type}`;
    const y = derniere.get(k);
    if (!y || x.date > y.date || (x.date === y.date && x.le > y.le)) derniere.set(k, x);
  }
  return { autorises, distributions: [...derniere.values()] };
}

function nettoyerCouleursRoles(c) {
  const out = {};
  for (const [k, v] of Object.entries(c && typeof c === 'object' ? c : {})) {
    const role = String(k).trim().slice(0, 30);
    if (role && /^#[0-9a-f]{6}$/i.test(String(v))) out[role] = String(v).toLowerCase();
  }
  return out;
}

function nettoyerCodes(list) {
  const out = [];
  for (const x of Array.isArray(list) ? list : []) {
    const code = String((x && x.code) || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{1,5}$/.test(code) || out.some((y) => y.code === code)) continue;
    out.push({ code, label: String(x.label || code).trim().slice(0, 40) || code, couleur: couleurValide(x.couleur) || '#868e96', absence: !!x.absence });
  }
  return out;
}

class Planning {
  constructor(dir) {
    this.dir = path.join(dir, 'planning');
  }

  readJson(file, fallback) {
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (err) {
      if (err.code === 'ENOENT') return fallback;
      throw err;
    }
  }

  writeJson(file, value) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8');
    fs.renameSync(tmp, file);
    return value;
  }

  // ---- Agents ----
  loadAgents() {
    const list = this.readJson(path.join(this.dir, 'agents.json'), { agents: [] }).agents;
    return (Array.isArray(list) ? list : []).filter((a) => a && a.id && a.nom);
  }

  // `agents` : liste complète dans l'ordre voulu [{ id?, nom, equipe }].
  saveAgents(agents) {
    const seen = new Set();
    const clean = [];
    for (const a of agents) {
      const nom = String(a.nom || '').trim();
      if (!nom || seen.has(nom.toLowerCase())) continue;
      seen.add(nom.toLowerCase());
      const ag = { id: a.id && /^[a-z0-9-]+$/i.test(a.id) ? a.id : newId(), nom, equipe: EQUIPES.includes(a.equipe) ? a.equipe : 'autres' };
      // Responsable : service de rattachement (matin, après-midi ou nuit).
      if (ag.equipe === 'responsables' && ['matin', 'apresmidi', 'nuit'].includes(a.service)) ag.service = a.service;
      // Rôles (pelliste, chauffeur, agent de quai…) : un agent peut en avoir
      // plusieurs ; le premier est son rôle habituel (role).
      const roles = [...new Set([a.role, ...(Array.isArray(a.roles) ? a.roles : [])].map((r) => String(r || '').trim().slice(0, 30)).filter(Boolean))].slice(0, 6);
      if (roles.length) ag.role = roles[0];
      if (roles.length > 1) ag.roles = roles;
      // Arrivée / départ (facultatifs) : l'agent ne compte qu'entre ces dates.
      if (ISO.test(a.arrivee || '')) ag.arrivee = a.arrivee;
      if (ISO.test(a.depart || '') && !(ag.arrivee && a.depart < ag.arrivee)) ag.depart = a.depart;
      clean.push(ag);
    }
    this.writeJson(path.join(this.dir, 'agents.json'), { agents: clean });
    return clean;
  }

  // ---- Codes (abréviations) propres au site ----
  // [{ code, label, couleur, absence }] : complètent ou précisent les codes
  // de base de l'application (R, CP, MAL…).
  loadCodes() {
    return nettoyerCodes(this.readJson(path.join(this.dir, 'codes.json'), { codes: [] }).codes);
  }

  // Réglages du planning : ouverture ponctuelle du dimanche (période).
  loadConfig() {
    return nettoyerConfig(this.readJson(path.join(this.dir, 'config.json'), {}));
  }

  saveConfig(cfg) {
    return this.writeJson(path.join(this.dir, 'config.json'), nettoyerConfig(cfg));
  }

  // ---- Distribution de gants (gants.json) ----
  loadGants() {
    return nettoyerGants(this.readJson(path.join(this.dir, 'gants.json'), {}));
  }

  majGants(f) {
    const g = this.loadGants();
    f(g);
    return this.writeJson(path.join(this.dir, 'gants.json'), nettoyerGants(g));
  }

  autoriserGants(nom, oui) {
    return this.majGants((g) => {
      g.autorises = g.autorises.filter((n) => n !== nom);
      if (oui) g.autorises.push(nom);
    });
  }

  distribuerGants(agentId, type, date, par) {
    if (!TYPES_GANTS.includes(type) || !ISO.test(date || '')) throw new Error('Distribution invalide.');
    return this.majGants((g) => {
      g.distributions = g.distributions.filter((x) => !(x.agentId === agentId && x.type === type));
      g.distributions.push({ id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, agentId, type, date, par, le: new Date().toISOString() });
    });
  }

  annulerGants(id) {
    return this.majGants((g) => { g.distributions = g.distributions.filter((x) => x.id !== id); });
  }

  saveCodes(codes) {
    return this.writeJson(path.join(this.dir, 'codes.json'), { codes: nettoyerCodes(codes) }).codes;
  }

  // ---- Couleurs des rôles (choisies par le site) : { Pelliste: '#8e6cef', … } ----
  loadRolesCouleurs() {
    return nettoyerCouleursRoles(this.readJson(path.join(this.dir, 'roles.json'), { couleurs: {} }).couleurs);
  }

  saveRolesCouleurs(couleurs) {
    return this.writeJson(path.join(this.dir, 'roles.json'), { couleurs: nettoyerCouleursRoles(couleurs) }).couleurs;
  }

  // ---- Semaines ----
  fichierSemaine(lundi) {
    if (!ISO.test(lundi)) throw new Error(`Date invalide : ${lundi}`);
    return path.join(this.dir, 'semaines', `${lundi}.json`);
  }

  loadSemaine(dateQuelconque) {
    const lundi = lundiDe(dateQuelconque);
    const s = this.readJson(this.fichierSemaine(lundi), {});
    return { lundi, cases: s.cases || {}, notes: s.notes || '', reperes: nettoyerReperes(s.reperes), majLe: s.majLe || null, majPar: s.majPar || '' };
  }

  // Une case : agent + jour → { code, texte, hs? } (vide = travail normal, case effacée).
  // hs : heures supplémentaires du jour (ex. 1, 3.5).
  setCase(agentId, date, valeur, by) {
    if (!ISO.test(date)) throw new Error(`Date invalide : ${date}`);
    const sem = this.loadSemaine(date);
    const v = nettoyerCase(valeur);
    const ag = { ...(sem.cases[agentId] || {}) };
    if (v) ag[date] = v;
    else delete ag[date];
    if (Object.keys(ag).length) sem.cases[agentId] = ag;
    else delete sem.cases[agentId];
    return this.enregistrer(sem, by);
  }

  setNotes(date, notes, by) {
    const sem = this.loadSemaine(date);
    sem.notes = String(notes || '');
    return this.enregistrer(sem, by);
  }

  setReperes(date, reperes, by) {
    const sem = this.loadSemaine(date);
    sem.reperes = nettoyerReperes(reperes);
    return this.enregistrer(sem, by);
  }

  enregistrer(sem, by) {
    const out = { lundi: sem.lundi, cases: sem.cases, notes: sem.notes, reperes: nettoyerReperes(sem.reperes), majLe: new Date().toISOString(), majPar: by || '' };
    return this.writeJson(this.fichierSemaine(sem.lundi), out);
  }

  // Import d'un classeur (voir planning-import.js) : agents retrouvés par leur
  // nom (sinon ajoutés), et pour chaque semaine du classeur, les cases de ces
  // agents remplacées par celles du classeur. Les notes s'ajoutent.
  importer({ agents, semaines, codes = [] }, by) {
    // Abréviations nouvelles ajoutées, celles déjà détaillées gardées.
    const connus = this.loadCodes();
    const nouveaux = codes.filter((c) => !connus.some((x) => x.code === c.code));
    if (nouveaux.length) this.saveCodes([...connus, ...nouveaux]);
    const liste = this.loadAgents();
    const parNom = new Map(liste.map((a) => [a.nom.toLowerCase(), a]));
    let ajoutes = 0;
    for (const a of agents) {
      const ex = parNom.get(a.nom.toLowerCase());
      if (ex) {
        ex.equipe = a.equipe;
        if (a.service && !ex.service) ex.service = a.service;
        if (a.arrivee) ex.arrivee = a.arrivee;
        if (a.depart) ex.depart = a.depart;
      } else {
        const nv = { id: newId(), nom: a.nom, equipe: a.equipe, service: a.service, arrivee: a.arrivee, depart: a.depart };
        liste.push(nv);
        parNom.set(a.nom.toLowerCase(), nv);
        ajoutes += 1;
      }
    }
    const tous = this.saveAgents(liste);
    const ids = new Map(tous.map((a) => [a.nom.toLowerCase(), a.id]));
    let nbSemaines = 0;
    for (const [lundi, imp] of Object.entries(semaines)) {
      const sem = this.loadSemaine(lundi);
      const jours = Array.from({ length: 7 }, (_, i) => ajouterJours(sem.lundi, i));
      for (const [nom, cases] of Object.entries(imp.cases || {})) {
        const id = ids.get(nom.toLowerCase());
        if (!id) continue;
        const ag = { ...(sem.cases[id] || {}) };
        for (const d of jours) {
          const v = nettoyerCase(cases[d]);
          if (v) ag[d] = v;
          else delete ag[d];
        }
        if (Object.keys(ag).length) sem.cases[id] = ag;
        else delete sem.cases[id];
      }
      const lignes = String(imp.notes || '').split('\n').map((x) => x.trim()).filter(Boolean);
      const deja = new Set(sem.notes.split('\n').map((x) => x.trim()));
      const nouvelles = lignes.filter((x) => !deja.has(x));
      if (nouvelles.length) sem.notes = [sem.notes.trim(), ...nouvelles].filter(Boolean).join('\n');
      sem.reperes = nettoyerReperes([...sem.reperes, ...(imp.reperes || [])]);
      this.enregistrer(sem, by);
      nbSemaines += 1;
    }
    return { agents: tous, ajoutes, nbSemaines, codes: this.loadCodes() };
  }

  // ---- Import d'un classeur à partir d'une date, avec ce qui demande un choix ----
  // `d` : résultat de lirePlanningExcel. Rien n'est écrit ici.
  // choixNoms : { nomExcel: 'id:<agent>' | 'nouveau' | 'ignorer' } (sinon : proposition par défaut).
  analyserImport(d, depuis, choixNoms = {}) {
    if (!ISO.test(depuis || '')) throw new Error('Date de départ invalide.');
    const agents = this.loadAgents();
    const nomsExcel = d.agents.map((a) => a.nom);
    // Noms : identique (sans tenir compte de la casse) → même agent ; sinon proposition.
    const noms = [];
    const lien = new Map(); // nomExcel → agent Liaison | null (nouveau) | 'ignorer'
    const sousDate = (nom) => Object.entries(d.semaines).some(([l, s]) => ajouterJours(l, 6) >= depuis && s.cases[nom] && Object.keys(s.cases[nom]).some((x) => x >= depuis));
    for (const a of d.agents) {
      const exact = agents.find((x) => x.nom.toLowerCase() === a.nom.toLowerCase());
      if (exact) { lien.set(a.nom, exact); continue; }
      if (!sousDate(a.nom)) continue; // seulement avant la date : sans objet
      if (!agents.length) continue; // planning vide : tous nouveaux, rien à demander
      const suggestions = agents.map((x) => ({ x, dist: distanceNoms(a.nom, x.nom) })).filter((s) => s.dist <= 2)
        .sort((p, q) => p.dist - q.dist).slice(0, 3).map((s) => ({ id: s.x.id, nom: s.x.nom }));
      const defaut = suggestions.length ? `id:${suggestions[0].id}` : 'nouveau';
      const choix = choixNoms[a.nom] || defaut;
      noms.push({ nom: a.nom, equipe: a.equipe, suggestions, defaut, choix });
      lien.set(a.nom, choix === 'ignorer' ? 'ignorer' : choix.startsWith('id:') ? agents.find((x) => x.id === choix.slice(3)) || null : null);
    }
    const incomprises = [];
    const conflits = [];
    let aRemplir = 0;
    let identiques = 0;
    const lundiDepuis = lundiDe(depuis);
    for (const [lundi, imp] of Object.entries(d.semaines).sort()) {
      if (lundi < lundiDepuis) continue;
      const sem = this.loadSemaine(lundi);
      for (const [nom, jours] of Object.entries(imp.cases || {})) {
        const ag = lien.get(nom);
        if (ag === 'ignorer') continue;
        for (let i = 0; i < 7; i++) {
          const date = ajouterJours(lundi, i);
          if (date < depuis) continue;
          const ev = nettoyerCase(jours[date]);
          if (ev && ev.code === 'H' && ev.texte && !texteCompris(ev.texte) && !nomsExcel.includes(ev.texte)) {
            // Regroupées par texte : un seul choix pour toutes les cases « CPTP », etc.
            const g = incomprises.find((x) => x.texte === ev.texte) || (incomprises.push({ texte: ev.texte, nb: 0, exemples: [] }), incomprises[incomprises.length - 1]);
            g.nb += 1;
            if (g.exemples.length < 3) g.exemples.push({ nom, date });
          }
          const lv = ag ? nettoyerCase((sem.cases[ag.id] || {})[date]) : null;
          if (memeCase(lv, ev)) { if (ev) identiques += 1; continue; }
          if (!caseRemplie(lv)) { aRemplir += 1; continue; }
          conflits.push({ cle: `${nom}|${date}`, nom, agent: ag.nom, date, liaison: lv, excel: ev });
        }
      }
    }
    // Équipe différente et agents du planning absents du fichier après la date.
    const equipes = [];
    for (const a of d.agents) {
      const ag = lien.get(a.nom);
      if (ag && ag !== 'ignorer' && ag.equipe !== a.equipe && sousDate(a.nom)) equipes.push({ nom: a.nom, agent: ag.nom, liaison: ag.equipe, excel: a.equipe });
    }
    const lies = new Set([...lien.values()].filter((x) => x && x !== 'ignorer').map((x) => x.id));
    const absents = agents.filter((x) => !lies.has(x.id) && (!x.depart || x.depart >= depuis) && (!x.arrivee || x.arrivee <= ajouterJours(depuis, 30)))
      .map((x) => ({ id: x.id, nom: x.nom, equipe: x.equipe }));
    return { depuis, noms, incomprises, conflits, equipes, absents: agents.length ? absents : [], aRemplir, identiques };
  }

  // choix : { noms, incomprises: {cle: 'note'|'ignorer'|'code:X'}, conflits: {cle: 'liaison'|'excel'},
  //           equipes: {nom: 'liaison'|'excel'}, absents: {id: 'parti'|'laisser'} }.
  // Par défaut ce qui est déjà dans Liaison est gardé ; rien ne change avant `depuis`.
  appliquerImport(d, depuis, choix = {}, by) {
    const ana = this.analyserImport(d, depuis, choix.noms || {});
    const connus = this.loadCodes();
    const nouveaux = (d.codes || []).filter((c) => !connus.some((x) => x.code === c.code));
    if (nouveaux.length) this.saveCodes([...connus, ...nouveaux]);
    const liste = this.loadAgents();
    const parNom = new Map(liste.map((a) => [a.nom.toLowerCase(), a]));
    const lien = new Map();
    let ajoutes = 0;
    for (const a of d.agents) {
      const q = ana.noms.find((x) => x.nom === a.nom);
      const c = q ? q.choix : null;
      if (c === 'ignorer') continue;
      let ag = c && c.startsWith('id:') ? liste.find((x) => x.id === c.slice(3)) : (!q ? parNom.get(a.nom.toLowerCase()) : null);
      if (!ag) {
        if (!q && !Object.values(d.semaines).some((s) => s.cases[a.nom] && Object.keys(s.cases[a.nom]).some((x) => x >= depuis))) continue;
        ag = { id: newId(), nom: a.nom, equipe: a.equipe, service: a.service, ...(a.arrivee && a.arrivee >= depuis ? { arrivee: a.arrivee } : {}) };
        liste.push(ag);
        parNom.set(a.nom.toLowerCase(), ag);
        ajoutes += 1;
      } else if ((choix.equipes || {})[a.nom] === 'excel') {
        ag.equipe = a.equipe;
        if (a.service) ag.service = a.service;
      }
      if (a.depart && a.depart >= depuis) ag.depart = a.depart;
      lien.set(a.nom, ag);
    }
    for (const [id, c] of Object.entries(choix.absents || {})) {
      const ag = liste.find((x) => x.id === id);
      if (ag && c === 'parti') ag.depart = ajouterJours(depuis, -1);
    }
    const tous = this.saveAgents(liste);
    const ids = new Map([...lien].map(([nom, ag]) => [nom, (tous.find((x) => x.nom === ag.nom) || ag).id]));
    let remplies = 0;
    let remplacees = 0;
    let gardees = 0;
    let nbSemaines = 0;
    const lundiDepuis = lundiDe(depuis);
    for (const [lundi, imp] of Object.entries(d.semaines).sort()) {
      if (lundi < lundiDepuis) continue;
      const sem = this.loadSemaine(lundi);
      let modifiee = false;
      for (const [nom, jours] of Object.entries(imp.cases || {})) {
        const id = ids.get(nom);
        if (!id) continue;
        const ag = { ...(sem.cases[id] || {}) };
        for (let i = 0; i < 7; i++) {
          const date = ajouterJours(lundi, i);
          if (date < depuis) continue;
          const cle = `${nom}|${date}`;
          let ev = nettoyerCase(jours[date]);
          const inc = ev ? (choix.incomprises || {})[ev.texte] : null;
          if (ev && inc === 'ignorer') ev = null;
          else if (ev && inc && inc.startsWith('code:')) ev = nettoyerCase({ ...ev, code: inc.slice(5), texte: '' });
          const lv = nettoyerCase(ag[date]);
          if (memeCase(lv, ev)) continue;
          if (caseRemplie(lv) && (choix.conflits || {})[cle] !== 'excel') { gardees += 1; continue; }
          // On garde ce qui n'existe que dans Liaison : service du jour, HS corrigées.
          const garder = lv ? { ...(lv.service ? { service: lv.service } : {}), ...(lv.hsReg != null ? { hsReg: lv.hsReg } : {}) } : {};
          const v = nettoyerCase({ ...(ev || {}), ...garder });
          if (v) ag[date] = v; else delete ag[date];
          if (caseRemplie(lv)) remplacees += 1; else remplies += 1;
          modifiee = true;
        }
        if (Object.keys(ag).length) sem.cases[id] = ag; else delete sem.cases[id];
      }
      const lignes = String(imp.notes || '').split('\n').map((x) => x.trim()).filter(Boolean);
      const deja = new Set(sem.notes.split('\n').map((x) => x.trim()));
      const nouvelles = lignes.filter((x) => !deja.has(x));
      if (nouvelles.length) { sem.notes = [sem.notes.trim(), ...nouvelles].filter(Boolean).join('\n'); modifiee = true; }
      const reperes = nettoyerReperes([...sem.reperes, ...(imp.reperes || [])]);
      if (reperes.length !== sem.reperes.length) { sem.reperes = reperes; modifiee = true; }
      if (modifiee) { this.enregistrer(sem, by); nbSemaines += 1; }
    }
    return { agents: tous, ajoutes, nbSemaines, remplies, remplacees, gardees, codes: this.loadCodes() };
  }

  // Fusion de deux agents (même personne, deux orthographes) : les cases de
  // `sourceId` rejoignent `cibleId` (celles de la cible priment), puis la
  // source est retirée de la liste.
  fusionner(sourceId, cibleId, by) {
    const agents = this.loadAgents();
    if (sourceId === cibleId || !agents.some((a) => a.id === sourceId) || !agents.some((a) => a.id === cibleId)) throw new Error('Agents à fusionner introuvables.');
    let dir = [];
    try {
      dir = fs.readdirSync(path.join(this.dir, 'semaines')).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f));
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
    let semaines = 0;
    for (const f of dir) {
      const sem = this.loadSemaine(f.slice(0, 10));
      const src = sem.cases[sourceId];
      if (!src) continue;
      sem.cases[cibleId] = { ...src, ...(sem.cases[cibleId] || {}) };
      delete sem.cases[sourceId];
      this.enregistrer(sem, by);
      semaines += 1;
    }
    // Période de présence : la plus large des deux.
    const src = agents.find((a) => a.id === sourceId);
    const cible = agents.find((a) => a.id === cibleId);
    cible.arrivee = src.arrivee && cible.arrivee ? (src.arrivee < cible.arrivee ? src.arrivee : cible.arrivee) : undefined;
    cible.depart = src.depart && cible.depart ? (src.depart > cible.depart ? src.depart : cible.depart) : undefined;
    const restants = this.saveAgents(agents.filter((a) => a.id !== sourceId));
    return { agents: restants, semaines };
  }

  // Vide le planning (agents et semaines) pour repartir d'un classeur propre.
  // Les codes du site (abréviations détaillées) sont gardés.
  vider() {
    fs.rmSync(path.join(this.dir, 'semaines'), { recursive: true, force: true });
    this.writeJson(path.join(this.dir, 'agents.json'), { agents: [] });
    return [];
  }

  // ---- Simulations (brouillons d'un mois, plusieurs scénarios) ----
  // { id, mois: 'AAAA-MM', nom, jours: { agentId: [dates] }, reports: { agentId: h } }
  dossierSim() {
    return path.join(this.dir, 'simulations');
  }

  listSimulations(mois) {
    let noms;
    try {
      noms = fs.readdirSync(this.dossierSim()).filter((f) => f.endsWith('.json'));
    } catch (err) {
      if (err.code === 'ENOENT') return [];
      throw err;
    }
    const out = [];
    for (const f of noms) {
      try {
        const sim = JSON.parse(fs.readFileSync(path.join(this.dossierSim(), f), 'utf8'));
        if (!mois || sim.mois === mois) out.push(sim);
      } catch { /* en cours d'écriture : ignoré */ }
    }
    return out.sort((a, b) => String(a.creeLe).localeCompare(String(b.creeLe)));
  }

  saveSimulation(sim, by) {
    if (!/^\d{4}-\d{2}$/.test(sim && sim.mois)) throw new Error('Mois invalide.');
    const id = sim.id && /^[a-z0-9-]+$/i.test(sim.id) ? sim.id : newId();
    const jours = {};
    for (const [ag, dates] of Object.entries(sim.jours || {})) {
      const ok = [...new Set((dates || []).filter((d) => ISO.test(d) && d.startsWith(sim.mois)))].sort();
      if (ok.length && /^[a-z0-9-]+$/i.test(ag)) jours[ag] = ok;
    }
    // Rôle d'un agent un jour donné, quand il diffère de son rôle habituel.
    const roles = {};
    for (const [ag, parJour] of Object.entries(sim.roles || {})) {
      const garde = Object.fromEntries(Object.entries(parJour || {}).filter(([d, r]) => (jours[ag] || []).includes(d) && typeof r === 'string' && r.trim()).map(([d, r]) => [d, r.trim().slice(0, 30)]));
      if (Object.keys(garde).length) roles[ag] = garde;
    }
    // HS automatiques d'un jour posé, corrigées dans la simulation (0 = retirées).
    const hsReg = {};
    for (const [ag, parJour] of Object.entries(sim.hsReg || {})) {
      const garde = Object.fromEntries(Object.entries(parJour || {}).filter(([d, n]) => (jours[ag] || []).includes(d) && Number.isFinite(Number(n)) && n !== null && n !== '' && Number(n) >= 0 && Number(n) <= 24).map(([d, n]) => [d, Math.round(Number(n) * 100) / 100]));
      if (Object.keys(garde).length) hsReg[ag] = garde;
    }
    // Service tenu un jour posé, quand il diffère du service habituel (dimanche…).
    const services = {};
    for (const [ag, parJour] of Object.entries(sim.services || {})) {
      const garde = Object.fromEntries(Object.entries(parJour || {}).filter(([d, s]) => (jours[ag] || []).includes(d) && ['matin', 'apresmidi', 'nuit'].includes(s)));
      if (Object.keys(garde).length) services[ag] = garde;
    }
    const reports = {};
    for (const [ag, h] of Object.entries(sim.reports || {})) if (Number.isFinite(Number(h)) && Number(h) !== 0) reports[ag] = Math.round(Number(h) * 100) / 100;
    const out = {
      id, mois: sim.mois, nom: String(sim.nom || 'Scénario').trim().slice(0, 40) || 'Scénario', jours, roles, services, reports, hsReg,
      creeLe: sim.creeLe || new Date().toISOString(), majLe: new Date().toISOString(), majPar: by || '',
    };
    return this.writeJson(path.join(this.dossierSim(), `${id}.json`), out);
  }

  deleteSimulation(id) {
    if (!/^[a-z0-9-]+$/i.test(id)) throw new Error('Identifiant invalide.');
    fs.rmSync(path.join(this.dossierSim(), `${id}.json`), { force: true });
    return true;
  }

  // Report d'une simulation dans le planning : [{ agentId, date, code }],
  // posé seulement sur les cases encore vides (rien n'est écrasé) ;
  // [{ agentId, date, hsReg }] : HS automatiques corrigées, ajoutées à la case.
  appliquerCases(changements, by) {
    const parSemaine = new Map();
    for (const c of changements || []) {
      if (!ISO.test(c.date) || !c.agentId || (!c.code && c.hsReg == null && !c.service)) continue;
      const l = lundiDe(c.date);
      if (!parSemaine.has(l)) parSemaine.set(l, []);
      parSemaine.get(l).push(c);
    }
    let poses = 0;
    let ignores = 0;
    for (const [l, liste] of parSemaine) {
      const sem = this.loadSemaine(l);
      for (const c of liste) {
        const ag = sem.cases[c.agentId] || {};
        // HS automatiques corrigées ou service du jour seuls : ajoutés à la case.
        if (!c.code) {
          const v = nettoyerCase({ ...(ag[c.date] || {}), ...(c.hsReg != null ? { hsReg: c.hsReg } : {}), ...(c.service ? { service: c.service } : {}) });
          if (v) sem.cases[c.agentId] = { ...ag, [c.date]: v };
          poses += 1;
          continue;
        }
        if (ag[c.date]) { ignores += 1; continue; }
        sem.cases[c.agentId] = { ...ag, [c.date]: nettoyerCase({ code: String(c.code).slice(0, 5), texte: '', service: c.service }) };
        poses += 1;
      }
      this.enregistrer(sem, by);
    }
    return { poses, ignores };
  }

  // Toutes les cases entre deux dates (incluses) : { agentId: { date: {code, texte} } }.
  casesEntre(debut, fin) {
    const out = {};
    for (let l = lundiDe(debut); l <= fin; l = ajouterJours(l, 7)) {
      const sem = this.loadSemaine(l);
      for (const [agent, jours] of Object.entries(sem.cases)) {
        for (const [d, v] of Object.entries(jours)) {
          if (d >= debut && d <= fin) (out[agent] = out[agent] || {})[d] = v;
        }
      }
    }
    return out;
  }
}

module.exports = { Planning, lundiDe, ajouterJours, EQUIPES, TYPES_GANTS, distanceNoms };
