'use strict';

const { app, BrowserWindow, ipcMain, dialog, shell, Menu, nativeImage } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Store, ConflictError, VersionError } = require('./core/store');
const { exportWorkbook, importWorkbookFull } = require('./core/excel');
const M = require('./core/model');
const { spawn } = require('child_process');
const { summarizeSite } = require('./core/dashboard');
const { Inventaire } = require('./core/inventaire');
const { Externes } = require('./core/externes');
const { Importants } = require('./core/importants');
const { NotesService } = require('./core/notes-service');
const { Synthese } = require('./core/synthese');
const { exporterValorisation } = require('./core/excel-valorisation');
const { lirePlanningExcel } = require('./core/planning-import');
const { Planning } = require('./core/planning');
const { UPDATE_DIR, findUpdate, dossiersMaj } = require('./core/update');
const { Jeu } = require('./core/jeu');

// Interface en français (heures sur 24 h dans les champs horaires).
app.commandLine.appendSwitch('lang', 'fr-FR');

let win;
let config;
let store;

// Chaque poste note sa version dans le dossier commun (voir newestVersion).
function openStore(dir) {
  const st = new Store(dir, { appVersion: app.getVersion() });
  try {
    st.registerPoste(config.poste, app.getVersion());
  } catch { /* dossier inaccessible : signalé à la première lecture */ }
  return st;
}

const configFile = () => path.join(app.getPath('userData'), 'config.json');

// Un poste peut connaître plusieurs sites (un dossier de données chacun) ;
// `dataDir` est le site actif.
function withSites(cfg) {
  const sites = (Array.isArray(cfg.sites) ? cfg.sites : []).filter((x) => x && x.dataDir);
  if (cfg.dataDir && !sites.some((x) => x.dataDir === cfg.dataDir)) sites.unshift({ dataDir: cfg.dataDir });
  return { ...cfg, sites };
}

function loadConfig() {
  const defaults = { dataDir: path.join(app.getPath('documents'), 'Liaison'), poste: os.hostname() };
  try {
    return withSites({ ...defaults, ...JSON.parse(fs.readFileSync(configFile(), 'utf8')) });
  } catch {
    return withSites({ ...defaults, firstRun: true });
  }
}

function saveConfig(next) {
  config = withSites({ ...config, ...next });
  delete config.firstRun;
  fs.mkdirSync(path.dirname(configFile()), { recursive: true });
  fs.writeFileSync(configFile(), JSON.stringify(config, null, 2));
  store = openStore(config.dataDir);
  return config;
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 900,
    minWidth: 980,
    minHeight: 640,
    title: 'Liaison — Main courante',
    backgroundColor: '#f3f5f8',
    icon: path.join(__dirname, '..', 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

// Les erreurs sont renvoyées sous forme { error } pour être affichées proprement.
function handle(channel, fn) {
  ipcMain.handle(channel, async (_e, ...args) => {
    try {
      return { ok: true, value: await fn(...args) };
    } catch (err) {
      if (err instanceof ConflictError) return { ok: false, code: 'CONFLICT', error: err.message, current: err.current };
      if (err instanceof VersionError) return { ok: false, code: 'VERSION', error: err.message, version: err.version };
      return { ok: false, error: err.message || String(err) };
    }
  });
}

handle('config:get', () => ({ ...config, appVersion: app.getVersion() }));
handle('config:set', (next) => ({ ...saveConfig(next), appVersion: app.getVersion() }));
handle('config:chooseDir', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Dossier des mains courantes (local ou partage réseau)',
    defaultPath: config.dataDir,
    properties: ['openDirectory', 'createDirectory'],
  });
  return r.canceled ? null : r.filePaths[0];
});
handle('config:openDir', () => {
  fs.mkdirSync(config.dataDir, { recursive: true });
  return shell.openPath(config.dataDir);
});

