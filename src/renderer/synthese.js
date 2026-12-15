'use strict';

/* global S, M, SVC, h, icon, call, api, toast, siteProfil, SyntheseCalcul */
// Onglet « Synthèse » : tonnages par filière repris de la saisie et de l'onglet
// Externes, prix, coûts, valorisation et gain, par mois ou pour l'année.
// L'entrée PAP et les prestataires extérieurs se saisissent à la main chaque mois.

const synState = { mode: 'mois', mois: null, config: null, donnees: null, resultat: null, annee: null, ouverts: new Set() };
const SYN_TYPES = [
  { id: 'matiere', label: 'matière', cls: 'mat' },
  { id: 'energetique', label: 'énergétique', cls: 'ene' },
  { id: 'reemploi', label: 'réemploi', cls: 'ree' },
  { id: 'enfouissement', label: 'enfouissement', cls: 'enf' },
  { id: 'aucun', label: 'non valorisé', cls: 'enf' },
];
const SYN_MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const synT = (n) => (n == null ? '—' : `${Number(n).toLocaleString('fr-FR', { minimumFractionDigits: 3, maximumFractionDigits: 3 })} T`);
const synE = (n) => (n == null ? '—' : `${Math.round(n).toLocaleString('fr-FR')} €`);
const synP = (n) => (n == null ? '—' : `${(n * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`);
const synNombre = (s) => { const v = Number(String(s).replace(/\s/g, '').replace(',', '.')); return String(s).trim() === '' ? null : (Number.isFinite(v) ? v : NaN); };
const synCleMois = (y, m) => `${y}-${String(m).padStart(2, '0')}`;
const synType = (id) => SYN_TYPES.find((t) => t.id === id) || SYN_TYPES[0];

async function synConfig() {
  const c = await call(api.synthConfig()).catch(() => null);
  // Pas encore réglé : une filière par matière du site (à relier ensuite).
  synState.config = c && c.initialise ? c : SyntheseCalcul.configParDefaut(M, siteProfil());
  return synState.config;
}

async function synCalculer(y, m, externes) {
  const mois = synCleMois(y, m);
  const [jours, donnees] = await Promise.all([call(api.loadMonth(y, m)).catch(() => []), call(api.synthMois(mois)).catch(() => ({ pap: null, prestataires: [] }))]);
  return SyntheseCalcul.calculerMois(M, { mois, jours, externes, config: synState.config, donnees, site: siteProfil() });
}

async function renderSynthese({ reload = true } = {}) {
  const root = document.getElementById('synthese');
  if (!root) return;
  if (!synState.mois) { const d = new Date(); synState.mois = { y: d.getFullYear(), m: d.getMonth() + 1 }; }
  const { y, m } = synState.mois;
  if (reload || !synState.config) {
    await synConfig();
    const externes = await call(api.extList()).catch(() => []);
    if (synState.mode === 'mois') {
      synState.resultat = await synCalculer(y, m, externes);
    } else {
      const mois = [];
      for (let k = 1; k <= 12; k++) mois.push(await synCalculer(y, k, externes));
      synState.annee = { annee: y, ...SyntheseCalcul.cumuler(mois) };
    }
  }
  const aller = (n) => {
    if (synState.mode === 'mois') { const d = new Date(y, m - 1 + n, 1); synState.mois = { y: d.getFullYear(), m: d.getMonth() + 1 }; } else synState.mois = { y: y + n, m };
    renderSynthese();
  };
  const head = h('div', { class: 'recap-head plan-head' },
    h('h2', {}, `Synthèse${S.siteName ? ` · ${S.siteName}` : ''}`),
    h('div', { class: 'seg plan-seg' }, [['mois', 'Mois'], ['annee', 'Année']].map(([id, label]) => h('button', { class: synState.mode === id ? 'on' : '', onclick: () => { synState.mode = id; renderSynthese(); } }, label))),
    h('span', { class: 'spacer' }),
    h('button', { class: 'btn', onclick: dialogueCorrespondances }, icon('list', 15), 'Correspondances'),
    h('button', { class: 'btn', onclick: dialoguePrix }, icon('edit', 15), 'Prix'),
    h('button', { class: 'btn', title: synState.mode === 'mois' ? 'Mois précédent' : 'Année précédente', onclick: () => aller(-1) }, icon('chevronLeft', 16)),
    h('div', { class: 'plan-periode mois' }, synState.mode === 'mois' ? `${SYN_MOIS[m - 1]} ${y}` : String(y)),
    h('button', { class: 'btn', title: synState.mode === 'mois' ? 'Mois suivant' : 'Année suivante', onclick: () => aller(1) }, icon('chevronRight', 16)),
    h('button', { class: 'btn primary', onclick: exporterSynthese }, icon('download', 15), 'Exporter en Excel'));
  root.replaceChildren(head, synState.mode === 'mois' ? vueSyntheseMois(synState.resultat) : vueSyntheseAnnee(synState.annee));
}

