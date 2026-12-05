/* Statika – jádro: KONEČNÉ PRŮHYBY (MSP)
   Dřevo – ČSN EN 1995-1-1:2026, 9.2: celkový průhyb w_tot = w1 + w2 + w3. Stálá a kvazistálá část kombinace
     (G + ψ2·Q) se počítá s tuhostí E/(1 + kdef) (w1 + w2), krátkodobá část ((1 − ψ2)·Q1 + (ψ0 − ψ2)·Qj) s E (w3).
     Pro konstrukci z jednoho druhu dřeva to dává přesně kombinace (9.3)–(9.5); pro smíšené konstrukce
     (dřevo + ocel + beton) jde o postup 9.2.3 se dvěma výpočty. kdef podle tab. 5.4 (ST, GL: 0,6 / 0,8 / 2,0).
   Železobeton – ČSN EN 1992-1-1 ed. 3, 9.3.4: křivost mezi stavem bez trhlin a s trhlinami (9.28),
     ζ = 1 − β (Mcr/M)² (9.29), β = 1,0 krátkodobé / 0,5 dlouhodobé zatížení, fct = fctm,fl (9.30),
     dotvarování efektivním modulem Ec,eff = 1,05·Ecm/(1 + φ) (9.1). Prut se rozdělí na úseky, tuhost úseků
     se iteruje (sečnová tuhost ∫|M| / ∫|κ|), takže se zohlední i přerozdělení momentů u staticky neurčitých
     konstrukcí. Smršťování se zatím neuvažuje.
   Ocel – bez dotvarování.
   Dlouhodobý průhyb = w_L(kvazistálá část, dlouhodobá tuhost) + [w_S(celá kombinace) − w_S(kvazistálá část)]
   s krátkodobou tuhostí. */
