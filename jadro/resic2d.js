/* Statika – jádro: ŘEŠIČ ROVINNÝCH PRUTOVÝCH KONSTRUKCÍ (2D)
   Lineární statika, přímá (deformační) metoda tuhostí. Prut = přímý prut s konstantním průřezem,
   volitelně se smykovou deformací (Timošenko, Avz). Klouby na koncích prutů (uvolnění momentu),
   podpory pevné nebo pružné v ux, uz, φy. Zatížení: styčníkové síly a momenty, spojité lichoběžníkové
   na části prutu, osamělé síly a momenty na prutu, vlastní tíha.

   Souřadnice a znaménka
   - globální osy: X vodorovně doprava, Z svisle NAHORU; pootočení φ kladné proti směru hodinových ručiček
     (při pohledu na rovinu X–Z, X doprava, Z nahoru). Gravitační zatížení má tedy zápornou hodnotu ve směru Z.
   - lokální osy prutu: x od počátečního uzlu a ke koncovému b, z pootočená o +90° od x (u vodorovného prutu
     zleva doprava míří z nahoru).
   - vnitřní síly: N > 0 tah; M > 0 táhne vlákna na straně −z (u vodorovného prutu dolní vlákna – „kladný“
     moment prostého nosníku); V = dM/dx.
   Směry zatížení na prutu: "G" gravitace (kladně dolů), "Z" globální nahoru, "X" globální doprava,
     "x" lokální podél prutu, "z" lokální kolmo; u G, Z, X lze zadat působení na průmět (prumet: true).
   Jednotky: délky m, síly kN, momenty kNm, E a G v kPa (= MPa · 1000), A v m², I v m⁴.

   Postup: pro každý prut se zatížení převede na lokální složky, momenty upnutí se určí silovou metodou
   na konzole (přesná integrace po úsecích – průběhy jsou po částech polynomy), klouby se zavedou statickou
   kondenzací. Průběhy N, V, M a průhybu na prutu se počítají přesně z koncových sil a zatížení.
   Kombinace jsou lineární superpozicí (koncové síly, posuny i zatížení prutů). */