handle('service:load', (date, service) => store.load(date, service));
handle('service:save', (data, opts = {}) => {
  const saved = store.save(data, { ...opts, by: config.poste });
  try {
    store.rememberAgents(saved);
    store.rememberNcTypes(saved);
  } catch { /* ces listes sont un confort : elles ne bloquent pas l'enregistrement */ }
  return saved;
});
handle('day:load', (date) => store.loadDay(date));
handle('day:revs', (date) => {
  const day = store.loadDay(date);
  const out = {};
  for (const [k, v] of Object.entries(day)) out[k] = v.rev;
  return out;
});
handle('month:load', (year, month) => store.loadMonth(year, month));
handle('range:load', (from, to) => {
  const dates = [];
  for (let d = from; d <= to; d = M.addDays(d, 1)) dates.push(d);
  return store.loadRange(dates);
});
handle('users:load', () => store.loadUsers());
handle('users:save', (users) => store.saveUsers(users));
handle('agents:load', () => store.loadAgents());
handle('site:load', () => store.loadSite());

// Sites connus de ce poste, avec leurs responsables et superviseurs.
const DEFAULT_SITE_NAME = 'Tronc principal';
// Sans nom enregistré : « Tronc principal » pour le premier site (historique), sinon le nom du dossier.
const siteName = (st, dataDir) => st.loadSite().nom || (config.sites[0] && config.sites[0].dataDir === dataDir ? DEFAULT_SITE_NAME : path.basename(dataDir));
handle('sites:overview', () => config.sites.map(({ dataDir }) => {
  try {
    const st = new Store(dataDir);
    return {
      dataDir,
      nom: siteName(st, dataDir),
      responsables: st.loadUsers(),
      superviseurs: st.loadSupervisors(),
      actif: dataDir === config.dataDir,
    };
  } catch (err) {
    return { dataDir, nom: path.basename(dataDir), responsables: [], superviseurs: [], actif: dataDir === config.dataDir, erreur: err.message };
  }
}));
handle('sites:info', (dataDir) => new Store(dataDir).loadSite());
handle('sites:rename', (dataDir, nom) => {
  const st = new Store(dataDir);
  return st.saveSite({ ...st.loadSite(), nom: String(nom || '').trim() });
});
handle('sites:select', (dataDir) => {
  if (!config.sites.some((x) => x.dataDir === dataDir)) throw new Error('Site inconnu sur ce poste.');
  return { ...saveConfig({ dataDir }), appVersion: app.getVersion() };
});
// Inventaire du site actif (indépendant de la main courante).
const inv = () => new Inventaire(config.dataDir);
handle('inv:list', () => inv().list());
handle('inv:saveCategories', (cats) => inv().saveCategories(cats));
handle('inv:saveArticle', (a) => inv().saveArticle(a, a.par || config.poste));
handle('inv:deleteArticle', (id) => inv().deleteArticle(id));
handle('inv:addMovement', (m) => inv().addMovement(m, m.par || config.poste));
handle('inv:deleteMovement', (id) => inv().deleteMovement(id));
handle('inv:history', (id) => inv().history(id));

