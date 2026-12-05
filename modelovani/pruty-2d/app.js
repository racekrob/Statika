/* Statika – Prutové konstrukce 2D (uživatelské prostředí)
   Výpočetní jádro je v ../../jadro (materiály, průřezy, kombinace, řešič, průhyby) a nezávisí na tomto souboru.
   Model se ukládá jako JSON do souboru .skr (společná přípona všech programů Statika, format "statika-model");
   posudek .skr otevřený zde se předá programu Spoje dřevěných konstrukcí (../../predani.js). */
"use strict";
const APP_VER = 1, SKM_FMT = 1, SKM_MIME = "application/x-statika-posudek";  // stejný typ jako posudky – jedna přípona .skr
const J = window.StatikaJadro, R = J.resic2d, ZAT = J.zatizeni, PRU = J.prurezy, MAT = J.materialy, PRH = J.pruhyby;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fmt = (v, d = 2) => { if (v === undefined || v === null || !isFinite(v)) return "–"; let s = (+v).toFixed(d); if (/^-0[.,]?0*$/.test(s)) s = s.slice(1); return s.replace(".", ","); };
const cis = v => { if (typeof v === "number") return v; const x = parseFloat(String(v).replace(",", ".").replace(/\s/g, "")); return isFinite(x) ? x : 0; };
const kopie = o => JSON.parse(JSON.stringify(o));

/* ====================== MODEL ====================== */
const SMERY = { G: "↓ gravitace (kladně dolů)", Z: "Z globální (kladně nahoru)", X: "X globální (kladně doprava)", z: "z lokální (kolmo k prutu)", x: "x lokální (podél prutu)" };
const PODPORY = { "": "žádná", pin: "kloubová neposuvná", rolZ: "kloubová posuvná (podpírá ve Z)", rolX: "kloubová posuvná (podpírá v X)", vetk: "vetknutí", vlastni: "vlastní / pružná" };

function prazdnyModel() {
  return { format: "statika-model", fmt: SKM_FMT, program: "Prutové konstrukce 2D", verze: APP_VER,
    hlavicka: { stavba: "", objekt: "", autor: "", datum: new Date().toISOString().slice(0, 10) },
    nastaveni: { smyk: true, tridaProvozu: 1, trhliny: true, deleniZB: 10, limInst: 300, limFin: 250 },
    kombinace: { rezim: "auto", rovnice: "6.10ab", msp: ["CHAR", "CAST", "KVAZ"], rucni: [] },
    materialy: [{ id: "M1", katalog: "C24" }],
    prurezy: [{ id: "P1", tvar: "obdelnik", b: 100, h: 200, material: "M1" }],
    uzly: [], pruty: [], podpory: [],
    stavy: [{ id: "ZS1", nazev: "Vlastní tíha a stálé", kategorie: "stale", vlastniTiha: true }],
    zatizeni: [] };
}
function prikladModel() {
  const m = prazdnyModel();
  m.hlavicka.objekt = "Příklad – spojitý dřevěný nosník o dvou polích";
  m.prurezy = [{ id: "P1", tvar: "obdelnik", b: 120, h: 240, material: "M1" }];
  m.uzly = [{ id: 1, x: 0, z: 0 }, { id: 2, x: 4, z: 0 }, { id: 3, x: 8.5, z: 0 }];
  m.pruty = [{ id: 1, a: 1, b: 2, prurez: "P1" }, { id: 2, a: 2, b: 3, prurez: "P1" }];
  m.podpory = [{ uzel: 1, ux: "pevne", uz: "pevne", ry: "" }, { uzel: 2, ux: "", uz: "pevne", ry: "" }, { uzel: 3, ux: "", uz: "pevne", ry: "" }];
  m.stavy.push({ id: "ZS2", nazev: "Užitné", kategorie: "uz-A" }, { id: "ZS3", nazev: "Sníh", kategorie: "snih" });
  m.zatizeni = [
    { stav: "ZS1", typ: "spojite", prut: 1, smer: "G", q1: 1.2 }, { stav: "ZS1", typ: "spojite", prut: 2, smer: "G", q1: 1.2 },
    { stav: "ZS2", typ: "spojite", prut: 1, smer: "G", q1: 1.5 }, { stav: "ZS2", typ: "spojite", prut: 2, smer: "G", q1: 1.5 },
    { stav: "ZS3", typ: "spojite", prut: 2, smer: "G", q1: 0.8, prumet: true }];
  return m;
}

let M = null;                 // aktuální model
let V = null, chyba = "";     // výsledky výpočtu
let verze = 0;                // počítadlo změn (cache)
const undo = [], redo = [];
const ui = { nastroj: "vyber", sel: { uzly: new Set(), pruty: new Set() }, aktStav: "ZS1", zdroj: "", vel: "model", meritko: 1,
  pohled: null, tab: "uzly", strom: "projekt", vysTab: "reakce", prutStart: null, mys: null, drag: null, hover: null, prich: { rastr: true, stredy: true, naPrutu: true, ortho: false } };

function zmena(fn, bezPrepoctu) {
  undo.push(JSON.stringify(M)); if (undo.length > 150) undo.shift(); redo.length = 0;
  fn(M); verze++; ulozLokalne(); if (!bezPrepoctu) prepocet(); vse();
}
function ulozLokalne() { try { localStorage.setItem("statika-pruty2d", JSON.stringify(M)); } catch (e) {} }
function zpet() { if (!undo.length) return; redo.push(JSON.stringify(M)); M = JSON.parse(undo.pop()); verze++; ulozLokalne(); prepocet(); vse(); }
function vpred() { if (!redo.length) return; undo.push(JSON.stringify(M)); M = JSON.parse(redo.pop()); verze++; ulozLokalne(); prepocet(); vse(); }

const dalsiId = (arr, pref) => { let n = 0; for (const o of arr) { const m = String(o.id).match(pref ? new RegExp("^" + pref + "(\\d+)$") : /^(\d+)$/); if (m) n = Math.max(n, +m[1]); } return pref ? pref + (n + 1) : n + 1; };
const uzel = id => M.uzly.find(u => String(u.id) === String(id));
const prut = id => M.pruty.find(p => String(p.id) === String(id));
const podporaUzlu = id => M.podpory.find(p => String(p.uzel) === String(id));
const delka = p => { const a = uzel(p.a), b = uzel(p.b); return a && b ? Math.hypot(b.x - a.x, b.z - a.z) : 0; };
function typPodpory(p) {
  if (!p) return ""; const f = k => p[k] === "pevne", n = k => !p[k] || p[k] === "";
  if (f("ux") && f("uz") && f("ry")) return "vetk";
  if (f("ux") && f("uz") && n("ry")) return "pin";
  if (n("ux") && f("uz") && n("ry")) return "rolZ";
  if (f("ux") && n("uz") && n("ry")) return "rolX";
  if (n("ux") && n("uz") && n("ry")) return "";
  return "vlastni";
}
function nastavPodporu(m, id, typ) {
  m.podpory = m.podpory.filter(p => String(p.uzel) !== String(id));
  const T = { pin: ["pevne", "pevne", ""], rolZ: ["", "pevne", ""], rolX: ["pevne", "", ""], vetk: ["pevne", "pevne", "pevne"], vlastni: ["pevne", "pevne", ""] }[typ];
  if (T) m.podpory.push({ uzel: id, ux: T[0], uz: T[1], ry: T[2] });
}

/* ====================== VÝPOČET ====================== */
let cacheKomb = null, cacheObal = {}, cacheFin = {};
function kombinace() {
  if (cacheKomb && cacheKomb.v === verze) return cacheKomb.k;
  let k = [];
  const K = M.kombinace || {};
  if (K.rezim !== "rucni") {
    try { k = ZAT.generuj(M.stavy, { rovnice: K.rovnice || "6.10ab", msp: K.msp || ["CHAR", "CAST", "KVAZ"] }); }
    catch (e) { chyba = chyba || e.message; }
  }
  if (K.rezim !== "auto") for (const r of K.rucni || []) {
    const souc = {}; for (const [s, f] of Object.entries(r.souc || {})) if (cis(f)) souc[s] = cis(f);
    k.push({ id: r.id, nazev: r.nazev || r.id, typ: r.typ || "MSU", souc, popis: ZAT.popis(souc, M.stavy), rucni: true });
  }
  cacheKomb = { v: verze, k }; return k;
}
function prepocet() {
  chyba = ""; V = null; cacheObal = {}; cacheFin = {}; cacheKomb = null;
  try { if (M.uzly.length && M.pruty.length) V = R.vypocti(M); }
  catch (e) { chyba = e.message; V = null; }
}
/* zdroj výsledků: "ZS:id", "K:id", "OB:MSU" / "OB:CHAR" / "OB:CAST" / "OB:KVAZ" */
function zdrojePopis() {
  const o = [];
  for (const s of M.stavy) o.push(["ZS:" + s.id, `${s.id} – ${s.nazev || ""}`, "Zatěžovací stavy"]);
  const k = kombinace();
  for (const t of ["MSU", "CHAR", "CAST", "KVAZ"]) if (k.some(c => c.typ === t)) o.push(["OB:" + t, `Obálka ${ZAT.TYPY[t]}`, "Obálky kombinací"]);
  for (const c of k) o.push(["K:" + c.id, `${c.id}: ${c.popis}`, "Kombinace " + ZAT.TYPY[c.typ]]);
  return o;
}
function vysledekJeden(z) {
  if (!V) return null;
  if (z.startsWith("ZS:")) return V.stavy[z.slice(3)] || null;
  if (z.startsWith("K:")) { const c = kombinace().find(c => c.id === z.slice(2)); return c ? R.kombinuj(V, c.souc) : null; }
  return null;
}
function kombObalky(t) { return kombinace().filter(c => c.typ === t); }
/* stanice na prutu pro obálky: rovnoměrně + zlomy zatížení všech stavů */
function stanice(j) {
  const p = V.D.P[j], L = p.L, xs = [];
  for (let i = 0; i <= 40; i++) xs.push([L * i / 40, false]);
  for (const s of Object.values(V.stavy)) for (const z of s.zat[j]) for (const a of z.t === "q" ? [z.a, z.b] : [z.a]) if (a > 1e-9 && a < L - 1e-9) { xs.push([a, true]); xs.push([a, false]); }
  xs.sort((a, b) => a[0] - b[0] || (b[1] ? 1 : 0) - (a[1] ? 1 : 0));
  return xs.filter((v, i) => !i || v[0] - xs[i - 1][0] > 1e-9 || v[1] !== xs[i - 1][1]);
}
/* průběhy pro kreslení: {typ:"jeden", pruty:[[body]]} nebo {typ:"obal", pruty:[{max:[body], min:[body]}]} */
function prubehy(z) {
  if (!V) return null;
  if (!z.startsWith("OB:")) {
    const r = vysledekJeden(z); if (!r) return null;
    return { typ: "jeden", r, pruty: V.D.P.map((p, j) => R.body(V, r, j, 30).map(b => Object.assign(b, R.globPosun(V, j, b)))) };
  }
  if (cacheObal[z]) return cacheObal[z];
  const ks = kombObalky(z.slice(3)); if (!ks.length) return null;
  const rs = ks.map(c => R.kombinuj(V, c.souc));
  const pruty = V.D.P.map((p, j) => {
    const st = stanice(j), mx = st.map(([x]) => ({ x, N: -Infinity, V: -Infinity, M: -Infinity, w: -Infinity, ux: -Infinity, uz: -Infinity })),
      mn = st.map(([x]) => ({ x, N: Infinity, V: Infinity, M: Infinity, w: Infinity, ux: Infinity, uz: Infinity }));
    const kmx = st.map(() => ({})), kmn = st.map(() => ({}));
    rs.forEach((r, ri) => { const pr = R.prubehPrutu(V, r, j);
      st.forEach(([x, zleva], i) => { const b = R.bodPrubehu(pr, x, zleva), g = R.globPosun(V, j, b); b.ux = g.ux; b.uz = g.uz;
        for (const k of ["N", "V", "M", "w", "ux", "uz"]) { if (b[k] > mx[i][k]) { mx[i][k] = b[k]; kmx[i][k] = ks[ri].id; } if (b[k] < mn[i][k]) { mn[i][k] = b[k]; kmn[i][k] = ks[ri].id; } } }); });
    return { max: mx, min: mn, kmx, kmn };
  });
  /* reakce a posuny uzlů */
  const nd = V.ndof, Rmax = new Array(nd).fill(-Infinity), Rmin = new Array(nd).fill(Infinity), dmax = new Array(nd).fill(-Infinity), dmin = new Array(nd).fill(Infinity);
  for (const r of rs) for (let i = 0; i < nd; i++) { Rmax[i] = Math.max(Rmax[i], r.R[i]); Rmin[i] = Math.min(Rmin[i], r.R[i]); dmax[i] = Math.max(dmax[i], r.d[i]); dmin[i] = Math.min(dmin[i], r.d[i]); }
  return (cacheObal[z] = { typ: "obal", pruty, Rmax, Rmin, dmax, dmin, n: rs.length });
}
/* konečné průhyby (MSP) pro zdroj: kombinace MSP nebo obálka; jinak obálka charakteristických */
function finZdroj(z) {
  if (z.startsWith("K:")) { const c = kombinace().find(c => c.id === z.slice(2)); if (c && c.typ !== "MSU") return [c]; }
  if (/^OB:(CHAR|CAST|KVAZ)$/.test(z)) return kombObalky(z.slice(3));
  return kombObalky("CHAR").length ? kombObalky("CHAR") : kombObalky("KVAZ");
}
function konecne(z) {
  const ks = finZdroj(z), klic = ks.map(k => k.id).join(",");
  if (cacheFin[klic]) return cacheFin[klic];
  if (!V || !ks.length) return null;
  let r; try { r = PRH.konecne(M, ks); } catch (e) { return { chyba: e.message }; }
  /* pro každý prut kombinace s největším relativním průhybem */
  const pruty = {};
  for (const p of M.pruty) {
    let best = null;
    for (const k of r.kombinace) { const rel = PRH.relativni(k.pruty[p.id], "wFin"), ri = PRH.relativni(k.pruty[p.id], "wInst");
      if (!best || Math.abs(rel.w) > Math.abs(best.rel.w)) best = { k, rel, ri, body: k.pruty[p.id] }; }
    pruty[p.id] = best;
  }
  return (cacheFin[klic] = { r, pruty, ks });
}

/* ====================== KRESLENÍ ====================== */
const BARVY = { M: "#1f5a85", V: "#2e8b57", N: "#8e44ad", def: "#d35400", fin: "#c0392b" };
function rozsah() {
  if (!M.uzly.length) return { x0: -1, x1: 9, z0: -2, z1: 3 };
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const u of M.uzly) { x0 = Math.min(x0, u.x); x1 = Math.max(x1, u.x); z0 = Math.min(z0, u.z); z1 = Math.max(z1, u.z); }
  const d = Math.max(x1 - x0, z1 - z0, 1);
  return { x0: x0 - d * 0.12, x1: x1 + d * 0.12, z0: z0 - d * 0.12, z1: z1 + d * 0.12 };
}
function prizpusob(w, h) { const r = rozsah(), s = Math.min((w - 60) / (r.x1 - r.x0), (h - 150) / (r.z1 - r.z0));
  return { s, ox: w / 2 - s * (r.x0 + r.x1) / 2, oy: h / 2 + s * (r.z0 + r.z1) / 2 + 5 }; }

