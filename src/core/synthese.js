'use strict';

// Onglet « Synthèse » : réglages (filières, correspondances matières → filières,
// prix) et chiffres saisis à la main chaque mois (entrée PAP, prestataires
// extérieurs). Rangé dans <données>/synthese/ : config.json et mois/AAAA-MM.json.

const fs = require('fs');
const path = require('path');

const TYPES = ['matiere', 'energetique', 'reemploi', 'enfouissement', 'aucun'];
const MOIS = /^\d{4}-\d{2}$/;
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const texte = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);

function nettoyerConfig(c) {
  const filieres = (Array.isArray(c && c.filieres) ? c.filieres : [])
    .filter((f) => f && /^[a-z0-9-]{1,40}$/.test(f.id) && texte(f.nom, 40))
    .map((f) => ({
      id: f.id,
      nom: texte(f.nom, 40),
      type: TYPES.includes(f.type) ? f.type : 'matiere',
      prix: (Array.isArray(f.prix) ? f.prix : []).filter((p) => p && MOIS.test(p.depuis) && num(p.prix) != null)
        .map((p) => ({ depuis: p.depuis, prix: Math.round(p.prix * 100) / 100 })).sort((a, b) => a.depuis.localeCompare(b.depuis)),
    }));
  const ids = new Set(filieres.map((f) => f.id));
  const correspondances = {};
  for (const [m, id] of Object.entries((c && c.correspondances) || {})) if (texte(m, 60) && ids.has(id)) correspondances[texte(m, 60)] = id;
  const ref = num(c && c.prixReference);
  return { filieres, correspondances, prixReference: ref, initialise: !!(c && c.initialise) };
}

function nettoyerMois(d) {
  const pap = num(d && d.pap);
  const prestataires = (Array.isArray(d && d.prestataires) ? d.prestataires : [])
    .filter((p) => p && texte(p.nom, 60))
    .map((p) => ({ id: texte(p.id, 30) || `p${Math.random().toString(36).slice(2, 8)}`, nom: texte(p.nom, 60), quantite: num(p.quantite), prix: num(p.prix) }));
  return { pap: pap != null && pap >= 0 ? Math.round(pap * 1000) / 1000 : null, prestataires };
}

class Synthese {
  constructor(dir) {
    this.dir = path.join(dir, 'synthese');
  }

  lire(file, defaut) {
    try {
      return JSON.parse(fs.readFileSync(path.join(this.dir, file), 'utf8'));
    } catch (err) {
      if (err.code === 'ENOENT') return defaut;
      throw err;
    }
  }

  ecrire(file, v) {
    const f = path.join(this.dir, file);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    const tmp = `${f}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(v, null, 2), 'utf8');
    fs.renameSync(tmp, f);
    return v;
  }

  loadConfig() {
    return nettoyerConfig(this.lire('config.json', {}));
  }

  saveConfig(c) {
    return this.ecrire('config.json', nettoyerConfig({ ...c, initialise: true }));
  }

  loadMois(mois) {
    if (!MOIS.test(mois || '')) throw new Error('Mois invalide.');
    return nettoyerMois(this.lire(path.join('mois', `${mois}.json`), {}));
  }

  saveMois(mois, d) {
    if (!MOIS.test(mois || '')) throw new Error('Mois invalide.');
    return this.ecrire(path.join('mois', `${mois}.json`), nettoyerMois(d));
  }
}

module.exports = { Synthese, nettoyerConfig, nettoyerMois, TYPES };