// Planning des agents du site actif.
const imp = () => new Importants(config.dataDir);
handle('imp:list', () => imp().list());
handle('imp:ajouter', (texte, par) => imp().ajouter(texte, par || config.poste));
handle('imp:valider', (id, par) => imp().valider(id, par || config.poste));
// Onglet « Synthèse » (valorisation) : réglages, saisies du mois, export Excel.
const synth = () => new Synthese(config.dataDir);
handle('synth:config', () => synth().loadConfig());
handle('synth:saveConfig', (c) => synth().saveConfig(c));
handle('synth:mois', (mois) => synth().loadMois(mois));
handle('synth:saveMois', (mois, d) => synth().saveMois(mois, d));
handle('synth:export', async ({ resultats, annuel, site, nom }) => {
  const r = await dialog.showSaveDialog(win, {
    title: 'Exporter la synthèse',
    defaultPath: path.join(app.getPath('documents'), nom || 'synthese.xlsx'),
    filters: [{ name: 'Classeur Excel', extensions: ['xlsx'] }],
  });
  if (r.canceled || !r.filePath) return null;
  return exporterValorisation(r.filePath, { resultats, annuel, site });
});
// Tâches et commandes propres à un service (pastilles à côté de « Important »).
const nsv = () => new NotesService(config.dataDir);
handle('nsv:list', (service) => nsv().list(service));
handle('nsv:ajouterTache', (service, texte, par) => nsv().ajouterTache(service, texte, par || config.poste));
handle('nsv:validerTache', (id, par) => nsv().validerTache(id, par || config.poste));
handle('nsv:ajouterCommande', (service, c, par) => nsv().ajouterCommande(service, c, par || config.poste));
handle('nsv:etatCommande', (id, etat, par) => nsv().etatCommande(id, etat, par || config.poste));
handle('nsv:supprimer', (id) => nsv().supprimer(id));
const ext = () => new Externes(config.dataDir);
handle('ext:list', () => ext().list());
handle('ext:save', (e, par) => ext().save(e, par || config.poste));
handle('ext:delete', (id) => ext().delete(id));
const plan = () => new Planning(config.dataDir);
handle('plan:agents', () => plan().loadAgents());
handle('plan:saveAgents', (agents) => plan().saveAgents(agents));
handle('plan:semaine', (date) => plan().loadSemaine(date));
handle('plan:setCase', (agentId, date, valeur, par) => plan().setCase(agentId, date, valeur, par || config.poste));
handle('plan:setNotes', (date, notes, par) => plan().setNotes(date, notes, par || config.poste));
handle('plan:setReperes', (date, reperes, par) => plan().setReperes(date, reperes, par || config.poste));
handle('plan:entre', (debut, fin) => plan().casesEntre(debut, fin));
handle('plan:codes', () => plan().loadCodes());
handle('plan:config', () => plan().loadConfig());
handle('plan:saveConfig', (c) => plan().saveConfig(c));
handle('plan:gants', () => plan().loadGants());
handle('plan:gantsAutoriser', (nom, oui) => plan().autoriserGants(nom, oui));
handle('plan:gantsDistribuer', (agentId, type, date, par) => plan().distribuerGants(agentId, type, date, par || config.poste));
handle('plan:gantsAnnuler', (id) => plan().annulerGants(id));
handle('plan:roles', () => plan().loadRolesCouleurs());
handle('plan:saveRoles', (c) => plan().saveRolesCouleurs(c));
handle('plan:simList', (mois) => plan().listSimulations(mois));
handle('plan:simSave', (sim, par) => plan().saveSimulation(sim, par || config.poste));
handle('plan:simDelete', (id) => plan().deleteSimulation(id));
handle('plan:appliquer', (changements, par) => plan().appliquerCases(changements, par || config.poste));
handle('plan:fusionner', (source, cible, par) => plan().fusionner(source, cible, par || config.poste));
handle('plan:vider', () => plan().vider());
handle('plan:saveCodes', (codes) => plan().saveCodes(codes));
// Import d'un planning Excel : le fichier choisi est gardé ici, l'interface
// ne fait que confirmer (aperçu puis import).
let planningAImporter = null;
let planningLu = null; // classeur lu, gardé le temps des choix
handle('plan:importChoisir', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Importer un planning Excel',
    filters: [{ name: 'Classeur Excel', extensions: ['xlsx', 'xlsm'] }],
    properties: ['openFile'],
  });
  if (r.canceled || !r.filePaths[0]) return null;
  planningAImporter = r.filePaths[0];
  const d = await lirePlanningExcel(planningAImporter, { aujourdhui: M.toISODate(new Date()) });
  planningLu = d;
  const equipes = {};
  for (const a of d.agents) equipes[a.equipe] = (equipes[a.equipe] || 0) + 1;
  return { fichier: path.basename(planningAImporter), debut: d.debut, fin: d.fin, nbSemaines: d.nbSemaines, nbCases: d.nbCases, nbAgents: d.agents.length, equipes, partis: d.partis, arrives: d.arrives, ecartes: d.ecartes };
});
// Import à partir d'une date : analyse (ce qui demande un choix), puis application.
handle('plan:importAnalyser', (depuis, choixNoms) => {
  if (!planningLu) throw new Error('Aucun planning choisi.');
  return plan().analyserImport(planningLu, depuis, choixNoms || {});
});
handle('plan:importAppliquer', async (depuis, choix, par) => {
  if (!planningLu) throw new Error('Aucun planning choisi.');
  const r = plan().appliquerImport(planningLu, depuis, choix || {}, par || config.poste);
  planningAImporter = null;
  planningLu = null;
  return r;
});
handle('sup:list', () => store.loadSupervisors());
handle('sup:save', (nom, pin) => store.saveSupervisor(nom, pin));
handle('sup:remove', (nom) => store.removeSupervisor(nom));
// Le code PIN est vérifié sur le site où le superviseur est enregistré.
handle('auth:verify', (dataDir, nom, pin) => {
  if (!config.sites.some((x) => x.dataDir === dataDir)) return false;
  return new Store(dataDir).verifyPin(nom, pin);
});
handle('dashboard:site', (dataDir) => {
  if (!config.sites.some((x) => x.dataDir === dataDir)) throw new Error('Site inconnu sur ce poste.');
  const st = new Store(dataDir);
  return summarizeSite(st, new Date(), 7, { ...st.loadSite(), nom: siteName(st, dataDir) });
});
handle('site:save', (site) => store.saveSite(site));
handle('nc:load', () => store.loadNcTypes());
handle('nc:save', (types) => store.saveNcTypes(types));
handle('tasks:list', () => store.listTasks());
handle('tasks:save', (task) => store.saveTask(task));
handle('tasks:delete', (id) => store.deleteTask(id));