(function (root) {
  "use strict";
  const J = root.StatikaJadro || {};
  const req = n => (typeof require === "function" ? require("./" + n + ".js") : J[n]);
  const MAT = J.materialy || req("materialy"), PRU = J.prurezy || req("prurezy");

  /* ---------- pomocné lineární algebry ---------- */
  function solveLDL(K, F, n) {
    /* K – plná symetrická matice (pole řádků), přepíše se rozkladem. Vrací {x} nebo {chyba: index} */
    const tolRel = 1e-11;
    let maxd = 0; for (let i = 0; i < n; i++) maxd = Math.max(maxd, Math.abs(K[i][i]));
    for (let j = 0; j < n; j++) {
      const Kj = K[j];
      for (let k = 0; k < j; k++) Kj[j] -= Kj[k] * Kj[k] * K[k][k];
      const d = Kj[j];
      if (!(d > tolRel * maxd)) return { chyba: j };
      for (let i = j + 1; i < n; i++) {
        const Ki = K[i]; let s = Ki[j];
        for (let k = 0; k < j; k++) s -= Ki[k] * Kj[k] * K[k][k];
        Ki[j] = s / d;
      }
    }
    const x = F.slice();
    for (let i = 0; i < n; i++) { let s = x[i]; const Ki = K[i]; for (let k = 0; k < i; k++) s -= Ki[k] * x[k]; x[i] = s; }
    for (let i = 0; i < n; i++) x[i] /= K[i][i];
    for (let i = n - 1; i >= 0; i--) { let s = x[i]; for (let k = i + 1; k < n; k++) s -= K[k][i] * x[k]; x[i] = s; }
    return { x };
  }
  const zeros = (r, c) => Array.from({ length: r }, () => new Array(c).fill(0));

  /* ---------- polynom na úseku v proměnné s ∈ ⟨0,1⟩ ---------- */
  /* koeficienty kubiky ze 4 hodnot v s = 0, 1/3, 2/3, 1 */
  function kubika(f0, f1, f2, f3) {
    return [f0, (-11 * f0 + 18 * f1 - 9 * f2 + 2 * f3) / 2, (18 * f0 - 45 * f1 + 36 * f2 - 9 * f3) / 2, (-9 * f0 + 27 * f1 - 27 * f2 + 9 * f3) / 2];
  }
  const pval = (c, s) => { let v = 0; for (let i = c.length - 1; i >= 0; i--) v = v * s + c[i]; return v; };
  const pint = (c, h, c0) => { const o = [c0 || 0]; for (let i = 0; i < c.length; i++) o.push(c[i] * h / (i + 1)); return o; };
  const padd = (a, b, fb) => { const n = Math.max(a.length, b.length), o = []; for (let i = 0; i < n; i++) o.push((a[i] || 0) + fb * (b[i] || 0)); return o; };

  /* ---------- prut: průběhy z koncových sil a zatížení ---------- */
  /* zat = [{t:"q", a, b, qx1, qx2, qz1, qz2} | {t:"P", a, Px, Pz} | {t:"M", a, M}] v lokálních složkách */
  function sumy(zat, x, vcetne) {
    /* výslednice zatížení na úseku ⟨0, x⟩: Qx, Qz a moment k řezu x (síly × rameno, kladně pro M) */
    let Qx = 0, Qz = 0, Mq = 0;
    for (const z of zat) {
      if (z.t === "q") {
        if (x <= z.a) continue;
        const c = Math.min(x, z.b), h = c - z.a, L = z.b - z.a; if (h <= 0 || L <= 0) continue;
        const kx = (z.qx2 - z.qx1) / L, kz = (z.qz2 - z.qz1) / L, d = x - z.a;
        Qx += z.qx1 * h + kx * h * h / 2;
        Qz += z.qz1 * h + kz * h * h / 2;
        Mq += z.qz1 * (d * h - h * h / 2) + kz * (d * h * h / 2 - h * h * h / 3);
      } else if (z.t === "P") {
        if (z.a < x || (vcetne && z.a === x)) { Qx += z.Px || 0; Qz += z.Pz || 0; Mq += (z.Pz || 0) * (x - z.a); }
      } else if (z.t === "M") {
        if (z.a < x || (vcetne && z.a === x)) Mq -= z.M || 0;
      }
    }
    return { Qx, Qz, Mq };
  }
  /* vnitřní síly v řezu x z koncových sil v uzlu a (síly působící NA prut v lokálních osách) */
  function sily(fi, zat, x, vcetne) {
    const s = sumy(zat, x, vcetne);
    return { N: -fi[0] - s.Qx, V: fi[1] + s.Qz, M: -fi[2] + x * fi[1] + s.Mq };
  }
  function zlomy(L, zat) {
    const b = [0, L];
    for (const z of zat) { if (z.a > 0 && z.a < L) b.push(z.a); if (z.t === "q" && z.b > 0 && z.b < L) b.push(z.b); }
    b.sort((p, q) => p - q);
    return b.filter((v, i) => i === 0 || v - b[i - 1] > 1e-9 * Math.max(L, 1));
  }
  /* průběh na prutu: polynomy po úsecích, integrace u = ∫N/EA, φ = ∫M/EI, w = ∫(φ − V/GAs) */
  function prubeh(pr, fi, zat, u0, w0, wL) {
    const L = pr.L, EA = pr.EA, EI = pr.EI, kGA = pr.GAs > 0 ? 1 / pr.GAs : 0;
    const br = zlomy(L, zat), seg = [];
    let U = 0, Ph = 0, W = 0;
    for (let i = 0; i < br.length - 1; i++) {
      const x0 = br[i], x1 = br[i + 1], h = x1 - x0;
      const v = [0, 1 / 3, 2 / 3, 1].map((s, k) => sily(fi, zat, x0 + s * h, k === 0));
      const cN = kubika(v[0].N, v[1].N, v[2].N, v[3].N), cV = kubika(v[0].V, v[1].V, v[2].V, v[3].V), cM = kubika(v[0].M, v[1].M, v[2].M, v[3].M);
      const cU = pint(cN.map(c => c / EA), h, U);
      const cP = pint(cM.map(c => c / EI), h, Ph);
      const cW = pint(padd(cP, cV, -kGA), h, W);
      seg.push({ x0, x1, h, cN, cV, cM, cU, cP, cW });
      U = pval(cU, 1); Ph = pval(cP, 1); W = pval(cW, 1);
    }
    return { L, seg, u0: u0 || 0, w0: w0 || 0, phi0: wL === undefined ? 0 : ((wL - (w0 || 0) - W) / L), Uend: U, Pend: Ph, Wend: W };
  }
  function prubehBod(p, x, zleva) {
    let s = p.seg[0];
    for (const g of p.seg) { if (zleva ? x <= g.x1 + 1e-12 : x < g.x1 - 1e-12) { s = g; break; } s = g; }
    const t = Math.min(Math.max((x - s.x0) / s.h, 0), 1);
    return { x, N: pval(s.cN, t), V: pval(s.cV, t), M: pval(s.cM, t),
      u: p.u0 + pval(s.cU, t), phi: p.phi0 + pval(s.cP, t), w: p.w0 + p.phi0 * x + pval(s.cW, t) };
  }

  /* ---------- příprava modelu ---------- */
  function priprav(model) {
    const nast = model.nastaveni || {};
    const uzly = model.uzly || [], pruty = model.pruty || [];
    const iu = new Map(); uzly.forEach((u, i) => { if (iu.has(String(u.id))) throw new Error(`styčník ${u.id} je zadán dvakrát`); iu.set(String(u.id), i); });
    const mats = new Map(); for (const m of model.materialy || []) mats.set(String(m.id), MAT.normuj(m));
    const prz = new Map();
    for (const p of model.prurezy || []) {
      const v = PRU.vlastnosti(p), m = mats.get(String(p.material));
      if (!m) throw new Error(`průřez ${p.id}: neznámý materiál ${p.material}`);
      prz.set(String(p.id), { def: p, v, m, EA: m.E * 1e3 * v.A * 1e-6, EI: m.E * 1e3 * v.Iy * 1e-12,
        GAs: nast.smyk === false ? 0 : m.G * 1e3 * v.Avz * 1e-6, g: m.gama * v.A * 1e-6 });
    }
    const P = pruty.map(p => {
      const a = iu.get(String(p.a)), b = iu.get(String(p.b));
      if (a === undefined || b === undefined) throw new Error(`prut ${p.id}: neznámý styčník ${a === undefined ? p.a : p.b}`);
      if (a === b) throw new Error(`prut ${p.id}: počáteční a koncový styčník je stejný`);
      const dx = uzly[b].x - uzly[a].x, dz = uzly[b].z - uzly[a].z, L = Math.hypot(dx, dz);
      if (!(L > 1e-9)) throw new Error(`prut ${p.id} má nulovou délku`);
      const q = prz.get(String(p.prurez)); if (!q) throw new Error(`prut ${p.id}: neznámý průřez ${p.prurez}`);
      const kE = p.kE > 0 ? +p.kE : 1;   // součinitel tuhosti (dotvarování: 1/(1+kdef), Ec,eff/Ecm)
      return { def: p, id: p.id, a, b, L, c: dx / L, s: dz / L, EA: q.EA * kE, EI: p.EIef > 0 ? +p.EIef : q.EI * kE, GAs: q.GAs * kE, g: q.g, prurez: q,
        kA: !!p.kloubA, kB: !!p.kloubB };
    });
    return { uzly, iu, P, prz, mats };
  }

  /* lokální matice tuhosti 6×6 (u, w, φ v a; u, w, φ v b) */
  function kLok(p) {
    const L = p.L, EA = p.EA, EI = p.EI, F = p.GAs > 0 ? 12 * EI / (p.GAs * L * L) : 0, d = 1 + F;
    const a = EA / L, k1 = 12 * EI / (L ** 3 * d), k2 = 6 * EI / (L * L * d), k3 = (4 + F) * EI / (L * d), k4 = (2 - F) * EI / (L * d);
    return [[a, 0, 0, -a, 0, 0], [0, k1, k2, 0, -k1, k2], [0, k2, k3, 0, -k2, k4],
      [-a, 0, 0, a, 0, 0], [0, -k1, -k2, 0, k1, -k2], [0, k2, k4, 0, -k2, k3]];
  }
  /* koncové síly upnutého prutu (síly působící na prut) od zatížení – silová metoda na konzole */
  function upnuti(p, zat) {
    if (!zat.length) return [0, 0, 0, 0, 0, 0];
    const L = p.L, s = sumy(zat, L, true);
    const fc = [-s.Qx, -s.Qz, 0];
    fc[2] = s.Mq - L * s.Qz; // vetknutí konzoly: M_a = −(Σ Pz·a + ΣM), kde s.Mq = Σ Pz(L−a) − ΣM
    const pr = prubeh(p, fc, zat, 0, 0);
    const uc = pr.Uend, wc = pr.Wend, pc = pr.Pend;
    const fzz = L ** 3 / (3 * p.EI) + (p.GAs > 0 ? L / p.GAs : 0), fzm = L * L / (2 * p.EI), fmm = L / p.EI;
    const X = -uc * p.EA / L, det = fzz * fmm - fzm * fzm;
    const Z = (-wc * fmm + pc * fzm) / det, Mj = (wc * fzm - pc * fzz) / det;
    return [fc[0] - X, fc[1] - Z, fc[2] - Mj - L * Z, X, Z, Mj];
  }
  /* statická kondenzace uvolněných stupňů volnosti (klouby) */
  function kondenzuj(k, f, rel) {
    k = k.map(r => r.slice()); f = f.slice();
    for (const r of rel) {
      const krr = k[r][r];
      if (Math.abs(krr) < 1e-30) { for (let i = 0; i < 6; i++) { k[r][i] = 0; k[i][r] = 0; } f[r] = 0; continue; }
      for (let i = 0; i < 6; i++) { if (i === r) continue;
        const kir = k[i][r] / krr;
        for (let j = 0; j < 6; j++) if (j !== r) k[i][j] -= kir * k[r][j];
        f[i] -= kir * f[r]; }
      for (let i = 0; i < 6; i++) { k[r][i] = 0; k[i][r] = 0; } f[r] = 0;
    }
    return { k, f };
  }

  /* zatížení prutu v lokálních složkách pro jeden zatěžovací stav */
  function lokZat(p, zatStavu, vlastniTiha) {
    const o = [], L = p.L, c = p.c, s = p.s;
    const slozky = (smer, q) => { // [qx, qz] lokálně
      switch (smer) {
        case "X": return [q * c, -q * s];
        case "Z": return [q * s, q * c];
        case "G": return [-q * s, -q * c];          // gravitace: kladná hodnota působí dolů (−Z)
        case "x": return [q, 0];
        case "z": return [0, q];
        default: throw new Error(`neznámý směr zatížení „${smer}“`);
      }
    };
    const poloha = (z, k, def) => { let a = z[k] === undefined || z[k] === "" ? def : +z[k]; if (z.relativne) a *= L; return Math.min(Math.max(a, 0), L); };
    for (const z of zatStavu) {
      if (z.typ === "spojite") {
        const a = poloha(z, "a", 0), b = poloha(z, "b", L); if (!(b > a)) continue;
        let f = 1; if (z.prumet) f = (z.smer === "Z" || z.smer === "G") ? Math.abs(c) : z.smer === "X" ? Math.abs(s) : 1;
        const q1 = +z.q1 * f, q2 = (z.q2 === undefined || z.q2 === "" ? +z.q1 : +z.q2) * f;
        const [x1, z1] = slozky(z.smer, q1), [x2, z2] = slozky(z.smer, q2);
        o.push({ t: "q", a, b, qx1: x1, qx2: x2, qz1: z1, qz2: z2 });
      } else if (z.typ === "bodove") {
        const [Px, Pz] = slozky(z.smer, +z.F); o.push({ t: "P", a: poloha(z, "a", 0), Px, Pz });
      } else if (z.typ === "moment") {
        o.push({ t: "M", a: poloha(z, "a", 0), M: +z.M });
      }
    }
    if (vlastniTiha && p.g > 0) { const [x1, z1] = slozky("Z", -p.g * vlastniTiha); o.push({ t: "q", a: 0, b: L, qx1: x1, qx2: x1, qz1: z1, qz2: z1, vt: true }); }
    return o;
  }

  /* ---------- hlavní výpočet ---------- */
  /** Vypočte všechny zatěžovací stavy modelu. Vrací objekt výsledků (viz kombinuj, prubehPrutu). */
  function vypocti(model) {
    const D = priprav(model), nU = D.uzly.length, nP = D.P.length;
    if (!nU) throw new Error("model nemá žádné styčníky");
    if (!nP) throw new Error("model nemá žádné pruty");
    const ndof = 3 * nU;
    /* podpory */
    const fix = new Array(ndof).fill(false), pruz = new Array(ndof).fill(0);
    for (const pd of model.podpory || []) {
      const i = D.iu.get(String(pd.uzel)); if (i === undefined) throw new Error(`podpora: neznámý styčník ${pd.uzel}`);
      ["ux", "uz", "ry"].forEach((k, j) => { const v = pd[k];
        if (v === true || v === "pevne" || v === "P") fix[3 * i + j] = true;
        else if (typeof v === "number" ? v > 0 : (v && +v > 0)) pruz[3 * i + j] += +v; });
    }
    /* uzly, kde jsou všechny pruty kloubově připojeny: pootočení uzlu je bez tuhosti → vyloučit */
    const tuhe = new Array(nU).fill(false), pripojeno = new Array(nU).fill(false);
    for (const p of D.P) { pripojeno[p.a] = pripojeno[p.b] = true; if (!p.kA) tuhe[p.a] = true; if (!p.kB) tuhe[p.b] = true; }
    const volne = []; for (let i = 0; i < nU; i++) {
      if (!pripojeno[i]) throw new Error(`styčník ${D.uzly[i].id} není připojen k žádnému prutu`);
      if (!tuhe[i] && !pruz[3 * i + 2]) volne.push(i);
    }
    const potlac = fix.slice(); for (const i of volne) potlac[3 * i + 2] = true;
    const map = new Array(ndof).fill(-1); let nf = 0;
    for (let d = 0; d < ndof; d++) if (!potlac[d]) map[d] = nf++;
    /* tuhost */
    const K = zeros(nf, nf);
    const prk = D.P.map(p => {
      const rel = []; if (p.kA) rel.push(2); if (p.kB) rel.push(5);
      const k = kondenzuj(kLok(p), [0, 0, 0, 0, 0, 0], rel).k;
      const c = p.c, s = p.s, T = [[c, s, 0], [-s, c, 0], [0, 0, 1]];
      const dofs = [3 * p.a, 3 * p.a + 1, 3 * p.a + 2, 3 * p.b, 3 * p.b + 1, 3 * p.b + 2];
      /* kg = Tᵀ k T */
      const Tf = (i, j) => (Math.floor(i / 3) === Math.floor(j / 3) ? T[i % 3][j % 3] : 0);
      const kg = zeros(6, 6);
      for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) { let v = 0;
        for (let a = 0; a < 6; a++) { const tai = Tf(a, i); if (!tai) continue; for (let b = 0; b < 6; b++) { const tbj = Tf(b, j); if (tbj) v += tai * k[a][b] * tbj; } }
        kg[i][j] = v; }
      for (let i = 0; i < 6; i++) { const I = map[dofs[i]]; if (I < 0) continue; for (let j = 0; j < 6; j++) { const Jj = map[dofs[j]]; if (Jj >= 0) K[I][Jj] += kg[i][j]; } }
      return { k, kg, rel, dofs, T };
    });
    for (let d = 0; d < ndof; d++) if (pruz[d] && map[d] >= 0) K[map[d]][map[d]] += pruz[d];
    /* rozklad matice (jednou pro všechny stavy) */
    const Kc = K.map(r => r.slice());
    const rozklad = solveLDL(Kc, new Array(nf).fill(0), nf);
    if (rozklad.chyba !== undefined) {
      const d = map.indexOf(rozklad.chyba), u = D.uzly[Math.floor(d / 3)], sm = ["posun X", "posun Z", "pootočení"][d % 3];
      throw new Error(`konstrukce je labilní (mechanismus) – chybí podepření nebo je příliš mnoho kloubů; problém se projevil u styčníku ${u.id} (${sm})`);
    }
    const resit = F => { const x = F.slice();
      for (let i = 0; i < nf; i++) { let s = x[i]; const Ki = Kc[i]; for (let k = 0; k < i; k++) s -= Ki[k] * x[k]; x[i] = s; }
      for (let i = 0; i < nf; i++) x[i] /= Kc[i][i];
      for (let i = nf - 1; i >= 0; i--) { let s = x[i]; for (let k = i + 1; k < nf; k++) s -= Kc[k][i] * x[k]; x[i] = s; }
      return x; };

    const stavy = model.stavy || [];
    const vysl = { model, D, stavy: {}, ndof, fix, pruz, potlac, volne };
    for (const st of stavy) {
      const zs = (model.zatizeni || []).filter(z => String(z.stav) === String(st.id));
      const F = new Array(ndof).fill(0);
      for (const z of zs) if (z.typ === "uzel") {
        const i = D.iu.get(String(z.uzel)); if (i === undefined) throw new Error(`zatížení: neznámý styčník ${z.uzel}`);
        F[3 * i] += +z.Fx || 0; F[3 * i + 1] += +z.Fz || 0; F[3 * i + 2] += +z.My || 0;
      }
      const prZat = D.P.map((p, j) => {
        const zp = zs.filter(z => z.typ !== "uzel" && String(z.prut) === String(p.id));
        const lz = lokZat(p, zp, st.vlastniTiha === true ? 1 : (+st.vlastniTiha || 0));
        const f0full = upnuti(p, lz), kc = kondenzuj(kLok(p), f0full, prk[j].rel);
        return { lz, f0: kc.f };
      });
      for (const z of zs) if (z.typ !== "uzel" && !D.P.some(p => String(p.id) === String(z.prut))) throw new Error(`zatížení: neznámý prut ${z.prut}`);
      /* ekvivalentní uzlové zatížení Fe = −Tᵀ f0 */
      D.P.forEach((p, j) => { const f0 = prZat[j].f0, T = prk[j].T, dofs = prk[j].dofs;
        for (let e = 0; e < 2; e++) for (let i = 0; i < 3; i++) { let v = 0; for (let a = 0; a < 3; a++) v += T[a][i] * f0[3 * e + a]; F[dofs[3 * e + i]] -= v; } });
      const Ff = new Array(nf).fill(0); for (let d = 0; d < ndof; d++) if (map[d] >= 0) Ff[map[d]] = F[d];
      const x = resit(Ff), d = new Array(ndof).fill(0); for (let k = 0; k < ndof; k++) if (map[k] >= 0) d[k] = x[map[k]];
      /* koncové síly prutů a reakce */
      const Fint = new Array(ndof).fill(0);
      const konce = D.P.map((p, j) => {
        const { k, T, dofs } = prk[j], dg = dofs.map(q => d[q]);
        const dl = [0, 1].flatMap(e => [0, 1, 2].map(i => T[i][0] * dg[3 * e] + T[i][1] * dg[3 * e + 1] + T[i][2] * dg[3 * e + 2]));
        const f = prZat[j].f0.map((v, i) => v + k[i].reduce((s, kk, m) => s + kk * dl[m], 0));
        for (let e = 0; e < 2; e++) for (let i = 0; i < 3; i++) { let v = 0; for (let a = 0; a < 3; a++) v += T[a][i] * f[3 * e + a]; Fint[dofs[3 * e + i]] += v; }
        return { f, dl };
      });
      const Fuz = new Array(ndof).fill(0);
      for (const z of zs) if (z.typ === "uzel") { const i = D.iu.get(String(z.uzel)); Fuz[3 * i] += +z.Fx || 0; Fuz[3 * i + 1] += +z.Fz || 0; Fuz[3 * i + 2] += +z.My || 0; }
      const R = new Array(ndof).fill(0);
      for (let k = 0; k < ndof; k++) { if (fix[k]) R[k] = Fint[k] - Fuz[k]; else if (pruz[k]) R[k] = -pruz[k] * d[k]; }
      vysl.stavy[st.id] = { d, R, konce: konce.map(k => k.f), dl: konce.map(k => k.dl), zat: prZat.map(z => z.lz) };
    }
    return vysl;
  }

  /** Lineární kombinace výsledků stavů: souc = {idStavu: součinitel}. Vrací stejný tvar jako výsledek stavu. */
  function kombinuj(vysl, souc) {
    const nP = vysl.D.P.length, o = { d: new Array(vysl.ndof).fill(0), R: new Array(vysl.ndof).fill(0),
      konce: Array.from({ length: nP }, () => [0, 0, 0, 0, 0, 0]), dl: Array.from({ length: nP }, () => [0, 0, 0, 0, 0, 0]), zat: Array.from({ length: nP }, () => []) };
    for (const [id, f] of Object.entries(souc)) {
      const s = vysl.stavy[id]; if (!s || !f) continue;
      for (let i = 0; i < vysl.ndof; i++) { o.d[i] += f * s.d[i]; o.R[i] += f * s.R[i]; }
      for (let j = 0; j < nP; j++) { for (let i = 0; i < 6; i++) { o.konce[j][i] += f * s.konce[j][i]; o.dl[j][i] += f * s.dl[j][i]; }
        for (const z of s.zat[j]) o.zat[j].push(z.t === "q" ? { t: "q", a: z.a, b: z.b, qx1: f * z.qx1, qx2: f * z.qx2, qz1: f * z.qz1, qz2: f * z.qz2 }
          : z.t === "P" ? { t: "P", a: z.a, Px: f * z.Px, Pz: f * z.Pz } : { t: "M", a: z.a, M: f * z.M }); }
    }
    return o;
  }

  /** Průběh vnitřních sil a deformací na prutu j pro výsledek r (stav nebo kombinace). */
  function prubehPrutu(vysl, r, j) {
    const p = vysl.D.P[j], dl = r.dl[j];
    return prubeh(p, r.konce[j].slice(0, 3), r.zat[j], dl[0], dl[1], dl[4]);
  }
  /** Body pro grafy a extrémy: rovnoměrně n dílků + zlomy zatížení (obě strany) + extrémy M (V = 0). */
  function body(vysl, r, j, n) {
    n = n || 20;
    const pr = prubehPrutu(vysl, r, j), L = pr.L, xs = [];
    for (let i = 0; i <= n; i++) xs.push([L * i / n, true]);
    for (const g of pr.seg) { if (g.x0 > 0) xs.push([g.x0, false]); xs.push([g.x0, true]); if (g.x1 < L) xs.push([g.x1, true]);
      /* nulové body V v úseku → extrém M */
      const c = g.cV; let pv = pval(c, 0);
      for (let k = 1; k <= 16; k++) { const t = k / 16, vv = pval(c, t);
        if (pv * vv < 0) { let a = t - 1 / 16, b = t; for (let it = 0; it < 50; it++) { const m = (a + b) / 2; if (pval(c, a) * pval(c, m) <= 0) b = m; else a = m; }
          xs.push([g.x0 + (a + b) / 2 * g.h, true]); }
        pv = vv; } }
    xs.sort((a, b) => a[0] - b[0] || (a[1] ? 1 : 0) - (b[1] ? 1 : 0));
    const out = [];
    for (const [x, zprava] of xs) { if (out.length && Math.abs(out[out.length - 1].x - x) < 1e-9 && out[out.length - 1].zprava === zprava) continue;
      const b = prubehBod(pr, x, !zprava); b.zprava = zprava; out.push(b); }
    return out;
  }
  /** Posuny bodu prutu v globálních osách (m): ux, uz. */
  function globPosun(vysl, j, b) { const p = vysl.D.P[j]; return { ux: b.u * p.c - b.w * p.s, uz: b.u * p.s + b.w * p.c }; }

  /** Hodnoty v jednom řezu x prutu j (zleva = hodnota těsně před bodem x). */
  function hodnota(vysl, r, j, x, zleva) { return prubehBod(prubehPrutu(vysl, r, j), x, !!zleva); }

  const api = { vypocti, kombinuj, prubehPrutu, body, hodnota, bodPrubehu: prubehBod, globPosun, _int: { kLok, upnuti, kondenzuj, prubeh, sumy } };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.StatikaJadro = root.StatikaJadro || {}; root.StatikaJadro.resic2d = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
