/* Ověřovací příklady řešiče 2D se známým analytickým řešením. Spuštění: node jadro/test/resic2d.test.js */
"use strict";
const R = require("../resic2d.js"), Z = require("../zatizeni.js");
let ok = 0, chyb = 0;
function eq(nazev, v, ocek, tol) { tol = tol || 1e-6; const rel = Math.abs(v - ocek) / Math.max(Math.abs(ocek), 1e-9);
  if (rel <= tol || Math.abs(v - ocek) < 1e-9) ok++; else { chyb++; console.log(`✗ ${nazev}: ${v} ≠ ${ocek}`); } }
const MAT = [{ id: "M1", nazev: "obecný", E: 10000, G: 600, gama: 0 }];
const PRZ = [{ id: "P1", tvar: "obdelnik", b: 100, h: 200, material: "M1" }];
const EI = 10000e3 * 100 * 200 ** 3 / 12 * 1e-12, EA = 10000e3 * 0.02, GAs = 600e3 * 0.02 / 1.2;
function model(uzly, pruty, podpory, zat, nast) {
  return { materialy: MAT, prurezy: PRZ, uzly: uzly.map((u, i) => ({ id: i + 1, x: u[0], z: u[1] })),
    pruty: pruty.map((p, i) => Object.assign({ id: i + 1, a: p[0], b: p[1], prurez: "P1" }, p[2] || {})),
    podpory, stavy: [{ id: "ZS1", kategorie: "stale" }], zatizeni: zat.map(z => Object.assign({ stav: "ZS1" }, z)), nastaveni: Object.assign({ smyk: false }, nast) };
}
const max = (v, r, j, k) => Math.max(...R.body(v, r, j, 40).map(b => b[k]));
const min = (v, r, j, k) => Math.min(...R.body(v, r, j, 40).map(b => b[k]));
const bod = (v, r, j, x) => R.hodnota(v, r, j, x);
const PEV = { ux: "pevne", uz: "pevne" }, VET = { uz: "pevne" }, VET1 = { ux: "pevne", uz: "pevne", ry: "pevne" };

/* 1 prostý nosník, rovnoměrné zatížení */
{ const L = 6, q = -10, m = model([[0, 0], [L, 0]], [[1, 2]], [Object.assign({ uzel: 1 }, PEV), Object.assign({ uzel: 2 }, VET)], [{ typ: "spojite", prut: 1, smer: "Z", q1: q }]);
  const v = R.vypocti(m), r = v.stavy.ZS1;
  eq("1 Rz a", r.R[1], 30); eq("1 Rz b", r.R[4], 30); eq("1 Mmax", max(v, r, 0, "M"), 45); eq("1 w", bod(v, r, 0, 3).w, 5 * q * L ** 4 / (384 * EI));
  eq("1 Va", bod(v, r, 0, 0).V, 30); eq("1 φa", bod(v, r, 0, 0).phi, q * L ** 3 / (24 * EI)); }
/* 1b totéž se smykem: průhyb + qL²/(8 GAs) */
{ const L = 6, q = -10, m = model([[0, 0], [L, 0]], [[1, 2]], [Object.assign({ uzel: 1 }, PEV), Object.assign({ uzel: 2 }, VET)], [{ typ: "spojite", prut: 1, smer: "Z", q1: q }], { smyk: true });
  const v = R.vypocti(m), r = v.stavy.ZS1; eq("1b w smyk", bod(v, r, 0, 3).w, 5 * q * L ** 4 / (384 * EI) + q * L * L / (8 * GAs)); }
/* 2 konzola, síla na konci, se smykem */
{ const L = 3, P = -10, m = model([[0, 0], [L, 0]], [[1, 2]], [Object.assign({ uzel: 1 }, VET1)], [{ typ: "uzel", uzel: 2, Fz: P }], { smyk: true });
  const v = R.vypocti(m), r = v.stavy.ZS1;
  eq("2 Mvetk", bod(v, r, 0, 0).M, P * L * -1 * -1); eq("2 w", r.d[4], P * L ** 3 / (3 * EI) + P * L / GAs); eq("2 Mr", r.R[2], -P * L); eq("2 w prubeh", bod(v, r, 0, L).w, r.d[4]); }