/** Vytvoří SVG (řetězec). o = {w, h, pohled, vel, zdroj, stav, sel, interaktivni, tisk} */
function kresli(o) {
  const P = o.pohled || prizpusob(o.w, o.h), S = (x, z) => [P.ox + x * P.s, P.oy - z * P.s];
  const out = [], txt = (x, y, t, a = {}) => out.push(`<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" fill="${a.c || "#1b232c"}" text-anchor="${a.anch || "middle"}" ${a.b ? 'font-weight="600"' : ""} ${a.fs ? `font-size="${a.fs}"` : ""}>${esc(t)}</text>`);
  const line = (a, b, st) => out.push(`<line x1="${a[0].toFixed(1)}" y1="${a[1].toFixed(1)}" x2="${b[0].toFixed(1)}" y2="${b[1].toFixed(1)}" ${st}/>`);
  const sipka = (x, y, dx, dy, c, w = 1.4) => { const L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, h = 7;
    out.push(`<path d="M${(x - dx).toFixed(1)},${(y - dy).toFixed(1)}L${x.toFixed(1)},${y.toFixed(1)}M${(x - h * ux - h * 0.45 * uy).toFixed(1)},${(y - h * uy + h * 0.45 * ux).toFixed(1)}L${x.toFixed(1)},${y.toFixed(1)}L${(x - h * ux + h * 0.45 * uy).toFixed(1)},${(y - h * uy - h * 0.45 * ux).toFixed(1)}" stroke="${c}" stroke-width="${w}" fill="none"/>`); };
  /* rastr */
  if (o.interaktivni) {
    const g = +$("rastr").value, krok = g * P.s < 12 ? g * Math.ceil(12 / (g * P.s)) : g;
    const x0 = Math.floor(-P.ox / P.s / krok) * krok, x1 = (o.w - P.ox) / P.s, z1 = P.oy / P.s, z0 = (P.oy - o.h) / P.s;
    let d = ""; for (let x = x0; x <= x1; x += krok) for (let z = Math.floor(z0 / krok) * krok; z <= z1; z += krok) { const [a, b] = S(x, z); d += `M${a.toFixed(1)},${b.toFixed(1)}h0.01`; }
    out.push(`<path d="${d}" stroke="#c5ccd3" stroke-width="1.6" stroke-linecap="round"/>`);
    const [ax, ay] = S(0, 0); out.push(`<g opacity=".55"><path d="M${ax},${ay}h28M${ax},${ay}v-28" stroke="#888" stroke-width="1"/>`); txt(ax + 34, ay + 4, "X", { c: "#888" }); txt(ax, ay - 32, "Z", { c: "#888" }); out.push("</g>");
  }
  const vel = o.vel, data = vel !== "model" && vel !== "fin" && V ? prubehy(o.zdroj) : null;
  /* pruty */
  M.pruty.forEach(p => { const a = uzel(p.a), b = uzel(p.b); if (!a || !b) return; const A = S(a.x, a.z), B = S(b.x, b.z);
    const sel = o.sel && o.sel.pruty.has(String(p.id));
    line(A, B, `stroke="${sel ? "#e67e22" : vel === "model" ? "#2c3e50" : "#9aa5ae"}" stroke-width="${sel ? 4 : vel === "model" ? 2.6 : 2}" stroke-linecap="round"`);
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, ux = (B[0] - A[0]) / L, uy = (B[1] - A[1]) / L;
    for (const [k, Q, sg] of [["kloubA", A, 1], ["kloubB", B, -1]]) if (p[k]) out.push(`<circle cx="${(Q[0] + sg * ux * 8).toFixed(1)}" cy="${(Q[1] + sg * uy * 8).toFixed(1)}" r="4" fill="#fff" stroke="#2c3e50" stroke-width="1.5"/>`);
    if (vel === "model" && o.popisy !== false) { const m = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2]; const nx = uy, ny = -ux;
      txt(m[0] + nx * 11 * (ny > 0 ? -1 : 1), m[1] + ny * 11 * (ny > 0 ? -1 : 1) + 4, String(p.id), { c: "#1f5a85", b: true }); } });
  /* zatížení (model) */
  if (vel === "model" && o.stav) kresliZatizeni(o, P, S, out, sipka, txt);
  /* grafy vnitřních sil */
  if (data && (vel === "M" || vel === "V" || vel === "N")) kresliGraf(o, P, S, out, txt, data, vel);
  if (data && vel === "def") kresliDeformaci(o, P, S, out, txt, data);
  if (vel === "fin") kresliFin(o, P, S, out, txt);
  /* podpory */
  for (const pd of M.podpory) { const u = uzel(pd.uzel); if (u) kresliPodporu(out, S(u.x, u.z), pd); }
  if (data && vel === "R") kresliReakce(o, S, out, sipka, txt, data);
  /* zvýraznění pod kurzorem */
  if (o.hover) { if (o.hover.typ === "prut") { const p = prut(o.hover.id), a = p && uzel(p.a), b = p && uzel(p.b); if (a && b) line(S(a.x, a.z), S(b.x, b.z), `stroke="#f5b041" stroke-width="9" stroke-linecap="round" opacity=".45"`); }
    else { const u = uzel(o.hover.id); if (u) { const [x, y] = S(u.x, u.z); out.push(`<circle cx="${x}" cy="${y}" r="9" fill="#f5b041" opacity=".5"/>`); } } }
  /* styčníky */
  for (const u of M.uzly) { const [x, y] = S(u.x, u.z), sel = o.sel && o.sel.uzly.has(String(u.id));
    out.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${sel ? 5.5 : 3.5}" fill="${sel ? "#e67e22" : "#1b232c"}"/>`);
    if (vel === "model" && o.popisy !== false) txt(x - 9, y - 7, String(u.id), { c: "#555", anch: "end" }); }
  /* náhled kreslení prutu */
  if (o.nahled) { const [a, b] = o.nahled; line(S(a.x, a.z), S(b.x, b.z), `stroke="#e67e22" stroke-width="2" stroke-dasharray="6 4"`); }
  if (o.box) { const b = o.box; out.push(`<rect x="${Math.min(b[0], b[2])}" y="${Math.min(b[1], b[3])}" width="${Math.abs(b[2] - b[0])}" height="${Math.abs(b[3] - b[1])}" fill="rgba(31,90,133,.08)" stroke="#1f5a85" stroke-dasharray="4 3"/>`); }
  if (o.snap) { const [x, y] = S(o.snap.x, o.snap.z), t = o.snap.typ || "", st = `fill="none" stroke="#e67e22" stroke-width="1.8"`;
    if (t === "styčník") out.push(`<rect x="${x - 6}" y="${y - 6}" width="12" height="12" ${st}/>`);
    else if (t === "střed prutu") out.push(`<path d="M${x},${y - 7}l7,12h-14z" ${st}/>`);
    else if (t.startsWith("na prutu")) out.push(`<path d="M${x - 6},${y - 6}l12,12M${x + 6},${y - 6}l-12,12" ${st}/>`);
    else if (t === "rastr") out.push(`<path d="M${x - 7},${y}h14M${x},${y - 7}v14" ${st}/>`);
    else if (t === "ortho" || t.startsWith("úhel")) out.push(`<circle cx="${x}" cy="${y}" r="5" ${st}/>`);
    else out.push(`<circle cx="${x}" cy="${y}" r="2.5" fill="#e67e22"/>`);
    if (o.nahled && (t === "ortho" || t.startsWith("úhel"))) { const [ax, ay] = S(o.nahled[0].x, o.nahled[0].z), dx = x - ax, dy = y - ay, L = Math.hypot(dx, dy) || 1;
      out.push(`<line x1="${ax}" y1="${ay}" x2="${(ax + dx / L * 4000).toFixed(1)}" y2="${(ay + dy / L * 4000).toFixed(1)}" stroke="#e67e22" stroke-width=".7" stroke-dasharray="2 4" opacity=".7"/>`); } }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${o.w} ${o.h}" width="${o.w}" height="${o.h}">${out.join("")}</svg>`;
}
function kresliPodporu(out, [x, y], pd) {
  const t = typPodpory(pd), c = "#1f5a85", st = `stroke="${c}" stroke-width="1.5" fill="none"`;
  const srafa = (x0, y0, w) => { let d = `M${x0 - w / 2},${y0}h${w}`; for (let i = -w / 2; i < w / 2; i += 5) d += `M${x0 + i + 5},${y0}l-5,6`; return `<path d="${d}" ${st}/>`; };
  if (t === "vetk") { out.push(`<path d="M${x - 14},${y}h28" stroke="${c}" stroke-width="3"/>`); out.push(srafa(x, y + 1, 28)); return; }
  if (t === "pin" || t === "rolZ") { out.push(`<path d="M${x},${y}l-9,14h18z" ${st} fill="#e8f0f7"/>`); if (t === "rolZ") out.push(`<path d="M${x - 12},${y + 18}h24" ${st}/>`); out.push(srafa(x, y + (t === "rolZ" ? 20 : 14), 26)); return; }
  if (t === "rolX") { out.push(`<path d="M${x},${y}l-14,-9v18z" ${st} fill="#e8f0f7"/><path d="M${x - 18},${y - 12}v24" ${st}/>`); return; }
  /* vlastní: značky jednotlivých vazeb */
  const sym = { ux: [-1, 0], uz: [0, 1] };
  for (const k of ["ux", "uz"]) { const v = pd[k]; if (!v) continue; const [dx, dy] = sym[k];
    if (v === "pevne") out.push(`<path d="M${x},${y}l${dx * 18},${dy * 18}" stroke="${c}" stroke-width="2.5"/>`);
    else out.push(`<path d="M${x},${y}l${dx * 4},${dy * 4}l${dy * 4 + dx * 3},${dx * 4 + dy * 3}l${-dy * 8 + dx * 3},${-dx * 8 + dy * 3}l${dy * 8 + dx * 3},${dx * 8 + dy * 3}l${-dy * 4 + dx * 3},${-dx * 4 + dy * 3}" ${st}/>`); }
  if (pd.ry === "pevne") out.push(`<rect x="${x - 6}" y="${y - 6}" width="12" height="12" ${st}/>`);
  else if (pd.ry) out.push(`<path d="M${x - 8},${y + 6}a9,9 0 1,1 16,0" ${st}/>`);
}
function smerVektor(p, smer, q) {  // globální jednotkový směr působení (X, Z nahoru) pro kladnou hodnotu q
  const a = uzel(p.a), b = uzel(p.b), L = delka(p), c = (b.x - a.x) / L, s = (b.z - a.z) / L;
  const v = { G: [0, -1], Z: [0, 1], X: [1, 0], x: [c, s], z: [-s, c] }[smer] || [0, -1];
  return [v[0] * Math.sign(q || 1), v[1] * Math.sign(q || 1)];
}
function kresliZatizeni(o, P, S, out, sipka, txt) {
  const zs = M.zatizeni.filter(z => String(z.stav) === String(o.stav)); const c = "#c0392b";
  let qmax = 0; for (const z of zs) if (z.typ === "spojite") qmax = Math.max(qmax, Math.abs(cis(z.q1)), Math.abs(cis(z.q2 ?? z.q1)));
  const st = M.stavy.find(s => String(s.id) === String(o.stav));
  if (st && st.vlastniTiha) txt(o.w - 12, 18, "+ vlastní tíha konstrukce", { c, anch: "end" });
  for (const z of zs) {
    if (z.typ === "uzel") { const u = uzel(z.uzel); if (!u) continue; const [x, y] = S(u.x, u.z);
      const Fx = cis(z.Fx), Fz = cis(z.Fz), My = cis(z.My);
      if (Fz) { sipka(x, y - (Fz < 0 ? 6 : -6), 0, Fz < 0 ? 40 : -40, c, 2); txt(x + 6, y + (Fz < 0 ? -40 : 46), fmt(Math.abs(Fz)) + " kN", { c, anch: "start" }); }
      if (Fx) { sipka(x - (Fx > 0 ? 6 : -6), y, Fx > 0 ? 40 : -40, 0, c, 2); txt(x - (Fx > 0 ? 50 : -50), y - 6, fmt(Math.abs(Fx)) + " kN", { c }); }
      if (My) { out.push(`<path d="M${x + 16},${y}a16,16 0 1,${My > 0 ? 0 : 1} -16,-16" stroke="${c}" stroke-width="1.6" fill="none"/>`); sipka(x - (My > 0 ? 1 : -1) * 0, y - 16, My > 0 ? -6 : 6, 0, c); txt(x + 20, y - 18, fmt(Math.abs(My)) + " kNm", { c, anch: "start" }); }
      continue; }
    const p = prut(z.prut); if (!p) continue; const a = uzel(p.a), b = uzel(p.b); if (!a || !b) continue;
    const L = delka(p), pos = (k, d) => { let v = z[k] === undefined || z[k] === "" ? d : cis(z[k]); if (z.relativne) v *= L; return Math.min(Math.max(v, 0), L); };
    const bod = t => S(a.x + (b.x - a.x) * t / L, a.z + (b.z - a.z) * t / L);
    if (z.typ === "spojite") {
      const x0 = pos("a", 0), x1 = pos("b", L), q1 = cis(z.q1), q2 = z.q2 === undefined || z.q2 === "" ? q1 : cis(z.q2);
      const [gx, gz] = smerVektor(p, z.smer, 1), dx = gx, dy = -gz;  // směr v obrazovce
      const del = q => 10 + 26 * Math.abs(q) / (qmax || 1);
      const n = Math.max(2, Math.round(Math.abs(x1 - x0) * P.s / 22)); let d = "";
      for (let i = 0; i <= n; i++) { const t = x0 + (x1 - x0) * i / n, q = q1 + (q2 - q1) * i / n, [X, Y] = bod(t), Lq = del(q) * Math.sign(q || 1);
        sipka(X - dx * 2 * Math.sign(q || 1), Y - dy * 2 * Math.sign(q || 1), dx * Lq, dy * Lq, c, 1); d += (i ? "L" : "M") + (X - dx * (Lq + 2 * Math.sign(q || 1))).toFixed(1) + "," + (Y - dy * (Lq + 2 * Math.sign(q || 1))).toFixed(1); }
      out.push(`<path d="${d}" stroke="${c}" stroke-width="1.2" fill="none"/>`);
      const [X, Y] = bod((x0 + x1) / 2), Lq = del((q1 + q2) / 2) + 10;
      txt(X - dx * Lq * Math.sign(q1 || 1), Y - dy * Lq * Math.sign(q1 || 1) + 4, (q1 === q2 ? fmt(Math.abs(q1)) : fmt(Math.abs(q1)) + "…" + fmt(Math.abs(q2))) + " kN/m" + (z.prumet ? " (průmět)" : ""), { c });
    } else if (z.typ === "bodove") { const F = cis(z.F), [X, Y] = bod(pos("a", 0)), [gx, gz] = smerVektor(p, z.smer, F);
      sipka(X - gx * 3, Y + gz * 3, gx * 40, -gz * 40, c, 2); txt(X - gx * 48 + 6, Y + gz * 48, fmt(Math.abs(F)) + " kN", { c, anch: "start" });
    } else if (z.typ === "moment") { const Mo = cis(z.M), [X, Y] = bod(pos("a", 0));
      out.push(`<path d="M${X + 14},${Y}a14,14 0 1,${Mo > 0 ? 0 : 1} -14,-14" stroke="${c}" stroke-width="1.6" fill="none"/>`); txt(X + 18, Y - 16, fmt(Math.abs(Mo)) + " kNm", { c, anch: "start" }); }
  }
}
function kresliGraf(o, P, S, out, txt, data, vel) {
  const c = BARVY[vel], body = data.typ === "jeden" ? data.pruty.map(b => [b]) : data.pruty.map(p => [p.max, p.min]);
  let vmax = 0; for (const sady of body) for (const s of sady) for (const b of s) vmax = Math.max(vmax, Math.abs(b[vel]));
  if (vmax < 1e-9) vmax = 1;
  const sk = 45 * o.meritko / vmax * (o.tisk ? 0.9 : 1), sgn = vel === "M" ? -1 : 1, popisy = [];
  M.pruty.forEach((p, j) => { const a = uzel(p.a), b = uzel(p.b), L = delka(p), c0 = (b.x - a.x) / L, s0 = (b.z - a.z) / L;
    const nx = -s0, nz = c0; // lokální z v globálu
    for (const s of body[j]) {
      const pt = bb => { const X = a.x + c0 * bb.x, Z = a.z + s0 * bb.x, off = sgn * bb[vel] * sk / P.s; return S(X + nx * off, Z + nz * off); };
      let d = "M" + S(a.x, a.z).map(v => v.toFixed(1)).join(",");
      for (const bb of s) d += "L" + pt(bb).map(v => v.toFixed(1)).join(",");
      d += "L" + S(b.x, b.z).map(v => v.toFixed(1)).join(",") + "Z";
      out.push(`<path d="${d}" fill="${c}" fill-opacity="${data.typ === "jeden" ? 0.16 : 0.1}" stroke="${c}" stroke-width="1.3"/>`);
      /* popisy: konce + extrémy */
      const kand = [s[0], s[s.length - 1]]; let imx = 0, imn = 0; s.forEach((bb, i) => { if (bb[vel] > s[imx][vel]) imx = i; if (bb[vel] < s[imn][vel]) imn = i; }); kand.push(s[imx], s[imn]);
      const vid = [];
      for (const bb of kand) { if (Math.abs(bb[vel]) < vmax * 0.02) continue; if (vid.some(q => Math.abs(q.x - bb.x) < L * 0.08 && Math.abs(q[vel] - bb[vel]) < vmax * 0.05)) continue; vid.push(bb);
        const [X, Y] = pt(bb), off = (bb[vel] * sgn >= 0 ? 1 : -1); const dx = nx * off * 9, dy = -nz * off * 9;
        popisy.push([X + dx, Y + dy + 4, fmt(bb[vel]), Math.abs(bb[vel])]); }
    } });
  /* bez překrývání: větší hodnoty mají přednost */
  popisy.sort((a, b) => b[3] - a[3]); const hotove = [];
  for (const [x, y, t] of popisy) { const w = t.length * 3.4 + 4; if (hotove.some(q => Math.abs(q[0] - x) < w + q[2] && Math.abs(q[1] - y) < 12)) continue; hotove.push([x, y, w]); txt(x, y, t, { c, b: true }); }
}
function kresliDeformaci(o, P, S, out, txt, data) {
  const c = BARVY.def; let dmax = 0;
  const sady = data.typ === "jeden" ? data.pruty.map(b => [b]) : data.pruty.map(p => [p.max, p.min]);
  for (const ss of sady) for (const s of ss) for (const b of s) dmax = Math.max(dmax, Math.hypot(b.ux, b.uz));
  if (dmax < 1e-12) dmax = 1e-3;
  const sk = 50 * o.meritko / dmax / P.s;
  M.pruty.forEach((p, j) => { const a = uzel(p.a), b = uzel(p.b), L = delka(p), c0 = (b.x - a.x) / L, s0 = (b.z - a.z) / L;
    if (data.typ === "jeden") {
      let d = ""; data.pruty[j].forEach((bb, i) => { const [X, Y] = S(a.x + c0 * bb.x + bb.ux * sk, a.z + s0 * bb.x + bb.uz * sk); d += (i ? "L" : "M") + X.toFixed(1) + "," + Y.toFixed(1); });
      out.push(`<path d="${d}" stroke="${c}" stroke-width="2" fill="none"/>`);
      const rel = PRH.relativni(data.pruty[j], "w"); if (Math.abs(rel.w) > 1e-7) { const bb = data.pruty[j].reduce((q, r) => Math.abs(r.x - rel.x) < Math.abs(q.x - rel.x) ? r : q);
        const [X, Y] = S(a.x + c0 * bb.x + bb.ux * sk, a.z + s0 * bb.x + bb.uz * sk); txt(X, Y + (bb.uz < 0 ? 16 : -8), fmt(rel.w * 1000, 1) + " mm", { c, b: true }); }
    } else for (const [s, k] of [[data.pruty[j].max, "max"], [data.pruty[j].min, "min"]]) {
      let d = ""; s.forEach((bb, i) => { const off = bb.w * sk; const [X, Y] = S(a.x + c0 * bb.x - s0 * off, a.z + s0 * bb.x + c0 * off); d += (i ? "L" : "M") + X.toFixed(1) + "," + Y.toFixed(1); });
      out.push(`<path d="${d}" stroke="${c}" stroke-width="1.6" fill="none" ${k === "min" ? 'stroke-dasharray="5 3"' : ""}/>`);
      let im = 0; s.forEach((bb, i) => { if (Math.abs(bb.w) > Math.abs(s[im].w)) im = i; });
      if (Math.abs(s[im].w) > 1e-7) { const bb = s[im], off = bb.w * sk; const [X, Y] = S(a.x + c0 * bb.x - s0 * off, a.z + s0 * bb.x + c0 * off); txt(X, Y + (bb.w < 0 ? 16 : -8), fmt(bb.w * 1000, 1) + " mm", { c, b: true }); }
    } });
}
function kresliFin(o, P, S, out, txt) {
  const f = konecne(o.zdroj); if (!f || f.chyba) return;
  let dmax = 0; for (const p of M.pruty) { const b = f.pruty[p.id]; if (b) for (const q of b.body) dmax = Math.max(dmax, Math.hypot(q.uxFin, q.uzFin)); }
  if (dmax < 1e-12) dmax = 1e-3; const sk = 50 * o.meritko / dmax / P.s, c = BARVY.fin;
  for (const p of M.pruty) { const best = f.pruty[p.id]; if (!best) continue; const a = uzel(p.a), b = uzel(p.b), L = delka(p), c0 = (b.x - a.x) / L, s0 = (b.z - a.z) / L;
    for (const [k1, k2, dash] of [["uxInst", "uzInst", true], ["uxFin", "uzFin", false]]) {
      let d = ""; best.body.forEach((q, i) => { const [X, Y] = S(a.x + c0 * q.x + q[k1] * sk, a.z + s0 * q.x + q[k2] * sk); d += (i ? "L" : "M") + X.toFixed(1) + "," + Y.toFixed(1); });
      out.push(`<path d="${d}" stroke="${dash ? "#e59866" : c}" stroke-width="${dash ? 1.3 : 2}" fill="none" ${dash ? 'stroke-dasharray="5 3"' : ""}/>`); }
    const rel = best.rel; if (Math.abs(rel.w) > 1e-7) { const q = best.body.reduce((u, r) => Math.abs(r.x - rel.x) < Math.abs(u.x - rel.x) ? r : u);
      const [X, Y] = S(a.x + c0 * q.x + q.uxFin * sk, a.z + s0 * q.x + q.uzFin * sk);
      txt(X, Y + (q.uzFin < 0 ? 16 : -8), `${fmt(rel.w * 1000, 1)} mm = L/${Math.round(L / Math.abs(rel.w))}`, { c, b: true }); } }
}
function kresliReakce(o, S, out, sipka, txt, data) {
  const c = "#1f5a85";
  for (const pd of M.podpory) { const i = V.D.iu.get(String(pd.uzel)); if (i === undefined) continue; const u = uzel(pd.uzel), [x, y] = S(u.x, u.z);
    const hod = k => data.typ === "jeden" ? fmt(data.r.R[3 * i + k]) : `${fmt(data.Rmax[3 * i + k])} / ${fmt(data.Rmin[3 * i + k])}`;
    const v = k => data.typ === "jeden" ? data.r.R[3 * i + k] : (Math.abs(data.Rmax[3 * i + k]) > Math.abs(data.Rmin[3 * i + k]) ? data.Rmax[3 * i + k] : data.Rmin[3 * i + k]);
    let radek = 0;
    if (V.fix[3 * i + 1] || V.pruz[3 * i + 1]) { const r = v(1); if (Math.abs(r) > 1e-9) sipka(x, y + 26 + (r > 0 ? 0 : 36), 0, r > 0 ? -34 : 34, c, 2.2); txt(x + 8, y + 52 + 14 * radek++, "Rz = " + hod(1) + " kN", { c, anch: "start", b: true }); }
    if (V.fix[3 * i] || V.pruz[3 * i]) { const r = v(0); if (Math.abs(r) > 1e-9) sipka(x - 22 + (r > 0 ? 0 : -34), y + 8, r > 0 ? 34 : -34, 0, c, 2.2); txt(x + 8, y + 52 + 14 * radek++, "Rx = " + hod(0) + " kN", { c, anch: "start", b: true }); }
    if (V.fix[3 * i + 2] || V.pruz[3 * i + 2]) txt(x + 8, y + 52 + 14 * radek++, "My = " + hod(2) + " kNm", { c, anch: "start", b: true }); }
}

/* ====================== PLOCHA – INTERAKCE ====================== */
const svg = () => $("svg");
function rozmerPlochy() { const r = svg().getBoundingClientRect(); return { w: Math.max(r.width, 100), h: Math.max(r.height, 100) }; }
function prekresli() {
  const { w, h } = rozmerPlochy(); if (!ui.pohled) ui.pohled = prizpusob(w, h);
  let nahled = null;
  if (ui.nastroj === "prut" && ui.prutStart && ui.mys) nahled = [ui.prutStart, ui.mys.snap];
  svg().innerHTML = kresli({ w, h, pohled: ui.pohled, vel: ui.vel, zdroj: ui.zdroj, stav: ui.aktStav, sel: ui.sel, interaktivni: true, meritko: ui.meritko,
    nahled, box: ui.drag && ui.drag.typ === "box" ? ui.drag.box : null, snap: ui.mys && (ui.nastroj === "prut" || ui.nastroj === "uzel" || ui.drag && ui.drag.typ === "posun" && ui.drag.aktivni) ? ui.mys.snap : null, hover: ui.drag ? null : ui.hover }).replace(/^<svg[^>]*>|<\/svg>$/g, "");
  svg().setAttribute("viewBox", `0 0 ${w} ${h}`);
  legenda();
}
function legenda() {
  const el = $("legenda"); const z = zdrojePopis().find(q => q[0] === ui.zdroj);
  if (chyba) { el.innerHTML = `<b style="color:var(--bad)">Výpočet nelze provést:</b> ${esc(chyba)}`; return; }
  if (ui.vel === "model") { const s = M.stavy.find(s => String(s.id) === String(ui.aktStav)); el.innerHTML = s ? `Zatížení: <b>${esc(s.id)}</b> ${esc(s.nazev || "")} <span style="color:var(--muted)">(${esc((ZAT.KATEGORIE[s.kategorie] || {}).nazev || "")})</span>` : ""; return; }
  if (!V) { el.innerHTML = "Zadejte konstrukci, podpory a zatížení."; return; }
  const jm = { M: "Ohybové momenty M [kNm] (vynášeny na tažené straně)", V: "Posouvající síly V [kN]", N: "Normálové síly N [kN] (+ tah)", def: "Deformace (zvětšeno)", R: "Reakce [kN, kNm]" }[ui.vel];
  if (ui.vel === "fin") { const f = konecne(ui.zdroj), ks = finZdroj(ui.zdroj);
    el.innerHTML = f && f.chyba ? `<b style="color:var(--bad)">${esc(f.chyba)}</b>` : `<b>Konečný průhyb w<sub>fin</sub></b> (plně), okamžitý w<sub>inst</sub> (čárkovaně) – ${ks.length === 1 ? esc(ks[0].id + ": " + ks[0].popis) : `nejnepříznivější z ${ks.length} kombinací ${esc(ZAT.TYPY[ks[0] && ks[0].typ] || "")}`}; třída provozu ${M.nastaveni.tridaProvozu}${f && f.r.varovani.length ? `<br><span style="color:var(--bad)">${esc(f.r.varovani.join("; "))}</span>` : ""}`; return; }
  el.innerHTML = `<b>${jm}</b> – ${esc(z ? z[1] : "")}${ui.zdroj.startsWith("OB:") ? " (max plně, min čárkovaně u deformací)" : ""}`;
}
function naModel(ev) { const r = svg().getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top, P = ui.pohled;
  return { sx: x, sy: y, x: (x - P.ox) / P.s, z: (P.oy - y) / P.s }; }
