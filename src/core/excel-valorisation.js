'use strict';

// Export Excel de l'onglet « Synthèse » : une feuille par mois (une ligne par
// pesée sous chaque filière, les jours en colonnes, puis le bilan du mois) et,
// pour une année, une feuille SYNTHESE qui cumule les mois.

const ExcelJS = require('exceljs');

const NOMS_MOIS = ['JANVIER', 'FEVRIER', 'MARS', 'AVRIL', 'MAI', 'JUIN', 'JUILLET', 'AOUT', 'SEPTEMBRE', 'OCTOBRE', 'NOVEMBRE', 'DECEMBRE'];
const TYPES = { matiere: 'Valo matière', energetique: 'Valo énergétique', reemploi: 'Réemploi', enfouissement: 'Enfouissement', aucun: '—' };
const COULEURS = { matiere: 'FFE7F1FB', energetique: 'FFFFF4E6', reemploi: 'FFE6F4EA', enfouissement: 'FFEEF1F5', aucun: 'FFFFFFFF' };
const T = '#,##0.000" T"';
const EUR = '#,##0.00" €"';
const PCT = '0.0%';
const fond = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const bordure = { top: { style: 'thin', color: { argb: 'FFD0D7E2' } }, bottom: { style: 'thin', color: { argb: 'FFD0D7E2' } }, left: { style: 'thin', color: { argb: 'FFD0D7E2' } }, right: { style: 'thin', color: { argb: 'FFD0D7E2' } } };

function feuilleMois(wb, r, site) {
  const [an, m] = r.mois.split('-').map(Number);
  const ws = wb.addWorksheet(NOMS_MOIS[m - 1]);
  const nbJours = new Date(an, m, 0).getDate();
  ws.getColumn(1).width = 22;
  for (let j = 2; j <= nbJours + 1; j++) ws.getColumn(j).width = 8.5;
  ws.mergeCells(1, 1, 1, Math.min(nbJours + 1, 12));
  const titre = ws.getCell(1, 1);
  titre.value = `${NOMS_MOIS[m - 1]} ${an}${site ? ` · ${site}` : ''}`;
  titre.font = { bold: true, size: 14, color: { argb: 'FF1F2D47' } };
  const entete = ws.getRow(3);
  entete.getCell(1).value = 'Filière (pesées en T)';
  for (let j = 1; j <= nbJours; j++) entete.getCell(j + 1).value = j;
  entete.font = { bold: true };
  entete.eachCell((c) => { c.fill = fond('FFF5F7FA'); c.border = bordure; c.alignment = { horizontal: 'center' }; });
  let row = 4;
  // Une ligne par pesée : s'il y a trois camions le même jour, trois lignes.
  for (const f of r.filieres) {
    const dates = Object.keys(f.jours);
    const n = Math.max(1, ...dates.map((d) => f.jours[d].length));
    for (let k = 0; k < n; k++) {
      const ligne = ws.getRow(row);
      const c1 = ligne.getCell(1);
      c1.value = k === 0 ? f.nom : '';
      c1.font = { bold: k === 0 };
      c1.fill = fond(COULEURS[f.type] || 'FFFFFFFF');
      for (const d of dates) {
        const v = f.jours[d][k];
        if (v == null) continue;
        const c = ligne.getCell(Number(d.slice(8)) + 1);
        c.value = v;
        c.numFmt = '0.000';
      }
      for (let j = 1; j <= nbJours + 1; j++) ligne.getCell(j).border = bordure;
      row += 1;
    }
  }
  row += 1;
  bilan(ws, row, r);
  ws.views = [{ state: 'frozen', xSplit: 1, ySplit: 3 }];
}

