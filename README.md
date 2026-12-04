# Simulace stavby tatami

Webová aplikace, která simuluje stavbu tatami na začátku judo tréninku. Pomáhá hledat organizaci, se kterou je tatami postavené co nejdřív.

Aplikace běží celá v prohlížeči, nic se neinstaluje a funguje i offline.

## Co umí

- **Scénář:** rozměry haly a tatami, počty žíněnek 2×1 a 1×1, vozíky a hromady (posouvají se myší na plánku) a parametry čtyř skupin účastníků (trenéři, starší děti, mladší děti, rodiče). Výchozí hodnoty jsou odhady, ne měření.
- **Strategie:** kombinace 26 pák (přes 100 bilionů možností) (účast, role, odebírání ze stohu, rozmístění zásoby, nošení, pořadí kladení, rovnání, týmy, motivace…). Pojmenované strategie jde ukládat.
- **Simulace s animací:** pohled shora, přehrávání rychlostí 1–50×, posuvník času, mapa pohybu. K tomu výsledky: čas, postup stavby, na co skupiny spotřebovaly čas a úzká místa u zásob.
- **Porovnání:** několik strategií, každá s N opakováními, tabulka a krabicový graf. **Průzkum parametru:** jak se mění čas, když měníš jeden parametr.
- **Hledání strategií:** genetický algoritmus prohledá kombinace pák (zamčené páky nemění). Výstupem je 10 nejlepších strategií, vliv jednotlivých voleb a kompromis mezi časem a počtem zapojených lidí nebo časem trenérů.
- **Knihovna:** uložené běhy (včetně vstupů, seedu a úplného záznamu, takže se přehrají stejně i po změně aplikace), porovnání a výsledky hledání. Export a import do JSON.

## Spuštění

```bash
npm install
npm run dev      # vývojový server
npm run build    # statické soubory do dist/ (lze otevřít z libovolného webhostingu)
npm test         # testy simulace
```

Po sloučení do `main` se aplikace může automaticky zveřejnit na GitHub Pages (workflow `.github/workflows/pages.yml`). Je potřeba v nastavení repozitáře zapnout *Settings → Pages → Source: GitHub Actions*.

## Jak funguje model

- Simulace je řízená událostmi. Každý člověk (nebo dvojice, která nese žíněnku spolu) je samostatný agent, který chodí, čeká ve frontě, bere ze stohu, nese, pokládá a rovná.
- Časy úkonů mají náhodný rozptyl řízený seedem: stejný seed dá vždy stejný běh.
- Lidé se žíněnkou se nemohou křížit: kdo nese, zabírá pruh široký podle žíněnky (2×1 asi 2 m, 1×1 asi 1 m). Když se jeho cesta ve stejnou chvíli zkříží s jiným nesoucím nebo s někým, kdo se otáčí, počká, až bude volno (nejdéle nastavitelnou dobu, pak to „protlačí“). U stohu se křížení nepočítá, tam pořadí určuje fronta.
- Otáčení se žíněnkou trvá podle úhlu a velikosti žíněnky (ve dvojici déle) a zabírá kruh kolem otáčejícího. Otáčí se při odchodu od stohu i při natáčení velké žíněnky na místo.
- Ze stohu se bere jen svrchní žíněnka. Mladší děti nedosáhnou na vysoký stoh a potřebují podat. U stohu může najednou pracovat jen omezený počet lidí a v hustém davu se pohyb zpomaluje.
- Výsledný čas je okamžik, kdy může začít trénink: tatami je položené i dorovnané a trenéři jsou po poradě. Čas 0 je plánovaný začátek stavby.

## Zjednodušení

- Lidé chodí po přímce, překážky v hale se nemodelují. Nesoucí se navzájem neobcházejí, ale čekají. Lidé bez žíněnky nikoho neblokují (uhnou).
- Ve štafetě se křížení ani otáčení nepočítá.
- Vozík se nesmí přes tatami, ale cesta vozíku kolem tatami se počítá vzdušnou čarou.
- Štafeta je zjednodušená: silní lidé stojí v řadě od stohu k cílovému místu a podávají si žíněnky, poslední ji položí.
- Lidé v pevné roli (rovnač, podavač) po minutě bez práce pomáhají jinde, aby se stavba nezasekla. Kdo dlouho čeká na podání, tomu pomůže kdokoliv silný.
- Vliv pák v hledání je orientační, protože algoritmus zkouší dobré volby častěji.

## Struktura

- `src/sim/`: model (rozložení tatami, páky, simulace, hledání, web worker)
- `src/ui/`: rozhraní (React)
- `tests/`: testy (`sim.test.ts`) a pomocné skripty `fuzz.ts` (náhodné kombinace pák) a `compare-levers.ts` (rychlé porovnání pák), spouštěné přes `npx vite-node`