const kroky = () => +$("rastr").value;
const zaokr = v => Math.round(v * 1e6) / 1e6;
/* bod na prutu nejbližší k m (t ∈ ⟨0,1⟩), vzdálenost v m */
function naPrutu(p, m) { const a = uzel(p.a), b = uzel(p.b); if (!a || !b) return null; const L2 = (b.x - a.x) ** 2 + (b.z - a.z) ** 2;
  const t = Math.max(0, Math.min(1, ((m.x - a.x) * (b.x - a.x) + (m.z - a.z) * (b.z - a.z)) / L2));
  return { t, x: a.x + t * (b.x - a.x), z: a.z + t * (b.z - a.z), d: Math.hypot(a.x + t * (b.x - a.x) - m.x, a.z + t * (b.z - a.z) - m.z), L: Math.sqrt(L2) }; }
/** Přichycení bodu: styčník → střed prutu → (při kreslení) směr ortho/polární → bod na prutu → rastr / volně. */
function prichyt(m, start, bez) {
  const tol = 11 / ui.pohled.s, P = ui.prich;
  let best = null, bd = tol;
  for (const u of M.uzly) { if (bez && bez.has(String(u.id))) continue; const d = Math.hypot(u.x - m.x, u.z - m.z); if (d < bd) { bd = d; best = { x: u.x, z: u.z, uzel: u.id, typ: "styčník" }; } }
  if (best) return best;
  if (P.stredy) for (const p of M.pruty) { if (bez && (bez.has(String(p.a)) || bez.has(String(p.b)))) continue; const a = uzel(p.a), b = uzel(p.b); if (!a || !b) continue; const x = (a.x + b.x) / 2, z = (a.z + b.z) / 2, d = Math.hypot(x - m.x, z - m.z);
    if (d < bd) { bd = d; best = { x: zaokr(x), z: zaokr(z), prut: p.id, t: 0.5, typ: "střed prutu" }; } }
  if (best) return best;
  const g = kroky(), rr = v => zaokr(Math.round(v / g) * g);
  if (start) { /* směr od počátku: ortho (F8) nebo polární úhly po 15° */
    const dx = m.x - start.x, dz = m.z - start.z, L = Math.hypot(dx, dz), uh = Math.atan2(dz, dx) * 180 / Math.PI;
    const krok = P.ortho ? 90 : 15, u2 = Math.round(uh / krok) * krok;
    if (L > 1e-9 && (P.ortho || Math.abs(uh - u2) < 3)) { const Ls = P.rastr ? Math.max(g, Math.round(L / g) * g) : L, r = u2 * Math.PI / 180;
      const q = { x: zaokr(start.x + Ls * Math.cos(r)), z: zaokr(start.z + Ls * Math.sin(r)), typ: P.ortho ? "ortho" : `úhel ${u2}°` };
      /* průsečík směru s existujícím styčníkem v zákrytu má přednost */
      for (const u of M.uzly) { const vx = u.x - start.x, vz = u.z - start.z, Lu = Math.hypot(vx, vz); if (Lu < 1e-9) continue;
        if (Math.abs(Math.atan2(vz, vx) - r) < 1e-6 && Math.abs(Lu - Ls) < 11 / ui.pohled.s) return { x: u.x, z: u.z, uzel: u.id, typ: "styčník" }; }
      return q; }
  }
  if (P.naPrutu) { let bp = null, bdp = 7 / ui.pohled.s;
    for (const p of M.pruty) { if (bez && (bez.has(String(p.a)) || bez.has(String(p.b)))) continue; const q = naPrutu(p, m); if (q && q.d < bdp && q.t > 1e-6 && q.t < 1 - 1e-6) { bdp = q.d; bp = { prut: p.id, q }; } }
    if (bp) { const L = bp.q.L, a = uzel(prut(bp.prut).a); let t = bp.q.t; if (P.rastr) t = Math.min(Math.max(Math.round(t * L / g) * g / L, 0), 1);
      if (t > 1e-6 && t < 1 - 1e-6) { const b = uzel(prut(bp.prut).b); return { x: zaokr(a.x + t * (b.x - a.x)), z: zaokr(a.z + t * (b.z - a.z)), prut: bp.prut, t, typ: `na prutu ${bp.prut} (${fmt(t * L, 3)} m)` }; } } }
  if (P.rastr) return { x: rr(m.x), z: rr(m.z), typ: "rastr" };
  return { x: zaokr(Math.round(m.x * 1000) / 1000), z: zaokr(Math.round(m.z * 1000) / 1000), typ: "volně" };
}
function najdi(m) {
  const tol = 9 / ui.pohled.s;
  for (const u of M.uzly) if (Math.hypot(u.x - m.x, u.z - m.z) < tol) return { typ: "uzel", id: u.id };
  let best = null, bd = 7 / ui.pohled.s;
  for (const p of M.pruty) { const q = naPrutu(p, m); if (q && q.d < bd) { bd = q.d; best = { typ: "prut", id: p.id, t: q.t, x: q.t * q.L }; } }
  return best;
}
function vyber(typ, id, pridat) {
  if (!pridat) { ui.sel.uzly.clear(); ui.sel.pruty.clear(); }
  if (typ) { const s = typ === "uzel" ? ui.sel.uzly : ui.sel.pruty; const k = String(id); if (pridat && s.has(k)) s.delete(k); else s.add(k); }
  prekresli(); vlastnosti(); tabulka();
}
/** Rozdělí prut v poměru t (0–1) novým styčníkem; zatížení prutu se rozdělí. Vrací id nového styčníku. */
function rozdelPrut(m, prutId, t) {
  const p = m.pruty.find(q => String(q.id) === String(prutId)), a = m.uzly.find(u => String(u.id) === String(p.a)), b = m.uzly.find(u => String(u.id) === String(p.b));
  const L = Math.hypot(b.x - a.x, b.z - a.z), xs = t * L, x = zaokr(a.x + t * (b.x - a.x)), z = zaokr(a.z + t * (b.z - a.z));
  let n = m.uzly.find(u => Math.abs(u.x - x) < 1e-9 && Math.abs(u.z - z) < 1e-9);
  if (!n) { n = { id: dalsiId(m.uzly), x, z }; m.uzly.push(n); }
  const p2 = Object.assign({}, p, { id: dalsiId(m.pruty), a: n.id, kloubA: false }); p.b = n.id; p.kloubB = false; p2.kloubB = !!p2.kloubB;
  const idx = m.pruty.indexOf(p); m.pruty.splice(idx + 1, 0, p2);
  const nove = [];
  for (const zz of m.zatizeni) {
    if (zz.typ === "uzel" || String(zz.prut) !== String(p.id)) { nove.push(zz); continue; }
    const pos = (k, d) => { let v = zz[k] === undefined || zz[k] === "" ? d : cis(zz[k]); if (zz.relativne) v *= L; return Math.min(Math.max(v, 0), L); };
    if (zz.typ === "spojite") { const a0 = pos("a", 0), b0 = pos("b", L), q1 = cis(zz.q1), q2 = zz.q2 === undefined || zz.q2 === "" ? q1 : cis(zz.q2), q = s => b0 > a0 ? q1 + (q2 - q1) * (s - a0) / (b0 - a0) : q1;
      const cele = (zz.a === undefined || zz.a === "") && (zz.b === undefined || zz.b === "") && q1 === q2;
      if (cele) { nove.push(Object.assign({}, zz)); nove.push(Object.assign({}, zz, { prut: p2.id })); continue; }
      if (a0 < xs) nove.push(Object.assign({}, zz, { a: a0, b: Math.min(b0, xs), q1: q(a0), q2: q(Math.min(b0, xs)), relativne: false }));
      if (b0 > xs) nove.push(Object.assign({}, zz, { prut: p2.id, a: Math.max(a0, xs) - xs, b: b0 - xs, q1: q(Math.max(a0, xs)), q2: q(b0), relativne: false }));
    } else { const a0 = pos("a", 0); nove.push(a0 < xs ? Object.assign({}, zz, { a: a0, relativne: false }) : Object.assign({}, zz, { prut: p2.id, a: a0 - xs, relativne: false })); }
  }
  m.zatizeni = nove;
  return n.id;
}
function zajistiUzel(m, b) {
  if (b.uzel !== undefined && m.uzly.some(u => String(u.id) === String(b.uzel))) return b.uzel;
  const ex = m.uzly.find(u => Math.abs(u.x - b.x) < 1e-9 && Math.abs(u.z - b.z) < 1e-9); if (ex) return ex.id;
  if (b.prut !== undefined && m.pruty.some(p => String(p.id) === String(b.prut))) {
    /* bod na prutu – prut se rozdělí (poloha se dopočte znovu, prut mohl být mezitím rozdělen) */
    const p = m.pruty.find(q => String(q.id) === String(b.prut)), A = m.uzly.find(u => String(u.id) === String(p.a)), B = m.uzly.find(u => String(u.id) === String(p.b));
    const L2 = (B.x - A.x) ** 2 + (B.z - A.z) ** 2, t = ((b.x - A.x) * (B.x - A.x) + (b.z - A.z) * (B.z - A.z)) / L2;
    if (t > 1e-9 && t < 1 - 1e-9) return rozdelPrut(m, p.id, t);
  }
  const id = dalsiId(m.uzly); m.uzly.push({ id, x: b.x, z: b.z }); return id;
}
function aktPrurez() { return ui.posledniPrurez && M.prurezy.some(p => p.id === ui.posledniPrurez) ? ui.posledniPrurez : (M.prurezy[0] || {}).id; }
function hodnotaZat() { return cis($("zatHodn").value) || 1; }
function pridejPrut(st, kon) {
  zmena(mm => { const a = zajistiUzel(mm, st), b = zajistiUzel(mm, kon);
    if (String(a) !== String(b) && !mm.pruty.some(p => (String(p.a) === String(a) && String(p.b) === String(b)) || (String(p.a) === String(b) && String(p.b) === String(a)))) mm.pruty.push({ id: dalsiId(mm.pruty), a, b, prurez: aktPrurez() });
    const u = mm.uzly.find(q => String(q.id) === String(b)); ui.prutStart = { x: u.x, z: u.z, uzel: b, typ: "styčník" }; });
}

/* ---------- kurzor, kóta a příkazový řádek ---------- */
function kurzorInfo() {
  const k = $("kurzor"), m = ui.mys; if (!m || ui.nastroj === "vyber" && !ui.drag || ui.cmdOtevren) { if (!ui.cmdOtevren) k.hidden = true; return; }
  let t = m.snap ? m.snap.typ || "" : "";
  if (ui.nastroj === "prut" && ui.prutStart && m.snap) { const dx = m.snap.x - ui.prutStart.x, dz = m.snap.z - ui.prutStart.z;
    t = `L = ${fmt(Math.hypot(dx, dz), 3)} m   ∠ ${fmt(Math.atan2(dz, dx) * 180 / Math.PI, 1)}°<br><span>${esc(t)} · zadejte délku a Enter</span>`; }
  else if (ui.drag && ui.drag.typ === "posun" && ui.drag.dx !== undefined) t = `Δx = ${fmt(ui.drag.dx, 3)}  Δz = ${fmt(ui.drag.dz, 3)} m`;
  else if (ui.nastroj === "prut") t = `${esc(t)}<br><span>klikněte počátek prutu nebo zadejte x;z</span>`;
  k.innerHTML = t; k.hidden = !t; k.style.left = (m.sx + 16) + "px"; k.style.top = (m.sy + 16) + "px";
}
function otevriCmd(prvni) {
  const c = $("cmd"), m = ui.mys || { sx: 40, sy: 40 }; ui.cmdOtevren = true;
  c.hidden = false; c.style.left = (m.sx + 16) + "px"; c.style.top = (m.sy + 16) + "px";
  const i = c.querySelector("input"); i.value = prvni || ""; i.focus();
  c.querySelector("span").textContent = ui.prutStart ? "délka [m], nebo délka<úhel, nebo dx;dz – Enter" : "souřadnice x;z [m] – Enter";
}
function zavriCmd() { $("cmd").hidden = true; ui.cmdOtevren = false; svg().focus(); }
function provedCmd(txt) {
  const t = String(txt).trim().replace(/,/g, ".").replace(/\s+/g, ""); if (!t) return zavriCmd();
  let bod = null; const st = ui.prutStart;
  const m1 = t.match(/^(-?[\d.]+)<(-?[\d.]+)$/), m2 = t.match(/^@?(-?[\d.]+);(-?[\d.]+)$/), m3 = t.match(/^(-?[\d.]+)$/);
  if (st && m1) { const L = +m1[1], r = +m1[2] * Math.PI / 180; bod = { x: zaokr(st.x + L * Math.cos(r)), z: zaokr(st.z + L * Math.sin(r)) }; }
  else if (st && m2) bod = { x: zaokr(st.x + +m2[1]), z: zaokr(st.z + +m2[2]) };
  else if (!st && m2) bod = { x: +m2[1], z: +m2[2] };
  else if (st && m3) { const s = ui.mys && ui.mys.snap || { x: st.x + 1, z: st.z }; let dx = s.x - st.x, dz = s.z - st.z, L = Math.hypot(dx, dz); if (L < 1e-9) { dx = 1; dz = 0; L = 1; }
    bod = { x: zaokr(st.x + +m3[1] * dx / L), z: zaokr(st.z + +m3[1] * dz / L) }; }
  zavriCmd();
  if (!bod) return hlaska("Nerozumím zadání – např. 4 (délka ve směru kurzoru), 4<30 (délka a úhel), 3;2 (posun dx;dz).", true);
  const ex = M.uzly.find(u => Math.abs(u.x - bod.x) < 1e-9 && Math.abs(u.z - bod.z) < 1e-9); if (ex) bod.uzel = ex.id;
  if (ui.nastroj === "uzel") return zmena(mm => { zajistiUzel(mm, bod); });
  if (!st) { ui.prutStart = bod; prekresli(); return; }
  pridejPrut(st, bod);
}

/* ---------- kontextové menu ---------- */
function menu(ev, polozky) {
  const el = $("menu"); el.innerHTML = polozky.map((p, i) => p === "-" ? "<hr>" : `<button data-i="${i}" ${p.dis ? "disabled" : ""}>${p.ch !== undefined ? `<span class="ch">${p.ch ? "✓" : ""}</span>` : ""}${esc(p.t)}${p.k ? `<small>${esc(p.k)}</small>` : ""}</button>`).join("");
  el.hidden = false; const r = $("kresba").getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight;
  el.style.left = Math.min(ev.clientX - r.left, r.width - w - 4) + "px"; el.style.top = Math.max(4, Math.min(ev.clientY - r.top, r.height - h - 4)) + "px";
  el.onclick = e => { const b = e.target.closest("button"); if (!b) return; el.hidden = true; const p = polozky[+b.dataset.i]; if (p && p.f) p.f(); };
}
function zavriMenu() { $("menu").hidden = true; }
function kontextMenu(ev, m) {
  const hit = najdi(m), hod = hodnotaZat(), g = kroky(), poz = [];
  if (hit && hit.typ === "uzel") {
    const id = hit.id, t = typPodpory(podporaUzlu(id)); if (!ui.sel.uzly.has(String(id))) vyber("uzel", id);
    poz.push({ t: `Styčník ${id}`, dis: true }, "-");
    for (const [k, n] of [["pin", "Podpora kloubová neposuvná"], ["rolZ", "Podpora posuvná (svisle podepřená)"], ["rolX", "Podpora posuvná (vodorovně podepřená)"], ["vetk", "Vetknutí"], ["", "Bez podpory"]]) poz.push({ t: n, ch: t === k, f: () => zmena(mm => nastavPodporu(mm, id, k)) });
    poz.push("-", { t: `Síla do styčníku ${fmt(hod)} kN ↓ (${ui.aktStav})`, f: () => zmena(mm => mm.zatizeni.push({ stav: ui.aktStav, typ: "uzel", uzel: id, Fx: 0, Fz: -hod, My: 0 })) },
      { t: "Kreslit prut z tohoto styčníku", f: () => { nastavNastroj("prut"); const u = uzel(id); ui.prutStart = { x: u.x, z: u.z, uzel: id }; prekresli(); } },
      { t: "Smazat styčník", k: "Del", f: () => smazVybrane() });
  } else if (hit && hit.typ === "prut") {
    const p = prut(hit.id), L = delka(p), x = zaokr(Math.round(hit.x / g) * g); if (!ui.sel.pruty.has(String(p.id))) vyber("prut", p.id);
    poz.push({ t: `Prut ${p.id} – L = ${fmt(L, 3)} m`, dis: true }, "-",
      { t: "Kloub na začátku (a)", ch: !!p.kloubA, f: () => zmena(mm => { const q = mm.pruty.find(r => r.id === p.id); q.kloubA = !q.kloubA; }) },
      { t: "Kloub na konci (b)", ch: !!p.kloubB, f: () => zmena(mm => { const q = mm.pruty.find(r => r.id === p.id); q.kloubB = !q.kloubB; }) }, "-",
      { t: `Spojité zatížení ${fmt(hod)} kN/m ↓ (${ui.aktStav})`, f: () => zmena(mm => mm.zatizeni.push({ stav: ui.aktStav, typ: "spojite", prut: p.id, smer: "G", q1: hod })) },
      { t: `Osamělá síla ${fmt(hod)} kN ↓ v x = ${fmt(x, 3)} m`, f: () => zmena(mm => mm.zatizeni.push({ stav: ui.aktStav, typ: "bodove", prut: p.id, smer: "G", F: hod, a: x })) }, "-",
      { t: `Rozdělit prut v x = ${fmt(x, 3)} m`, dis: !(x > 1e-6 && x < L - 1e-6), f: () => zmena(mm => rozdelPrut(mm, p.id, x / L)) },
      { t: "Rozdělit prut na stejné díly…", f: () => dialog(`<h3>Rozdělit prut ${esc(p.id)}</h3><div class="pole"><label>počet dílů</label><input name="n" type="number" value="2" min="2"></div>`, f => { const n = Math.round(cis(f.get("n"))); if (n < 2) return;
          zmena(mm => { let id = p.id; for (let k = n; k > 1; k--) { rozdelPrut(mm, id, 1 / k); id = mm.pruty[mm.pruty.findIndex(r => r.id === id) + 1].id; } }); }) },
      { t: "Otočit směr prutu", f: () => zmena(mm => { const q = mm.pruty.find(r => r.id === p.id); [q.a, q.b] = [q.b, q.a]; [q.kloubA, q.kloubB] = [q.kloubB, q.kloubA];
          for (const z of mm.zatizeni) if (z.typ !== "uzel" && String(z.prut) === String(q.id)) { if (z.typ === "spojite") { const a = z.a === undefined || z.a === "" ? 0 : cis(z.a), b = z.b === undefined || z.b === "" ? L : cis(z.b); z.a = zaokr(L - b); z.b = zaokr(L - a); if (z.q2 !== undefined && z.q2 !== "") [z.q1, z.q2] = [z.q2, z.q1]; } else z.a = zaokr(L - cis(z.a || 0)); } }) }, "-");
    for (const q of M.prurezy) poz.push({ t: `Průřez ${q.id} – ${(() => { try { return PRU.vlastnosti(q).popis; } catch (e) { return ""; } })()}`, ch: p.prurez === q.id, f: () => zmena(mm => { for (const r of mm.pruty) if (r.id === p.id || ui.sel.pruty.has(String(r.id))) r.prurez = q.id; ui.posledniPrurez = q.id; }) });
    poz.push("-", { t: "Smazat prut", k: "Del", f: () => smazVybrane() });
  } else {
    const s = prichyt(m);
    poz.push({ t: "Kreslit pruty", k: "P", f: () => nastavNastroj("prut") }, { t: `Styčník zde (${fmt(s.x, 3)}; ${fmt(s.z, 3)})`, f: () => zmena(mm => { zajistiUzel(mm, s); }) });
    if (ui.sel.uzly.size || ui.sel.pruty.size) poz.push("-", { t: "Kopírovat výběr…", k: "Ctrl+C", f: () => kopirujVyber() }, { t: "Posunout výběr…", f: () => kopirujVyber(true) }, { t: "Smazat výběr", k: "Del", f: () => smazVybrane() });
    poz.push("-", { t: "Vybrat vše", k: "Ctrl+A", f: () => { M.uzly.forEach(u => ui.sel.uzly.add(String(u.id))); M.pruty.forEach(p => ui.sel.pruty.add(String(p.id))); vse(); } },
      { t: "Zobrazit vše", k: "Home", f: () => { ui.pohled = null; prekresli(); } }, "-",
      { t: "Přichytávat k rastru", k: "F9", ch: ui.prich.rastr, f: () => prepniPrich("rastr") }, { t: "Ortho – jen vodorovně a svisle", k: "F8", ch: ui.prich.ortho, f: () => prepniPrich("ortho") },
      { t: "Přichytávat ke středům prutů", ch: ui.prich.stredy, f: () => prepniPrich("stredy") }, { t: "Přichytávat k bodům na prutu", ch: ui.prich.naPrutu, f: () => prepniPrich("naPrutu") });
  }
  menu(ev, poz);
}
function prepniPrich(k) { ui.prich[k] = !ui.prich[k]; try { localStorage.setItem("statika-pruty2d-prich", JSON.stringify(ui.prich)); } catch (e) {} stavPrich(); prekresli(); }
function stavPrich() { document.querySelectorAll("[data-prich]").forEach(b => b.classList.toggle("on", !!ui.prich[b.dataset.prich])); }
/* kopírování / posun výběru */
function vybraneUzly() { const s = new Set(ui.sel.uzly); for (const p of M.pruty) if (ui.sel.pruty.has(String(p.id))) { s.add(String(p.a)); s.add(String(p.b)); } return s; }
function kopirujVyber(posun) {
  if (!ui.sel.uzly.size && !ui.sel.pruty.size) return hlaska("Nejdřív vyberte pruty nebo styčníky.", true);
  dialog(`<h3>${posun ? "Posunout" : "Kopírovat"} výběr</h3><div class="pole"><label>posun Δx [m]</label><input name="dx" value="${ui.kopie?.dx ?? 4}"><label>posun Δz [m]</label><input name="dz" value="${ui.kopie?.dz ?? 0}">
    ${posun ? "" : `<label>počet kopií</label><input name="n" type="number" min="1" value="${ui.kopie?.n ?? 1}"><label>se zatížením prutů</label><select name="zat"><option value="1">ano (všechny stavy)</option><option value="0">ne</option></select><label>spojit konce kopií pruty</label><select name="spoj"><option value="0">ne</option><option value="1">ano (např. příčle mezi sloupy)</option></select>`}</div>`, f => {
    const dx = cis(f.get("dx")), dz = cis(f.get("dz")), n = posun ? 1 : Math.max(1, Math.round(cis(f.get("n")))), sZat = f.get("zat") === "1", spoj = f.get("spoj") === "1"; ui.kopie = { dx, dz, n };
    const uz = vybraneUzly();
    zmena(mm => {
      if (posun) { for (const u of mm.uzly) if (uz.has(String(u.id))) { u.x = zaokr(u.x + dx); u.z = zaokr(u.z + dz); } return; }
      const pr = mm.pruty.filter(p => ui.sel.pruty.has(String(p.id))), novySel = { u: new Set(), p: new Set() }; let predMapa = null;
      for (let k = 1; k <= n; k++) {
        const mapa = new Map();
        for (const id of uz) { const u = mm.uzly.find(q => String(q.id) === id); const b = { x: zaokr(u.x + k * dx), z: zaokr(u.z + k * dz) }; mapa.set(id, zajistiUzel(mm, b)); novySel.u.add(String(mapa.get(id))); }
        for (const p of pr) { const a = mapa.get(String(p.a)), b = mapa.get(String(p.b));
          if (mm.pruty.some(q => (String(q.a) === String(a) && String(q.b) === String(b)) || (String(q.a) === String(b) && String(q.b) === String(a)))) continue;
          const np = Object.assign({}, p, { id: dalsiId(mm.pruty), a, b }); mm.pruty.push(np); novySel.p.add(String(np.id));
          if (sZat) for (const z of mm.zatizeni.filter(z => z.typ !== "uzel" && String(z.prut) === String(p.id))) mm.zatizeni.push(Object.assign({}, z, { prut: np.id })); }
        /* podpory zkopírovaných styčníků */
        for (const id of uz) { const pd = mm.podpory.find(q => String(q.uzel) === id), c = mapa.get(id); if (pd && !mm.podpory.some(q => String(q.uzel) === String(c))) mm.podpory.push(Object.assign({}, pd, { uzel: c })); }
        /* spojit odpovídající styčníky sousedních kopií (podepřené styčníky ne) */
        if (spoj) for (const id of uz) { if (mm.podpory.some(q => String(q.uzel) === id)) continue; const z0 = k === 1 ? id : predMapa.get(id), z1 = mapa.get(id);
          if (z0 !== undefined && String(z0) !== String(z1) && !mm.pruty.some(q => (String(q.a) === String(z0) && String(q.b) === String(z1)) || (String(q.a) === String(z1) && String(q.b) === String(z0)))) { const np = { id: dalsiId(mm.pruty), a: z0, b: z1, prurez: aktPrurez() }; mm.pruty.push(np); novySel.p.add(String(np.id)); } }
        predMapa = mapa;
      }
      ui.sel.uzly = novySel.u; ui.sel.pruty = novySel.p;
    });
  });
}