// Bilan : filières (tonnage, prix, coût, % PAP), prestataires extérieurs en rouge, totaux.
function bilan(ws, row, r, { avecPrix = true } = {}) {
  const tete = ['Filière', 'Type', 'Tonnage', avecPrix ? 'Prix €/T' : '', 'Coût', '% PAP'];
  const t = ws.getRow(row);
  tete.forEach((x, i) => { const c = t.getCell(i + 1); c.value = x; c.font = { bold: true }; c.fill = fond('FFF5F7FA'); c.border = bordure; });
  ws.getColumn(2).width = Math.max(ws.getColumn(2).width || 0, 16);
  row += 1;
  for (const f of r.filieres) {
    const l = ws.getRow(row);
    const vals = [f.nom, TYPES[f.type] || '', f.tonnage, avecPrix ? f.prixMois : null, f.cout, f.part];
    vals.forEach((v, i) => { const c = l.getCell(i + 1); c.value = v; c.border = bordure; });
    l.getCell(1).fill = fond(COULEURS[f.type] || 'FFFFFFFF');
    l.getCell(3).numFmt = T; l.getCell(4).numFmt = '#,##0.00'; l.getCell(5).numFmt = EUR; l.getCell(6).numFmt = PCT;
    if (f.attente) { l.getCell(7).value = `${f.attente} poids en attente`; l.getCell(7).font = { italic: true, color: { argb: 'FFB35C00' } }; }
    row += 1;
  }
  for (const p of r.prestataires || []) {
    const l = ws.getRow(row);
    [p.nom, 'Prestataire extérieur', p.quantite, p.prix, p.cout, null].forEach((v, i) => {
      const c = l.getCell(i + 1);
      c.value = v; c.border = bordure; c.fill = fond('FFFDECEA'); c.font = { color: { argb: 'FFC92A2A' }, bold: i === 0 };
    });
    l.getCell(4).numFmt = '#,##0.00'; l.getCell(5).numFmt = EUR;
    row += 1;
  }
  const tot = ws.getRow(row);
  [['Total', 1], [r.sorties, 3], [r.coutReel, 5]].forEach(([v, i]) => { const c = tot.getCell(i); c.value = v; c.font = { bold: true }; });
  tot.getCell(3).numFmt = T; tot.getCell(5).numFmt = EUR;
  tot.eachCell((c) => { c.fill = fond('FFF5F7FA'); c.border = bordure; });
  row += 2;
  const lignes = [
    ['Entrée PAP', r.pap, T],
    ['Sorties', r.sorties, T],
    ['Tonnage valorisé', r.valorise.total, T, r.partValorise],
    ['  dont valo matière', r.valorise.matiere, T, r.pap ? r.valorise.matiere / r.pap : null],
    ['  dont valo énergétique', r.valorise.energetique, T, r.pap ? r.valorise.energetique / r.pap : null],
    ['  dont réemploi', r.valorise.reemploi, T, r.pap ? r.valorise.reemploi / r.pap : null],
    ['Coût réel', r.coutReel, EUR],
    ['Coût avant CPTP', r.coutAvant, EUR],
    ['Gain', r.gain, EUR],
  ];
  for (const [lab, v, fmt, pct] of lignes) {
    const l = ws.getRow(row);
    l.getCell(1).value = lab; l.getCell(1).font = { bold: !lab.startsWith('  ') };
    const c = l.getCell(3); c.value = v == null ? '—' : v; if (v != null) c.numFmt = fmt;
    if (pct != null) { l.getCell(6).value = pct; l.getCell(6).numFmt = PCT; }
    if (lab === 'Gain') c.font = { bold: true, color: { argb: v < 0 ? 'FFC92A2A' : 'FF1F7A3F' } };
    row += 1;
  }
  return row;
}

async function exporterValorisation(file, { resultats, annuel, site }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Liaison';
  if (annuel) {
    const ws = wb.addWorksheet('SYNTHESE');
    ws.getColumn(1).width = 26;
    ws.getCell(1, 1).value = `SYNTHÈSE ${annuel.annee}${site ? ` · ${site}` : ''}`;
    ws.getCell(1, 1).font = { bold: true, size: 14, color: { argb: 'FF1F2D47' } };
    let row = bilan(ws, 3, { ...annuel, filieres: annuel.filieres.map((f) => ({ ...f, prixMois: null })), prestataires: [] }, { avecPrix: false }) + 1;
    const tete = ['Mois', 'Entrée PAP', 'Sorties', 'Valorisé', '% valorisé', 'Coût réel', 'Gain'];
    tete.forEach((x, i) => { const c = ws.getRow(row).getCell(i + 1); c.value = x; c.font = { bold: true }; c.fill = fond('FFF5F7FA'); c.border = bordure; });
    row += 1;
    for (const r of resultats) {
      const l = ws.getRow(row);
      [NOMS_MOIS[Number(r.mois.slice(5)) - 1], r.pap, r.sorties, r.valorise.total, r.partValorise, r.coutReel, r.gain].forEach((v, i) => { const c = l.getCell(i + 1); c.value = v; c.border = bordure; });
      [2, 3, 4].forEach((i) => { l.getCell(i).numFmt = T; });
      l.getCell(5).numFmt = PCT; l.getCell(6).numFmt = EUR; l.getCell(7).numFmt = EUR;
      row += 1;
    }
    for (let i = 2; i <= 7; i++) ws.getColumn(i).width = 15;
  }
  for (const r of resultats) feuilleMois(wb, r, site);
  await wb.xlsx.writeFile(file);
  return file;
}

module.exports = { exporterValorisation };