/* 3 oboustranně vetknutý, rovnoměrné */
{ const L = 6, q = -10, m = model([[0, 0], [L, 0]], [[1, 2]], [Object.assign({ uzel: 1 }, VET1), Object.assign({ uzel: 2 }, VET1)], [{ typ: "spojite", prut: 1, smer: "Z", q1: q }]);
  const v = R.vypocti(m), r = v.stavy.ZS1; eq("3 Ma", bod(v, r, 0, 0).M, -30); eq("3 Mmid", bod(v, r, 0, 3).M, 15); eq("3 w", bod(v, r, 0, 3).w, q * L ** 4 / (384 * EI)); }
/* 3b totéž se smykem (Timošenko): průhyb + qL²/(8GAs), momenty beze změny */
{ const L = 6, q = -10, m = model([[0, 0], [L, 0]], [[1, 2]], [Object.assign({ uzel: 1 }, VET1), Object.assign({ uzel: 2 }, VET1)], [{ typ: "spojite", prut: 1, smer: "Z", q1: q }], { smyk: true });
  const v = R.vypocti(m), r = v.stavy.ZS1; eq("3b Ma", bod(v, r, 0, 0).M, -30); eq("3b w", bod(v, r, 0, 3).w, q * L ** 4 / (384 * EI) + q * L * L / (8 * GAs)); }
/* 4 vetknutý–kloubový, síla v polovině na prutu: Mvetk = −3PL/16, R_b = 5P/16 */
{ const L = 4, P = -16, m = model([[0, 0], [L, 0]], [[1, 2]], [Object.assign({ uzel: 1 }, VET1), Object.assign({ uzel: 2 }, VET)], [{ typ: "bodove", prut: 1, smer: "Z", F: P, a: 2 }]);
  const v = R.vypocti(m), r = v.stavy.ZS1; eq("4 Ma", bod(v, r, 0, 0).M, 3 * P * L / 16); eq("4 Rb", r.R[4], -5 * P / 16); eq("4 Mpole", max(v, r, 0, "M"), -5 * P * L / 32); }
/* 5 spojitý nosník o 2 polích: střední reakce 1,25 qL, moment nad podporou −qL²/8 */
{ const L = 5, q = -8, m = model([[0, 0], [L, 0], [2 * L, 0]], [[1, 2], [2, 3]], [Object.assign({ uzel: 1 }, PEV), Object.assign({ uzel: 2 }, VET), Object.assign({ uzel: 3 }, VET)],
    [{ typ: "spojite", prut: 1, smer: "Z", q1: q }, { typ: "spojite", prut: 2, smer: "Z", q1: q }]);
  const v = R.vypocti(m), r = v.stavy.ZS1; eq("5 R2", r.R[4], -1.25 * q * L); eq("5 Ms", bod(v, r, 0, L).M, q * L * L / 8); eq("5 R1", r.R[1], -0.375 * q * L); }
/* 6 portálový rám, kloubové patky, vodorovná síla H v rohu: Rx = H/2, Rz = ∓H·h/b; M rohu = H·h/2 */
{ const h = 3, b = 6, H = 10, m = model([[0, 0], [0, h], [b, h], [b, 0]], [[1, 2], [2, 3], [3, 4]], [Object.assign({ uzel: 1 }, PEV), Object.assign({ uzel: 4 }, PEV)], [{ typ: "uzel", uzel: 2, Fx: H }]);
  const v = R.vypocti(m), r = v.stavy.ZS1; eq("6 Rx1", r.R[0], -H / 2, 1e-3); eq("6 Rz1", r.R[1], -H * h / b); eq("6 Rz4", r.R[10], H * h / b); eq("6 Mrohu", Math.abs(bod(v, r, 0, h).M), H * h / 2, 1e-3); }
