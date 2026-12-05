/* Statika – jádro: PRŮŘEZY
   Průřezové charakteristiky pro výpočetní model. Vstupní rozměry v mm, výstup v mm, mm², mm⁴, mm³.
   Osy: y = hlavní (silná) osa, ohyb v rovině modelu 2D je kolem osy y (h je výška v rovině).
   Tvary: obdelnik (b, h), kruh (d), trubka (d, t), I (h, b, tw, tf, r – i katalog IPE/HEA/HEB),
          T (h – celková výška, b – šířka desky/pásnice nahoře, tf – tloušťka desky, tw – šířka žebra),
          jakl (h, b, t, ro – uzavřený obdélníkový, za tepla ro = 1,5 t), obecny (A, Iy, Iz, It, Avz, Wy, Wz).
   Válcované profily: rozměry podle EN 10365, charakteristiky dopočteny včetně zaoblení (shoda s tabulkami do 0,5 %). */
(function (root) {
  "use strict";
  const PI = Math.PI;
  /* h, b, tw, tf, r */
  const IPE = { 80: [80, 46, 3.8, 5.2, 5], 100: [100, 55, 4.1, 5.7, 7], 120: [120, 64, 4.4, 6.3, 7], 140: [140, 73, 4.7, 6.9, 7],
    160: [160, 82, 5, 7.4, 9], 180: [180, 91, 5.3, 8, 9], 200: [200, 100, 5.6, 8.5, 12], 220: [220, 110, 5.9, 9.2, 12],
    240: [240, 120, 6.2, 9.8, 15], 270: [270, 135, 6.6, 10.2, 15], 300: [300, 150, 7.1, 10.7, 15], 330: [330, 160, 7.5, 11.5, 18],
    360: [360, 170, 8, 12.7, 18], 400: [400, 180, 8.6, 13.5, 21], 450: [450, 190, 9.4, 14.6, 21], 500: [500, 200, 10.2, 16, 21],
    550: [550, 210, 11.1, 17.2, 24], 600: [600, 220, 12, 19, 24] };
  const HEA = { 100: [96, 100, 5, 8, 12], 120: [114, 120, 5, 8, 12], 140: [133, 140, 5.5, 8.5, 12], 160: [152, 160, 6, 9, 15],
    180: [171, 180, 6, 9.5, 15], 200: [190, 200, 6.5, 10, 18], 220: [210, 220, 7, 11, 18], 240: [230, 240, 7.5, 12, 21],
    260: [250, 260, 7.5, 12.5, 24], 280: [270, 280, 8, 13, 24], 300: [290, 300, 8.5, 14, 27], 320: [310, 300, 9, 15.5, 27],
    340: [330, 300, 9.5, 16.5, 27], 360: [350, 300, 10, 17.5, 27], 400: [390, 300, 11, 19, 27], 450: [440, 300, 11.5, 21, 27],
    500: [490, 300, 12, 23, 27] };
  const HEB = { 100: [100, 100, 6, 10, 12], 120: [120, 120, 6.5, 11, 12], 140: [140, 140, 7, 12, 12], 160: [160, 160, 8, 13, 15],
    180: [180, 180, 8.5, 14, 15], 200: [200, 200, 9, 15, 18], 220: [220, 220, 9.5, 16, 18], 240: [240, 240, 10, 17, 21],
    260: [260, 260, 10, 17.5, 24], 280: [280, 280, 10.5, 18, 24], 300: [300, 300, 11, 19, 27], 320: [320, 300, 11.5, 20.5, 27],
    340: [340, 300, 12, 21.5, 27], 360: [360, 300, 12.5, 22.5, 27], 400: [400, 300, 13.5, 24, 27], 450: [450, 300, 14, 26, 27],
    500: [500, 300, 14.5, 28, 27] };
  const RADY = { IPE, HEA, HEB };
  const KATALOG_I = [];
  for (const r of Object.keys(RADY)) for (const n of Object.keys(RADY[r])) KATALOG_I.push(r + " " + n);

  function rozmeryI(nazev) {
    const m = /^(IPE|HEA|HEB)\s*(\d+)$/i.exec(String(nazev || "").trim()); if (!m) return null;
    const d = RADY[m[1].toUpperCase()][m[2]]; if (!d) return null;
    return { h: d[0], b: d[1], tw: d[2], tf: d[3], r: d[4] };
  }

  function obdelnik(b, h) {
    const A = b * h, Iy = b * h ** 3 / 12, Iz = h * b ** 3 / 12;
    const a = Math.max(b, h), c = Math.min(b, h);
    const It = a * c ** 3 * (1 / 3 - 0.21 * (c / a) * (1 - (c / a) ** 4 / 12));
    return { A, Iy, Iz, It, Avz: A / 1.2, Avy: A / 1.2, Wy: Iy / (h / 2), Wz: Iz / (b / 2), Wply: b * h * h / 4, Wplz: h * b * b / 4, h, b };
  }
  function kruh(d) {
    const A = PI * d * d / 4, I = PI * d ** 4 / 64;
    return { A, Iy: I, Iz: I, It: 2 * I, Avz: A * 0.9, Avy: A * 0.9, Wy: I / (d / 2), Wz: I / (d / 2), Wply: d ** 3 / 6, Wplz: d ** 3 / 6, h: d, b: d };
  }
  function trubka(d, t) {
    const di = d - 2 * t, A = PI * (d * d - di * di) / 4, I = PI * (d ** 4 - di ** 4) / 64;
    return { A, Iy: I, Iz: I, It: 2 * I, Avz: 2 * A / PI, Avy: 2 * A / PI, Wy: I / (d / 2), Wz: I / (d / 2),
      Wply: (d ** 3 - di ** 3) / 6, Wplz: (d ** 3 - di ** 3) / 6, h: d, b: d };
  }
  /* I profil s kruhovými zaobleními mezi stojinou a pásnicí */
  function profilI(h, b, tw, tf, r) {
    r = r || 0;
    const Af = (1 - PI / 4) * r * r;                  // plocha jednoho zaoblení
    const e = r * (10 - 3 * PI) / (12 - 3 * PI);       // těžiště zaoblení od rohu
    const Io = (1 / 3 - PI / 16) * r ** 4 - Af * e * e; // vlastní moment zaoblení
    const hw = h - 2 * tf;
    const A = 2 * b * tf + hw * tw + 4 * Af;
    const dz = hw / 2 - e, dy = tw / 2 + e;
    const Iy = (b * h ** 3 - (b - tw) * hw ** 3) / 12 + 4 * (Io + Af * dz * dz);
    const Iz = (2 * tf * b ** 3 + hw * tw ** 3) / 12 + 4 * (Io + Af * dy * dy);
    const Wply = b * tf * (h - tf) + tw * hw * hw / 4 + 4 * Af * dz;
    const Wplz = tf * b * b / 2 + hw * tw * tw / 4 + 4 * Af * dy;
    const D = ((r + tw / 2) ** 2 + (r + tf) ** 2 - r * r) / (2 * r + tf);
    const It = 2 / 3 * (b - 0.63 * tf) * tf ** 3 + 1 / 3 * hw * tw ** 3 + 2 * (tw / tf) * (0.145 + 0.1 * r / tf) * D ** 4;
    const Avz = Math.max(A - 2 * b * tf + (tw + 2 * r) * tf, hw * tw);   // ČSN EN 1993-1-1 6.2.6(3)a), η = 1
    return { A, Iy, Iz, It, Avz, Avy: 2 * b * tf, Wy: Iy / (h / 2), Wz: Iz / (b / 2), Wply, Wplz, h, b, tw, tf, r };
  }
  /* uzavřený obdélníkový profil (jakl), vnější poloměr ro (vnitřní ri = ro − t) */
  function jakl(h, b, t, ro) {
    ro = ro == null ? 1.5 * t : ro; const ri = Math.max(ro - t, 0);
    const rohy = (rr, hh, bb) => { // odečtení rohů obdélníku hh × bb zaoblených rr: [A, Iy, Iz]
      const Ac = (1 - PI / 4) * rr * rr, e = rr * (10 - 3 * PI) / (12 - 3 * PI), Io = (1 / 3 - PI / 16) * rr ** 4 - Ac * e * e;
      return [4 * Ac, 4 * (Io + Ac * (hh / 2 - e) ** 2), 4 * (Io + Ac * (bb / 2 - e) ** 2)];
    };
    const hi = h - 2 * t, bi = b - 2 * t, co = rohy(ro, h, b), ci = rohy(ri, hi, bi);
    const A = b * h - co[0] - (bi * hi - ci[0]);
    const Iy = b * h ** 3 / 12 - co[1] - (bi * hi ** 3 / 12 - ci[1]);
    const Iz = h * b ** 3 / 12 - co[2] - (hi * bi ** 3 / 12 - ci[2]);
    const hm = h - t, bm = b - t, rc = (ro + ri) / 2, Ap = hm * bm - (4 - PI) * rc * rc, p = 2 * (hm + bm) - 2 * (4 - PI) * rc;
    const It = 4 * Ap * Ap * t / p + p * t ** 3 / 3;
    return { A, Iy, Iz, It, Avz: A * h / (b + h), Avy: A * b / (b + h), Wy: Iy / (h / 2), Wz: Iz / (b / 2),
      Wply: b * h * h / 4 - bi * hi * hi / 4, Wplz: h * b * b / 4 - hi * bi * bi / 4, h, b, t };
  }

  /* T průřez (deska nahoře), osa y těžištní; zt = vzdálenost těžiště od horního líce */
  function profilT(h, b, tf, tw) {
    if (tf >= h) return obdelnik(b, h);
    const hw = h - tf, A1 = b * tf, A2 = tw * hw, A = A1 + A2, zt = (A1 * tf / 2 + A2 * (tf + hw / 2)) / A;
    const Iy = b * tf ** 3 / 12 + A1 * (zt - tf / 2) ** 2 + tw * hw ** 3 / 12 + A2 * (tf + hw / 2 - zt) ** 2;
    const Iz = tf * b ** 3 / 12 + hw * tw ** 3 / 12;
    const It = (b * tf ** 3 + hw * tw ** 3) / 3 * 0.9;
    /* plastická neutrální osa (stejné plochy) */
    const zp = A1 >= A / 2 ? (A / 2) / b : tf + (A / 2 - A1) / tw;
    const pas = (z0, z1, bb, zz) => bb * Math.abs((Math.min(z1, Math.max(z0, zz)) - z0) * ((z0 + Math.min(z1, Math.max(z0, zz))) / 2 - zz)) + bb * Math.abs((z1 - Math.max(z0, Math.min(z1, zz))) * ((Math.max(z0, Math.min(z1, zz)) + z1) / 2 - zz));
    const Wply = pas(0, tf, b, zp) + pas(tf, h, tw, zp);
    return { A, Iy, Iz, It, Avz: tw * h, Avy: b * tf, Wy: Iy / Math.max(zt, h - zt), Wyh: Iy / zt, Wyd: Iy / (h - zt), Wz: Iz / (b / 2),
      Wply, Wplz: tf * b * b / 4 + hw * tw * tw / 4, h, b, tf, tw, zt };
  }

  const TVARY = { obdelnik: "obdélník b × h", kruh: "kruh d", trubka: "trubka d × t", I: "I profil (IPE, HEA, HEB)", T: "T průřez (deska nahoře)", jakl: "jakl h × b × t", obecny: "obecný (A, I)" };

  /** Charakteristiky průřezu z popisu {tvar, ...rozměry v mm}. Vrací objekt v mm-jednotkách + popis. */
  function vlastnosti(p) {
    const n = k => { const v = +p[k]; if (!(v > 0)) throw new Error(`průřez ${p.nazev || p.id || ""}: chybí rozměr ${k}`); return v; };
    let r, popis;
    switch (p.tvar) {
      case "obdelnik": r = obdelnik(n("b"), n("h")); popis = `${+p.b} × ${+p.h}`; break;
      case "kruh": r = kruh(n("d")); popis = `⌀${+p.d}`; break;
      case "trubka": r = trubka(n("d"), n("t")); popis = `⌀${+p.d} × ${+p.t}`; break;
      case "I": {
        const k = p.katalog ? rozmeryI(p.katalog) : null;
        if (p.katalog && !k) throw new Error(`neznámý profil ${p.katalog}`);
        const d = k || { h: n("h"), b: n("b"), tw: n("tw"), tf: n("tf"), r: +p.r || 0 };
        r = profilI(d.h, d.b, d.tw, d.tf, d.r); popis = p.katalog || `I ${d.h}/${d.b}/${d.tw}/${d.tf}`; break;
      }
      case "T": r = profilT(n("h"), n("b"), n("tf"), n("tw")); popis = `T ${+p.b}/${+p.h} (${+p.tf}/${+p.tw})`; break;
      case "jakl": r = jakl(n("h"), n("b"), n("t"), p.ro > 0 ? +p.ro : undefined); popis = `${+p.h} × ${+p.b} × ${+p.t}`; break;
      case "obecny": {
        const A = n("A"), Iy = n("Iy");
        r = { A, Iy, Iz: +p.Iz || Iy, It: +p.It || 0, Avz: +p.Avz || A, Avy: +p.Avy || A, Wy: +p.Wy || 0, Wz: +p.Wz || 0, h: +p.h || 0, b: +p.b || 0 };
        popis = "obecný"; break;
      }
      default: throw new Error(`neznámý tvar průřezu „${p.tvar}“`);
    }
    if (r.zt === undefined) r.zt = r.h / 2;
    r.popis = popis; r.tvar = p.tvar; return r;
  }
  /** Obrys průřezu pro kreslení: pole polygonů [[y,z],...] v mm, střed v těžišti. */
  function obrys(p) {
    const v = vlastnosti(p), h = v.h, b = v.b;
    const rect = (y0, z0, y1, z1) => [[y0, z0], [y1, z0], [y1, z1], [y0, z1]];
    const kruhP = (R, n = 40) => Array.from({ length: n }, (_, i) => [R * Math.cos(2 * PI * i / n), R * Math.sin(2 * PI * i / n)]);
    switch (p.tvar) {
      case "obdelnik": return [rect(-b / 2, -h / 2, b / 2, h / 2)];
      case "kruh": return [kruhP(h / 2)];
      case "trubka": return [kruhP(h / 2), kruhP(h / 2 - v.t || +p.t).reverse()];
      case "I": { const tw = v.tw, tf = v.tf;
        return [[[-b / 2, -h / 2], [b / 2, -h / 2], [b / 2, -h / 2 + tf], [tw / 2, -h / 2 + tf], [tw / 2, h / 2 - tf], [b / 2, h / 2 - tf], [b / 2, h / 2],
          [-b / 2, h / 2], [-b / 2, h / 2 - tf], [-tw / 2, h / 2 - tf], [-tw / 2, -h / 2 + tf], [-b / 2, -h / 2 + tf]]]; }
      case "T": { const zt = v.zt, tw = v.tw, tf = v.tf;  // z nahoru, horní líc v +zt
        return [[[-b / 2, zt], [b / 2, zt], [b / 2, zt - tf], [tw / 2, zt - tf], [tw / 2, zt - h], [-tw / 2, zt - h], [-tw / 2, zt - tf], [-b / 2, zt - tf]]]; }
      case "jakl": return [rect(-b / 2, -h / 2, b / 2, h / 2), rect(-b / 2 + v.t, -h / 2 + v.t, b / 2 - v.t, h / 2 - v.t)];
      default: return [];
    }
  }
  /** Plné průřezy jako vodorovné pásy pro výpočet ŽB průřezu s trhlinou: {h, pasy:[{z0, z1, b}]}, z od horního líce (mm). */
  function pasy(p) {
    const v = vlastnosti(p), h = v.h;
    switch (p.tvar) {
      case "obdelnik": return { h, pasy: [{ z0: 0, z1: h, b: v.b }] };
      case "T": return { h, pasy: [{ z0: 0, z1: v.tf, b: v.b }, { z0: v.tf, z1: h, b: v.tw }] };
      case "kruh": { const n = 60, o = []; for (let i = 0; i < n; i++) { const z0 = h * i / n, z1 = h * (i + 1) / n, zm = (z0 + z1) / 2 - h / 2;
        o.push({ z0, z1, b: 2 * Math.sqrt(Math.max(h * h / 4 - zm * zm, 0)) }); } return { h, pasy: o }; }
      default: return null;
    }
  }
  const api = { vlastnosti, obrys, pasy, rozmeryI, KATALOG_I, TVARY };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.StatikaJadro = root.StatikaJadro || {}; root.StatikaJadro.prurezy = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