// Photos : réduites (1600 px max, JPEG) et rangées dans <données>/photos/AAAA/MM/.
const PHOTO_MAX = 1600;
function storePhoto(img, date) {
  if (img.isEmpty()) throw new Error('Image illisible.');
  const { width, height } = img.getSize();
  const scale = Math.min(1, PHOTO_MAX / Math.max(width, height));
  const resized = scale < 1 ? img.resize({ width: Math.round(width * scale), height: Math.round(height * scale), quality: 'good' }) : img;
  const [y, m] = String(date).split('-');
  const rel = path.posix.join('photos', y, m, `${date}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}.jpg`);
  const abs = store.photoPath(rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, resized.toJPEG(82));
  return rel;
}
handle('photo:pick', async (date) => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Ajouter des photos',
    filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'bmp', 'gif', 'webp'] }],
    properties: ['openFile', 'multiSelections'],
  });
  if (r.canceled) return [];
  return r.filePaths.map((f) => storePhoto(nativeImage.createFromPath(f), date));
});
handle('photo:saveData', (dataUrl, date) => storePhoto(nativeImage.createFromDataURL(dataUrl), date));
handle('photo:read', (rel, thumb = false) => {
  const img = nativeImage.createFromPath(store.photoPath(rel));
  if (img.isEmpty()) throw new Error('Photo introuvable.');
  return (thumb ? img.resize({ height: 160, quality: 'good' }) : img).toDataURL();
});
handle('photo:open', (rel) => shell.openPath(store.photoPath(rel)));

