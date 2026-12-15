'use strict';

// Calculs de l'onglet « Synthèse », communs à l'écran et aux tests :
// tonnages par filière repris de la saisie (sorties) et de l'onglet Externes
// (pesées des services externes, à la date de l'enlèvement), coûts, valorisation.
(function (racine) {
  const TYPES_VALORISES = ['matiere', 'energetique', 'reemploi'];
  const rond = (v, n = 3) => Math.round(v * 10 ** n) / 10 ** n;
  const cle = (s) => String(s || '').trim().toLowerCase();

  // Prix d'une filière pour un mois : le dernier dont la date de début est passée.
  function prixDuMois(f, mois) {
    let p = 0;
    for (const x of f.prix || []) if (x.depuis <= mois) p = x.prix;
    return p;
  }

  // Filières par défaut : une par matière du site, type deviné, prix à 0.
  function configParDefaut(M, site) {
    const noms = [...new Set([...M.matieresDuSite(site), ...M.externesDuSite(site).map((x) => x.nom)])];
    const deviner = (n) => (/UVE/i.test(n) ? 'energetique' : /^(TV|DIB|TOUT)/i.test(n) ? 'enfouissement' : /SPORT|BACS?|R[ÉE]EMPLOI/i.test(n) ? 'reemploi' : 'matiere');
    const id = (n) => n.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'filiere';
    const filieres = [];
    const correspondances = {};
    for (const n of noms) {
      let i = id(n);
      while (filieres.some((f) => f.id === i)) i = `${i}-2`;
      filieres.push({ id: i, nom: n, type: deviner(n), prix: [] });
      correspondances[n] = i;
    }
    return { filieres, correspondances, prixReference: null, initialise: false };
  }

  // jours : [{ date, services: { id: service } }] du mois ; externes : toutes les pesées.
  function calculerMois(M, { mois, jours, externes, config, donnees, site }) {
    const filieres = config.filieres.map((f) => ({ ...f, prixMois: prixDuMois(f, mois), tonnage: 0, jours: {}, detail: {}, sources: new Set(), attente: 0 }));
    const parId = new Map(filieres.map((f) => [f.id, f]));
    const corr = new Map(Object.entries(config.correspondances).map(([m, id]) => [cle(m), id]));
    const nonReliees = new Map(); // matière sans filière → tonnage
    // `date` : jour du service (une nuit commencée le lundi reste le lundi, même pesée à 2 h).
    // `origine` : service de la saisie (matin, apresmidi, nuit) ou « Externes ».
    const poser = (nom, date, pesees, source, origine) => {
      const f = parId.get(corr.get(cle(nom)));
      const t = pesees.reduce((a, b) => a + b, 0);
      if (!f) { if (t) nonReliees.set(nom, rond((nonReliees.get(nom) || 0) + t)); return; }
      f.sources.add(source);
      if (!pesees.length) return;
      (f.jours[date] = f.jours[date] || []).push(...pesees);
      (f.detail[date] = f.detail[date] || []).push(...pesees.map((t2) => ({ t: t2, origine })));
      f.tonnage += t;
    };
    const lesPesees = (d) => {
      const p = (d.pesees || []).filter((v) => typeof v === 'number' && v > 0);
      return p.length > 1 ? p : (typeof d.tonnage === 'number' && d.tonnage > 0 ? [d.tonnage] : []);
    };
    // Saisie : sorties pesées (les services externes sont pesés dans l'onglet Externes).
    const enlevements = new Map(); // date|matière externe → nb
    for (const j of jours) {
      for (const [svc, s] of Object.entries(j.services || {})) {
        if (!s) continue;
        for (const r of M.allSorties(s, site)) {
          const nom = r.nom || 'Sortie ponctuelle';
          if (r.externe) {
            if (r.data.nb > 0) enlevements.set(`${j.date}|${cle(nom)}`, nom);
            continue;
          }
          poser(nom, j.date, lesPesees(r.data), `${nom} (saisie)`, svc);
        }
      }
    }
    // Externes : pesées du mois, à la date de l'enlèvement.
    const pesesExt = new Set();
    for (const e of externes || []) {
      if (!String(e.date).startsWith(mois)) continue;
      pesesExt.add(`${e.date}|${cle(e.matiere)}`);
      poser(e.matiere, e.date, lesPesees(e), `${e.matiere} (Externes)`, 'externes');
    }
    for (const [k, nom] of enlevements) {
      if (pesesExt.has(k)) continue;
      const f = parId.get(corr.get(cle(nom)));
      if (f) { f.attente += 1; f.sources.add(`${nom} (Externes)`); }
    }
    const pap = donnees.pap;
    const part = (t) => (pap ? t / pap : null);
    for (const f of filieres) {
      f.tonnage = rond(f.tonnage);
      f.cout = Math.round(f.tonnage * f.prixMois * 100) / 100;
      f.part = part(f.tonnage);
      f.sources = [...f.sources];
      f.matieres = Object.keys(config.correspondances).filter((m) => config.correspondances[m] === f.id);
    }
    const prestataires = donnees.prestataires.map((p) => ({ ...p, cout: Math.round((p.quantite || 0) * (p.prix || 0) * 100) / 100 }));
    const sorties = rond(filieres.reduce((a, f) => a + f.tonnage, 0));
    const somme = (type) => rond(filieres.filter((f) => f.type === type).reduce((a, f) => a + f.tonnage, 0));
    const valorise = { matiere: somme('matiere'), energetique: somme('energetique'), reemploi: somme('reemploi') };
    valorise.total = rond(TYPES_VALORISES.reduce((a, t) => a + valorise[t], 0));
    const coutFilieres = filieres.reduce((a, f) => a + f.cout, 0);
    const coutPrestataires = prestataires.reduce((a, p) => a + p.cout, 0);
    const coutReel = Math.round((coutFilieres + coutPrestataires) * 100) / 100;
    // « Avant CPTP » : tout aurait été enfoui, au prix de référence (par défaut celui de la 1re filière enfouissement).
    const enf = filieres.find((f) => f.type === 'enfouissement');
    const prixReference = config.prixReference != null ? config.prixReference : (enf ? enf.prixMois : 0);
    const coutAvant = pap != null ? Math.round(pap * prixReference * 100) / 100 : null;
    return {
      mois, pap, filieres, prestataires, sorties, valorise, coutFilieres: Math.round(coutFilieres * 100) / 100,
      coutPrestataires: Math.round(coutPrestataires * 100) / 100, coutReel, prixReference, coutAvant,
      gain: coutAvant != null ? Math.round((coutAvant - coutReel) * 100) / 100 : null,
      partValorise: part(valorise.total), attente: filieres.reduce((a, f) => a + f.attente, 0),
      nonReliees: [...nonReliees].map(([nom, tonnage]) => ({ nom, tonnage })),
    };
  }

  // Cumul de plusieurs mois (vue Année).
  function cumuler(resultats) {
    const filieres = new Map();
    for (const r of resultats) {
      for (const f of r.filieres) {
        const x = filieres.get(f.id) || { id: f.id, nom: f.nom, type: f.type, tonnage: 0, cout: 0, attente: 0 };
        x.tonnage = rond(x.tonnage + f.tonnage);
        x.cout = Math.round((x.cout + f.cout) * 100) / 100;
        x.attente += f.attente;
        filieres.set(f.id, x);
      }
    }
    const s = (k) => resultats.reduce((a, r) => a + (r[k] || 0), 0);
    const pap = resultats.some((r) => r.pap != null) ? rond(s('pap')) : null;
    const valorise = { matiere: 0, energetique: 0, reemploi: 0, total: 0 };
    for (const r of resultats) for (const k of Object.keys(valorise)) valorise[k] = rond(valorise[k] + r.valorise[k]);
    const coutReel = Math.round(s('coutReel') * 100) / 100;
    const coutAvant = resultats.some((r) => r.coutAvant != null) ? Math.round(s('coutAvant') * 100) / 100 : null;
    // Gain : seulement les mois dont l'entrée PAP est saisie.
    const avecPap = resultats.filter((r) => r.gain != null);
    const liste = [...filieres.values()].map((f) => ({ ...f, part: pap ? f.tonnage / pap : null }));
    return {
      pap, filieres: liste, sorties: rond(s('sorties')), valorise, coutReel, coutPrestataires: Math.round(s('coutPrestataires') * 100) / 100,
      coutAvant, gain: avecPap.length ? Math.round(avecPap.reduce((a, r) => a + r.gain, 0) * 100) / 100 : null,
      partValorise: pap ? valorise.total / pap : null, attente: s('attente'), mois: resultats,
    };
  }

  const api = { calculerMois, cumuler, configParDefaut, prixDuMois, TYPES_VALORISES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') racine.SyntheseCalcul = api;
})(typeof window !== 'undefined' ? window : globalThis);
