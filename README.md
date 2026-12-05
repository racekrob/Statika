# Statika

Sbírka offline programů pro statické posudky. Každý program je jeden samostatný soubor HTML: stačí ho otevřít v prohlížeči (Chrome, Edge, Firefox), nic se neinstaluje a výpočet běží jen v prohlížeči.

## Programy

| Program | Složka | Obsah |
|---|---|---|
| Spoje dřevěných konstrukcí | [`spoje-drevenych-konstrukci/`](spoje-drevenych-konstrukci/) | **Spoje se spojovacími prostředky:** posudky kolíkových spojů (vruty, hřebíky, svorníky, kolíky) ocel × dřevo a dřevo × dřevo podle ČSN EN 1995-1-1:2026 (EN 1995-1-1:2025, 2. generace), včetně automatického návrhu rozmístění, výkresu spoje, křehkého porušení (11.5, 11.6) a tisku na A4. **Tesařské spoje:** čep a dlab (11.11.2), šikmé zapuštění jednoduché, dvojité a oboustranné (vzpěry nebo pásky do sloupu, včetně posudku oslabeného krčku) včetně kulatiny a excentricity (11.11.1), zesílené zapuštění (příložky, hmoždíky, předsazené dřevo, sedlo, boční dřeva, opěrný špalek). Kóty a úhly ve výkresech lze upravovat kliknutím. |
| Prutové konstrukce 2D | [`modelovani/pruty-2d/`](modelovani/pruty-2d/) | Rovinné rámy, nosníky a příhradové konstrukce ze dřeva, oceli a betonu: kreslení i zadání tabulkou, šablony (spojitý nosník, rám, vazník), zatěžovací stavy, kombinace podle ČSN EN 1990 (automaticky i ručně), vnitřní síly N, V, M, deformace, reakce, konečné průhyby s dotvarováním (dřevo kdef, železobeton s trhlinami), protokol k tisku, ukládání do souboru `.skr` (stejná přípona jako posudky, program se pozná podle obsahu). Výpočetní jádro je ve složce [`jadro/`](jadro/). |

Další části budou přibývat.

## Použití

1. Stáhněte soubor `index.html` z příslušné složky, nebo program otevřete přes GitHub Pages (je-li zapnuté).
2. Vyberte typ posudku, zadejte hodnoty a části, které se mají tisknout.
3. Tlačítko **Náhled tisku A4** ukáže rozdělení na strany, **Tisk / PDF** vytiskne posudek.
4. Zadání lze uložit do souboru `.json` a později načíst.

## Upozornění

Vzorce a číslování odpovídají ČSN EN 1995-1-1:2026 (EN 1995-1-1:2025), platné od 1. 10. 2027. Národní příloha zatím není k dispozici, použity jsou doporučené hodnoty NDP. Výsledky vždy kontroluje odpovědný projektant.

## Instalace jako aplikace

Otevřete https://racekrob.github.io/Statika/ v Chrome nebo Edge a zvolte ikonu „Nainstalovat“ v adresním řádku (případně menu ⋮ → Přenést, uložit a sdílet → Nainstalovat stránku jako aplikaci). Aplikace se otevírá na rozcestníku Statika ve vlastním okně, aktualizuje se sama a poslední verze funguje i bez internetu.
