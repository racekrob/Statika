# Jádro výpočetního modelu

Samostatné moduly bez vazby na uživatelské prostředí. Fungují v prohlížeči (globální objekt `StatikaJadro`) i v Node.js (`require`). Používá je program **Prutové konstrukce 2D** (`modelovani/pruty-2d/`) a později i Montované dřevostavby (generátor prahů a roštů ze stěn).

| Soubor | Obsah |
|---|---|
| `materialy.js` | katalog materiálů: dřevo C14–C40, GL24h–GL32c (EN 338, EN 14080), ocel S235–S460, beton C12/15–C50/60 (ČSN EN 1992-1-1 ed. 3, Ecm podle (5.1)) |
| `prurezy.js` | průřezové charakteristiky: obdélník, T, kruh, trubka, I (katalog IPE, HEA, HEB s dopočtem zaoblení), jakl, obecný |
| `zatizeni.js` | kategorie zatížení s ψ (ČSN EN 1990 + NA), generátor kombinací MSÚ (6.10) nebo (6.10a/b) a MSP (charakteristická, častá, kvazistálá), výlučné skupiny |
| `resic2d.js` | lineární statika rovinných prutových soustav, přímá metoda tuhostí, smyková deformace, klouby, pružné podpory, přesné průběhy N, V, M a průhybu |
| `pruhyby.js` | konečné průhyby: dřevo s kdef (ČSN EN 1995-1-1:2026, 9.2), železobeton s trhlinami a dotvarováním (ČSN EN 1992-1-1 ed. 3, 9.3.4) iteračně |

## Model (JSON, soubor `.skr`, format "statika-model")

```js
{ materialy: [{ id: "M1", katalog: "C24" }],
  prurezy:   [{ id: "P1", tvar: "obdelnik", b: 100, h: 200, material: "M1" }],   // mm
  uzly:      [{ id: 1, x: 0, z: 0 }, { id: 2, x: 4, z: 0 }],                     // m, Z nahoru
  pruty:     [{ id: 1, a: 1, b: 2, prurez: "P1", kloubA: false, kloubB: false }],
  podpory:   [{ uzel: 1, ux: "pevne", uz: "pevne", ry: "" }, { uzel: 2, uz: "pevne" }],  // číslo = pružina kN/m
  stavy:     [{ id: "ZS1", kategorie: "stale", vlastniTiha: true }],
  zatizeni:  [{ stav: "ZS1", typ: "spojite", prut: 1, smer: "G", q1: 2.5 }],     // G = gravitace, kladně dolů
  nastaveni: { smyk: true, tridaProvozu: 1 } }
```

```js
const v = StatikaJadro.resic2d.vypocti(model);          // všechny zatěžovací stavy
const k = StatikaJadro.resic2d.kombinuj(v, { ZS1: 1.35 });
const body = StatikaJadro.resic2d.body(v, k, 0);         // [{x, N, V, M, u, w, phi}] na prutu 0
```

## Testy

`node jadro/test/resic2d.test.js` a `node jadro/test/pruhyby.test.js` – příklady se známým analytickým řešením (prostý, vetknutý, spojitý nosník, rám, příhradovina, Gerberův nosník, pružná podpora, smyková deformace, kombinace, průhyby dřeva podle (9.3)–(9.5), ŽB s trhlinou proti nezávislé integraci křivosti).