function synKpis(r, papCase) {
  return h('div', { class: 'syn-kpis' },
    papCase,
    h('div', { class: 'syn-kpi' }, h('span', {}, 'Sorties'), h('b', {}, synT(r.sorties)), h('small', {}, r.attente ? `dont ${r.attente} poids en attente (Externes)` : 'tous les poids sont saisis')),
    h('div', { class: 'syn-kpi' }, h('span', {}, 'Tonnage valorisé'), h('b', {}, `${synT(r.valorise.total)}${r.partValorise != null ? ` · ${synP(r.partValorise)}` : ''}`), h('small', {}, 'matière + énergétique + réemploi')),
    h('div', { class: 'syn-kpi' }, h('span', {}, 'Coût réel'), h('b', {}, synE(r.coutReel)), h('small', {}, r.coutPrestataires ? `dont ${synE(r.coutPrestataires)} de prestataires extérieurs` : 'filières (et prestataires extérieurs)')),
    h('div', { class: `syn-kpi gain${r.gain != null && r.gain < 0 ? ' perte' : ''}` }, h('span', {}, 'Gain (par rapport à avant CPTP)'), h('b', {}, synE(r.gain)),
      h('small', {}, r.coutAvant != null ? `avant CPTP : ${synE(r.coutAvant)}` : 'saisir l\'entrée PAP')));
}

function synValorisation(r) {
  const base = r.pap || r.sorties || 1;
  const parts = [['matiere', '#1c5d99'], ['energetique', '#e8590c'], ['reemploi', '#2f9e44']];
  return h('div', { class: 'card syn-valo' },
    h('div', { class: 'card-head' }, h('span', { class: 'ch-icon' }, icon('recycle', 16)), 'Valorisation'),
    h('div', { class: 'card-body' },
      h('div', { class: 'syn-barre' }, parts.map(([k, c]) => h('i', { style: { width: `${Math.min(100, (r.valorise[k] / base) * 100)}%`, background: c } }))),
      parts.map(([k]) => h('div', { class: 'syn-kv' }, h('span', { class: `syn-cat ${synType(k).cls}` }, synType(k).label), h('b', {}, `${synT(r.valorise[k])}${r.pap ? ` · ${synP(r.valorise[k] / r.pap)}` : ''}`))),
      h('div', { class: 'syn-kv total' }, h('span', {}, 'Total valorisé'), h('b', {}, `${synT(r.valorise.total)}${r.partValorise != null ? ` · ${synP(r.partValorise)}` : ''}`))));
}