/* 6b rám: symetrie – kontrola rovnováhy pro svislé zatížení příčle */
{ const h = 3, b = 6, q = -10, m = model([[0, 0], [0, h], [b, h], [b, 0]], [[1, 2], [2, 3], [3, 4]], [Object.assign({ uzel: 1 }, VET1), Object.assign({ uzel: 4 }, VET1)], [{ typ: "spojite", prut: 2, smer: "Z", q1: q }]);
  const v = R.vypocti(m), r = v.stavy.ZS1; eq("6b ΣRz", r.R[1] + r.R[10], -q * b); eq("6b ΣRx", r.R[0] + r.R[9] + 1, 1); eq("6b sym", r.R[1], r.R[10]); }
/* 7 příhradový trojúhelník (všechny pruty kloubové): N = ±P/(2 sin α) */
{ const P = -20, m = model([[0, 0], [2, 2], [4, 0]], [[1, 2, { kloubA: true, kloubB: true }], [2, 3, { kloubA: true, kloubB: true }], [1, 3, { kloubA: true, kloubB: true }]],
    [Object.assign({ uzel: 1 }, PEV), Object.assign({ uzel: 3 }, VET)], [{ typ: "uzel", uzel: 2, Fz: P }]);
  const v = R.vypocti(m), r = v.stavy.ZS1; eq("7 N diag", bod(v, r, 0, 0).N, P / (2 * Math.sin(Math.PI / 4))); eq("7 N pas", bod(v, r, 2, 0).N, -P / 2); eq("7 M", Math.max(max(v, r, 0, "M"), -min(v, r, 0, "M")) + 1, 1); }
/* 8 Gerberův nosník: vetknutí, kloub v 2 m, podpora v 6 m, q na celé délce: M vetk = −(q·2²/2 + R_kloub·2) */
{ const q = -10, m = model([[0, 0], [2, 0], [6, 0]], [[1, 2, { kloubB: true }], [2, 3]], [Object.assign({ uzel: 1 }, VET1), Object.assign({ uzel: 3 }, VET)],
    [{ typ: "spojite", prut: 1, smer: "Z", q1: q }, { typ: "spojite", prut: 2, smer: "Z", q1: q }]);
  const v = R.vypocti(m), r = v.stavy.ZS1; eq("8 R3", r.R[7], -q * 4 / 2); eq("8 Mvetk", bod(v, r, 0, 0).M, q * 4 / 2 * 2 + q * 2 * 2 / 2 * -1 * -1 * 1); eq("8 Mkloub", bod(v, r, 0, 2).M + 1, 1); }
/* 9 šikmý prut, svislé zatížení na průmět vs. na délku: reakce */
{ const q = -5, m = model([[0, 0], [4, 3]], [[1, 2]], [Object.assign({ uzel: 1 }, PEV), Object.assign({ uzel: 2 }, VET)], [{ typ: "spojite", prut: 1, smer: "Z", q1: q, prumet: true }]);
  const v = R.vypocti(m), r = v.stavy.ZS1; eq("9 ΣRz průmět", r.R[1] + r.R[4], -q * 4); eq("9 Mmax", max(v, r, 0, "M"), -q * 16 / 8); }
/* 10 lichoběžník na části prutu = model rozdělený uzly (kontrola momentů upnutí a průběhu) */
{ const z1 = { typ: "spojite", prut: 1, smer: "Z", q1: -4, q2: -10, a: 1, b: 4 }, P = { typ: "bodove", prut: 1, smer: "X", F: 3, a: 2.5 }, Mo = { typ: "moment", prut: 1, M: 7, a: 4.5 };
  const m1 = model([[0, 0], [6, 0]], [[1, 2]], [Object.assign({ uzel: 1 }, VET1), Object.assign({ uzel: 2 }, PEV)], [z1, P, Mo], { smyk: true });
  const xs = [0, 1, 2.5, 4, 4.5, 6], m2 = model(xs.map(x => [x, 0]), xs.slice(1).map((_, i) => [i + 1, i + 2]), [Object.assign({ uzel: 1 }, VET1), Object.assign({ uzel: 6 }, PEV)],
    [{ typ: "spojite", prut: 2, smer: "Z", q1: -4, q2: -7 }, { typ: "spojite", prut: 3, smer: "Z", q1: -7, q2: -10 }, { typ: "uzel", uzel: 3, Fx: 3 }, { typ: "uzel", uzel: 5, My: 7 }], { smyk: true });
  const v1 = R.vypocti(m1), v2 = R.vypocti(m2), r1 = v1.stavy.ZS1, r2 = v2.stavy.ZS1;
  eq("10 Ma", r1.R[2], r2.R[2]); eq("10 Rz", r1.R[4], r2.R[16]); eq("10 Rx", r1.R[3], r2.R[15]);
  eq("10 w(4)", bod(v1, r1, 0, 4).w, r2.d[3 * 3 + 1]); eq("10 M(2.5)", R.prubehPrutu(v1, r1, 0) && bod(v1, r1, 0, 2.5).M, bod(v2, r2, 2, 0).M);
  eq("10 N(3)", bod(v1, r1, 0, 3.25).N, bod(v2, r2, 2, 0.75).N); }