// Son personnel de l'intro fun : copié dans <données>/fun/ pour tous les postes.
const SON_TYPES = { mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac', webm: 'audio/webm', flac: 'audio/flac' };
const GIF_TYPES = { gif: 'image/gif', webp: 'image/webp', png: 'image/png', apng: 'image/apng' };
const FUN_TYPES = { ...SON_TYPES, ...GIF_TYPES };
handle('fun:pickSound', async (genre = 'son') => {
  const gif = genre === 'gif';
  const r = await dialog.showOpenDialog(win, {
    title: gif ? 'Choisir un GIF animé' : 'Choisir un son',
    filters: [gif ? { name: 'Images animées', extensions: Object.keys(GIF_TYPES) } : { name: 'Sons', extensions: Object.keys(SON_TYPES) }],
    properties: ['openFile'],
  });
  if (r.canceled || !r.filePaths[0]) return null;
  const src = r.filePaths[0];
  if (fs.statSync(src).size > 10 * 1024 * 1024) throw new Error('Fichier trop lourd (10 Mo maximum).');
  const ext = path.extname(src).slice(1).toLowerCase();
  const rel = `fun/${gif ? 'gif' : 'son'}-${Date.now().toString(36)}.${ext}`;
  fs.mkdirSync(path.join(config.dataDir, 'fun'), { recursive: true });
  fs.copyFileSync(src, path.join(config.dataDir, rel));
  return { rel, nom: path.basename(src) };
});
// Dossier d'un site connu du poste (site actif par défaut).
const funDir = (dataDir) => {
  const dir = dataDir || config.dataDir;
  if (!withSites(config).sites.some((x) => x.dataDir === dir)) throw new Error('Site inconnu.');
  return dir;
};
const memeNom = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
// Intro fun d'un responsable : relue à neuf dans tous les sites du poste.
// `cle` : 'fun' (intro au choix du nom) ou 'farce' (écran bleu au choix du site).
// Jeu caché : codes dans le dossier principal (au-dessus des sites).
const jeu = () => new Jeu([config.dataDir, ...withSites(config).sites.map((x) => x.dataDir)].filter(Boolean).map((d) => path.dirname(d)));
handle('jeu:statut', (nom) => jeu().statut(nom));
handle('jeu:joueursParmi', (noms) => jeu().joueursParmi(noms));
handle('jeu:autoriser', (nom, oui) => jeu().autoriser(nom, oui));
handle('jeu:verifier', (nom, code) => jeu().verifier(nom, code));
handle('jeu:definir', (nom, code, ancien) => jeu().definir(nom, code, ancien));
handle('jeu:profil', (nom) => jeu().profil(nom));
handle('jeu:sauverProfil', (nom, p) => jeu().sauverProfil(nom, p));
handle('jeu:scores', () => jeu().scores());
handle('jeu:ajouterScore', (nom, sc) => jeu().ajouterScore(nom, sc));

handle('fun:find', (nom, cle = 'fun') => {
  if (!['fun', 'farce', 'clic', 'caca', 'bonhomme'].includes(cle)) throw new Error('Réglage inconnu.');
  const dirs = [config.dataDir, ...withSites(config).sites.map((x) => x.dataDir)];
  for (const dir of [...new Set(dirs)]) {
    try {
      const fun = new Store(dir).loadSite()[cle];
      if (fun && (memeNom(fun.user, nom) || fun.user === '*')) return { dataDir: dir, fun };
    } catch { /* site inaccessible */ }
  }
  return null;
});
// Enregistre l'intro dans TOUS les sites connus du poste (réglage, photo, son),
// pour qu'elle se joue quel que soit le site choisi au démarrage.
handle('fun:saveAll', (fun, farce, clic, caca, bonhomme, sons) => {
  const src = config.dataDir;
  const dirs = [...new Set([src, ...withSites(config).sites.map((x) => x.dataDir)])];
  const copier = (rel, dir) => {
    if (!rel || dir === src) return;
    const from = path.resolve(src, rel);
    const to = path.resolve(dir, rel);
    if (!to.startsWith(path.resolve(dir) + path.sep) || !fs.existsSync(from) || fs.existsSync(to)) return;
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
  };
  const echecs = [];
  for (const dir of dirs) {
    try {
      const st = new Store(dir);
      if (fun) {
        copier(fun.photo, dir);
        if (fun.son) copier(fun.son.rel, dir);
      }
      if (clic && clic.son) copier(clic.son.rel, dir);
      for (const r of sons || []) {
        if (r && r.son) copier(r.son.rel, dir);
        if (r && r.gif) copier(r.gif.rel, dir);
      }
      st.saveSite({ ...st.loadSite(), fun, ...(farce !== undefined ? { farce } : {}), ...(clic !== undefined ? { clic } : {}), ...(caca !== undefined ? { caca } : {}), ...(bonhomme !== undefined ? { bonhomme } : {}), ...(sons !== undefined ? { sons } : {}) });
    } catch (err) {
      echecs.push(`${path.basename(dir)} : ${err.message}`);
    }
  }
  return { sites: dirs.length, echecs };
});
// Plein écran le temps d'une farce.
handle('win:fullscreen', (on) => {
  win.setFullScreen(!!on);
  return true;
});
// Sons au clic de la personne : règles du premier site qui en a, sons lus.
handle('fun:sons', (nom) => {
  const dirs = [config.dataDir, ...withSites(config).sites.map((x) => x.dataDir)];
  for (const dir of [...new Set(dirs)]) {
    let site;
    try {
      site = new Store(dir).loadSite();
    } catch { continue; }
    const regles = [...(Array.isArray(site.sons) ? site.sons : []), ...(site.clic && site.clic.son ? [{ zone: 'agent', ...site.clic }] : [])];
    if (!regles.length) continue;
    const lire = (f) => {
      if (!f || !f.rel) return null;
      try {
        const abs = path.resolve(dir, f.rel);
        if (!abs.startsWith(path.resolve(dir, 'fun') + path.sep)) return null;
        const type = FUN_TYPES[path.extname(abs).slice(1).toLowerCase()] || 'audio/mpeg';
        return `data:${type};base64,${fs.readFileSync(abs).toString('base64')}`;
      } catch { return null; }
    };
    return regles.filter((r) => r && (r.son || r.gif) && (r.user === '*' || memeNom(r.user, nom)))
      .map((r) => ({ zone: r.zone, url: lire(r.son), gif: lire(r.gif), pos: r.pos, taille: r.taille, duree: r.duree }))
      .filter((r) => r.url || r.gif);
  }
  return [];
});
handle('fun:readPhoto', (rel, dataDir) => {
  const img = nativeImage.createFromPath(new Store(funDir(dataDir)).photoPath(rel));
  if (img.isEmpty()) throw new Error('Photo introuvable.');
  return img.toDataURL();
});
handle('fun:readSound', (rel, dataDir) => {
  const dir = funDir(dataDir);
  const abs = path.resolve(dir, rel);
  if (!abs.startsWith(path.resolve(dir, 'fun') + path.sep)) throw new Error('Chemin de son invalide.');
  const type = FUN_TYPES[path.extname(abs).slice(1).toLowerCase()] || 'audio/mpeg';
  return `data:${type};base64,${fs.readFileSync(abs).toString('base64')}`;
});
handle('agents:save', (agents) => store.saveAgents(agents));

handle('excel:export', async ({ from, to, suggestedName }) => {
  const r = await dialog.showSaveDialog(win, {
    title: 'Exporter la main courante',
    defaultPath: path.join(app.getPath('documents'), suggestedName || 'main-courante.xlsx'),
    filters: [{ name: 'Classeur Excel', extensions: ['xlsx'] }],
  });
  if (r.canceled || !r.filePath) return null;
  const dates = [];
  for (let d = from; d <= to; d = M.addDays(d, 1)) dates.push(d);
  // Miniatures des photos pour l'onglet « Photos » du classeur.
  const loadPhoto = (rel) => {
    try {
      const img = nativeImage.createFromPath(store.photoPath(rel));
      if (img.isEmpty()) return null;
      const small = img.resize({ height: 300, quality: 'good' });
      const { width, height } = small.getSize();
      return { buffer: small.toJPEG(80), width, height };
    } catch {
      return null;
    }
  };
  const site = store.loadSite();
  let externes = [];
  try {
    externes = ext().list();
  } catch { /* pesées illisibles : export sans elles */ }
  await exportWorkbook(store.loadRange(dates), r.filePath, { tasks: store.listTasks(), site, siteName: siteName(store, config.dataDir), loadPhoto, externes });
  return r.filePath;
});
handle('excel:open', (file) => shell.openPath(file));

// Import d'un classeur existant (ex. OCTOBRE_2026.xlsx). Les services déjà
// saisis dans l'application ne sont écrasés que si `overwrite` est vrai.
handle('excel:pick', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Importer un classeur main courante',
    filters: [{ name: 'Classeur Excel', extensions: ['xlsx'] }],
    properties: ['openFile'],
  });
  if (r.canceled || !r.filePaths[0]) return null;
  const file = r.filePaths[0];
  const yearMatch = /(20\d{2})/.exec(path.basename(file));
  const { days } = await importWorkbookFull(file, { year: yearMatch ? yearMatch[1] : new Date().getFullYear() });
  let filled = 0;
  let conflicts = 0;
  for (const d of days) {
    for (const s of Object.values(d.services)) {
      if (M.isEmpty(s)) continue;
      filled++;
      if (!M.isEmpty(store.load(s.date, s.service))) conflicts++;
    }
  }
  return { file, days: days.length, filled, conflicts };
});
handle('excel:import', async (file, { overwrite = false } = {}) => {
  const yearMatch = /(20\d{2})/.exec(path.basename(file));
  const { days, tasks } = await importWorkbookFull(file, { year: yearMatch ? yearMatch[1] : new Date().getFullYear() });
  let written = 0;
  let skipped = 0;
  for (const d of days) {
    for (const s of Object.values(d.services)) {
      if (M.isEmpty(s)) continue;
      const existing = store.load(s.date, s.service);
      if (!M.isEmpty(existing) && !overwrite) {
        skipped++;
        continue;
      }
      store.save(s, { by: `${config.poste} (import Excel)`, force: true });
      written++;
    }
  }
  // Tâches contenues dans un classeur exporté par l'application : on ajoute celles qui manquent.
  const known = new Set(store.listTasks().map((t) => t.id));
  for (const t of tasks) if (t && t.id && !known.has(t.id)) store.saveTask(t);
  return { written, skipped };
});