function vueSyntheseMois(r) {
  const sauverMois = async (maj) => {
    const d = { pap: r.pap, prestataires: r.prestataires.map(({ id, nom, quantite, prix }) => ({ id, nom, quantite, prix })), ...maj };
    try {
      await call(api.synthSaveMois(r.mois, d));
      renderSynthese();
    } catch (err) {
      toast(`Non enregistré : ${err.message}`);
    }
  };
  const pap = h('input', { type: 'text', inputMode: 'decimal', value: r.pap == null ? '' : String(r.pap).replace('.', ','), placeholder: 'ex. 1191,5', id: 'syn-pap', 'aria-label': 'Entrée PAP du mois en tonnes' });
  pap.addEventListener('change', () => {
    const v = synNombre(pap.value);
    if (Number.isNaN(v) || (v != null && v < 0)) { toast('Entrée PAP : un tonnage, ex. 1191,5'); return; }
    sauverMois({ pap: v });
  });
  const papCase = h('label', { class: 'syn-kpi pap' }, h('span', {}, 'Entrée PAP du mois (saisie en fin de mois)'), h('div', {}, pap, ' T'));
  const jourTxt = (iso) => new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric' }).format(M.parseISODate(iso));
  const fmt3 = (v) => v.toLocaleString('fr-FR', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  const lignes = [];
  for (const f of r.filieres) {
    const ouvert = synState.ouverts.has(f.id);
    const dates = Object.keys(f.jours).sort();
    const t = synType(f.type);
    lignes.push(h('tr', { class: `syn-f${dates.length ? ' cliquable' : ''}`, onclick: () => { if (!dates.length) return; if (ouvert) synState.ouverts.delete(f.id); else synState.ouverts.add(f.id); renderSynthese({ reload: false }); } },
      h('td', {}, h('b', {}, f.nom), dates.length ? h('span', { class: 'syn-chev' }, ouvert ? ' ▴' : ' ▾') : null,
        h('small', {}, f.matieres.length ? `← ${f.matieres.map((x) => `${x} (${M.estExterne(x, siteProfil()) ? 'Externes' : 'saisie'})`).join(', ')}` : 'aucune matière reliée', f.attente ? h('span', { class: 'syn-attente' }, `${f.attente} en attente`) : null)),
      h('td', {}, h('span', { class: `syn-cat ${t.cls}` }, t.label)),
      h('td', { class: 'num' }, synT(f.tonnage)),
      h('td', { class: 'num' }, f.prixMois.toLocaleString('fr-FR', { minimumFractionDigits: 2 })),
      h('td', { class: `num${f.cout < 0 ? ' recette' : ''}` }, synE(f.cout)),
      h('td', { class: 'num' }, synP(f.part))));
    if (ouvert) {
      // Une carte par jour (jour du service : une nuit reste sur le jour où elle a commencé),
      // une ligne par pesée avec son service, le total du jour en bas.
      const origine = (o) => (o === 'externes' ? 'Externes' : (SVC[o] ? SVC[o].label : o || ''));
      const couleur = (o) => (o === 'externes' ? '#2f9e44' : (SVC[o] && SVC[o].couleur) || '#64748b');
      const jourNom = (iso) => new Intl.DateTimeFormat('fr-FR', { weekday: 'short' }).format(M.parseISODate(iso)).replace('.', '');
      lignes.push(h('tr', { class: 'syn-detail' }, h('td', { colSpan: 6 }, h('div', { class: 'syn-jours' }, dates.map((d) => {
        const p = (f.detail && f.detail[d]) || f.jours[d].map((t2) => ({ t: t2 }));
        const total = p.reduce((a, x) => a + x.t, 0);
        const we = [0, 6].includes(M.parseISODate(d).getDay());
        return h('div', { class: `syn-jour${we ? ' we' : ''}`, style: { '--tc': `var(--syn-${t.cls})` } },
          h('div', { class: 'syn-jour-date' }, h('b', {}, String(Number(d.slice(8)))), h('span', {}, jourNom(d))),
          h('div', { class: 'syn-pesees' }, p.map((x) => h('div', { class: 'syn-pesee' },
            h('span', { class: 'v' }, fmt3(x.t), h('i', {}, ' T')),
            x.origine ? h('span', { class: 'syn-svc', style: { '--c': couleur(x.origine) } }, origine(x.origine)) : null))),
          h('div', { class: 'syn-jour-total' }, h('span', {}, fmt3(total), h('i', {}, ' T')), h('small', {}, p.length > 1 ? `${p.length} pesées` : '1 pesée')));
      }), h('div', { class: 'syn-jour syn-jour-mois', style: { '--tc': `var(--syn-${t.cls})` } },
        h('div', { class: 'syn-jour-date' }, h('b', {}, 'Mois')),
        h('div', { class: 'syn-mois-total' }, fmt3(f.tonnage), h('i', {}, ' T')),
        h('small', {}, `${dates.length} jours · ${Object.values(f.jours).reduce((a, x) => a + x.length, 0)} pesées`))))));
    }
  }
  // Prestataires extérieurs : saisis à la main, en rouge.
  const champ = (p, k, attrs) => {
    const el = h('input', { type: 'text', value: p[k] == null ? '' : String(p[k]).replace('.', ','), ...attrs });
    el.addEventListener('click', (e) => e.stopPropagation());
    el.addEventListener('change', () => {
      const v = k === 'nom' ? el.value.trim() : synNombre(el.value);
      if (k !== 'nom' && Number.isNaN(v)) { toast('Un nombre, ex. 97,38'); return; }
      sauverMois({ prestataires: r.prestataires.map((x) => (x.id === p.id ? { ...x, [k]: v } : x)).map(({ id, nom, quantite, prix }) => ({ id, nom, quantite, prix })) });
    });
    return el;
  };
  for (const p of r.prestataires) {
    lignes.push(h('tr', { class: 'syn-ext' },
      h('td', {}, champ(p, 'nom', { class: 'syn-ext-nom', 'aria-label': 'Prestataire' }), h('small', {}, 'prestataire extérieur · saisi à la main')),
      h('td', {}, h('span', { class: 'syn-cat ext' }, 'extérieur')),
      h('td', { class: 'num' }, champ(p, 'quantite', { inputMode: 'decimal', class: 'syn-ext-num', 'aria-label': 'Quantité' })),
      h('td', { class: 'num' }, champ(p, 'prix', { inputMode: 'decimal', class: 'syn-ext-num', 'aria-label': 'Prix unitaire' })),
      h('td', { class: 'num syn-ext-cout' }, synE(p.cout)),
      h('td', { class: 'num' }, h('button', { class: 'o-btn rm', title: 'Retirer ce prestataire', onclick: () => sauverMois({ prestataires: r.prestataires.filter((x) => x.id !== p.id).map(({ id, nom, quantite, prix }) => ({ id, nom, quantite, prix })) }) }, icon('x', 13)))));
  }
  lignes.push(h('tr', { class: 'syn-ext ajout' }, h('td', { colSpan: 6 }, h('button', { onclick: () => sauverMois({ prestataires: [...r.prestataires.map(({ id, nom, quantite, prix }) => ({ id, nom, quantite, prix })), { id: `p${Date.now().toString(36)}`, nom: 'Prestataire', quantite: 1, prix: 0 }] }) }, icon('plus', 13), 'Ajouter un prestataire extérieur'))));
  return h('div', { class: 'syn-vue' },
    synKpis(r, papCase),
    r.nonReliees.length ? h('div', { class: 'syn-alerte' }, icon('alert', 15), ` Matières sans filière (non comptées) : ${r.nonReliees.map((x) => `${x.nom} ${synT(x.tonnage)}`).join(', ')} — `,
      h('button', { class: 'lien-discret', onclick: dialogueCorrespondances }, 'les relier')) : null,
    h('div', { class: 'syn-grille' },
      h('div', { class: 'card' },
        h('div', { class: 'card-head' }, h('span', { class: 'ch-icon' }, icon('chart', 16)), 'Filières du mois', h('span', { class: 'hint' }, 'tonnages repris de la saisie et de l\'onglet Externes · clic sur une filière : détail des pesées')),
        h('div', { class: 'card-body plan-scroll' }, h('table', { class: 'grid syn-table' },
          h('thead', {}, h('tr', {}, ['Filière', 'Type', 'Tonnage', 'Prix €/T', 'Coût', '% PAP'].map((x, i) => h('th', { class: i >= 2 ? 'num' : '' }, x)))),
          h('tbody', {}, lignes),
          h('tfoot', {}, h('tr', {}, h('th', {}, 'Total'), h('th'), h('th', { class: 'num' }, synT(r.sorties)), h('th'), h('th', { class: 'num' }, synE(r.coutReel)), h('th', { class: 'num' }, r.pap ? synP(r.sorties / r.pap) : '—')))))),
      synValorisation(r)));
}

function vueSyntheseAnnee(a) {
  const papCase = h('div', { class: 'syn-kpi' }, h('span', {}, 'Entrée PAP de l\'année'), h('b', {}, synT(a.pap)), h('small', {}, `${a.mois.filter((r) => r.pap != null).length} mois saisis sur 12`));
  return h('div', { class: 'syn-vue' },
    synKpis(a, papCase),
    h('div', { class: 'syn-grille' },
      h('div', { class: 'syn-col' },
        h('div', { class: 'card' },
          h('div', { class: 'card-head' }, h('span', { class: 'ch-icon' }, icon('chart', 16)), `Filières · ${a.annee}`),
          h('div', { class: 'card-body plan-scroll' }, h('table', { class: 'grid syn-table' },
            h('thead', {}, h('tr', {}, ['Filière', 'Type', 'Tonnage', 'Coût', '% PAP'].map((x, i) => h('th', { class: i >= 2 ? 'num' : '' }, x)))),
            h('tbody', {}, a.filieres.map((f) => h('tr', {}, h('td', {}, h('b', {}, f.nom), f.attente ? h('small', {}, h('span', { class: 'syn-attente' }, `${f.attente} en attente`)) : null),
              h('td', {}, h('span', { class: `syn-cat ${synType(f.type).cls}` }, synType(f.type).label)), h('td', { class: 'num' }, synT(f.tonnage)), h('td', { class: `num${f.cout < 0 ? ' recette' : ''}` }, synE(f.cout)), h('td', { class: 'num' }, synP(f.part))))),
            h('tfoot', {}, h('tr', {}, h('th', {}, 'Total'), h('th'), h('th', { class: 'num' }, synT(a.sorties)), h('th', { class: 'num' }, synE(a.coutReel)), h('th')))))),
        h('div', { class: 'card' },
          h('div', { class: 'card-head' }, h('span', { class: 'ch-icon' }, icon('list', 16)), 'Mois par mois', h('span', { class: 'hint' }, 'clic sur un mois pour l\'ouvrir')),
          h('div', { class: 'card-body plan-scroll' }, h('table', { class: 'grid syn-table' },
            h('thead', {}, h('tr', {}, ['Mois', 'Entrée PAP', 'Sorties', 'Valorisé', 'Coût réel', 'Gain'].map((x, i) => h('th', { class: i ? 'num' : '' }, x)))),
            h('tbody', {}, a.mois.map((r) => h('tr', { class: 'cliquable', onclick: () => { synState.mode = 'mois'; synState.mois = { y: Number(r.mois.slice(0, 4)), m: Number(r.mois.slice(5)) }; renderSynthese(); } },
              h('td', {}, h('b', {}, SYN_MOIS[Number(r.mois.slice(5)) - 1])), h('td', { class: 'num' }, synT(r.pap)), h('td', { class: 'num' }, synT(r.sorties)),
              h('td', { class: 'num' }, `${synT(r.valorise.total)}${r.partValorise != null ? ` · ${synP(r.partValorise)}` : ''}`), h('td', { class: 'num' }, synE(r.coutReel)),
              h('td', { class: `num${r.gain != null && r.gain < 0 ? ' perte' : ''}` }, synE(r.gain))))))))),
      synValorisation(a)));
}

async function synSauverConfig(c) {
  try {
    synState.config = await call(api.synthSaveConfig(c));
    renderSynthese();
    return true;
  } catch (err) {
    toast(`Non enregistré : ${err.message}`);
    return false;
  }
}

// Correspondances : chaque matière de Liaison → une filière (ou aucune) ; filières (nom, type).
function dialogueCorrespondances() {
  const c = JSON.parse(JSON.stringify(synState.config));
  const site = siteProfil();
  const matieres = [...new Set([...M.matieresDuSite(site), ...M.externesDuSite(site).map((x) => x.nom), ...Object.keys(c.correspondances)])];
  const corps = h('div', { class: 'syn-dlg-corps' });
  const remplir = () => {
    const options = (val) => [h('option', { value: '', selected: !val }, '— aucune (non comptée) —'), ...c.filieres.map((f) => h('option', { value: f.id, selected: f.id === val }, f.nom))];
    corps.replaceChildren(
      h('div', { class: 'syn-dlg-col' }, h('h3', {}, 'Matières de Liaison → filière'),
        matieres.map((m) => h('div', { class: 'syn-map' }, h('span', {}, m, M.estExterne(m, site) ? h('small', {}, ' (Externes)') : null), h('span', { class: 'muted' }, '→'),
          h('select', { onchange: (e) => { if (e.target.value) c.correspondances[m] = e.target.value; else delete c.correspondances[m]; } }, options(c.correspondances[m]))))),
      h('div', { class: 'syn-dlg-col' }, h('h3', {}, 'Filières de la synthèse'),
        c.filieres.map((f) => h('div', { class: 'syn-fil' },
          h('input', { type: 'text', value: f.nom, maxLength: 40, 'aria-label': 'Nom de la filière', onchange: (e) => { f.nom = e.target.value.trim() || f.nom; remplir(); } }),
          h('select', { 'aria-label': 'Type', onchange: (e) => { f.type = e.target.value; } }, SYN_TYPES.map((t) => h('option', { value: t.id, selected: t.id === f.type }, t.label))),
          h('button', { class: 'o-btn rm', title: 'Supprimer cette filière', onclick: () => { c.filieres = c.filieres.filter((x) => x.id !== f.id); for (const k of Object.keys(c.correspondances)) if (c.correspondances[k] === f.id) delete c.correspondances[k]; remplir(); } }, icon('x', 13)))),
        h('button', { class: 'btn small', onclick: () => { c.filieres.push({ id: `f${Date.now().toString(36)}`, nom: 'Nouvelle filière', type: 'matiere', prix: [] }); remplir(); } }, icon('plus', 13), 'Nouvelle filière')));
  };
  remplir();
  const dlg = h('dialog', { class: 'plan-detail syn-dlg' }, h('div', { class: 'dialog-body' },
    h('h2', {}, 'Correspondances'),
    h('p', { class: 'muted' }, 'Relie chaque matière saisie dans Liaison à une filière de la synthèse. Plusieurs matières peuvent aller dans la même filière. Le type de la filière sert au calcul de la valorisation.'),
    corps,
    h('div', { class: 'dialog-actions' }, h('span', { class: 'spacer' }), h('button', { class: 'btn ghost', onclick: () => dlg.close() }, 'Annuler'),
      h('button', { class: 'btn primary', onclick: async () => { if (await synSauverConfig(c)) dlg.close(); } }, 'Enregistrer'))));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

// Prix €/T par filière, à partir d'un mois (les mois précédents gardent l'ancien prix).
function dialoguePrix() {
  const c = JSON.parse(JSON.stringify(synState.config));
  const { y, m } = synState.mois;
  const depuis = h('input', { type: 'month', value: synCleMois(y, m), id: 'syn-prix-depuis', 'aria-label': 'Prix valables à partir de' });
  const champs = c.filieres.map((f) => ({ f, el: h('input', { type: 'text', inputMode: 'decimal', value: String(SyntheseCalcul.prixDuMois(f, synCleMois(y, m))).replace('.', ','), 'aria-label': `Prix de ${f.nom}` }) }));
  const ref = h('input', { type: 'text', inputMode: 'decimal', value: c.prixReference == null ? '' : String(c.prixReference).replace('.', ','), placeholder: 'prix de la 1re filière « enfouissement »' });
  const dlg = h('dialog', { class: 'plan-detail syn-dlg syn-dlg-prix' }, h('div', { class: 'dialog-body' },
    h('h2', {}, 'Prix par filière (€/T)'),
    h('label', { class: 'syn-prix-depuis' }, 'Valables à partir de', depuis, h('small', {}, 'Les mois d\'avant gardent leurs anciens prix. Un prix négatif est une recette (ex. Fer).')),
    h('div', { class: 'syn-prix-liste' }, champs.map(({ f, el }) => h('label', { class: 'syn-prix' }, h('span', {}, f.nom), el, h('small', {}, f.prix.length ? f.prix.map((p) => `${p.depuis.slice(5)}/${p.depuis.slice(0, 4)} : ${p.prix.toLocaleString('fr-FR')}`).join(' · ') : 'aucun prix')))),
    h('label', { class: 'syn-prix ref' }, h('span', {}, 'Prix de référence « avant CPTP »'), ref, h('small', {}, 'Coût avant CPTP = entrée PAP × ce prix. Vide : celui de la 1re filière « enfouissement ».')),
    h('div', { class: 'dialog-actions' }, h('span', { class: 'spacer' }), h('button', { class: 'btn ghost', onclick: () => dlg.close() }, 'Annuler'),
      h('button', { class: 'btn primary', onclick: async () => {
        if (!depuis.value) { toast('Choisis le mois à partir duquel les prix s\'appliquent.'); return; }
        for (const { f, el } of champs) {
          const v = synNombre(el.value);
          if (Number.isNaN(v)) { toast(`Prix illisible pour ${f.nom}`); el.focus(); return; }
          if (v == null || v === SyntheseCalcul.prixDuMois(f, depuis.value)) continue;
          f.prix = [...f.prix.filter((p) => p.depuis !== depuis.value), { depuis: depuis.value, prix: v }];
        }
        const r = synNombre(ref.value);
        if (Number.isNaN(r)) { toast('Prix de référence illisible'); return; }
        c.prixReference = r;
        if (await synSauverConfig(c)) dlg.close();
      } }, 'Enregistrer'))));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

async function exporterSynthese() {
  const { y, m } = synState.mois;
  const site = S.siteName || '';
  try {
    const nom = synState.mode === 'mois' ? `synthese-${synCleMois(y, m)}.xlsx` : `synthese-${y}.xlsx`;
    const args = synState.mode === 'mois'
      ? { resultats: [synState.resultat], site, nom }
      : { resultats: synState.annee.mois, annuel: { ...synState.annee, mois: undefined }, site, nom };
    const f = await call(api.synthExport(JSON.parse(JSON.stringify(args))));
    if (f) toast('Synthèse exportée.');
  } catch (err) {
    toast(`Export impossible : ${err.message}`);
  }
}
