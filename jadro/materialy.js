/* Statika – jádro: MATERIÁLY
   Katalog materiálů pro výpočetní model. Hodnoty v MPa, objemová tíha γ v kN/m³.
   Dřevo: EN 338:2016 (rostlé, ST), EN 14080:2013 (lepené lamelové, GL) – E = E0,mean, G = Gmean,
          γ z průměrné hustoty ρmean (EN 1991-1-1 příl. A uvádí pro jehličnaté dřevo obdobné hodnoty).
   Ocel:  ČSN EN 1993-1-1 – E = 210 000 MPa, G = 81 000 MPa, γ = 78,5 kN/m³.
   Beton: ČSN EN 1992-1-1 ed. 3 (EN 1992-1-1:2023) tab. 5.1 a (5.1): Ecm = kE·fcm^(1/3), kE = 9500 (kamenivo
          z křemence, NA může stanovit jinak), fcm = fck + 8 MPa, ν = 0,2, γ = 25 kN/m³ (železobeton).
   Modul je samostatný (bez DOM), použitelný v prohlížeči i v Node.js. */
(function (root) {
  "use strict";
  const DREVO = {
    /* třída: [fm,k, ft0,k, fc0,k, fc90,k, fv,k, E0,mean, E0,05, Gmean, ρk, ρmean] */
    "C14": [14, 7.2, 16, 2.0, 3.0, 7000, 4700, 440, 290, 350],
    "C16": [16, 8.5, 17, 2.2, 3.2, 8000, 5400, 500, 310, 370],
    "C18": [18, 10, 18, 2.2, 3.4, 9000, 6000, 560, 320, 380],
    "C20": [20, 11.5, 19, 2.3, 3.6, 9500, 6400, 590, 330, 400],
    "C22": [22, 13, 20, 2.4, 3.8, 10000, 6700, 630, 340, 410],
    "C24": [24, 14.5, 21, 2.5, 4.0, 11000, 7400, 690, 350, 420],
    "C27": [27, 16.5, 22, 2.5, 4.0, 11500, 7700, 720, 360, 430],
    "C30": [30, 19, 24, 2.7, 4.0, 12000, 8000, 750, 380, 460],
    "C35": [35, 22.5, 25, 2.7, 4.0, 13000, 8700, 810, 390, 470],
    "C40": [40, 26, 27, 2.8, 4.0, 14000, 9400, 880, 400, 480],
    "GL24h": [24, 19.2, 24, 2.5, 3.5, 11500, 9600, 650, 385, 420],
    "GL24c": [24, 17, 21.5, 2.5, 3.5, 11000, 9100, 650, 365, 400],
    "GL28h": [28, 22.3, 28, 2.5, 3.5, 12600, 10500, 650, 425, 460],
    "GL28c": [28, 19.5, 24, 2.5, 3.5, 12500, 10400, 650, 390, 420],
    "GL30h": [30, 24, 30, 2.5, 3.5, 13600, 11300, 650, 430, 480],
    "GL30c": [30, 19.5, 24.5, 2.5, 3.5, 13000, 10800, 650, 390, 430],
    "GL32h": [32, 25.6, 32, 2.5, 3.5, 14200, 11800, 650, 440, 490],
    "GL32c": [32, 19.5, 24.5, 2.5, 3.5, 13500, 11200, 650, 400, 440],
  };
  const OCEL = { "S235": 235, "S275": 275, "S355": 355, "S420": 420, "S460": 460 };
  const BETON = {
    /* třída: [fck, fctm] – ČSN EN 1992-1-1 ed. 3 tab. 5.1 */
    "C12/15": [12, 1.6], "C16/20": [16, 1.9], "C20/25": [20, 2.2], "C25/30": [25, 2.6], "C30/37": [30, 2.9],
    "C35/45": [35, 3.2], "C40/50": [40, 3.5], "C45/55": [45, 3.8], "C50/60": [50, 4.1],
  };

  function drevo(k) {
    const d = DREVO[k]; if (!d) return null;
    return { nazev: k, druh: "drevo", sk: k.startsWith("GL") ? "GL" : "ST",
      E: d[5], G: d[7], gama: Math.round(d[9] * 9.81) / 1000, nu: null,
      fmk: d[0], ft0k: d[1], fc0k: d[2], fc90k: d[3], fvk: d[4], E005: d[6], rhok: d[8], rhom: d[9],
      zdroj: k.startsWith("GL") ? "EN 14080" : "EN 338" };
  }
  function ocel(k) {
    const fy = OCEL[k]; if (!fy) return null;
    return { nazev: k, druh: "ocel", E: 210000, G: 81000, gama: 78.5, nu: 0.3, fy, zdroj: "ČSN EN 1993-1-1" };
  }
  function beton(k) {
    const b = BETON[k]; if (!b) return null;
    const fcm = b[0] + 8, E = Math.round(9500 * Math.cbrt(fcm) / 10) * 10;
    return { nazev: k, druh: "beton", E, G: Math.round(E / 2.4), gama: 25, nu: 0.2, fck: b[0], fcm, fctm: b[1], fi: 2.5, Es: 200000, zdroj: "ČSN EN 1992-1-1 ed. 3" };
  }
  /** Vrátí kopii materiálu z katalogu podle názvu (C24, GL24h, S235, C25/30), nebo null. */
  function katalog(nazev) { return drevo(nazev) || ocel(nazev) || beton(nazev); }
  /** Seznam názvů podle druhu pro výběrové seznamy. */
  const seznam = { drevo: Object.keys(DREVO), ocel: Object.keys(OCEL), beton: Object.keys(BETON) };
  const DRUHY = { drevo: "dřevo", ocel: "ocel", beton: "beton", obecny: "obecný" };
  /** Kontrola a doplnění materiálu z modelu (zadané hodnoty mají přednost před katalogem). */
  function normuj(m) {
    const k = katalog(m.katalog || m.nazev) || {};
    const r = Object.assign({}, k, m);
    if (!(r.E > 0)) throw new Error(`materiál ${m.id || m.nazev}: chybí modul pružnosti E`);
    if (!(r.G > 0)) r.G = r.E / (2 * (1 + (r.nu || 0.3)));
    if (!(r.gama >= 0)) r.gama = 0;
    return r;
  }
  const api = { katalog, seznam, normuj, DRUHY };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.StatikaJadro = root.StatikaJadro || {}; root.StatikaJadro.materialy = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