// Mises à jour : nouvel installateur déposé dans <dossier des données>/mises-a-jour.
const PORTABLE_EXE = process.env.PORTABLE_EXECUTABLE_FILE || null;
const updateKind = () => (PORTABLE_EXE ? 'portable' : 'installation');

// Cherche la version la plus récente dans le dossier mises-a-jour de tous les
// sites connus du poste (site actif d'abord) et dans celui du dossier qui les
// contient (dossier commun au-dessus de CTVO et CPTP).
function findAnyUpdate() {
  let best = null;
  const sites = [config.dataDir, ...withSites(config).sites.map((x) => x.dataDir)].filter(Boolean);
  const dirs = [...sites, ...sites.map((d) => path.dirname(d))];
  for (const dir of [...new Set(dirs)]) {
    let u = null;
    try {
      u = findUpdate(dir, app.getVersion(), updateKind());
    } catch { /* dossier inaccessible */ }
    if (u && (!best || M.compareVersions(u.version, best.version) > 0)) best = u;
  }
  return best;
}

// Dossier conseillé : celui du dossier principal (au-dessus de CTVO / CPTP),
// sous le nom qu'il a déjà (« mises-a-jour », « Mises à jour »…).
function dossierMajPrincipal() {
  const principal = path.dirname(config.dataDir);
  return dossiersMaj(principal)[0] || path.join(principal, UPDATE_DIR);
}

