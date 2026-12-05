/* Ověření konečných průhybů: dřevo (kdef) a ŽB s trhlinami. Spuštění: node jadro/test/pruhyby.test.js */
"use strict";
const P = require("../pruhyby.js"), R = require("../resic2d.js"), Z = require("../zatizeni.js");
let ok = 0, chyb = 0;
function eq(n, v, o, tol) { tol = tol || 1e-4; if (Math.abs(v - o) <= tol * Math.max(Math.abs(o), 1e-9)) ok++; else { chyb++; console.log(`✗ ${n}: ${v} ≠ ${o}`); } }
const nosnik = (mat, prz, L, zat, stavy, nast) => ({ materialy: [mat], prurezy: [prz], uzly: [{ id: 1, x: 0, z: 0 }, { id: 2, x: L, z: 0 }],
  pruty: [{ id: 1, a: 1, b: 2, prurez: prz.id }], podpory: [{ uzel: 1, ux: "pevne", uz: "pevne" }, { uzel: 2, uz: "pevne" }], stavy, zatizeni: zat, nastaveni: Object.assign({ smyk: false }, nast) });
const stred = (body, k) => body.reduce((a, b) => Math.abs(b.x - body[body.length - 1].x / 2) < Math.abs(a.x - body[body.length - 1].x / 2) ? b : a)[k];

/* A – dřevo C24 100×200, L = 4 m, G = 1 kN/m, Q (kat. A) = 2 kN/m, třída provozu 1 → (9.3) */
{ const L = 4, m = nosnik({ id: "M", katalog: "C24" }, { id: "P", tvar: "obdelnik", b: 100, h: 200, material: "M" }, L,
    [{ stav: "G", typ: "spojite", prut: 1, smer: "Z", q1: -1 }, { stav: "Q", typ: "spojite", prut: 1, smer: "Z", q1: -2 }],
    [{ id: "G", kategorie: "stale" }, { id: "Q", kategorie: "uz-A" }], { tridaProvozu: 1 });
  const EI = 11000e3 * 0.1 * 0.2 ** 3 / 12, w = q => 5 * q * L ** 4 / (384 * EI);
  const k = Z.generuj(m.stavy, { msp: ["CHAR", "KVAZ"] }).filter(c => c.typ !== "MSU");
  const r = P.konecne(m, k);
  const ch = r.kombinace.find(c => c.typ === "CHAR" && c.souc.Q), kv = r.kombinace.find(c => c.typ === "KVAZ" && c.souc.Q);
  eq("A inst", stred(ch.pruty[1], "wInst"), w(-3)); eq("A fin CHAR (9.3)", stred(ch.pruty[1], "wFin"), w(-1) * 1.6 + w(-2) * (1 + 0.3 * 0.6));
  eq("A fin KVAZ (9.5)", stred(kv.pruty[1], "wFin"), (w(-1) + 0.3 * w(-2)) * 1.6);
  const tp2 = P.konecne(Object.assign({}, m, { nastaveni: { smyk: false, tridaProvozu: 2 } }), [ch]); eq("A SC2", stred(tp2.kombinace[0].pruty[1], "wFin"), w(-1) * 1.8 + w(-2) * (1 + 0.3 * 0.8)); }

/* B – ŽB C25/30 250×500, As1 = 603 mm² (a1 = 40), L = 6 m, prostý nosník: nezávislá numerická integrace křivosti */
{ const L = 6, mat = { id: "B", katalog: "C25/30", fi: 2.0 }, prz = { id: "P", tvar: "obdelnik", b: 250, h: 500, material: "B", As1: 603, a1: 40 };
  for (const q of [-5, -25]) {
    const m = nosnik(mat, prz, L, [{ stav: "G", typ: "spojite", prut: 1, smer: "Z", q1: q }], [{ id: "G", kategorie: "stale" }], { deleniZB: 40 });
    const r = P.konecne(m, [{ id: "K", typ: "KVAZ", souc: { G: 1 } }]), wf = stred(r.kombinace[0].pruty[1], "wFin"), wi = stred(r.kombinace[0].pruty[1], "wInst");
    const M = require("../materialy.js").katalog("C25/30"), n = 4000;
    const integ = (E, beta) => { const zb = P.zbPrurez(prz, M, E); let s = 0;
      for (let i = 0; i < n; i++) { const x = (i + 0.5) * L / n, Mx = -q * x * (L - x) / 2, k = P.krivost(zb, Mx, E * 1e3, beta); s += k * (x < L / 2 ? x / 2 : (L - x) / 2) * L / n; } return -s; };
    eq(`B q=${q} inst`, wi, integ(M.E, 1.0), 2e-3); eq(`B q=${q} fin`, wf, integ(M.E * 1.05 / 3, 0.5), 2e-3);
  } }
/* C – ŽB průřez: ruční kontrola x a I_II pro obdélník */
{ const M = require("../materialy.js").katalog("C25/30"), E = 10000, prz = { id: "P", tvar: "obdelnik", b: 1000, h: 200, As1: 524, a1: 30 };
  const zb = P.zbPrurez(prz, M, E), ae = 20, d = 170, B = 1000, As = 524;
  const x = (-ae * As + Math.sqrt((ae * As) ** 2 + 2 * B * ae * As * d)) / B, I2 = B * x ** 3 / 3 + ae * As * (d - x) ** 2;
  eq("C x", zb.II_p.x, x); eq("C III", zb.II_p.I, I2 * 1e-12); }
console.log(`Výsledek: ${ok} kontrol v pořádku, ${chyb} chyb.`); if (chyb) process.exit(1);
