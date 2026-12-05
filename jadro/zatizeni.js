/* Statika – jádro: ZATĚŽOVACÍ STAVY A KOMBINACE (ČSN EN 1990)
   Kategorie zatížení s hodnotami ψ (ČSN EN 1990 tab. A1.1 vč. NA), dílčí součinitele (tab. A1.2(B)):
   γG = 1,35 (nepříznivé) / 1,00 (příznivé), γQ = 1,50, ξ = 0,85 pro (6.10b).
   Generátor kombinací:
     MSÚ (6.10):        γG·G + γQ·Q1 + Σ γQ·ψ0,i·Qi
     MSÚ (6.10a/b):     γG·G + Σ γQ·ψ0,i·Qi   a   ξ·γG·G + γQ·Q1 + Σ γQ·ψ0,i·Qi
     MSP charakteristická: G + Q1 + Σ ψ0,i·Qi;  častá: G + ψ1,1·Q1 + Σ ψ2,i·Qi;  kvazistálá: G + Σ ψ2,i·Qi
   Stálé stavy se uvažují společně (všechny nepříznivě, nebo všechny příznivě). Proměnné stavy se stejnou
   „výlučnou skupinou“ nepůsobí současně (např. vítr zleva / zprava). */
(function (root) {
  "use strict";
  const KATEGORIE = {
    stale:  { nazev: "stálé", stale: true },
    "uz-A": { nazev: "užitné A – obytné plochy", psi: [0.7, 0.5, 0.3] },
    "uz-B": { nazev: "užitné B – kanceláře", psi: [0.7, 0.5, 0.3] },
    "uz-C": { nazev: "užitné C – shromažďovací plochy", psi: [0.7, 0.7, 0.6] },
    "uz-D": { nazev: "užitné D – obchodní plochy", psi: [0.7, 0.7, 0.6] },
    "uz-E": { nazev: "užitné E – skladovací plochy", psi: [1.0, 0.9, 0.8] },
    "uz-F": { nazev: "užitné F – dopravní ≤ 30 kN", psi: [0.7, 0.7, 0.6] },
    "uz-G": { nazev: "užitné G – dopravní 30–160 kN", psi: [0.7, 0.5, 0.3] },
    "uz-H": { nazev: "užitné H – střechy", psi: [0, 0, 0] },
    snih:   { nazev: "sníh (≤ 1000 m n. m.)", psi: [0.5, 0.2, 0] },
    "snih-1000": { nazev: "sníh (> 1000 m n. m.)", psi: [0.7, 0.5, 0.2] },
    vitr:   { nazev: "vítr", psi: [0.6, 0.2, 0] },
    teplota:{ nazev: "teplota (mimo požár)", psi: [0.6, 0.5, 0] },
  };
  const SOUC = { gGsup: 1.35, gGinf: 1.0, gQ: 1.5, xi: 0.85 };
  const TYPY = { MSU: "MSÚ", CHAR: "MSP charakteristická", CAST: "MSP častá", KVAZ: "MSP kvazistálá" };
  const MAX_KOMBINACI = 3000;

  /* všechny přípustné množiny současně působících proměnných stavů (respektuje výlučné skupiny) */
  function mnoziny(Q) {
    const skup = new Map(); let n = 0;
    for (const s of Q) { const k = (s.skupina || "").trim() || ("\u0000" + (n++)); if (!skup.has(k)) skup.set(k, []); skup.get(k).push(s); }
    let out = [[]];
    for (const cl of skup.values()) {
      const nove = [];
      for (const m of out) { nove.push(m); for (const s of cl) nove.push(m.concat([s])); }
      out = nove;
      if (out.length > MAX_KOMBINACI) throw new Error("příliš mnoho proměnných zatěžovacích stavů pro automatické kombinace – použijte výlučné skupiny nebo ruční kombinace");
    }
    return out;
  }
  const r3 = x => Math.round(x * 1000) / 1000;
  function popis(souc, stavy) {
    return stavy.filter(s => souc[s.id]).map(s => `${String(r3(souc[s.id])).replace(".", ",")}·${s.id}`).join(" + ") || "–";
  }

  /** Generuje kombinace. stavy = [{id, nazev, kategorie, skupina}], nast = {rovnice:"6.10"|"6.10ab", msp:["CHAR","KVAZ",...]}
      Vrací [{id, nazev, typ, souc:{idStavu: součinitel}, popis}]. */
  function generuj(stavy, nast) {
    nast = Object.assign({ rovnice: "6.10ab", msp: ["CHAR", "CAST", "KVAZ"] }, nast || {});
    const G = stavy.filter(s => (KATEGORIE[s.kategorie] || KATEGORIE.stale).stale);
    const Q = stavy.filter(s => !(KATEGORIE[s.kategorie] || KATEGORIE.stale).stale);
    const psi = (s, i) => (KATEGORIE[s.kategorie] || { psi: [1, 1, 1] }).psi[i];
    const sets = mnoziny(Q);
    const out = [], videno = new Set();
    const pridej = (typ, souc, vedouci) => {
      for (const k of Object.keys(souc)) if (!souc[k]) delete souc[k];
      if (!Object.keys(souc).length) return;
      const klic = typ + "|" + stavy.map(s => r3(souc[s.id] || 0)).join(",");
      if (videno.has(klic)) return; videno.add(klic);
      out.push({ typ, souc, vedouci: vedouci || null, popis: popis(souc, stavy) });
    };
    const gF = (f) => { const o = {}; for (const s of G) o[s.id] = f; return o; };
    /* MSÚ */
    for (const gsup of [true, false]) {
      const fG = gsup ? SOUC.gGsup : SOUC.gGinf;
      if (nast.rovnice === "6.10ab") {
        for (const m of sets) {
          if (gsup) { const a = gF(fG); for (const s of m) a[s.id] = SOUC.gQ * psi(s, 0); pridej("MSU", a, "6.10a"); }
          for (const l of m) { const b = gF(gsup ? SOUC.xi * fG : fG);
            for (const s of m) b[s.id] = s === l ? SOUC.gQ : SOUC.gQ * psi(s, 0); pridej("MSU", b, l.id); }
          if (!m.length) pridej("MSU", gF(gsup ? SOUC.xi * fG : fG));
        }
      } else {
        for (const m of sets) {
          if (!m.length) pridej("MSU", gF(fG));
          for (const l of m) { const b = gF(fG); for (const s of m) b[s.id] = s === l ? SOUC.gQ : SOUC.gQ * psi(s, 0); pridej("MSU", b, l.id); }
        }
      }
    }
    /* MSP */
    for (const typ of nast.msp) {
      for (const m of sets) {
        if (typ === "KVAZ") { const c = gF(1); for (const s of m) c[s.id] = psi(s, 2); pridej(typ, c); continue; }
        if (!m.length) { pridej(typ, gF(1)); continue; }
        for (const l of m) { const c = gF(1);
          for (const s of m) c[s.id] = typ === "CHAR" ? (s === l ? 1 : psi(s, 0)) : (s === l ? psi(s, 1) : psi(s, 2));
          pridej(typ, c, l.id); }
      }
    }
    if (out.length > MAX_KOMBINACI) throw new Error(`automatických kombinací je ${out.length}, příliš mnoho`);
    const cit = {}; for (const k of out) { cit[k.typ] = (cit[k.typ] || 0) + 1; k.id = (k.typ === "MSU" ? "U" : k.typ === "CHAR" ? "S" : k.typ === "CAST" ? "F" : "K") + cit[k.typ];
      k.nazev = `${TYPY[k.typ]} ${cit[k.typ]}` + (k.vedouci && k.vedouci !== "6.10a" ? ` (hlavní ${k.vedouci})` : k.vedouci === "6.10a" ? " (6.10a)" : ""); }
    return out;
  }
  const api = { KATEGORIE, SOUC, TYPY, generuj, popis };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.StatikaJadro = root.StatikaJadro || {}; root.StatikaJadro.zatizeni = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