handle('update:check', () => {
  const dir = dossierMajPrincipal();
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch { /* dossier en lecture seule : on vérifie quand même */ }
  let newest = null;
  try {
    newest = store.newestVersion();
  } catch { /* sans importance */ }
  return {
    current: app.getVersion(), kind: updateKind(), dir,
    update: app.isPackaged ? findAnyUpdate() : null,
    newer: newest && M.compareVersions(newest.version, app.getVersion()) > 0 ? newest : null,
  };
});

handle('update:install', () => {
  const update = findAnyUpdate();
  if (!update) throw new Error('Aucune nouvelle version trouvée dans le dossier des mises à jour.');
  if (PORTABLE_EXE) {
    // On ne peut pas remplacer l'exécutable en cours : la nouvelle version est copiée à côté.
    const target = path.join(path.dirname(PORTABLE_EXE), path.basename(update.file));
    fs.copyFileSync(update.file, target);
    spawn(target, [], { detached: true, stdio: 'ignore' }).unref();
  } else {
    // Copie locale puis installation silencieuse ; l'application se relance seule.
    const local = path.join(app.getPath('temp'), path.basename(update.file));
    fs.copyFileSync(update.file, local);
    spawn(local, ['/S', '--force-run'], { detached: true, stdio: 'ignore' }).unref();
  }
  setTimeout(() => app.quit(), 500);
  return update.version;
});
handle('update:openDir', () => {
  const dir = dossierMajPrincipal();
  fs.mkdirSync(dir, { recursive: true });
  return shell.openPath(dir);
});

handle('print', () => new Promise((resolve, reject) => {
  win.webContents.print({ printBackground: true }, (ok, reason) => (ok || reason === 'cancelled' ? resolve(ok) : reject(new Error(reason))));
}));

app.whenReady().then(() => {
  config = loadConfig();
  store = openStore(config.dataDir);
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