/* 11 pružná podpora: prostý nosník na pružině uprostřed k → R = 5qL⁴/384EI / (1/k + L³/48EI) */
{ const L = 6, q = -10, k = 2000, m = model([[0, 0], [3, 0], [6, 0]], [[1, 2], [2, 3]], [Object.assign({ uzel: 1 }, PEV), { uzel: 2, uz: k }, Object.assign({ uzel: 3 }, VET)],
    [{ typ: "spojite", prut: 1, smer: "Z", q1: q }, { typ: "spojite", prut: 2, smer: "Z", q1: q }]);
  const v = R.vypocti(m), r = v.stavy.ZS1, w0 = -5 * q * L ** 4 / (384 * EI), Rk = w0 / (1 / k + L ** 3 / (48 * EI));
  eq("11 R pružina", r.R[4], Rk); }
/* 12 labilní konstrukce */
{ let chyba = ""; try { R.vypocti(model([[0, 0], [6, 0]], [[1, 2]], [Object.assign({ uzel: 1 }, VET)], [])); } catch (e) { chyba = e.message; }
  if (/labilní/.test(chyba)) ok++; else { chyb++; console.log("✗ 12 labilita nehlášena", chyba); } }
/* 13 kombinace = superpozice */
{ const m = model([[0, 0], [6, 0]], [[1, 2]], [Object.assign({ uzel: 1 }, PEV), Object.assign({ uzel: 2 }, VET)], [{ typ: "spojite", prut: 1, smer: "Z", q1: -10 }, { stav: "ZS2", typ: "bodove", prut: 1, smer: "Z", F: -5, a: 3 }]);
  m.stavy.push({ id: "ZS2", kategorie: "uz-A" }); const v = R.vypocti(m), k = R.kombinuj(v, { ZS1: 1.35, ZS2: 1.5 });
  eq("13 Mmax", max(v, k, 0, "M"), 1.35 * 45 + 1.5 * 7.5); eq("13 R", k.R[1], 1.35 * 30 + 1.5 * 2.5); }
/* 14 vlastní tíha */
{ const m = model([[0, 0], [5, 0]], [[1, 2]], [Object.assign({ uzel: 1 }, PEV), Object.assign({ uzel: 2 }, VET)], []); m.materialy = [{ id: "M1", katalog: "C24" }];
  m.stavy[0].vlastniTiha = true; const v = R.vypocti(m), r = v.stavy.ZS1; eq("14 R", r.R[1] + r.R[4], 0.1 * 0.2 * 5 * 4.12); }
/* 15 kombinace EN 1990 – počet a součinitele */
{ const k = Z.generuj([{ id: "G", kategorie: "stale" }, { id: "Q", kategorie: "uz-A" }], { rovnice: "6.10" });
  const u = k.filter(c => c.typ === "MSU"); eq("15 počet MSÚ", u.length, 4); eq("15 1,35", u.find(c => c.souc.Q === 1.5 && c.souc.G === 1.35) ? 1 : 0, 1);
  const kv = k.find(c => c.typ === "KVAZ" && c.souc.Q); eq("15 ψ2", kv.souc.Q, 0.3); }
console.log(`Výsledek: ${ok} kontrol v pořádku, ${chyb} chyb.`); if (chyb) process.exit(1);