function initPlocha() {
  const el = svg();
  el.addEventListener("pointermove", ev => {
    const m = naModel(ev), d = ui.drag;
    const start = ui.nastroj === "prut" ? ui.prutStart : d && d.typ === "posun" ? d.start : null;
    ui.mys = { ...m, snap: prichyt(m, start, d && d.typ === "posun" ? d.uzly : null) };
    ui.hover = ui.nastroj === "vyber" || ui.nastroj.startsWith("zat") || ui.nastroj === "podpora" || ui.nastroj === "kloub" ? najdi(m) : null;
    $("souradnice").textContent = `X = ${fmt(ui.mys.snap.x, 3)} m   Z = ${fmt(ui.mys.snap.z, 3)} m`;
    if (d && d.typ === "pan") { ui.pohled.ox = d.ox + ev.clientX - d.cx; ui.pohled.oy = d.oy + ev.clientY - d.cy; }
    if (d && d.typ === "box") d.box = [d.sx, d.sy, m.sx, m.sy];
    if (d && d.typ === "posun") {
      if (!d.aktivni && Math.hypot(m.sx - d.sx, m.sy - d.sy) > 4) { d.aktivni = true; d.zaloha = JSON.stringify(M); }
      if (d.aktivni) { const s = ui.mys.snap; d.dx = zaokr(s.x - d.start.x); d.dz = zaokr(s.z - d.start.z);
        for (const u of M.uzly) { const o = d.puvodni.get(String(u.id)); if (o) { u.x = zaokr(o[0] + d.dx); u.z = zaokr(o[1] + d.dz); } } }
    }
    prekresli(); kurzorInfo();
  });
  el.addEventListener("pointerleave", () => { ui.hover = null; ui.mys = null; $("kurzor").hidden = true; prekresli(); });
  el.addEventListener("pointerdown", ev => {
    zavriMenu(); if (ui.cmdOtevren) zavriCmd(); el.focus(); const m = naModel(ev);
    if (ev.button === 1 || (ev.button === 0 && ui.mezernik)) { ui.drag = { typ: "pan", cx: ev.clientX, cy: ev.clientY, ox: ui.pohled.ox, oy: ui.pohled.oy }; el.setPointerCapture(ev.pointerId); ev.preventDefault(); return; }
    if (ev.button === 2) { ui.pravy = { x: ev.clientX, y: ev.clientY, ox: ui.pohled.ox, oy: ui.pohled.oy, posun: false }; el.setPointerCapture(ev.pointerId); return; }
    if (ev.button !== 0) return;
    const hit = najdi(m), hod = hodnotaZat();
    switch (ui.nastroj) {
      case "vyber": {
        const pridat = ev.shiftKey || ev.ctrlKey;
        if (hit) {
          const vybrano = (hit.typ === "uzel" ? ui.sel.uzly : ui.sel.pruty).has(String(hit.id));
          if (!vybrano || pridat) vyber(hit.typ, hit.id, pridat);
          /* tažením se posouvají vybrané styčníky (u prutu jeho konce) */
          const uz = vybraneUzly(), start = hit.typ === "uzel" ? uzel(hit.id) : prichyt(m);
          ui.drag = { typ: "posun", sx: m.sx, sy: m.sy, uzly: uz, start: { x: start.x, z: start.z }, puvodni: new Map([...uz].map(id => { const u = uzel(id); return [id, [u.x, u.z]]; })) };
          el.setPointerCapture(ev.pointerId);
        } else { if (!pridat) vyber(null); ui.drag = { typ: "box", sx: m.sx, sy: m.sy, box: [m.sx, m.sy, m.sx, m.sy] }; el.setPointerCapture(ev.pointerId); }
        break; }
      case "uzel": { const s = prichyt(m); zmena(mm => { zajistiUzel(mm, s); }); break; }
      case "prut": {
        const s = prichyt(m, ui.prutStart);
        if (!ui.prutStart) { ui.prutStart = s; prekresli(); kurzorInfo(); break; }
        if (Math.hypot(s.x - ui.prutStart.x, s.z - ui.prutStart.z) < 1e-9) break;
        pridejPrut(ui.prutStart, s);
        if (s.uzel !== undefined && ui.prich.konecUzel) ui.prutStart = null;
        break; }
      case "podpora": if (hit && hit.typ === "uzel") { const por = ["pin", "rolZ", "vetk", ""], t = typPodpory(podporaUzlu(hit.id)); const n = por[(por.indexOf(t) + 1) % por.length];
          zmena(mm => nastavPodporu(mm, hit.id, n)); vyber("uzel", hit.id); } break;
      case "kloub": if (hit && hit.typ === "prut") zmena(mm => { const p = mm.pruty.find(q => q.id === hit.id); const k = hit.t < 0.5 ? "kloubA" : "kloubB"; p[k] = !p[k]; }); break;
      case "zatUzel": if (hit && hit.typ === "uzel") zmena(mm => mm.zatizeni.push({ stav: ui.aktStav, typ: "uzel", uzel: hit.id, Fx: 0, Fz: -hod, My: 0 })); break;
      case "zatSpoj": if (hit && hit.typ === "prut") zmena(mm => { const ps = ui.sel.pruty.has(String(hit.id)) ? [...ui.sel.pruty] : [String(hit.id)];
          for (const id of ps) mm.zatizeni.push({ stav: ui.aktStav, typ: "spojite", prut: isNaN(+id) ? id : +id, smer: "G", q1: hod }); }); break;
      case "zatBod": if (hit && hit.typ === "prut") { const g = kroky(); zmena(mm => mm.zatizeni.push({ stav: ui.aktStav, typ: "bodove", prut: hit.id, smer: "G", F: hod, a: zaokr(ui.prich.rastr ? Math.round(hit.x / g) * g : hit.x) })); } break;
    }
  });
  el.addEventListener("pointermove", ev => { const r = ui.pravy; if (!r) return; const dx = ev.clientX - r.x, dy = ev.clientY - r.y;
    if (!r.posun && Math.hypot(dx, dy) > 4) r.posun = true; if (r.posun) { ui.pohled.ox = r.ox + dx; ui.pohled.oy = r.oy + dy; prekresli(); } });
  el.addEventListener("pointerup", ev => {
    if (ev.button === 2 && ui.pravy) { const r = ui.pravy; ui.pravy = null;
      if (!r.posun) { if (ui.nastroj === "prut" && ui.prutStart) { ui.prutStart = null; prekresli(); kurzorInfo(); } else kontextMenu(ev, naModel(ev)); } return; }
    const d = ui.drag; ui.drag = null; if (!d) return;
    if (d.typ === "box") { const [x0, y0, x1, y1] = d.box, P = ui.pohled, inn = (x, z) => { const X = P.ox + x * P.s, Y = P.oy - z * P.s; return X >= Math.min(x0, x1) && X <= Math.max(x0, x1) && Y >= Math.min(y0, y1) && Y <= Math.max(y0, y1); };
      if (Math.abs(x1 - x0) > 3 || Math.abs(y1 - y0) > 3) { const cely = x1 >= x0; /* zleva doprava = celé uvnitř, zprava doleva = i protnuté */
        for (const u of M.uzly) if (inn(u.x, u.z)) ui.sel.uzly.add(String(u.id));
        for (const p of M.pruty) { const a = uzel(p.a), b = uzel(p.b); if (!a || !b) continue; const ia = inn(a.x, a.z), ib = inn(b.x, b.z);
          if (cely ? ia && ib : ia || ib || protinaObdelnik(a, b, d.box)) ui.sel.pruty.add(String(p.id)); } }
      vlastnosti(); tabulka(); }
    if (d.typ === "posun" && d.aktivni) {
      if (Math.abs(d.dx || 0) + Math.abs(d.dz || 0) > 1e-9) {
        /* sloučení se styčníkem, na který byl jediný tažený styčník puštěn */
        const zal = d.zaloha; undo.push(zal); if (undo.length > 150) undo.shift(); redo.length = 0;
        if (d.uzly.size === 1) { const id = [...d.uzly][0], u = uzel(id), cil = M.uzly.find(q => String(q.id) !== id && Math.abs(q.x - u.x) < 1e-9 && Math.abs(q.z - u.z) < 1e-9);
          if (cil) slucUzly(M, id, cil.id); }
        verze++; ulozLokalne(); prepocet(); vse();
      } else { M = JSON.parse(d.zaloha); prekresli(); }
      return; }
    prekresli(); kurzorInfo();
  });
  el.addEventListener("dblclick", ev => { if (ui.nastroj === "prut") { ui.prutStart = null; prekresli(); } });
  el.addEventListener("contextmenu", ev => ev.preventDefault());
  el.addEventListener("wheel", ev => { ev.preventDefault(); const m = naModel(ev), f = Math.exp(-ev.deltaY * 0.0015), P = ui.pohled;
    P.s = Math.min(Math.max(P.s * f, 0.5), 20000); P.ox = m.sx - m.x * P.s; P.oy = m.sy + m.z * P.s; prekresli(); }, { passive: false });
  el.addEventListener("keydown", ev => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if ((ui.nastroj === "prut" || ui.nastroj === "uzel") && /^[0-9\-.,@]$/.test(ev.key)) { ev.preventDefault(); otevriCmd(ev.key); }
  });
  const cmd = $("cmd").querySelector("input");
  cmd.addEventListener("keydown", ev => { if (ev.key === "Enter") { ev.preventDefault(); provedCmd(cmd.value); } else if (ev.key === "Escape") { ev.preventDefault(); zavriCmd(); } ev.stopPropagation(); });
  document.addEventListener("pointerdown", ev => { if (!ev.target.closest("#menu")) zavriMenu(); });
  new ResizeObserver(() => prekresli()).observe(el);
}
function protinaObdelnik(a, b, box) {
  const P = ui.pohled, A = [P.ox + a.x * P.s, P.oy - a.z * P.s], B = [P.ox + b.x * P.s, P.oy - b.z * P.s];
  const x0 = Math.min(box[0], box[2]), x1 = Math.max(box[0], box[2]), y0 = Math.min(box[1], box[3]), y1 = Math.max(box[1], box[3]);
  for (let i = 0; i <= 40; i++) { const x = A[0] + (B[0] - A[0]) * i / 40, y = A[1] + (B[1] - A[1]) * i / 40; if (x >= x0 && x <= x1 && y >= y0 && y <= y1) return true; }
  return false;
}
/* sloučí styčník id do cil (pruty, podpory, zatížení) */
function slucUzly(m, id, cil) {
  for (const p of m.pruty) { if (String(p.a) === String(id)) p.a = cil; if (String(p.b) === String(id)) p.b = cil; }
  m.pruty = m.pruty.filter(p => String(p.a) !== String(p.b));
  for (const z of m.zatizeni) if (z.typ === "uzel" && String(z.uzel) === String(id)) z.uzel = cil;
  if (!m.podpory.some(p => String(p.uzel) === String(cil))) for (const p of m.podpory) if (String(p.uzel) === String(id)) p.uzel = cil;
  m.podpory = m.podpory.filter(p => String(p.uzel) !== String(id));
  m.uzly = m.uzly.filter(u => String(u.id) !== String(id));
}
function smazVybrane() {
  if (!ui.sel.uzly.size && !ui.sel.pruty.size) return;
  zmena(m => {
    const uz = new Set(ui.sel.uzly), pr = new Set(ui.sel.pruty);
    for (const p of m.pruty) if (uz.has(String(p.a)) || uz.has(String(p.b))) pr.add(String(p.id));
    const konce = new Set(m.pruty.filter(p => pr.has(String(p.id))).flatMap(p => [String(p.a), String(p.b)]));
    m.pruty = m.pruty.filter(p => !pr.has(String(p.id)));
    const pouzite = new Set(m.pruty.flatMap(p => [String(p.a), String(p.b)]));
    /* smazat vybrané styčníky a styčníky, které po smazání prutů zůstaly osamocené */
    m.uzly = m.uzly.filter(u => !uz.has(String(u.id)) && (pouzite.has(String(u.id)) || !konce.has(String(u.id))));
    const ids = new Set(m.uzly.map(u => String(u.id)));
    m.podpory = m.podpory.filter(p => ids.has(String(p.uzel)));
    m.zatizeni = m.zatizeni.filter(z => z.typ === "uzel" ? ids.has(String(z.uzel)) : m.pruty.some(p => String(p.id) === String(z.prut)));
  });
  ui.sel.uzly.clear(); ui.sel.pruty.clear(); vse();
}

/* ====================== NAVIGÁTOR ====================== */
function strom() {
  const r = [], uz = (klic, l, ik, t, poc, cls = "") => r.push(`<div class="uz ${cls} ${ui.strom === klic ? "on" : ""}" data-k="${esc(klic)}" style="--l:${l}"><span class="ik">${ik}</span><span>${esc(t)}</span>${poc !== undefined ? `<span class="poc">${poc}</span>` : ""}</div>`);
  uz("projekt", 0, "▣", "Projekt a nastavení", undefined, "sk");
  uz("materialy", 0, "◆", "Materiály", M.materialy.length, "sk");
  for (const m of M.materialy) uz("mat:" + m.id, 1, "", `${m.id} – ${m.katalog || m.nazev || ""}`);
  uz("prurezy", 0, "▭", "Průřezy", M.prurezy.length, "sk");
  for (const p of M.prurezy) { let t = ""; try { t = PRU.vlastnosti(p).popis; } catch (e) { t = "?"; } uz("prz:" + p.id, 1, "", `${p.id} – ${t}`); }
  uz("uzly", 0, "•", "Styčníky", M.uzly.length, "sk");
  uz("pruty", 0, "╱", "Pruty", M.pruty.length, "sk");
  uz("podpory", 0, "⊥", "Podpory", M.podpory.length, "sk");
  uz("stavy", 0, "⇊", "Zatěžovací stavy", M.stavy.length, "sk");
  for (const s of M.stavy) uz("zs:" + s.id, 1, s.id === ui.aktStav ? "▸" : "", `${s.id} – ${s.nazev || ""}`, M.zatizeni.filter(z => String(z.stav) === String(s.id)).length);
  uz("kombinace", 0, "Σ", "Kombinace", kombinace().length, "sk");
  uz("vysledky", 0, "▤", "Výsledky", undefined, "sk");
  for (const [k, t] of [["reakce", "Reakce"], ["sily", "Vnitřní síly – extrémy"], ["posuny", "Posuny styčníků"], ["fin", "Konečné průhyby (MSP)"], ["prubeh", "Průběh na prutu"]]) uz("vys:" + k, 1, "", t);
  $("strom").innerHTML = r.join("");
}
function stromKlik(k) {
  ui.strom = k;
  const [a, b] = k.split(":");
  if (a === "projekt") { vyber(null); }
  else if (a === "materialy" || a === "mat") ui.tab = "materialy";
  else if (a === "prurezy" || a === "prz") ui.tab = "prurezy";
  else if (a === "uzly" || a === "pruty" || a === "podpory" || a === "kombinace") ui.tab = a;
  else if (a === "stavy") ui.tab = "stavy";
  else if (a === "zs") { ui.aktStav = b; ui.tab = "zatizeni"; if (ui.vel === "model") ui.zdroj = "ZS:" + b; }
  else if (a === "vysledky" || a === "vys") { ui.tab = "vysledky"; if (b) ui.vysTab = b; if (ui.vel === "model") nastavVel(b === "fin" ? "fin" : b === "posuny" ? "def" : b === "reakce" ? "R" : "M"); }
  vse();
}

