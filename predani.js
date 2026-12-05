/* Statika – předání otevíraného souboru .skr mezi programy (IndexedDB, včetně FileSystemFileHandle pro přímé Uložit).
   Všechny programy Statika ukládají do jedné přípony .skr; pole "format" v souboru určuje program:
   "statika-skr" = posudek (Spoje dřevěných konstrukcí), "statika-model" = model (Prutové konstrukce 2D). */
(function (root) {
  "use strict";
  const PROGRAMY = { "statika-skr": "spoje-drevenych-konstrukci/", "statika-model": "modelovani/pruty-2d/" };
  const db = () => new Promise((ok, ko) => { const r = indexedDB.open("statika-predani", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("s"); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
  async function uloz(v) {
    const d = await db(), put = o => new Promise((ok, ko) => { const t = d.transaction("s", "readwrite"); t.objectStore("s").put(o, "soubor"); t.oncomplete = ok; t.onerror = () => ko(t.error); });
    try { await put(v); } catch (e) { await put({ text: v.text, jmeno: v.jmeno }); }  // handle nejde uložit → bez přímého Uložit
  }
  async function vezmi() {
    try { const d = await db(); return await new Promise(ok => { const t = d.transaction("s", "readwrite"), s = t.objectStore("s"), g = s.get("soubor");
      g.onsuccess = () => { s.delete("soubor"); ok(g.result || null); }; g.onerror = () => ok(null); }); } catch (e) { return null; }
  }
  /** Program (cesta od kořene Statika) podle obsahu souboru. */
  function program(text) { try { const d = JSON.parse(text); return PROGRAMY[d && d.format] || null; } catch (e) { return null; } }
  /** Předá soubor jinému programu a přejde na něj. koren = relativní cesta ke kořeni Statika ("../", "../../"). */
  async function predej(text, jmeno, handle, koren) {
    const cil = program(text); if (!cil) return false;
    await uloz({ text, jmeno, handle: handle || null }); location.href = koren + cil + "?soubor=1"; return true;
  }
  root.StatikaPredani = { uloz, vezmi, program, predej, PROGRAMY };
})(typeof globalThis !== "undefined" ? globalThis : this);