(function (root) {
  "use strict";
  const J = root.StatikaJadro || {};
  const req = n => (typeof require === "function" ? require("./" + n + ".js") : J[n]);
  const R = J.resic2d || req("resic2d"), PRU = J.prurezy || req("prurezy"), MAT = J.materialy || req("materialy"), ZAT = J.zatizeni || req("zatizeni");

  const KDEF = { 1: 0.6, 2: 0.8, 3: 2.0 };   // ST, GL – tab. 5.4

  /* ---------- železobetonový průřez ---------- */
  /** Charakteristiky ŽB průřezu pro modul Ec [MPa]: ideální bez trhlin (I) a s trhlinou (II) pro kladný i záporný moment.
      Výsledky v m⁴ a kNm. p = definice průřezu (As1/a1 dolní výztuž, As2/a2 horní, mm² a mm). */
  function zbPrurez(p, m, Ec) {
    const ps = PRU.pasy(p); if (!ps) throw new Error(`průřez ${p.id}: pro železobeton je možný obdélník, T nebo kruh`);
    const h = ps.h, Es = m.Es || 200000, ae = Es / Ec;
    const As1 = +p.As1 || 0, As2 = +p.As2 || 0, z1 = h - (+p.a1 || 0), z2 = +p.a2 || 0;
    let A = 0, S = 0; for (const q of ps.pasy) { const d = q.z1 - q.z0; A += q.b * d; S += q.b * d * (q.z0 + q.z1) / 2; }
    A += (ae - 1) * (As1 + As2); S += (ae - 1) * (As1 * z1 + As2 * z2);
    const zc = S / A; let I = 0;
    for (const q of ps.pasy) { const d = q.z1 - q.z0, zm = (q.z0 + q.z1) / 2; I += q.b * d ** 3 / 12 + q.b * d * (zm - zc) ** 2; }
    I += (ae - 1) * (As1 * (z1 - zc) ** 2 + As2 * (z2 - zc) ** 2);
    const fct = Math.max((1.6 - h / 1000) * m.fctm, m.fctm);     // (9.30)
    const trhlina = (vyz, pasy) => {   // tlačená strana nahoře (z = 0), výztuž [[As, z]]
      const tah = vyz.filter(v => v[0] > 0);
      const f = x => { let s = 0; for (const q of pasy) { if (x <= q.z0) continue; const t = Math.min(q.z1, x); s += q.b * ((x - q.z0) ** 2 - (x - t) ** 2) / 2; }
        for (const [As, z] of tah) s += (z < x ? ae - 1 : ae) * As * (x - z); return s; };
      if (!tah.some(([As, z]) => z > h / 2)) return null;
      let a = 1e-6, b = h; for (let i = 0; i < 80; i++) { const c = (a + b) / 2; if (f(c) > 0) b = c; else a = c; }
      const x = (a + b) / 2; let I2 = 0;
      for (const q of pasy) { if (x <= q.z0) continue; const t = Math.min(q.z1, x); I2 += q.b * ((x - q.z0) ** 3 - (x - t) ** 3) / 3; }
      for (const [As, z] of tah) I2 += (z < x ? ae - 1 : ae) * As * (x - z) ** 2;
      return { x, I: I2 * 1e-12 };
    };
    const zrcadlo = ps.pasy.map(q => ({ z0: h - q.z1, z1: h - q.z0, b: q.b })).reverse();
    const kl = trhlina([[As1, z1], [As2, z2]], ps.pasy), zp = trhlina([[As2, h - z2], [As1, h - z1]], zrcadlo);
    return { h, ae, fct, I1: I * 1e-12, zc, Mcrp: fct * 1e3 * I * 1e-12 / ((h - zc) / 1000), Mcrn: fct * 1e3 * I * 1e-12 / (zc / 1000),
      II_p: kl, II_n: zp };
  }
  /** Křivost [1/m] pro moment M [kNm], E [kPa], β. */
  function krivost(zb, M, E, beta) {
    if (!M) return 0;
    const kl = M > 0, Mcr = kl ? zb.Mcrp : zb.Mcrn, II = kl ? zb.II_p : zb.II_n, k1 = M / (E * zb.I1);
    if (Math.abs(M) <= Mcr) return k1;
    if (!II) return Infinity;
    const z = 1 - beta * (Mcr / M) ** 2;
    return z * M / (E * II.I) + (1 - z) * k1;
  }

  /* ---------- pomocné úpravy modelu ---------- */
  const kopie = o => JSON.parse(JSON.stringify(o));
  /** Model s jediným zatěžovacím stavem "K" = lineární kombinace stavů souc. */
  function modelKombinace(model, souc) {
    const m = kopie(model); m.zatizeni = [];
    let vt = 0;
    for (const st of model.stavy || []) {
      const f = souc[st.id]; if (!f) continue;
      if (st.vlastniTiha) vt += f * (st.vlastniTiha === true ? 1 : +st.vlastniTiha);
      for (const z of model.zatizeni || []) { if (String(z.stav) !== String(st.id)) continue;
        const n = kopie(z); n.stav = "K";
        for (const k of ["q1", "q2", "F", "M", "Fx", "Fz", "My"]) if (n[k] !== undefined && n[k] !== "") n[k] = +n[k] * f;
        m.zatizeni.push(n); }
    }
    m.stavy = [{ id: "K", nazev: "kombinace", kategorie: "stale", vlastniTiha: vt }];
    return m;
  }
  /** Rozdělí pruty z množiny ids na n úseků. Vrací {model, mapa: {idPrutu: [{id, x0, x1}]}}. */
  function rozdel(model, ids, n) {
    const m = kopie(model), uz = new Map(m.uzly.map(u => [String(u.id), u])), mapa = {};
    const nove = [];
    for (const p of m.pruty) {
      if (!ids.has(String(p.id))) { nove.push(p); mapa[p.id] = [{ id: p.id, x0: 0, x1: null }]; continue; }
      const A = uz.get(String(p.a)), B = uz.get(String(p.b)), L = Math.hypot(B.x - A.x, B.z - A.z);
      const body = [p.a]; for (let k = 1; k < n; k++) { const id = `_${p.id}_${k}`; m.uzly.push({ id, x: A.x + (B.x - A.x) * k / n, z: A.z + (B.z - A.z) * k / n }); body.push(id); }
      body.push(p.b); mapa[p.id] = [];
      for (let k = 0; k < n; k++) {
        const q = Object.assign({}, p, { id: `${p.id}#${k}`, a: body[k], b: body[k + 1], kloubA: k === 0 && !!p.kloubA, kloubB: k === n - 1 && !!p.kloubB, _orig: p.id, _x0: L * k / n, _x1: L * (k + 1) / n });
        nove.push(q); mapa[p.id].push({ id: q.id, x0: q._x0, x1: q._x1 });
      }
    }
    const zat = [];
    for (const z of m.zatizeni || []) {
      if (z.typ === "uzel" || !ids.has(String(z.prut))) { zat.push(z); continue; }
      const P = m.pruty.find(p => String(p.id) === String(z.prut)), A = uz.get(String(P.a)), B = uz.get(String(P.b)), L = Math.hypot(B.x - A.x, B.z - A.z);
      const pos = (k, d) => { let v = z[k] === undefined || z[k] === "" ? d : +z[k]; if (z.relativne) v *= L; return Math.min(Math.max(v, 0), L); };
      const casti = mapa[P.id];
      if (z.typ === "spojite") {
        const a = pos("a", 0), b = pos("b", L), q1 = +z.q1, q2 = z.q2 === undefined || z.q2 === "" ? q1 : +z.q2, qx = x => q1 + (q2 - q1) * (x - a) / (b - a);
        for (const c of casti) { const s0 = Math.max(a, c.x0), s1 = Math.min(b, c.x1); if (s1 - s0 < 1e-12) continue;
          zat.push(Object.assign({}, z, { prut: c.id, a: s0 - c.x0, b: s1 - c.x0, q1: qx(s0), q2: qx(s1), relativne: false })); }
      } else {
        const a = pos("a", 0), c = casti.find(c => a < c.x1 - 1e-12) || casti[casti.length - 1];
        zat.push(Object.assign({}, z, { prut: c.id, a: a - c.x0, relativne: false }));
      }
    }
    m.pruty = nove; m.zatizeni = zat;
    return { model: m, mapa };
  }

  /* ---------- výpočet ---------- */
  /** Analýza jedné kombinace (souc) se zadanou dobou působení: "kratko" / "dlouho". Vrací deformační čáry původních prutů. */
  function analyza(model, souc, doba, nast, varovani) {
    const tp = nast.tridaProvozu || 1, kdef = KDEF[tp] + (+nast.kdefVlhke || 0), nDel = nast.deleniZB || 10, trhliny = nast.trhliny !== false;
    let m = modelKombinace(model, souc);
    const mats = new Map((model.materialy || []).map(x => [String(x.id), MAT.normuj(x)]));
    const prz = new Map((model.prurezy || []).map(p => [String(p.id), p]));
    const zbIds = new Set(), zbInfo = {};
    for (const p of m.pruty) {
      const pr = prz.get(String(p.prurez)), mt = pr && mats.get(String(pr.material)); if (!mt) continue;
      if (mt.druh === "drevo") p.kE = doba === "dlouho" ? 1 / (1 + kdef) : 1;
      else if (mt.druh === "beton") {
        const kE = doba === "dlouho" ? 1.05 / (1 + (+mt.fi >= 0 ? +mt.fi : 2.5)) : 1; p.kE = kE;
        if (trhliny && PRU.pasy(pr) && ((+pr.As1 || 0) + (+pr.As2 || 0) > 0)) {
          zbIds.add(String(p.id)); zbInfo[p.id] = { zb: zbPrurez(pr, mt, mt.E * kE), E: mt.E * kE * 1e3, beta: doba === "dlouho" ? 0.5 : 1.0 };
        } else if (trhliny && !varovani.some(v => v.includes(`průřez ${pr.id}`))) varovani.push(`průřez ${pr.id} (beton) nemá zadanou výztuž – počítá se bez trhlin`);
      }
    }
    let mapa = null;
    if (zbIds.size) { const r = rozdel(m, zbIds, nDel); m = r.model; mapa = r.mapa; }
    let v = R.vypocti(m), it = 0;
    if (zbIds.size) {
      for (const p of m.pruty) if (p._orig !== undefined && zbInfo[p._orig]) { const z = zbInfo[p._orig]; p.EIef = z.E * z.zb.I1; }
      for (it = 0; it < 40; it++) {
        v = R.vypocti(m); const r = v.stavy.K; let zmena = 0, nekon = false;
        m.pruty.forEach((p, j) => { if (p._orig === undefined || !zbInfo[p._orig]) return;
          const z = zbInfo[p._orig], L = v.D.P[j].L, Ms = [0, 0.5, 1].map(t => R.hodnota(v, r, j, t * L, t === 1).M);
          const ks = Ms.map(M => krivost(z.zb, M, z.E, z.beta));
          if (ks.some(k => !isFinite(k))) { nekon = true; return; }
          const iM = Math.abs(Ms[0]) + 4 * Math.abs(Ms[1]) + Math.abs(Ms[2]), iK = Math.abs(ks[0]) + 4 * Math.abs(ks[1]) + Math.abs(ks[2]);
          const EI = iK > 1e-14 && iM > 1e-9 ? iM / iK : z.E * z.zb.I1;
          zmena = Math.max(zmena, Math.abs(EI - p.EIef) / p.EIef); p.EIef = EI; });
        if (nekon) throw new Error("železobetonový prut s trhlinou nemá taženou výztuž – doplňte výztuž průřezu");
        if (zmena < 1e-4) break;
      }
      v = R.vypocti(m);
    }
    /* deformační čáry původních prutů v jejich lokálních osách (w kolmo k prutu, m) */
    const r = v.stavy.K, out = {};
    const idx = new Map(m.pruty.map((p, j) => [String(p.id), j]));
    for (const p of model.pruty) {
      const casti = mapa ? mapa[p.id] : [{ id: p.id, x0: 0 }], body = [];
      for (const c of casti) { const j = idx.get(String(c.id)); for (const b of R.body(v, r, j, mapa && casti.length > 1 ? 6 : 24)) {
        const g = R.globPosun(v, j, b); body.push({ x: c.x0 + b.x, u: b.u, w: b.w, ux: g.ux, uz: g.uz, M: b.M }); } }
      out[p.id] = body;
    }
    const d = {}; model.uzly.forEach((u, i) => { const k = v.D.iu.get(String(u.id)); d[u.id] = [r.d[3 * k], r.d[3 * k + 1], r.d[3 * k + 2]]; });
    return { pruty: out, uzly: d, iteraci: it };
  }
  /* rozdíl / součet dvou čar na stejných x (body se mohou lišit → interpolace) */
  function interp(body, x) { let i = 1; while (i < body.length - 1 && body[i].x < x) i++;
    const a = body[i - 1], b = body[i], t = b.x - a.x > 1e-12 ? (x - a.x) / (b.x - a.x) : 0;
    return ["u", "w", "ux", "uz"].reduce((o, k) => (o[k] = a[k] + t * (b[k] - a[k]), o), { x }); }

  /** Konečné průhyby pro MSP kombinace. komb = [{id, nazev, typ:"CHAR"|"CAST"|"KVAZ", souc}].
      Vrací {kombinace:[{id, nazev, typ, pruty:{id:[{x, wInst, wFin, w3, w12, ...}]}, uzly}], varovani} */
  function konecne(model, komb, nast) {
    nast = Object.assign({}, model.nastaveni || {}, nast || {});
    const varovani = [], kat = s => ZAT.KATEGORIE[s.kategorie] || ZAT.KATEGORIE.stale;
    const out = [];
    for (const k of komb) {
      const qp = {};
      for (const s of model.stavy || []) { const f = k.souc[s.id]; if (!f) continue; qp[s.id] = kat(s).stale ? f : kat(s).psi[2]; }
      const L = analyza(model, qp, "dlouho", nast, varovani);
      const S = analyza(model, k.souc, "kratko", nast, varovani);
      const S0 = analyza(model, qp, "kratko", nast, varovani);
      const pruty = {};
      for (const p of model.pruty) {
        pruty[p.id] = S.pruty[p.id].map(b => { const l = interp(L.pruty[p.id], b.x), s0 = interp(S0.pruty[p.id], b.x);
          return { x: b.x, M: b.M, wInst: b.w, uzInst: b.uz, uxInst: b.ux,
            w12: l.w, w3: b.w - s0.w, wFin: l.w + b.w - s0.w, uzFin: l.uz + b.uz - s0.uz, uxFin: l.ux + b.ux - s0.ux }; });
      }
      const uzly = {}; for (const u of model.uzly) uzly[u.id] = [0, 1, 2].map(i => L.uzly[u.id][i] + S.uzly[u.id][i] - S0.uzly[u.id][i]);
      out.push({ id: k.id, nazev: k.nazev, typ: k.typ, popis: k.popis, souc: k.souc, pruty, uzly, uzlyInst: S.uzly });
    }
    return { kombinace: out, varovani };
  }
  /** Relativní průhyb vůči spojnici konců prutu (m) – pro posouzení L/xxx. */
  function relativni(body, klic) {
    klic = klic || "wFin"; const a = body[0], b = body[body.length - 1], L = b.x - a.x;
    let max = 0, xm = 0; for (const q of body) { const w = q[klic] - (a[klic] + (b[klic] - a[klic]) * (q.x - a.x) / L); if (Math.abs(w) > Math.abs(max)) { max = w; xm = q.x; } }
    return { w: max, x: xm };
  }
  const api = { konecne, relativni, zbPrurez, krivost, modelKombinace, rozdel, KDEF };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.StatikaJadro = root.StatikaJadro || {}; root.StatikaJadro.pruhyby = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