/* ====================== VLASTNOSTI ====================== */
function pole(lbl, html) { return `<label>${lbl}</label>${html}`; }
function inp(key, val, typ = "number", extra = "") { return `<input data-v="${esc(key)}" type="${typ}" ${typ === "number" ? 'step="any"' : ""} value="${esc(val ?? "")}" ${extra}>`; }
function sel(key, val, opts, extra = "") { return `<select data-v="${esc(key)}" ${extra}>${Object.entries(opts).map(([k, t]) => `<option value="${esc(k)}" ${String(k) === String(val ?? "") ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>`; }
const prurezyOpts = () => Object.fromEntries(M.prurezy.map(p => { let t = ""; try { t = PRU.vlastnosti(p).popis; } catch (e) {} return [p.id, `${p.id} – ${t}`]; }));
function vlastnosti() {
  const el = $("vlastnosti"), nu = ui.sel.uzly.size, np = ui.sel.pruty.size;
  let h = "";
  if (nu === 1 && !np) h = vlUzel(uzel([...ui.sel.uzly][0]));
  else if (np === 1 && !nu) h = vlPrut(prut([...ui.sel.pruty][0]));
  else if (nu || np) h = `<h3>Výběr</h3><p>${nu} styčníků, ${np} prutů</p>` + (np ? `<div class="pole">${pole("průřez všech", sel("hromPrurez", "", Object.assign({ "": "—" }, prurezyOpts())))}</div>` : "") + `<div class="tl"><button data-akce="smaz">Smazat (Del)</button></div>`;
  else if (ui.strom.startsWith("prz:")) h = vlPrurez(M.prurezy.find(p => "prz:" + p.id === ui.strom));
  else if (ui.strom.startsWith("mat:")) h = vlMaterial(M.materialy.find(m => "mat:" + m.id === ui.strom));
  else if (ui.strom.startsWith("zs:")) h = vlStav(M.stavy.find(s => "zs:" + s.id === ui.strom));
  else h = vlProjekt();
  el.innerHTML = h;
}
function vlProjekt() {
  const n = M.nastaveni, hl = M.hlavicka || {};
  return `<h3>Projekt</h3><div class="pole">
    ${pole("stavba", inp("h.stavba", hl.stavba, "text"))}${pole("objekt / část", inp("h.objekt", hl.objekt, "text"))}${pole("vypracoval", inp("h.autor", hl.autor, "text"))}${pole("datum", inp("h.datum", hl.datum, "date"))}</div>
    <h4>Výpočet</h4><div class="pole">
    ${pole("smyková deformace", sel("n.smyk", n.smyk === false ? "0" : "1", { 1: "uvažovat (Avz)", 0: "neuvažovat" }))}
    ${pole("třída provozu", sel("n.tridaProvozu", n.tridaProvozu || 1, { 1: "1 (kdef = 0,6)", 2: "2 (kdef = 0,8)", 3: "3 (kdef = 2,0)" }))}
    ${pole("dřevo vlhké při zabudování", sel("n.kdefVlhke", n.kdefVlhke || 0, { 0: "ne", 1: "ano (kdef + 1,0)" }))}
    ${pole("ŽB – trhliny", sel("n.trhliny", n.trhliny === false ? "0" : "1", { 1: "uvažovat (9.28)", 0: "neuvažovat" }))}
    ${pole("limit w<sub>inst</sub>", `<span>L / ${inp("n.limInst", n.limInst || 300, "number", 'style="width:70px"')}</span>`)}
    ${pole("limit w<sub>fin</sub>", `<span>L / ${inp("n.limFin", n.limFin || 250, "number", 'style="width:70px"')}</span>`)}</div>
    <p class="info">Osy: X doprava, Z nahoru. Kladný moment táhne spodní vlákna (stranu −z prutu). Jednotky: m, kN, kNm; průřezy v mm.<br>
    Normy: ČSN EN 1990 (kombinace), ČSN EN 1995-1-1:2026 (kdef, průhyby 9.2), ČSN EN 1992-1-1 ed. 3 (Ecm, průhyby 9.3.4), ČSN EN 1993-1-1.</p>
    <p class="info">Ovládání: kolečko myši = zoom, pravé / prostřední tlačítko = posun, Del = smazat, Esc = výběr, Home = zobrazit vše.</p>`;
}
function vlUzel(u) {
  if (!u) return ""; const pd = podporaUzlu(u.id), t = typPodpory(pd);
  let h = `<h3>Styčník ${esc(u.id)}</h3><div class="pole">${pole("X [m]", inp("u.x", u.x))}${pole("Z [m]", inp("u.z", u.z))}${pole("podpora", sel("u.podpora", t, PODPORY))}`;
  if (t === "vlastni") for (const [k, nm, j] of [["ux", "posun X", "kN/m"], ["uz", "posun Z", "kN/m"], ["ry", "pootočení", "kNm/rad"]]) {
    const v = pd[k], typ = v === "pevne" ? "pevne" : v ? "pruz" : "";
    h += pole(nm, `<span style="display:flex;gap:3px">${sel("pd." + k, typ, { "": "volné", pevne: "pevné", pruz: "pružina" })}${typ === "pruz" ? inp("pk." + k, v, "number", `title="tuhost ${j}"`) : ""}</span>`); }
  h += "</div>";
  const zs = M.zatizeni.map((z, i) => [z, i]).filter(([z]) => z.typ === "uzel" && String(z.uzel) === String(u.id) && String(z.stav) === String(ui.aktStav));
  h += `<h4>Zatížení ve stavu ${esc(ui.aktStav)}</h4>`;
  for (const [z, i] of zs) h += `<div class="pole">${pole("Fx [kN] →", inp(`z${i}.Fx`, z.Fx))}${pole("Fz [kN] ↑", inp(`z${i}.Fz`, z.Fz))}${pole("My [kNm] ↺", inp(`z${i}.My`, z.My))}</div><div class="tl"><button data-akce="smazZat" data-i="${i}">Odebrat zatížení</button></div>`;
  h += `<div class="tl"><button data-akce="pridZatUzel">+ síla do styčníku</button></div>`;
  if (V && !chyba) { const i = V.D.iu.get(String(u.id)), d = ui.zdroj.startsWith("OB:") ? null : vysledekJeden(ui.zdroj);
    if (d && i !== undefined) { h += `<h4>Výsledky – ${esc(ui.zdroj.slice(ui.zdroj.indexOf(":") + 1))}</h4><table>
      <tr><td>posun X</td><td class="c">${fmt(d.d[3 * i] * 1000, 2)} mm</td></tr><tr><td>posun Z</td><td class="c">${fmt(d.d[3 * i + 1] * 1000, 2)} mm</td></tr><tr><td>pootočení</td><td class="c">${fmt(d.d[3 * i + 2] * 1000, 3)} mrad</td></tr>
      ${pd ? `<tr><td>Rx</td><td class="c">${fmt(d.R[3 * i])} kN</td></tr><tr><td>Rz</td><td class="c">${fmt(d.R[3 * i + 1])} kN</td></tr><tr><td>My</td><td class="c">${fmt(d.R[3 * i + 2])} kNm</td></tr>` : ""}</table>`; } }
  return h + `<div class="tl"><button data-akce="smaz">Smazat styčník</button></div>`;
}
function vlPrut(p) {
  if (!p) return ""; const L = delka(p), a = uzel(p.a), b = uzel(p.b);
  let h = `<h3>Prut ${esc(p.id)}</h3><div class="pole">${pole("počátek a", sel("p.a", p.a, Object.fromEntries(M.uzly.map(u => [u.id, u.id]))))}${pole("konec b", sel("p.b", p.b, Object.fromEntries(M.uzly.map(u => [u.id, u.id]))))}
    ${pole("průřez", sel("p.prurez", p.prurez, prurezyOpts()))}${pole("kloub v a", sel("p.kloubA", p.kloubA ? 1 : 0, { 0: "ne – tuhý", 1: "ano" }))}${pole("kloub v b", sel("p.kloubB", p.kloubB ? 1 : 0, { 0: "ne – tuhý", 1: "ano" }))}</div>
    <p class="info">L = ${fmt(L, 3)} m, sklon ${a && b ? fmt(Math.atan2(b.z - a.z, b.x - a.x) * 180 / Math.PI, 1) : "–"}°</p>`;
  const zs = M.zatizeni.map((z, i) => [z, i]).filter(([z]) => z.typ !== "uzel" && String(z.prut) === String(p.id) && String(z.stav) === String(ui.aktStav));
  h += `<h4>Zatížení ve stavu ${esc(ui.aktStav)}</h4>`;
  for (const [z, i] of zs) {
    h += `<div class="pole" style="border-top:1px solid var(--line);padding-top:4px">${pole("typ", `<b>${{ spojite: "spojité", bodove: "osamělá síla", moment: "moment" }[z.typ]}</b>`)}`;
    if (z.typ !== "moment") h += pole("směr", sel(`z${i}.smer`, z.smer, SMERY));
    if (z.typ === "spojite") h += pole("q₁ [kN/m]", inp(`z${i}.q1`, z.q1)) + pole("q₂ [kN/m]", inp(`z${i}.q2`, z.q2, "number", 'placeholder="= q₁"')) + pole("od a [m]", inp(`z${i}.a`, z.a, "number", 'placeholder="0"')) + pole("do b [m]", inp(`z${i}.b`, z.b, "number", `placeholder="${fmt(L, 3)}"`)) + (z.smer === "G" || z.smer === "Z" || z.smer === "X" ? pole("na průmět", sel(`z${i}.prumet`, z.prumet ? 1 : 0, { 0: "ne – na délku prutu", 1: "ano" })) : "");
    if (z.typ === "bodove") h += pole("F [kN]", inp(`z${i}.F`, z.F)) + pole("poloha a [m]", inp(`z${i}.a`, z.a));
    if (z.typ === "moment") h += pole("M [kNm] ↺", inp(`z${i}.M`, z.M)) + pole("poloha a [m]", inp(`z${i}.a`, z.a));
    h += `</div><div class="tl"><button data-akce="smazZat" data-i="${i}">Odebrat</button></div>`;
  }
  h += `<div class="tl"><button data-akce="pridZat" data-t="spojite">+ spojité</button><button data-akce="pridZat" data-t="bodove">+ síla</button><button data-akce="pridZat" data-t="moment">+ moment</button></div>`;
  if (V && !chyba) { const j = M.pruty.indexOf(p), dt = prubehy(ui.zdroj);
    if (dt) { const ext = (k) => dt.typ === "jeden" ? [Math.max(...dt.pruty[j].map(b => b[k])), Math.min(...dt.pruty[j].map(b => b[k]))] : [Math.max(...dt.pruty[j].max.map(b => b[k])), Math.min(...dt.pruty[j].min.map(b => b[k]))];
      const [Nx, Nn] = ext("N"), [Vx, Vn] = ext("V"), [Mx, Mn] = ext("M"), [wx, wn] = ext("w");
      h += `<h4>Výsledky – ${esc(ui.zdroj.slice(ui.zdroj.indexOf(":") + 1))}</h4><table><tr><td></td><td class="c">max</td><td class="c">min</td></tr>
        <tr><td>N [kN]</td><td class="c">${fmt(Nx)}</td><td class="c">${fmt(Nn)}</td></tr><tr><td>V [kN]</td><td class="c">${fmt(Vx)}</td><td class="c">${fmt(Vn)}</td></tr>
        <tr><td>M [kNm]</td><td class="c">${fmt(Mx)}</td><td class="c">${fmt(Mn)}</td></tr><tr><td>w [mm]</td><td class="c">${fmt(wx * 1000, 1)}</td><td class="c">${fmt(wn * 1000, 1)}</td></tr></table>`; } }
  return h + `<div class="tl"><button data-akce="smaz">Smazat prut</button><button data-akce="prubeh">Průběh na prutu</button></div>`;
}
function vlPrurez(p) {
  if (!p) return ""; let v = null, e = ""; try { v = PRU.vlastnosti(p); } catch (x) { e = x.message; }
  const mat = M.materialy.find(m => m.id === p.material), druh = mat ? (MAT.normuj(mat).druh || "obecny") : "";
  let h = `<h3>Průřez ${esc(p.id)}</h3><div class="pole">${pole("tvar", sel("s.tvar", p.tvar, PRU.TVARY))}${pole("materiál", sel("s.material", p.material, Object.fromEntries(M.materialy.map(m => [m.id, `${m.id} – ${m.katalog || m.nazev || ""}`]))))}`;
  const R2 = { obdelnik: [["b", "šířka b"], ["h", "výška h"]], kruh: [["d", "průměr d"]], trubka: [["d", "průměr d"], ["t", "tloušťka t"]], T: [["h", "výška h"], ["b", "šířka desky b"], ["tf", "tl. desky tf"], ["tw", "šířka žebra tw"]],
    I: [["katalog", "profil"], ["h", "výška h"], ["b", "šířka b"], ["tw", "stojina tw"], ["tf", "pásnice tf"], ["r", "zaoblení r"]], jakl: [["h", "výška h"], ["b", "šířka b"], ["t", "tloušťka t"]],
    obecny: [["A", "A [mm²]"], ["Iy", "Iy [mm⁴]"], ["Avz", "Avz [mm²]"], ["h", "výška h"]] }[p.tvar] || [];
  for (const [k, t] of R2) {
    if (k === "katalog") h += pole(t, sel("s.katalog", p.katalog || "", Object.assign({ "": "vlastní rozměry" }, Object.fromEntries(PRU.KATALOG_I.map(n => [n, n])))));
    else if (!(p.tvar === "I" && p.katalog)) h += pole(t + (/[[]/.test(t) ? "" : " [mm]"), inp("s." + k, p[k]));
  }
  if (druh === "beton" && PRU.pasy(p)) h += `</div><h4>Výztuž (pro průhyb s trhlinami)</h4><div class="pole">${pole("A<sub>s1</sub> dolní [mm²]", inp("s.As1", p.As1))}${pole("a<sub>1</sub> osa od spodu [mm]", inp("s.a1", p.a1))}${pole("A<sub>s2</sub> horní [mm²]", inp("s.As2", p.As2))}${pole("a<sub>2</sub> osa od horu [mm]", inp("s.a2", p.a2))}`;
  h += "</div>";
  if (e) h += `<p class="bad">${esc(e)}</p>`;
  if (v) { h += svgPrurez(p);
    h += `<table><tr><td>A</td><td class="c">${fmt(v.A / 100, 2)} cm²</td></tr><tr><td>I<sub>y</sub></td><td class="c">${fmt(v.Iy / 1e4, 1)} cm⁴</td></tr><tr><td>I<sub>z</sub></td><td class="c">${fmt(v.Iz / 1e4, 1)} cm⁴</td></tr>
      <tr><td>W<sub>y,el</sub></td><td class="c">${fmt(v.Wy / 1e3, 1)} cm³</td></tr><tr><td>W<sub>y,pl</sub></td><td class="c">${fmt(v.Wply / 1e3, 1)} cm³</td></tr><tr><td>I<sub>t</sub></td><td class="c">${fmt(v.It / 1e4, 2)} cm⁴</td></tr><tr><td>A<sub>vz</sub></td><td class="c">${fmt(v.Avz / 100, 2)} cm²</td></tr>
      ${mat ? `<tr><td>g (vl. tíha)</td><td class="c">${fmt(MAT.normuj(mat).gama * v.A * 1e-6, 3)} kN/m</td></tr>` : ""}</table>`; }
  const n = M.pruty.filter(q => q.prurez === p.id).length;
  return h + `<p class="info">Použito u ${n} prutů.</p><div class="tl"><button data-akce="kopiePrz">Kopírovat</button>${n ? "" : `<button data-akce="smazPrz">Smazat</button>`}</div>`;
}
function svgPrurez(p) {
  let ob = []; try { ob = PRU.obrys(p); } catch (e) { return ""; } if (!ob.length) return "";
  let m = 0; for (const pl of ob) for (const [y, z] of pl) m = Math.max(m, Math.abs(y), Math.abs(z)); const s = 70 / m;
  let d = ""; for (const pl of ob) d += pl.map(([y, z], i) => (i ? "L" : "M") + (90 + y * s).toFixed(1) + "," + (85 - z * s).toFixed(1)).join("") + "Z";
  let vy = ""; if (p.As1 || p.As2) { const v = PRU.vlastnosti(p), zt = v.zt; for (const [As, z] of [[+p.As1, -(v.h - zt) + (+p.a1 || 0)], [+p.As2, zt - (+p.a2 || 0)]]) if (As > 0) { const bb = Math.min(v.b, p.tvar === "T" ? v.tw : v.b) * 0.8;
    for (let i = 0; i < 4; i++) vy += `<circle cx="${(90 + (-bb / 2 + bb * i / 3) * s).toFixed(1)}" cy="${(85 - z * s).toFixed(1)}" r="2.5" fill="#c0392b"/>`; } }
  return `<svg class="prz" width="180" height="170" viewBox="0 0 180 170"><path d="${d}" fill="#dde8f1" stroke="#1f5a85" fill-rule="evenodd"/>${vy}<path d="M20,85h140M90,10v150" stroke="#999" stroke-dasharray="4 3"/><text x="164" y="82" font-size="10" fill="#777">y</text><text x="94" y="12" font-size="10" fill="#777">z</text></svg>`;
}
function vlMaterial(m) {
  if (!m) return ""; const n = MAT.normuj(m);
  const kat = Object.fromEntries([].concat(...Object.entries(MAT.seznam).map(([d, l]) => l.map(k => [k, `${k} (${MAT.DRUHY[d]})`]))));
  let h = `<h3>Materiál ${esc(m.id)}</h3><div class="pole">${pole("třída", sel("m.katalog", m.katalog || "", Object.assign({ "": "vlastní" }, kat)))}
    ${pole("E [MPa]", inp("m.E", m.E, "number", `placeholder="${n.E}"`))}${pole("G [MPa]", inp("m.G", m.G, "number", `placeholder="${fmt(n.G, 0)}"`))}${pole("γ [kN/m³]", inp("m.gama", m.gama, "number", `placeholder="${n.gama}"`))}`;
  if (n.druh === "beton") h += pole("φ(∞,t₀) dotvarování", inp("m.fi", m.fi, "number", `placeholder="${n.fi}"`)) + pole("f<sub>ctm</sub> [MPa]", inp("m.fctm", m.fctm, "number", `placeholder="${n.fctm}"`));
  if (!m.katalog) h += pole("druh", sel("m.druh", m.druh || "obecny", MAT.DRUHY));
  h += `</div><p class="info">Prázdné pole = hodnota z katalogu (${esc(n.zdroj || "–")}).`;
  if (n.druh === "drevo") h += ` Dřevo ${n.sk}: f<sub>m,k</sub> = ${fmt(n.fmk, 1)} MPa, ρ<sub>k</sub> = ${n.rhok} kg/m³, k<sub>def</sub> podle třídy provozu (tab. 5.4).`;
  if (n.druh === "beton") h += ` E<sub>cm</sub> = 9500·f<sub>cm</sub><sup>1/3</sup> (5.1), f<sub>ck</sub> = ${n.fck} MPa; dlouhodobě E<sub>c,eff</sub> = 1,05·E<sub>cm</sub>/(1+φ) (9.1).`;
  if (n.druh === "ocel") h += ` f<sub>y</sub> = ${n.fy} MPa.`;
  const u = M.prurezy.filter(p => p.material === m.id).length;
  return h + `</p><div class="tl">${u ? "" : `<button data-akce="smazMat">Smazat</button>`}</div>`;
}
function vlStav(s) {
  if (!s) return "";
  return `<h3>Zatěžovací stav ${esc(s.id)}</h3><div class="pole">${pole("název", inp("st.nazev", s.nazev, "text"))}${pole("kategorie", sel("st.kategorie", s.kategorie, Object.fromEntries(Object.entries(ZAT.KATEGORIE).map(([k, v]) => [k, v.nazev]))))}
    ${pole("vlastní tíha", sel("st.vlastniTiha", s.vlastniTiha ? 1 : 0, { 0: "ne", 1: "ano – automaticky z průřezů" }))}${pole("výlučná skupina", inp("st.skupina", s.skupina, "text", 'placeholder="např. vítr"'))}</div>
    <p class="info">Stavy se stejnou výlučnou skupinou nepůsobí v kombinaci současně (např. vítr zleva a zprava).</p>
    <div class="tl">${M.stavy.length > 1 ? `<button data-akce="smazStav">Smazat stav</button>` : ""}</div>`;
}
function vlastnostiZmena(t) {
  const k = t.dataset.v; if (!k) return; const val = t.value, [a, b] = k.split(".");
  const u1 = [...ui.sel.uzly][0], p1 = [...ui.sel.pruty][0];
  zmena(m => {
    const U = () => m.uzly.find(u => String(u.id) === u1), Pp = () => m.pruty.find(p => String(p.id) === p1);
    if (a === "h") { m.hlavicka = m.hlavicka || {}; m.hlavicka[b] = val; }
    else if (a === "n") m.nastaveni[b] = (b === "smyk" || b === "trhliny") ? val === "1" : cis(val);
    else if (a === "u") { if (b === "podpora") nastavPodporu(m, U().id, val); else U()[b] = cis(val); }
    else if (a === "pd" || a === "pk") { const pd = m.podpory.find(p => String(p.uzel) === u1); if (a === "pd") pd[b] = val === "pevne" ? "pevne" : val === "pruz" ? 1000 : ""; else pd[b] = cis(val); }
    else if (a === "p") { const p = Pp(); if (b === "kloubA" || b === "kloubB") p[b] = val === "1"; else if (b === "a" || b === "b") p[b] = isNaN(+val) ? val : +val; else { p[b] = val; ui.posledniPrurez = val; } }
    else if (a === "hromPrurez") { if (val) for (const p of m.pruty) if (ui.sel.pruty.has(String(p.id))) p.prurez = val; }
    else if (a === "s") { const p = m.prurezy.find(q => "prz:" + q.id === ui.strom); if (["tvar", "material", "katalog"].includes(b)) { p[b] = val; if (b === "katalog" && !val) delete p.katalog; } else p[b] = val === "" ? undefined : cis(val); }
    else if (a === "m") { const mm = m.materialy.find(q => "mat:" + q.id === ui.strom); if (b === "katalog") mm.katalog = val; else if (b === "druh") mm.druh = val; else { if (val === "") delete mm[b]; else mm[b] = cis(val); } }
    else if (a === "st") { const s = m.stavy.find(q => "zs:" + q.id === ui.strom); if (b === "vlastniTiha") s[b] = val === "1"; else s[b] = val; }
    else if (/^z\d+$/.test(a)) { const z = m.zatizeni[+a.slice(1)]; if (b === "smer") z[b] = val; else if (b === "prumet") z[b] = val === "1"; else z[b] = val === "" ? undefined : cis(val); }
  });
}
function vlastnostiAkce(t) {
  const ak = t.dataset.akce; if (!ak) return;
  const u1 = [...ui.sel.uzly][0], p1 = [...ui.sel.pruty][0];
  if (ak === "smaz") return smazVybrane();
  if (ak === "smazZat") return zmena(m => m.zatizeni.splice(+t.dataset.i, 1));
  if (ak === "pridZatUzel") return zmena(m => m.zatizeni.push({ stav: ui.aktStav, typ: "uzel", uzel: isNaN(+u1) ? u1 : +u1, Fx: 0, Fz: -hodnotaZat(), My: 0 }));
  if (ak === "pridZat") return zmena(m => { const id = isNaN(+p1) ? p1 : +p1, tt = t.dataset.t;
    m.zatizeni.push(tt === "spojite" ? { stav: ui.aktStav, typ: "spojite", prut: id, smer: "G", q1: hodnotaZat() } : tt === "bodove" ? { stav: ui.aktStav, typ: "bodove", prut: id, smer: "G", F: hodnotaZat(), a: Math.round(delka(prut(id)) * 50) / 100 } : { stav: ui.aktStav, typ: "moment", prut: id, M: hodnotaZat(), a: 0 }); });
  if (ak === "prubeh") { ui.tab = "vysledky"; ui.vysTab = "prubeh"; return vse(); }
  if (ak === "kopiePrz") return zmena(m => { const p = kopie(m.prurezy.find(q => "prz:" + q.id === ui.strom)); p.id = dalsiId(m.prurezy, "P"); m.prurezy.push(p); ui.strom = "prz:" + p.id; });
  if (ak === "smazPrz") return zmena(m => { m.prurezy = m.prurezy.filter(q => "prz:" + q.id !== ui.strom); ui.strom = "prurezy"; });
  if (ak === "smazMat") return zmena(m => { m.materialy = m.materialy.filter(q => "mat:" + q.id !== ui.strom); ui.strom = "materialy"; });
  if (ak === "smazStav") return zmena(m => { const id = ui.strom.slice(3); m.stavy = m.stavy.filter(s => s.id !== id); m.zatizeni = m.zatizeni.filter(z => String(z.stav) !== id);
    for (const r of m.kombinace.rucni || []) delete r.souc[id]; ui.strom = "stavy"; ui.aktStav = m.stavy[0].id; });
}

/* ====================== TABULKY ====================== */
const TABY = [["uzly", "Styčníky"], ["pruty", "Pruty"], ["podpory", "Podpory"], ["prurezy", "Průřezy"], ["materialy", "Materiály"], ["stavy", "Zatěžovací stavy"], ["zatizeni", "Zatížení"], ["kombinace", "Kombinace"], ["vysledky", "Výsledky"]];
function tabulka() {
  $("taby").innerHTML = TABY.map(([k, t]) => `<button data-tab="${k}" class="${ui.tab === k ? "on" : ""}">${t}</button>`).join("");
  const f = { uzly: tUzly, pruty: tPruty, podpory: tPodpory, prurezy: tPrurezy, materialy: tMaterialy, stavy: tStavy, zatizeni: tZatizeni, kombinace: tKombinace, vysledky: tVysledky }[ui.tab];
  const akt = document.activeElement, klic = akt && akt.closest && akt.closest("#tabulka") ? akt.dataset.t : null;
  $("tabulka").innerHTML = f();
  if (klic) { const e = $("tabulka").querySelector(`[data-t="${CSS.escape(klic)}"]`); if (e) e.focus(); }
}
const ti = (key, val, typ = "number", extra = "") => `<input data-t="${esc(key)}" type="${typ}" ${typ === "number" ? 'step="any"' : ""} value="${esc(val ?? "")}" ${extra}>`;
const ts = (key, val, opts) => `<select data-t="${esc(key)}">${Object.entries(opts).map(([k, t]) => `<option value="${esc(k)}" ${String(k) === String(val ?? "") ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>`;
function tUzly() {
  return `<div class="tl"><button data-ta="pridUzel">+ styčník</button><span class="pozn">Souřadnice v metrech. Styčníky lze také kreslit nástrojem Styčník / Prut nebo přesouvat tažením.</span></div>
  <table><tr><th>č.</th><th>X [m]</th><th>Z [m]</th><th>podpora</th><th></th></tr>${M.uzly.map((u, i) => `<tr class="${ui.sel.uzly.has(String(u.id)) ? "sel" : ""}"><td class="c">${esc(u.id)}</td><td>${ti(`u${i}.x`, u.x)}</td><td>${ti(`u${i}.z`, u.z)}</td>
    <td>${ts(`u${i}.podpora`, typPodpory(podporaUzlu(u.id)), PODPORY)}</td><td><button data-ta="vyberUzel" data-id="${esc(u.id)}" title="vybrat">⌖</button></td></tr>`).join("")}</table>`;
}
function tPruty() {
  const uo = Object.fromEntries(M.uzly.map(u => [u.id, u.id]));
  return `<table><tr><th>č.</th><th>uzel a</th><th>uzel b</th><th>průřez</th><th>kloub a</th><th>kloub b</th><th>L [m]</th><th></th></tr>${M.pruty.map((p, i) => `<tr class="${ui.sel.pruty.has(String(p.id)) ? "sel" : ""}"><td class="c">${esc(p.id)}</td>
    <td>${ts(`p${i}.a`, p.a, uo)}</td><td>${ts(`p${i}.b`, p.b, uo)}</td><td>${ts(`p${i}.prurez`, p.prurez, prurezyOpts())}</td><td>${ti(`p${i}.kloubA`, "", "checkbox", p.kloubA ? "checked" : "")}</td><td>${ti(`p${i}.kloubB`, "", "checkbox", p.kloubB ? "checked" : "")}</td>
    <td class="c">${fmt(delka(p), 3)}</td><td><button data-ta="vyberPrut" data-id="${esc(p.id)}" title="vybrat">⌖</button></td></tr>`).join("")}</table>`;
}
function tPodpory() {
  const o = { "": "volné", pevne: "pevné" };
  return `<p class="pozn">Volné / pevné, nebo číslo = pružina (kN/m, u pootočení kNm/rad). Podporu lze zadat také nástrojem Podpora nebo ve vlastnostech styčníku.</p>
  <table><tr><th>styčník</th><th>typ</th><th>posun X</th><th>posun Z</th><th>pootočení</th></tr>${M.podpory.map((p, i) => `<tr><td class="c">${esc(p.uzel)}</td><td>${esc(PODPORY[typPodpory(p)])}</td>
    ${["ux", "uz", "ry"].map(k => `<td>${ti(`pd${i}.${k}`, p[k] === "pevne" ? "pevné" : p[k] ? p[k] : "volné", "text", 'list="podpOpt" style="width:90px"')}</td>`).join("")}</tr>`).join("")}</table>
  <datalist id="podpOpt"><option value="volné"><option value="pevné"></datalist>`;
}
function tPrurezy() {
  const mo = Object.fromEntries(M.materialy.map(m => [m.id, `${m.id} – ${m.katalog || m.nazev || "vlastní"}`]));
  return `<div class="tl"><button data-ta="pridPrz" data-t="obdelnik">+ obdélník</button><button data-ta="pridPrz" data-t="I">+ I profil</button><button data-ta="pridPrz" data-t="T">+ T průřez</button><button data-ta="pridPrz" data-t="kruh">+ kruh</button><button data-ta="pridPrz" data-t="jakl">+ jakl</button><button data-ta="pridPrz" data-t="obecny">+ obecný</button>
  <span class="pozn">Rozměry v mm. Podrobnosti a výztuž ŽB průřezu ve vlastnostech (klik na průřez v navigátoru).</span></div>
  <table><tr><th>č.</th><th>tvar</th><th>materiál</th><th>profil</th><th>b</th><th>h</th><th>tw</th><th>tf</th><th>d</th><th>t</th><th>A [cm²]</th><th>I<sub>y</sub> [cm⁴]</th><th>pruty</th></tr>${M.prurezy.map((p, i) => { let v = null; try { v = PRU.vlastnosti(p); } catch (e) {}
    const f = k => { const pouz = { obdelnik: "bh", kruh: "d", trubka: "dt", T: "bhtwtf", I: p.katalog ? "" : "bhtwtf", jakl: "bht", obecny: "h" }[p.tvar] || "";
      return (k.length === 1 ? pouz.replace(/tw|tf/g, "").includes(k) : pouz.includes(k)) ? ti(`s${i}.${k}`, p[k], "number", 'style="width:62px"') : ""; };
    return `<tr><td class="c"><a href="#" data-ta="przDetail" data-id="${esc(p.id)}">${esc(p.id)}</a></td><td>${ts(`s${i}.tvar`, p.tvar, PRU.TVARY)}</td><td>${ts(`s${i}.material`, p.material, mo)}</td>
      <td>${p.tvar === "I" ? ts(`s${i}.katalog`, p.katalog || "", Object.assign({ "": "vlastní" }, Object.fromEntries(PRU.KATALOG_I.map(n => [n, n])))) : ""}</td>
      <td>${f("b")}</td><td>${f("h")}</td><td>${f("tw")}</td><td>${f("tf")}</td><td>${f("d")}</td><td>${f("t")}</td>
      <td class="c">${v ? fmt(v.A / 100, 2) : '<span class="bad">chyba</span>'}</td><td class="c">${v ? fmt(v.Iy / 1e4, 1) : ""}</td><td class="c">${M.pruty.filter(q => q.prurez === p.id).length}</td></tr>`; }).join("")}</table>`;
}
function tMaterialy() {
  const kat = Object.fromEntries([].concat(...Object.entries(MAT.seznam).map(([d, l]) => l.map(k => [k, `${k} (${MAT.DRUHY[d]})`]))));
  return `<div class="tl"><button data-ta="pridMat" data-k="C24">+ dřevo</button><button data-ta="pridMat" data-k="S235">+ ocel</button><button data-ta="pridMat" data-k="C25/30">+ beton</button><span class="pozn">Prázdné pole = hodnota z katalogu.</span></div>
  <table><tr><th>č.</th><th>třída</th><th>druh</th><th>E [MPa]</th><th>G [MPa]</th><th>γ [kN/m³]</th><th>φ (beton)</th><th>zdroj</th></tr>${M.materialy.map((m, i) => { const n = MAT.normuj(m);
    return `<tr><td class="c"><a href="#" data-ta="matDetail" data-id="${esc(m.id)}">${esc(m.id)}</a></td><td>${ts(`m${i}.katalog`, m.katalog || "", Object.assign({ "": "vlastní" }, kat))}</td><td>${esc(MAT.DRUHY[n.druh] || "")}</td>
      <td>${ti(`m${i}.E`, m.E, "number", `placeholder="${n.E}"`)}</td><td>${ti(`m${i}.G`, m.G, "number", `placeholder="${fmt(n.G, 0)}"`)}</td><td>${ti(`m${i}.gama`, m.gama, "number", `placeholder="${n.gama}"`)}</td>
      <td>${n.druh === "beton" ? ti(`m${i}.fi`, m.fi, "number", `placeholder="${n.fi}"`) : ""}</td><td>${esc(n.zdroj || "")}</td></tr>`; }).join("")}</table>`;
}
function tStavy() {
  const ko = Object.fromEntries(Object.entries(ZAT.KATEGORIE).map(([k, v]) => [k, v.nazev]));
  return `<div class="tl"><button data-ta="pridStav">+ zatěžovací stav</button><span class="pozn">ψ podle ČSN EN 1990 tab. A1.1. Výlučná skupina: stavy se stejným názvem skupiny nepůsobí současně.</span></div>
  <table><tr><th>č.</th><th>název</th><th>kategorie</th><th>ψ₀ / ψ₁ / ψ₂</th><th>vlastní tíha</th><th>výlučná skupina</th><th>zatížení</th></tr>${M.stavy.map((s, i) => { const k = ZAT.KATEGORIE[s.kategorie] || {};
    return `<tr class="${s.id === ui.aktStav ? "sel" : ""}"><td class="c"><a href="#" data-ta="stavAkt" data-id="${esc(s.id)}">${esc(s.id)}</a></td><td>${ti(`st${i}.nazev`, s.nazev, "text", 'style="width:220px"')}</td><td>${ts(`st${i}.kategorie`, s.kategorie, ko)}</td>
      <td class="c">${k.psi ? k.psi.map(v => fmt(v, 1)).join(" / ") : "–"}</td><td>${ti(`st${i}.vlastniTiha`, "", "checkbox", s.vlastniTiha ? "checked" : "")}</td><td>${ti(`st${i}.skupina`, s.skupina, "text", 'style="width:110px"')}</td>
      <td class="c">${M.zatizeni.filter(z => String(z.stav) === String(s.id)).length}</td></tr>`; }).join("")}</table>`;
}
function tZatizeni() {
  const so = Object.fromEntries(M.stavy.map(s => [s.id, `${s.id} – ${s.nazev || ""}`])), uo = Object.fromEntries(M.uzly.map(u => [u.id, u.id])), po = Object.fromEntries(M.pruty.map(p => [p.id, p.id]));
  const rows = M.zatizeni.map((z, i) => [z, i]).filter(([z]) => String(z.stav) === String(ui.aktStav));
  return `<div class="tl">Stav ${ts("aktStavT", ui.aktStav, so)} <button data-ta="pridZ" data-t="spojite">+ spojité na prut</button><button data-ta="pridZ" data-t="bodove">+ síla na prut</button><button data-ta="pridZ" data-t="moment">+ moment na prut</button><button data-ta="pridZ" data-t="uzel">+ do styčníku</button>
    <span class="pozn">Směr G = gravitace (kladně dolů). Poloha a, b v m od počátku prutu (prázdné = celý prut). U styčníku Fz kladně nahoru.</span></div>
  <table><tr><th>typ</th><th>prut / styčník</th><th>směr</th><th>q₁ / F / Fx</th><th>q₂ / Fz</th><th>M / My</th><th>a [m]</th><th>b [m]</th><th>průmět</th><th></th></tr>${rows.map(([z, i]) => {
    const T = { spojite: "spojité", bodove: "síla", moment: "moment", uzel: "styčník" }[z.typ];
    if (z.typ === "uzel") return `<tr><td>${T}</td><td>${ts(`z${i}.uzel`, z.uzel, uo)}</td><td></td><td>${ti(`z${i}.Fx`, z.Fx)}</td><td>${ti(`z${i}.Fz`, z.Fz)}</td><td>${ti(`z${i}.My`, z.My)}</td><td></td><td></td><td></td><td><button data-ta="smazZ" data-i="${i}">✕</button></td></tr>`;
    return `<tr><td>${T}</td><td>${ts(`z${i}.prut`, z.prut, po)}</td><td>${z.typ !== "moment" ? ts(`z${i}.smer`, z.smer, SMERY) : ""}</td>
      <td>${z.typ === "spojite" ? ti(`z${i}.q1`, z.q1) : z.typ === "bodove" ? ti(`z${i}.F`, z.F) : ""}</td><td>${z.typ === "spojite" ? ti(`z${i}.q2`, z.q2, "number", 'placeholder="= q₁"') : ""}</td><td>${z.typ === "moment" ? ti(`z${i}.M`, z.M) : ""}</td>
      <td>${ti(`z${i}.a`, z.a, "number", 'placeholder="0"')}</td><td>${z.typ === "spojite" ? ti(`z${i}.b`, z.b, "number", 'placeholder="L"') : ""}</td>
      <td>${z.typ !== "moment" && "GZX".includes(z.smer) ? ti(`z${i}.prumet`, "", "checkbox", z.prumet ? "checked" : "") : ""}</td><td><button data-ta="smazZ" data-i="${i}">✕</button></td></tr>`; }).join("")}</table>`;
}
function tKombinace() {
  const K = M.kombinace, k = kombinace();
  let h = `<div class="tl"><label>Kombinace ${ts("k.rezim", K.rezim || "auto", { auto: "automaticky podle ČSN EN 1990", rucni: "jen ruční", obe: "automatické i ruční" })}</label>
    <label>MSÚ ${ts("k.rovnice", K.rovnice || "6.10ab", { "6.10ab": "(6.10a) a (6.10b)", "6.10": "(6.10)" })}</label>
    <label>${ti("k.CHAR", "", "checkbox", (K.msp || []).includes("CHAR") ? "checked" : "")} MSP charakteristická</label><label>${ti("k.CAST", "", "checkbox", (K.msp || []).includes("CAST") ? "checked" : "")} častá</label><label>${ti("k.KVAZ", "", "checkbox", (K.msp || []).includes("KVAZ") ? "checked" : "")} kvazistálá</label>
    ${K.rezim !== "auto" ? `<button data-ta="pridK">+ ruční kombinace</button>` : ""}${K.rezim !== "rucni" ? `<button data-ta="prevzitK" title="Zkopíruje automatické kombinace do ručních, kde je lze upravit">Převzít automatické do ručních</button>` : ""}</div>
    <p class="pozn">γ<sub>G</sub> = 1,35 / 1,00, γ<sub>Q</sub> = 1,50, ξ = 0,85 (ČSN EN 1990 tab. A1.2(B)); stálé stavy působí společně. Konečné průhyby dřeva a ŽB se počítají z kombinací MSP s dotvarováním (záložka Výsledky).</p>`;
  if (K.rezim !== "auto") h += `<h4>Ruční kombinace</h4><table><tr><th>č.</th><th>název</th><th>typ</th>${M.stavy.map(s => `<th>${esc(s.id)}</th>`).join("")}<th></th></tr>${(K.rucni || []).map((r, i) => `<tr><td>${ti(`r${i}.id`, r.id, "text", 'style="width:60px"')}</td><td>${ti(`r${i}.nazev`, r.nazev, "text", 'style="width:160px"')}</td>
    <td>${ts(`r${i}.typ`, r.typ, { MSU: "MSÚ", CHAR: "MSP charakt.", CAST: "MSP častá", KVAZ: "MSP kvazistálá" })}</td>${M.stavy.map(s => `<td>${ti(`r${i}.s.${s.id}`, (r.souc || {})[s.id], "number", 'style="width:60px"')}</td>`).join("")}<td><button data-ta="smazK" data-i="${i}">✕</button></td></tr>`).join("")}</table>`;
  h += `<h4>Použité kombinace (${k.length})</h4><table><tr><th>č.</th><th>typ</th><th>složení</th><th></th></tr>${k.map(c => `<tr><td>${esc(c.id)}</td><td>${esc(ZAT.TYPY[c.typ])}${c.rucni ? " (ruční)" : ""}</td><td>${esc(c.popis)}</td><td><button data-ta="ukazK" data-id="${esc(c.id)}">zobrazit</button></td></tr>`).join("")}</table>`;
  return h;
}
function tVysledky() {
  const st = [["reakce", "Reakce"], ["sily", "Vnitřní síly – extrémy"], ["posuny", "Posuny styčníků"], ["fin", "Konečné průhyby (MSP)"], ["prubeh", "Průběh na prutu"]];
  let h = `<div class="tl">${st.map(([k, t]) => `<button data-ta="vysTab" data-k="${k}" class="${ui.vysTab === k ? "on" : ""}">${t}</button>`).join("")}<span class="pozn">Zdroj: <b>${esc((zdrojePopis().find(q => q[0] === ui.zdroj) || ["", ""])[1])}</b> (volba v pásu Zobrazit)</span></div>`;
  if (chyba) return h + `<p class="bad">${esc(chyba)}</p>`;
  if (!V) return h + `<p class="pozn">Model zatím nelze spočítat.</p>`;
  return h + ({ reakce: vReakce, sily: vSily, posuny: vPosuny, fin: vFin, prubeh: vPrubeh }[ui.vysTab] || vReakce)();
}
function vReakce() {
  const dt = prubehy(ui.zdroj); if (!dt) return "";
  let sx = 0, sz = 0; const rows = M.podpory.map(pd => { const i = V.D.iu.get(String(pd.uzel)); if (i === undefined) return "";
    if (dt.typ === "jeden") { sx += dt.r.R[3 * i]; sz += dt.r.R[3 * i + 1]; return `<tr><td class="c">${esc(pd.uzel)}</td>${[0, 1, 2].map(k => `<td class="c">${V.fix[3 * i + k] || V.pruz[3 * i + k] ? fmt(dt.r.R[3 * i + k]) : ""}</td>`).join("")}</tr>`; }
    return `<tr><td class="c">${esc(pd.uzel)}</td>${[0, 1, 2].map(k => `<td class="c">${V.fix[3 * i + k] || V.pruz[3 * i + k] ? `${fmt(dt.Rmax[3 * i + k])} / ${fmt(dt.Rmin[3 * i + k])}` : ""}</td>`).join("")}</tr>`; }).join("");
  return `<table><tr><th>styčník</th><th>R<sub>x</sub> [kN]</th><th>R<sub>z</sub> [kN]</th><th>M<sub>y</sub> [kNm]</th></tr>${rows}${dt.typ === "jeden" ? `<tr><td>Σ</td><td class="c">${fmt(sx)}</td><td class="c">${fmt(sz)}</td><td></td></tr>` : ""}</table>
  <p class="pozn">${dt.typ === "jeden" ? "Reakce kladně ve směru os X (doprava) a Z (nahoru), moment proti směru hodinových ručiček." : "Obálka: max / min."}</p>`;
}
function extremy(dt, j) {
  const s = dt.typ === "jeden" ? [dt.pruty[j], dt.pruty[j]] : [dt.pruty[j].max, dt.pruty[j].min];
  const o = {}; for (const k of ["N", "V", "M", "w"]) { let ix = 0, in_ = 0; s[0].forEach((b, i) => { if (b[k] > s[0][ix][k]) ix = i; }); s[1].forEach((b, i) => { if (b[k] < s[1][in_][k]) in_ = i; });
    o[k] = { max: s[0][ix][k], xmax: s[0][ix].x, min: s[1][in_][k], xmin: s[1][in_].x, kmax: dt.typ === "obal" ? dt.pruty[j].kmx[ix]?.[k] : "", kmin: dt.typ === "obal" ? dt.pruty[j].kmn[in_]?.[k] : "" }; }
  return o;
}
function vSily() {
  const dt = prubehy(ui.zdroj); if (!dt) return ""; const ob = dt.typ === "obal";
  const c = (e, k, d = 2, f = 1) => `<td class="c">${fmt(e[k].max * f, d)}${ob && e[k].kmax ? ` <small>${esc(e[k].kmax)}</small>` : ""}</td><td class="c">${fmt(e[k].min * f, d)}${ob && e[k].kmin ? ` <small>${esc(e[k].kmin)}</small>` : ""}</td>`;
  return `<table><tr><th rowspan="2">prut</th><th rowspan="2">průřez</th><th rowspan="2">L [m]</th><th colspan="2">N [kN]</th><th colspan="2">V [kN]</th><th colspan="2">M [kNm]</th><th colspan="2">w lokální [mm]</th></tr>
    <tr><th>max</th><th>min</th><th>max</th><th>min</th><th>max</th><th>min</th><th>max</th><th>min</th></tr>${M.pruty.map((p, j) => { const e = extremy(dt, j);
      return `<tr><td class="c">${esc(p.id)}</td><td>${esc(p.prurez)}</td><td class="c">${fmt(delka(p), 3)}</td>${c(e, "N")}${c(e, "V")}${c(e, "M")}${c(e, "w", 1, 1000)}</tr>`; }).join("")}</table>
    ${ob ? `<p class="pozn">Malým písmem kombinace, ve které extrém nastává. Obálka ${dt.n} kombinací.</p>` : ""}`;
}
function vPosuny() {
  const dt = prubehy(ui.zdroj); if (!dt) return "";
  return `<table><tr><th>styčník</th><th>u<sub>x</sub> [mm]</th><th>u<sub>z</sub> [mm]</th><th>φ<sub>y</sub> [mrad]</th></tr>${M.uzly.map(u => { const i = V.D.iu.get(String(u.id));
    return dt.typ === "jeden" ? `<tr><td class="c">${esc(u.id)}</td><td class="c">${fmt(dt.r.d[3 * i] * 1000)}</td><td class="c">${fmt(dt.r.d[3 * i + 1] * 1000)}</td><td class="c">${V.volne.includes(i) ? "–" : fmt(dt.r.d[3 * i + 2] * 1000, 3)}</td></tr>`
      : `<tr><td class="c">${esc(u.id)}</td>${[0, 1].map(k => `<td class="c">${fmt(dt.dmax[3 * i + k] * 1000)} / ${fmt(dt.dmin[3 * i + k] * 1000)}</td>`).join("")}<td class="c">${fmt(dt.dmax[3 * i + 2] * 1000, 3)} / ${fmt(dt.dmin[3 * i + 2] * 1000, 3)}</td></tr>`; }).join("")}</table>`;
}
function vFin() {
  const f = konecne(ui.zdroj), ks = finZdroj(ui.zdroj); if (!f) return `<p class="pozn">Nejsou zadány kombinace MSP.</p>`; if (f.chyba) return `<p class="bad">${esc(f.chyba)}</p>`;
  const n = M.nastaveni, li = n.limInst || 300, lf = n.limFin || 250;
  return `<p class="pozn">${ks.length === 1 ? `Kombinace ${esc(ks[0].id)}: ${esc(ks[0].popis)}` : `Nejnepříznivější z ${ks.length} kombinací ${esc(ZAT.TYPY[ks[0].typ])}`}. Průhyb kolmo k prutu, měřený od spojnice jeho konců. Třída provozu ${n.tridaProvozu || 1}.
    w<sub>inst</sub> – okamžitý průhyb celé kombinace, w<sub>fin</sub> = w<sub>1</sub> + w<sub>2</sub> + w<sub>3</sub> (ČSN EN 1995-1-1:2026, 9.2; u ŽB s trhlinami a dotvarováním podle ČSN EN 1992-1-1 ed. 3, 9.3.4).</p>
  ${f.r.varovani.length ? `<p class="bad">${esc(f.r.varovani.join("; "))}</p>` : ""}
  <table><tr><th>prut</th><th>materiál</th><th>L [m]</th><th>kombinace</th><th>w<sub>inst</sub> [mm]</th><th>L/w<sub>inst</sub></th><th>w<sub>fin</sub> [mm]</th><th>L/w<sub>fin</sub></th><th>x [m]</th><th>posudek</th></tr>${M.pruty.map(p => { const b = f.pruty[p.id]; if (!b) return "";
    const L = delka(p), wi = Math.abs(b.ri.w), wf = Math.abs(b.rel.w), ok = (wi <= L / li + 1e-9) && (wf <= L / lf + 1e-9);
    const pr = M.prurezy.find(q => q.id === p.prurez), mt = pr && M.materialy.find(m => m.id === pr.material);
    return `<tr><td class="c">${esc(p.id)}</td><td>${esc(mt ? (mt.katalog || mt.id) : "")}</td><td class="c">${fmt(L, 3)}</td><td>${esc(b.k.id)}</td><td class="c">${fmt(b.ri.w * 1000, 1)}</td><td class="c">${wi > 1e-9 ? Math.round(L / wi) : "∞"}</td>
      <td class="c"><b>${fmt(b.rel.w * 1000, 1)}</b></td><td class="c">${wf > 1e-9 ? Math.round(L / wf) : "∞"}</td><td class="c">${fmt(b.rel.x, 2)}</td><td class="${ok ? "ok" : "bad"}">${ok ? "vyhovuje" : "nevyhovuje"} (L/${li}, L/${lf})</td></tr>`; }).join("")}</table>`;
}
function vPrubeh() {
  const p1 = [...ui.sel.pruty][0], j = M.pruty.findIndex(p => String(p.id) === p1);
  if (j < 0) return `<p class="pozn">Vyberte prut v kresbě.</p>`;
  const dt = prubehy(ui.zdroj); if (!dt) return "";
  const s = dt.typ === "jeden" ? dt.pruty[j].map(b => ({ x: b.x, N: [b.N], V: [b.V], M: [b.M], w: [b.w] })) : dt.pruty[j].max.map((b, i) => { const m = dt.pruty[j].min[i]; return { x: b.x, N: [b.N, m.N], V: [b.V, m.V], M: [b.M, m.M], w: [b.w, m.w] }; });
  const c = (a, f = 1, d = 2) => `<td class="c">${a.map(v => fmt(v * f, d)).join(" / ")}</td>`;
  return `<h4>Prut ${esc(p1)} – ${dt.typ === "jeden" ? "hodnoty" : "obálka max / min"}</h4><table><tr><th>x [m]</th><th>N [kN]</th><th>V [kN]</th><th>M [kNm]</th><th>w [mm]</th></tr>${s.map(b => `<tr><td class="c">${fmt(b.x, 3)}</td>${c(b.N)}${c(b.V)}${c(b.M)}${c(b.w, 1000, 2)}</tr>`).join("")}</table>`;
}
function tabulkaZmena(t) {
  const k = t.dataset.t; if (!k) return;
  const val = t.type === "checkbox" ? t.checked : t.value;
  if (k === "aktStavT") { ui.aktStav = val; ui.strom = "zs:" + val; return vse(); }
  const m1 = k.match(/^([a-z]+)(\d+)?\.(.+)$/); if (!m1) return;
  const [, a, idx, b] = m1, i = +idx;
  zmena(m => {
    if (a === "u") { const u = m.uzly[i]; if (b === "podpora") nastavPodporu(m, u.id, val); else u[b] = cis(val); }
    else if (a === "p") { const p = m.pruty[i]; if (b === "kloubA" || b === "kloubB") p[b] = !!val; else if (b === "prurez") p[b] = val; else p[b] = isNaN(+val) ? val : +val; }
    else if (a === "pd") { const p = m.podpory[i], v = String(val).trim().toLowerCase(); p[b] = v.startsWith("pev") ? "pevne" : (v === "" || v.startsWith("vol")) ? "" : cis(v) > 0 ? cis(v) : ""; }
    else if (a === "s") { const p = m.prurezy[i]; if (["tvar", "material", "katalog"].includes(b)) { p[b] = val; if (b === "katalog" && !val) delete p.katalog; if (b === "tvar") defaultPrurez(p); } else p[b] = val === "" ? undefined : cis(val); }
    else if (a === "m") { const mm = m.materialy[i]; if (b === "katalog") mm.katalog = val; else if (val === "") delete mm[b]; else mm[b] = cis(val); }
    else if (a === "st") { const s = m.stavy[i]; s[b] = b === "vlastniTiha" ? !!val : val; }
    else if (a === "z") { const z = m.zatizeni[i]; if (b === "smer") z[b] = val; else if (b === "prumet") z[b] = !!val; else if (b === "uzel" || b === "prut") z[b] = isNaN(+val) ? val : +val; else z[b] = val === "" ? undefined : cis(val); }
    else if (a === "k") { const K = m.kombinace; if (b === "rezim" || b === "rovnice") K[b] = val; else { K.msp = (K.msp || []).filter(x => x !== b); if (val) K.msp.push(b); } }
    else if (a === "r") { const r = m.kombinace.rucni[i]; if (b.startsWith("s.")) { r.souc = r.souc || {}; const s = b.slice(2); if (val === "") delete r.souc[s]; else r.souc[s] = cis(val); } else r[b] = val; }
  });
}
function defaultPrurez(p) {
  const D = { obdelnik: { b: 100, h: 200 }, I: { katalog: "IPE 200" }, T: { b: 600, h: 400, tf: 120, tw: 200 }, kruh: { d: 200 }, trubka: { d: 159, t: 6 }, jakl: { h: 120, b: 80, t: 5 }, obecny: { A: 10000, Iy: 1e8, h: 200 } }[p.tvar] || {};
  for (const [k, v] of Object.entries(D)) if (p[k] === undefined || p[k] === "") p[k] = v;
}
function tabulkaAkce(t) {
  const ak = t.dataset.ta; if (!ak) return;
  const id = t.dataset.id;
  switch (ak) {
    case "pridUzel": return zmena(m => { const l = m.uzly[m.uzly.length - 1]; m.uzly.push({ id: dalsiId(m.uzly), x: l ? l.x + 1 : 0, z: l ? l.z : 0 }); });
    case "vyberUzel": return vyber("uzel", id);
    case "vyberPrut": return vyber("prut", id);
    case "pridPrz": return zmena(m => { const mat = t.dataset.t === "I" || t.dataset.t === "jakl" || t.dataset.t === "trubka" ? (m.materialy.find(x => MAT.normuj(x).druh === "ocel") || null) : t.dataset.t === "T" ? (m.materialy.find(x => MAT.normuj(x).druh === "beton") || null) : null;
      let mid = mat ? mat.id : m.materialy[0].id;
      if (!mat && (t.dataset.t === "I" || t.dataset.t === "jakl")) { mid = dalsiId(m.materialy, "M"); m.materialy.push({ id: mid, katalog: "S235" }); }
      if (!mat && t.dataset.t === "T") { mid = dalsiId(m.materialy, "M"); m.materialy.push({ id: mid, katalog: "C25/30" }); }
      const p = { id: dalsiId(m.prurezy, "P"), tvar: t.dataset.t, material: mid }; defaultPrurez(p); m.prurezy.push(p); ui.strom = "prz:" + p.id; });
    case "przDetail": ui.strom = "prz:" + id; vyber(null); return vse();
    case "matDetail": ui.strom = "mat:" + id; vyber(null); return vse();
    case "pridMat": return zmena(m => { const mm = { id: dalsiId(m.materialy, "M"), katalog: t.dataset.k }; m.materialy.push(mm); ui.strom = "mat:" + mm.id; });
    case "pridStav": return zmena(m => { const s = { id: dalsiId(m.stavy, "ZS"), nazev: "", kategorie: "uz-A" }; m.stavy.push(s); ui.aktStav = s.id; });
    case "stavAkt": ui.aktStav = id; ui.strom = "zs:" + id; return vse();
    case "pridZ": { const tt = t.dataset.t, p0 = [...ui.sel.pruty][0] || (M.pruty[0] || {}).id, u0 = [...ui.sel.uzly][0] || (M.uzly[0] || {}).id; const num = v => isNaN(+v) ? v : +v;
      return zmena(m => m.zatizeni.push(tt === "uzel" ? { stav: ui.aktStav, typ: "uzel", uzel: num(u0), Fx: 0, Fz: -hodnotaZat(), My: 0 } : tt === "spojite" ? { stav: ui.aktStav, typ: "spojite", prut: num(p0), smer: "G", q1: hodnotaZat() }
        : tt === "bodove" ? { stav: ui.aktStav, typ: "bodove", prut: num(p0), smer: "G", F: hodnotaZat(), a: 0 } : { stav: ui.aktStav, typ: "moment", prut: num(p0), M: hodnotaZat(), a: 0 })); }
    case "smazZ": return zmena(m => m.zatizeni.splice(+t.dataset.i, 1));
    case "pridK": return zmena(m => { const r = m.kombinace.rucni = m.kombinace.rucni || []; r.push({ id: dalsiId(r, "R"), nazev: "", typ: "MSU", souc: Object.fromEntries(m.stavy.map(s => [s.id, 1])) }); });
    case "smazK": return zmena(m => m.kombinace.rucni.splice(+t.dataset.i, 1));
    case "prevzitK": return zmena(m => { const k = kombinace(); m.kombinace.rucni = k.filter(c => !c.rucni).map(c => ({ id: "R" + c.id, nazev: c.nazev, typ: c.typ, souc: Object.assign({}, c.souc) })); m.kombinace.rezim = "rucni"; });
    case "ukazK": ui.zdroj = "K:" + id; if (ui.vel === "model") nastavVel("M"); return vse();
    case "vysTab": ui.vysTab = t.dataset.k; return vse();
  }
}

/* ====================== ŠABLONY ====================== */
function dialog(html, ok) {
  const d = $("dlg"); $("dlgForm").innerHTML = html + `<div class="tl"><button value="cancel">Zrušit</button><button value="ok" class="on">OK</button></div>`;
  d.onclose = () => { if (d.returnValue === "ok") ok(new FormData($("dlgForm"))); }; d.showModal();
}
function sablona(typ) {
  const przOpt = `<select name="prz">${M.prurezy.map(p => `<option value="${esc(p.id)}">${esc(p.id)} – ${esc((() => { try { return PRU.vlastnosti(p).popis; } catch (e) { return ""; } })())}</option>`).join("")}</select>`;
  const pozn = `<p class="pozn">Šablona nahradí geometrii, podpory a zatížení aktuálního modelu (materiály, průřezy a zatěžovací stavy zůstanou). Krok lze vrátit tlačítkem ↶.</p>`;
  if (typ === "nosnik") dialog(`<h3>Spojitý nosník</h3><div class="pole"><label>délky polí [m]</label><input name="pole" value="4; 4,5"><label>převislý konec vlevo / vpravo [m]</label><span><input name="kl" value="0" style="width:60px"> <input name="kp" value="0" style="width:60px"></span>
      <label>průřez</label>${przOpt}<label>krajní podpory</label><select name="kraj"><option value="kl">kloubové</option><option value="vl">vetknutí vlevo</option><option value="vv">vetknutí oboustranné</option></select><label>zatížení q [kN/m] ↓ (aktuální stav)</label><input name="q" value="${hodnotaZat()}"></div>${pozn}`,
    f => zmena(m => { const L = String(f.get("pole")).split(/[;\s]+/).map(cis).filter(v => v > 0), kl = cis(f.get("kl")), kp = cis(f.get("kp")), q = cis(f.get("q")), pz = f.get("prz"), kraj = f.get("kraj");
      const xs = []; let x = 0; if (kl > 0) { xs.push(0); x = kl; } xs.push(x); for (const l of L) { x += l; xs.push(x); } if (kp > 0) xs.push(x + kp);
      m.uzly = xs.map((x, i) => ({ id: i + 1, x: Math.round(x * 1e6) / 1e6, z: 0 })); m.pruty = xs.slice(1).map((_, i) => ({ id: i + 1, a: i + 1, b: i + 2, prurez: pz }));
      const i0 = kl > 0 ? 1 : 0, i1 = i0 + L.length; m.podpory = [];
      for (let i = i0; i <= i1; i++) m.podpory.push({ uzel: i + 1, ux: i === i0 ? "pevne" : "", uz: "pevne", ry: (i === i0 && kraj !== "kl") || (i === i1 && kraj === "vv") ? "pevne" : "" });
      m.zatizeni = q ? m.pruty.map(p => ({ stav: ui.aktStav, typ: "spojite", prut: p.id, smer: "G", q1: q })) : []; ui.pohled = null; }));
  if (typ === "ram") dialog(`<h3>Rovinný rám</h3><div class="pole"><label>rozpětí polí [m]</label><input name="pole" value="6"><label>výšky podlaží [m]</label><input name="vysky" value="3"><label>patky</label><select name="paty"><option value="vetk">vetknuté</option><option value="pin">kloubové</option></select>
      <label>průřez sloupů</label>${przOpt.replace('name="prz"', 'name="przS"')}<label>průřez příčlí</label>${przOpt}<label>q na příčle [kN/m] ↓</label><input name="q" value="${hodnotaZat()}"></div>${pozn}`,
    f => zmena(m => { const L = String(f.get("pole")).split(/[;\s]+/).map(cis).filter(v => v > 0), H = String(f.get("vysky")).split(/[;\s]+/).map(cis).filter(v => v > 0), q = cis(f.get("q"));
      const xs = [0]; for (const l of L) xs.push(xs[xs.length - 1] + l); const zs = [0]; for (const h of H) zs.push(zs[zs.length - 1] + h);
      m.uzly = []; const id = (i, k) => k * xs.length + i + 1; zs.forEach((z, k) => xs.forEach((x, i) => m.uzly.push({ id: id(i, k), x, z })));
      m.pruty = []; let n = 1;
      for (let k = 0; k < H.length; k++) for (let i = 0; i < xs.length; i++) m.pruty.push({ id: n++, a: id(i, k), b: id(i, k + 1), prurez: f.get("przS") });
      for (let k = 1; k < zs.length; k++) for (let i = 0; i < L.length; i++) m.pruty.push({ id: n++, a: id(i, k), b: id(i + 1, k), prurez: f.get("prz"), _pricle: true });
      m.podpory = xs.map((_, i) => ({ uzel: id(i, 0), ux: "pevne", uz: "pevne", ry: f.get("paty") === "vetk" ? "pevne" : "" }));
      m.zatizeni = q ? m.pruty.filter(p => p._pricle).map(p => ({ stav: ui.aktStav, typ: "spojite", prut: p.id, smer: "G", q1: q })) : [];
      for (const p of m.pruty) delete p._pricle; ui.pohled = null; }));
  if (typ === "vaznik") dialog(`<h3>Sedlový příhradový vazník</h3><div class="pole"><label>rozpětí [m]</label><input name="L" value="10"><label>sklon střechy [°]</label><input name="sklon" value="25"><label>počet polí spodního pásu (sudý)</label><input name="n" value="4">
      <label>průřez pásů</label>${przOpt}<label>průřez diagonál</label>${przOpt.replace('name="prz"', 'name="przD"')}<label>q na horní pás [kN/m] ↓ (na průmět)</label><input name="q" value="${hodnotaZat()}"></div>
      <p class="pozn">Pásy jsou průběžné (tuhé ve styčnících), diagonály a svislice kloubově připojené.</p>${pozn}`,
    f => zmena(m => { const L = cis(f.get("L")), a = cis(f.get("sklon")) * Math.PI / 180, n = Math.max(2, Math.round(cis(f.get("n")) / 2) * 2), q = cis(f.get("q")), d = L / n, H = L / 2 * Math.tan(a);
      m.uzly = []; for (let i = 0; i <= n; i++) m.uzly.push({ id: i + 1, x: Math.round(d * i * 1e6) / 1e6, z: 0 });
      for (let i = 1; i < n; i++) m.uzly.push({ id: n + 1 + i, x: Math.round(d * i * 1e6) / 1e6, z: Math.round((i <= n / 2 ? i : n - i) * d * Math.tan(a) * 1e6) / 1e6 });
      const hor = i => i === 0 ? 1 : i === n ? n + 1 : n + 1 + i; m.pruty = []; let k = 1; const P = (a, b, pz, kl) => m.pruty.push({ id: k++, a, b, prurez: pz, kloubA: !!kl, kloubB: !!kl });
      for (let i = 0; i < n; i++) P(i + 1, i + 2, f.get("prz"));
      for (let i = 0; i < n; i++) P(hor(i), hor(i + 1), f.get("prz"));
      for (let i = 1; i < n; i++) P(i + 1, hor(i), f.get("przD"), true);
      for (let i = 1; i < n / 2; i++) { P(i + 1, hor(i + 1), f.get("przD"), true); P(n + 1 - i, hor(n - i - 1), f.get("przD"), true); }
      m.podpory = [{ uzel: 1, ux: "pevne", uz: "pevne", ry: "" }, { uzel: n + 1, ux: "", uz: "pevne", ry: "" }];
      const horni = m.pruty.slice(n, 2 * n); m.zatizeni = q ? horni.map(p => ({ stav: ui.aktStav, typ: "spojite", prut: p.id, smer: "G", q1: q, prumet: true })) : []; ui.pohled = null; void H; }));
}

/* ====================== SOUBOR .skr ====================== */
let skmHandle = null, skmNazev = "";
function skmData() { return Object.assign({}, M, { format: "statika-model", fmt: SKM_FMT, program: "Prutové konstrukce 2D", verze: APP_VER, ulozeno: new Date().toISOString() }); }
function skmJmeno() { return `${(M.hlavicka && (M.hlavicka.objekt || M.hlavicka.stavba) || "model").replace(/[^\p{L}\p{N}]+/gu, "_").replace(/^_+|_+$/g, "").slice(0, 80) || "model"}.skr`; }
function skmStav() { $("soubor").textContent = skmNazev ? `soubor: ${skmNazev}` : ""; }
function hlaska(t, bad) { const e = $("hlaska"); e.textContent = t || ""; e.className = bad ? "chyba" : ""; if (t && !bad) setTimeout(() => { if (e.textContent === t) e.textContent = ""; }, 5000); }
async function skmUloz(jako) {
  const txt = JSON.stringify(skmData(), null, 1), nm = skmNazev || skmJmeno();
  if (window.showSaveFilePicker) {
    try { if (jako || !skmHandle) skmHandle = await showSaveFilePicker({ suggestedName: nm, types: [{ description: "Soubor Statika (.skr)", accept: { [SKM_MIME]: [".skr"] } }] });
      const w = await skmHandle.createWritable(); await w.write(new Blob([txt], { type: SKM_MIME })); await w.close(); skmNazev = skmHandle.name; skmStav(); hlaska(`Uloženo do souboru ${skmNazev}.`); return; }
    catch (e) { if (e && e.name === "AbortError") return; skmHandle = null; }
  }
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([txt], { type: SKM_MIME })); a.download = jako ? skmJmeno() : nm; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000); skmNazev = a.download; skmStav(); hlaska(`Soubor ${a.download} byl stažen.`);
}
function skmNacti(text, jmeno, handle) {
  let d; try { d = JSON.parse(text); } catch (e) { return hlaska(`Soubor ${jmeno} nelze otevřít – není to model.`, true); }
  if (d.format !== "statika-model") {
    if (window.StatikaPredani && StatikaPredani.program(text)) { hlaska(`Soubor ${jmeno} je posudek – otevírám ho v programu Spoje dřevěných konstrukcí.`); StatikaPredani.predej(text, jmeno, handle, "../../"); return; }
    return hlaska(`Soubor ${jmeno} není soubor programu Statika.`, true); }
  undo.push(JSON.stringify(M)); M = normalizuj(d); verze++; ui.pohled = null; ui.sel.uzly.clear(); ui.sel.pruty.clear(); ui.aktStav = (M.stavy[0] || {}).id; ui.zdroj = "";
  skmHandle = handle || null; skmNazev = jmeno; skmStav(); ulozLokalne(); prepocet(); vse();
  if (d.verze > APP_VER) hlaska(`Soubor byl uložen v novější verzi programu (v${d.verze}), některé údaje se nemusí načíst.`, true); else hlaska(`Otevřen ${jmeno}.`);
}
function normalizuj(d) { const m = Object.assign(prazdnyModel(), d); m.nastaveni = Object.assign(prazdnyModel().nastaveni, d.nastaveni || {}); m.kombinace = Object.assign(prazdnyModel().kombinace, d.kombinace || {}); m.hlavicka = Object.assign(prazdnyModel().hlavicka, d.hlavicka || {}); return m; }
async function skmOtevri() {
  if (window.showOpenFilePicker) { try { const [h] = await showOpenFilePicker({ types: [{ description: "Soubor Statika (.skr)", accept: { [SKM_MIME]: [".skr"], "application/json": [".json"] } }] });
      const f = await h.getFile(); skmNacti(await f.text(), f.name, h); return; } catch (e) { if (e && e.name === "AbortError") return; } }
  $("b_load").click();
}

/* ====================== PROTOKOL ====================== */
function protokol() {
  const ch = (n, t, on = true) => `<label class="ch"><input type="checkbox" name="${n}" ${on ? "checked" : ""}> ${t}</label>`;
  dialog(`<h3>Protokol výpočtu</h3>${ch("model", "Model – schéma, styčníky, pruty, podpory")}${ch("prurezy", "Průřezy a materiály")}${ch("zat", "Zatěžovací stavy a zatížení (schémata)")}${ch("komb", "Kombinace")}
    ${ch("msu", "Obálka MSÚ – M, V, N a reakce")}${ch("ext", "Extrémy vnitřních sil na prutech")}${ch("def", "Deformace – obálka MSP charakteristické")}${ch("fin", "Konečné průhyby (dotvarování)")}${ch("stavy", "Výsledky jednotlivých zatěžovacích stavů", false)}
    <p class="pozn">Otevře se tisk prohlížeče – zvolte tiskárnu nebo „Uložit jako PDF“.</p>`, f => {
    const o = Object.fromEntries(["model", "prurezy", "zat", "komb", "msu", "ext", "def", "fin", "stavy"].map(k => [k, f.get(k) === "on"]));
    $("tisk").innerHTML = protokolHtml(o); setTimeout(() => window.print(), 100); });
}
function protokolHtml(o) {
  const hl = M.hlavicka || {}, W = 700, H = 300, obr = (vel, zdroj, stav, tit) => `<div class="obr"><h3>${esc(tit)}</h3>${kresli({ w: W, h: H, vel, zdroj, stav, meritko: 1, tisk: true })}</div>`;
  const tab = (hlav, rows) => `<table><tr>${hlav.map(h => `<th>${h}</th>`).join("")}</tr>${rows.map(r => `<tr>${r.map(c => `<td${typeof c === "number" ? ' class="c"' : ""}>${typeof c === "number" ? fmt(c, Number.isInteger(c) ? 0 : Math.abs(c) >= 100 ? 1 : 3) : esc(c)}</td>`).join("")}</tr>`).join("")}</table>`;
  const druhy = new Set(M.materialy.map(m => MAT.normuj(m).druh));
  const normy = ["ČSN EN 1990"].concat(druhy.has("drevo") ? ["ČSN EN 1995-1-1:2026"] : [], druhy.has("beton") ? ["ČSN EN 1992-1-1 ed. 3"] : [], druhy.has("ocel") ? ["ČSN EN 1993-1-1"] : []);
  let h = `<h1>Statický výpočet – prutová konstrukce 2D</h1><div class="hlav"><div>Stavba: <b>${esc(hl.stavba || "–")}</b></div><div>Objekt / část: <b>${esc(hl.objekt || "–")}</b></div>
    <div>Vypracoval: <b>${esc(hl.autor || "–")}</b></div><div>Datum: <b>${hl.datum ? new Date(hl.datum).toLocaleDateString("cs-CZ") : "–"}</b></div><div>Norma: <b>${normy.join(", ")}</b></div><div>Program: Statika – Prutové konstrukce 2D v${APP_VER}</div></div>`;
  h += `<p class="pozn">Lineární statika rovinné prutové soustavy, přímá metoda tuhostí${M.nastaveni.smyk === false ? "" : " se smykovou deformací"}. Osy X doprava, Z nahoru; kladný moment táhne vlákna na straně −z prutu (spodní u vodorovných prutů), N kladná v tahu.</p>`;
  if (chyba || !V) return h + `<p><b>Výpočet nelze provést: ${esc(chyba || "model není úplný")}</b></p>`;
  if (o.model) { h += `<h2>Model</h2>` + obr("model", "", null, "Schéma konstrukce");
    h += tab(["styčník", "X [m]", "Z [m]", "podpora"], M.uzly.map(u => [String(u.id), u.x, u.z, PODPORY[typPodpory(podporaUzlu(u.id))] || ""]));
    h += tab(["prut", "a", "b", "L [m]", "průřez", "klouby"], M.pruty.map(p => [String(p.id), String(p.a), String(p.b), delka(p), p.prurez, [p.kloubA ? "a" : "", p.kloubB ? "b" : ""].filter(Boolean).join(", ") || "–"])); }
  if (o.prurezy) { h += `<h2>Průřezy a materiály</h2>` + tab(["průřez", "tvar", "materiál", "A [cm²]", "Iy [cm⁴]", "Avz [cm²]"], M.prurezy.map(p => { const v = PRU.vlastnosti(p); return [p.id, v.popis, p.material, v.A / 100, v.Iy / 1e4, v.Avz / 100]; }));
    h += tab(["materiál", "třída", "E [MPa]", "G [MPa]", "γ [kN/m³]", "zdroj"], M.materialy.map(m => { const n = MAT.normuj(m); return [m.id, m.katalog || "vlastní", n.E, n.G, n.gama, n.zdroj || ""]; })); }
  if (o.zat) { h += `<h2>Zatěžovací stavy</h2>` + tab(["stav", "název", "kategorie", "vlastní tíha"], M.stavy.map(s => [s.id, s.nazev || "", (ZAT.KATEGORIE[s.kategorie] || {}).nazev || "", s.vlastniTiha ? "ano" : "ne"]));
    for (const s of M.stavy) h += obr("model", "", s.id, `${s.id} – ${s.nazev || ""}`); }
  if (o.komb) { const k = kombinace(); h += `<h2>Kombinace</h2><p class="pozn">${M.kombinace.rezim === "rucni" ? "Ruční kombinace." : `Podle ČSN EN 1990, MSÚ rovnice ${M.kombinace.rovnice === "6.10" ? "(6.10)" : "(6.10a) a (6.10b)"}, γG = 1,35/1,00, γQ = 1,5, ξ = 0,85.`}</p>` + tab(["č.", "typ", "složení"], k.map(c => [c.id, ZAT.TYPY[c.typ], c.popis])); }
  const msu = kombObalky("MSU").length ? "OB:MSU" : M.stavy.length ? "ZS:" + M.stavy[0].id : "";
  if (o.msu && msu) { h += `<h2>Výsledky – ${msu === "OB:MSU" ? "obálka MSÚ" : msu}</h2>` + obr("M", msu, null, "Ohybové momenty M [kNm]") + obr("V", msu, null, "Posouvající síly V [kN]") + obr("N", msu, null, "Normálové síly N [kN]") + obr("R", msu, null, "Reakce [kN]");
    const z0 = ui.zdroj; ui.zdroj = msu; h += `<h3>Reakce</h3>` + vReakce().replace(/<p class="pozn">.*<\/p>/, ""); ui.zdroj = z0; }
  if (o.ext && msu) { const z0 = ui.zdroj; ui.zdroj = msu; h += `<h3>Extrémy vnitřních sil</h3>` + vSily(); ui.zdroj = z0; }
  if (o.def) { const z = kombObalky("CHAR").length ? "OB:CHAR" : msu; if (z) h += `<h2>Deformace</h2>` + obr("def", z, null, z === "OB:CHAR" ? "Obálka MSP charakteristické – průhyby kolmo k prutům [mm]" : "Deformace"); }
  if (o.fin) { const z0 = ui.zdroj; ui.zdroj = kombObalky("CHAR").length ? "OB:CHAR" : "OB:KVAZ"; h += `<h2>Konečné průhyby</h2>` + obr("fin", ui.zdroj, null, "Konečný průhyb w_fin (plně) a okamžitý w_inst (čárkovaně)") + vFin(); ui.zdroj = z0; }
  if (o.stavy) for (const s of M.stavy) h += `<h2>Stav ${esc(s.id)} – ${esc(s.nazev || "")}</h2>` + obr("M", "ZS:" + s.id, null, "M [kNm]") + obr("V", "ZS:" + s.id, null, "V [kN]") + obr("N", "ZS:" + s.id, null, "N [kN]");
  return h.replace(/<button[^>]*>.*?<\/button>/g, "");
}

/* ====================== CELEK ====================== */
function nastavVel(v) { ui.vel = v; document.querySelectorAll("#velicina button").forEach(b => b.classList.toggle("on", b.dataset.vel === v)); }
function nastavNastroj(n) { ui.nastroj = n; ui.prutStart = null; document.querySelectorAll("[data-nastroj]").forEach(b => b.classList.toggle("on", b.dataset.nastroj === n));
  if (n.startsWith("zat") && ui.vel !== "model") nastavVel("model");
  $("zatJedn").textContent = n === "zatSpoj" ? "kN/m" : "kN"; prekresli(); }
function vybery() {
  const s = $("aktStav"); if (!M.stavy.some(x => String(x.id) === String(ui.aktStav))) ui.aktStav = (M.stavy[0] || {}).id;
  s.innerHTML = M.stavy.map(x => `<option value="${esc(x.id)}" ${String(x.id) === String(ui.aktStav) ? "selected" : ""}>${esc(x.id)} – ${esc(x.nazev || "")}</option>`).join("");
  const z = zdrojePopis(); if (!z.some(q => q[0] === ui.zdroj)) ui.zdroj = (z.find(q => q[0] === "OB:MSU") || z[0] || [""])[0];
  let h = "", g = ""; for (const [k, t, sk] of z) { if (sk !== g) { if (g) h += "</optgroup>"; h += `<optgroup label="${esc(sk)}">`; g = sk; } h += `<option value="${esc(k)}" ${k === ui.zdroj ? "selected" : ""}>${esc(t.length > 90 ? t.slice(0, 88) + "…" : t)}</option>`; }
  $("zdroj").innerHTML = h + (g ? "</optgroup>" : "");
}
function vse() { vybery(); strom(); vlastnosti(); tabulka(); prekresli(); hlaska(chyba ? "Chyba výpočtu: " + chyba : "", !!chyba); }

function init() {
  let ulozeny = null; try { ulozeny = JSON.parse(localStorage.getItem("statika-pruty2d") || "null"); } catch (e) {}
  M = ulozeny && ulozeny.format === "statika-model" ? normalizuj(ulozeny) : prikladModel();
  ui.aktStav = (M.stavy[0] || {}).id;
  try { Object.assign(ui.prich, JSON.parse(localStorage.getItem("statika-pruty2d-prich") || "{}")); } catch (e) {}
  prepocet();
  initPlocha();
  document.querySelectorAll("[data-nastroj]").forEach(b => b.onclick = () => nastavNastroj(b.dataset.nastroj));
  document.querySelectorAll("#velicina button").forEach(b => b.onclick = () => { nastavVel(b.dataset.vel); if (b.dataset.vel !== "model" && ui.nastroj.startsWith("zat")) nastavNastroj("vyber"); vse(); });
  document.querySelectorAll("[data-sabl]").forEach(b => b.onclick = () => sablona(b.dataset.sabl));
  $("aktStav").onchange = e => { ui.aktStav = e.target.value; ui.strom = "zs:" + ui.aktStav; vse(); };
  $("zdroj").onchange = e => { ui.zdroj = e.target.value; if (ui.vel === "model") nastavVel("M"); vse(); };
  $("meritko").oninput = e => { ui.meritko = +e.target.value; prekresli(); };
  $("rastr").onchange = () => prekresli();
  $("b_fit").onclick = () => { ui.pohled = null; prekresli(); };
  $("b_zpet").onclick = zpet; $("b_vpred").onclick = vpred;
  $("b_novy").onclick = () => { if (!confirm("Začít nový prázdný model? Neuložené změny lze vrátit tlačítkem ↶.")) return; undo.push(JSON.stringify(M)); M = prazdnyModel(); verze++; skmHandle = null; skmNazev = ""; skmStav(); ui.pohled = null; ui.aktStav = "ZS1"; ulozLokalne(); prepocet(); nastavVel("model"); nastavNastroj("prut"); vse(); };
  $("b_open").onclick = skmOtevri; $("b_ulozit").onclick = () => skmUloz(false); $("b_ulozitjako").onclick = () => skmUloz(true); $("b_tisk").onclick = protokol;
  $("b_load").onchange = e => { const f = e.target.files[0]; if (!f) return; f.text().then(t => skmNacti(t, f.name, null)); e.target.value = ""; };
  if ("launchQueue" in window) launchQueue.setConsumer(async p => { if (!p.files || !p.files.length) return; const h = p.files[0], f = await h.getFile(); skmNacti(await f.text(), f.name, h); });
  if (/[?&]soubor=1/.test(location.search) && window.StatikaPredani) StatikaPredani.vezmi().then(v => { history.replaceState(null, "", location.pathname); if (v) skmNacti(v.text, v.jmeno, v.handle); });
  $("strom").onclick = e => { const u = e.target.closest(".uz"); if (u) stromKlik(u.dataset.k); };
  $("vlastnosti").addEventListener("change", e => vlastnostiZmena(e.target));
  $("vlastnosti").addEventListener("click", e => { const b = e.target.closest("[data-akce]"); if (b) vlastnostiAkce(b); });
  $("tabulka").addEventListener("change", e => { const t = e.target; requestAnimationFrame(() => tabulkaZmena(t)); });
  $("tabulka").addEventListener("click", e => { const b = e.target.closest("[data-ta]"); if (b) { e.preventDefault(); tabulkaAkce(b); } });
  $("taby").onclick = e => { const b = e.target.closest("[data-tab]"); if (b) { ui.tab = b.dataset.tab; tabulka(); } };
  /* změna výšky dolního panelu */
  $("dolni").addEventListener("pointerdown", e => { const r = $("dolni").getBoundingClientRect(); if (e.clientY - r.top > 5) return;
    const y0 = e.clientY, h0 = r.height, mv = ev => { document.getElementById("app").style.setProperty("--dolni", Math.max(80, Math.min(window.innerHeight - 200, h0 - (ev.clientY - y0))) + "px"); };
    const up = () => { removeEventListener("pointermove", mv); removeEventListener("pointerup", up); }; addEventListener("pointermove", mv); addEventListener("pointerup", up); });
  addEventListener("keydown", e => {
    const vInputu = /INPUT|SELECT|TEXTAREA/.test((document.activeElement || {}).tagName || "");
    if (e.ctrlKey || e.metaKey) { const k = e.key.toLowerCase();
      if (k === "s") { e.preventDefault(); skmUloz(e.shiftKey); } else if (k === "o") { e.preventDefault(); skmOtevri(); }
      else if (k === "z" && !vInputu) { e.preventDefault(); if (e.shiftKey) vpred(); else zpet(); } else if (k === "y" && !vInputu) { e.preventDefault(); vpred(); }
      else if (k === "a" && !vInputu) { e.preventDefault(); M.uzly.forEach(u => ui.sel.uzly.add(String(u.id))); M.pruty.forEach(p => ui.sel.pruty.add(String(p.id))); vse(); }
      else if (k === "c" && !vInputu && (ui.sel.uzly.size || ui.sel.pruty.size)) { e.preventDefault(); kopirujVyber(); } return; }
    if (vInputu) return;
    if (e.key === "Escape") { zavriMenu(); if (ui.prutStart) { ui.prutStart = null; prekresli(); kurzorInfo(); } else if (ui.nastroj !== "vyber") nastavNastroj("vyber"); else vyber(null); }
    else if (e.key === "Delete") smazVybrane();
    else if (e.key === "Home") { ui.pohled = null; prekresli(); }
    else if (e.key === "F8") { e.preventDefault(); prepniPrich("ortho"); }
    else if (e.key === "F9") { e.preventDefault(); prepniPrich("rastr"); }
    else if (e.key === " " && !e.repeat) { e.preventDefault(); ui.mezernik = true; svg().style.cursor = "grab"; }
    else if (!e.altKey && (e.key === "p" || e.key === "P")) nastavNastroj("prut");
    else if (!e.altKey && (e.key === "v" || e.key === "V")) nastavNastroj("vyber");
    else if (!e.altKey && (e.key === "u" || e.key === "U")) nastavNastroj("uzel");
  });
  addEventListener("keyup", e => { if (e.key === " ") { ui.mezernik = false; svg().style.cursor = ""; } });
  document.querySelectorAll("[data-prich]").forEach(b => b.onclick = () => prepniPrich(b.dataset.prich)); stavPrich();
  if (!M.pruty.length) nastavNastroj("prut");
  vse();
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("../../sw.js").catch(() => {});
}
init();
