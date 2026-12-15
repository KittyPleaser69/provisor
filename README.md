# Provisor — Buffettův zpravodaj

Osobní nástroj pro sledování trhu, který běží celý na tomto počítači: stahuje ceny a zprávy,
počítá pravděpodobnosti růstu i pádu, sestavuje seznamy **co koupit** a **co shortovat**
s odůvodněním a zdroji, a doplňuje je Buffettovým filtrem kvality.

Bez registrace, bez API klíčů, bez npm balíčků a bez build kroku.

> **Je to výzkumný nástroj, ne investiční poradenství.** Směr příští seance je blízko hodu mincí
> a walk-forward převaha modelu je na této sadě titulů **záporná** (viz níže). Seznamy berte jako
> watchlist k vlastnímu ověření, nikdy jako pokyn k obchodu.

---

## Rychlý start

```bat
start-dashboard.cmd
```

Otevře se <http://127.0.0.1:8787>. První sken 102 titulů trvá ~80 sekund (další jsou rychlejší
díky cache), průběh je vidět v pruhu nahoře.

| Příkaz | Co dělá |
| --- | --- |
| `node src\cli.js scan` | Proskenuje všech 102 titulů, vypíše přehled a doporučení, uloží `data\last-scan.json` |
| `node src\cli.js status` | Zobrazí poslední uložený sken bez stahování |
| `node src\cli.js backtest` | Walk-forward validace pro každý titul |
| `node src\cli.js serve` | Dashboard + JSON API na portu 8787 |
| `node src\cli.js watch` | Opakovaný sken (`--interval=15` minut) |
| `node src\cli.js scan-if-open` | Jeden sken, ale jen během obchodních hodin v New Yorku |
| `check.cmd` | Testy + kontrola dashboardu + kontrola pipeline na živých datech |

Stačí `node` (v20+). `npm` není potřeba – na tomto stroji je navíc zablokovaný zásadami
PowerShellu, a proto projekt nemá žádné závislosti.

---

## Co nástroj ukazuje

### 1. Denní zpravodaj
Úvodní panel shrnuje trh (benchmark, šířku trhu), nejsilnější signál, nejvyšší riziko pádu,
nejlepší Buffettovo skóre a náladu titulků. Pod ním je seznam **„Co dnes sledovat“** – vždy
odvozený z konkrétních čísel, ne z dojmu.

### 2. Ke koupi / Ke shortu
Dva seřazené seznamy kandidátů. U každého je pravděpodobnost, skóre, třída A/B/C a první důvod.
Kliknutím na titul se otevře detail s plným odůvodněním.

**Skóre (0–100)** je vážený součet čtyř veřejně popsaných složek:

| Složka | Váha | Význam |
| --- | --- | --- |
| Síla pravděpodobnosti | 60 % | jak daleko je P(růst) nebo P(pád) od 50 % |
| Shoda titulků | 20 % | zda sentiment zpráv podporuje stejný směr |
| Validovaná převaha | 10 % | walk-forward převaha modelu na tomto titulu |
| Kvalita | 10 % | Buffettovo skóre (akcie) nebo kvalita fondu |

Třída **A** = shoduje se vše včetně kladné validované převahy, **B** = pravděpodobnost a převaha
jsou rozumné, **C** = signál je slabý nebo odporuje validaci.

### 3. Pravděpodobnost růstu i pádu
- **P(růst)** – výstup modelu (logistická regrese na 14 technických faktorech + sentiment titulků).
- **P(pád)** – doplněk do 100 %.
- **P(pád ≥ 2 %)** a **P(růst ≥ 2 %)** – empirická četnost z historie: spočítá se, jak často
  v minulosti následující den spadl/vzrostl o ≥ 2 %, a to **jen v seancích se stejnou volatilitou**.
  U každého je uveden počet vzorků, takže je vidět, o co se číslo opírá.

### 4. Odůvodnění a zdroje
Každá pravděpodobnost má rozepsané **Pro růst / Proti růstu / Rizika**. Body vznikají dvěma cestami:
- příspěvek konkrétního faktoru modelu v log-odds (např. „RSI14 34 → příspěvek +0,56 (pro růst)“),
- klasická technická pravidla (překoupení, trend vůči SMA50, gap, objem, vzdálenost od maxima).

U každého titulu je seznam **Zdrojů dat** s odkazy na Yahoo Finance (historie, klíčové ukazatele,
RSS zprávy) a popis vlastních výpočtů. Nic není „černá skříňka“.

### 5. Buffettův filtr („osobní Warren Buffett“)
U akcií se hodnotí 12 položek se skutečnými fundamenty z Yahoo: ROE, čistá a hrubá marže,
zadlužení (D/E), růst zisku a tržeb, volný peněžní tok, P/E, P/B, beta, dividenda a dlouhodobé
zhodnocení (CAGR). Každá položka má práh, váhu a výsledek ✓/✗, skóre je jejich vážený součet.

U fondů firemní fundamenty neexistují, proto se hodnotí dlouhodobé zhodnocení, volatilita,
maximální propad a výnos na jednotku rizika – s vlastním hodnocením „kvalita fondu“.

Jde o **zjednodušený kvantitativní filtr**. Opravdový výběr akcií zahrnuje i kvalitativní analýzu
(konkurenční výhoda, management), kterou z dat spočítat nelze.

### 6. Zpravodaj
Nejčerstvější titulky ze všech 102 titulů, deduplikované, seřazené podle času, s označením
sentimentu a odkazem na původní článek. Titulky zůstávají v původním jazyce (zdroj Yahoo Finance).

---

## Co čísla skutečně říkají

Po skenu 102 titulů vychází průměrná walk-forward přesnost ~50 % a **průměrná převaha nad
základem kolem −2 %**. To je poctivý výsledek, ne chyba:

- **Základ rozhoduje.** Když 53 % dnů roste, vždycky „nahoru“ dá 53 %. Přesnost sama nic neznamená,
  proto je u všeho i převaha nad většinovou třídou.
- **AUC ≈ 0,5 znamená nulovou schopnost řadit.** Část titulů se pohybuje 0,47–0,51, tedy šum.
- **`tools/diagnose.js` dokazuje, že nejde o chybu v kódu.** Kontroluje zarovnání labelů, ověřuje,
  že se faktory nemění při odříznutí budoucnosti, a běží kontrolu s promíchanými labely, která
  spadne na ~50 %.
- **Sentiment titulků se nevaliduje.** Zprávy jsou dostupné jen za poslední dny, takže je nelze
  backtestovat. Proto je veden jako oddělený, jasně označený nadstavbový signál.

Když se průměrná převaha dostane pod nulu, dashboard sám zobrazí varování a seznamy označí jako
watchlist. To je záměr: nástroj má ukazovat realitu, ne prodávat jistotu.

---

## Konfigurace

**`universe.json`** – co sledovat (102 titulů: 84 akcií + 18 fondů/ETF, rozdělené do sektorů).
Přidání titulu = jeden řádek:

```json
{ "symbol": "AMD", "sector": "Technologie" }
```

**`config.json`** – nastavení výpočtů:

```jsonc
{
  "universeFile": "universe.json",
  "marketBenchmark": "SPY",
  "historyRange": "5y",
  "scan": { "concurrency": 5 },
  "recommendations": { "minProbability": 0.55, "maxPerSide": 12 },
  "risk": { "dropThreshold": 0.02, "lookbackDays": 750, "regimes": 5 },
  "model": {
    "trainWindow": 200,
    "iterations": 400,
    "retrainEvery": 5,        // přeučení po dávkách (bez náhledu do budoucnosti)
    "decisionThreshold": 0.5
  }
}
```

Zvýšení `maxPerSide` prodlouží seznamy, `minProbability` je zpřísní. Snížení `concurrency`
pomůže, pokud Yahoo začne omezovat požadavky.

---

## Publikování na GitHub Pages (sdílený odkaz)

**Proč ne rovnou nasadit tuhle stránku:** dashboard je součástí Node serveru, který při každém
zobrazení stahuje data z Yahoo Finance. GitHub Pages umí hostovat jen statické soubory – nemá
kde běžet server a prohlížeč nemůže volat Yahoo přímo (chybí CORS hlavičky). Řešení je proto
jiné: **workflow na GitHubu trh proskenuje, výsledek vloží do stránky a tu publikuje.**

Připravený postup:

1. Na GitHubu vytvořte **veřejný** repozitář (např. `provisor`) – u soukromého vyžaduje Pages placený plán.
2. Nahrajte obsah této složky (`universe.json`, `config.json`, `src/`, `public/`, `tests/`, `tools/`,
   `scripts/`, `README.md`, `package.json`, `.github/`). Nesdílejte složky `data/`, `dist/`, `.cache/`.
3. V repozitáři otevřete **Settings → Pages → Source** a zvolte **GitHub Actions**.
4. Workflow se spustí při každém pushi a dále **každých 30 minut ve všední dny** (cron v UTC,
   může se zpozdit). Stránka pak běží na `https://<vaše-jméno>.github.io/<repozitář>/`.
5. Ruční spuštění: **Actions → Publikovat na GitHub Pages → Run workflow**.

Co to znamená:

- Stránka je **statická**: obsahuje poslední sken z CI, ne živé dotazy. Aktualizuje se podle workflow.
- Každý s odkazem si ji otevře v prohlížeči – přesně jak chcete.
- Pokud se workflow ve vašem repozitáři dlouho nic neděje, GitHub plánované akce po 60 dnech nečinnosti
  vypne; stačí je znovu zapnout nebo spustit ručně.
- Živý server s průběžným skenem zůstává lokálně (`start-dashboard.cmd`).

Přihlášení k GitHubu nepotřebuji – nahraje se to z vašeho účtu (webovým rozhraním nebo přes `git`,
který na tomto počítači zatím není nainstalovaný).

### Nahrání jedním příkazem (volitelné)

Máte-li nainstalovaný Git (`winget install Git.Git`), můžete po založení prázdného repozitáře spustit:

```powershell
.\publish.ps1
```

Skript se zeptá na `uživatel/repozitář`, vytvoří commit a nahraje jej. Přihlášení k GitHubu
odsouhlasíte **sami v prohlížeči** přes Git Credential Manager – žádné heslo ani token
se nikam neukládá. Následně jen zapnete Pages (Source: GitHub Actions).

---

## Plánování na Windows

```bat
scripts\install-task.cmd     :: sken každých 15 minut
scripts\uninstall-task.cmd   :: odebrání úlohy
```

Úloha spouští `scripts\run-scan.cmd` → `scan-if-open`, takže mimo obchodní hodiny (po–pá 9:30–16:00
newyorského času) se okamžitě ukončí. Výstup se připisuje do `data\scan-log.txt`.

---

## API

| Endpoint | Vrací |
| --- | --- |
| `GET /api/scan` | Zahájí sken, pokud jsou data starší než 10 min. `?force=1` vynutí nový |
| `GET /api/status` | `{ running, done, total, error, hasResult, generatedAt }` |
| `GET /api/last` | Poslední výsledek (z paměti nebo z `data/last-scan.json`) |
| `GET /api/health` | `{ ok: true, disclaimer }` |

Server poslouchá jen na `127.0.0.1` a blokuje přístup mimo `public/`.

---

## Omezení a poctivé výhrady

- Yahoo endpointy jsou **neoficiální**: mohou být zpožděné, omezované a měnit formát. Fetcher
  opakuje požadavky s odstupem a při selhání použije poslední cache, aby titul nevypadl.
- Nejsou to real-time data; zpoždění bývá v řádu minut až ~15 minut.
- Fundamenty jsou bodové (aktuální), ne point-in-time – backtest Buffettova skóre proto neexistuje.
- Backtest modelu používá surové ceny; `adjClose` je k dispozici, ale do faktorů zatím nevstupuje.
- Žádné shortování, páka, poplatky nad rámec `transactionCostBps`, žádný model likvidity.

---

## Soubory

```
universe.json               sledované tituly a sektory
config.json                 parametry výpočtů
src/cli.js                  scan | status | backtest | serve | watch | scan-if-open
src/predict.js              pipeline jednoho titulu a agregace skenu
src/server.js               dashboard + API s průběhem skenu
src/data/yahoo.js           ceny (chart) + zprávy (RSS)
src/data/cache.js           disk cache s TTL a záložní kopií
src/features/technical.js   14 technických faktorů
src/features/sentiment.js   finanční slovník, negace, vážení času
src/features/fundamentals.js ROE, marže, P/E… (Yahoo cookie + crumb)
src/features/dropRisk.js    empirické pravděpodobnosti pádu/růstu
src/analysis/buffett.js     Buffettův kontrolní seznam a kvalita fondů
src/analysis/reasons.js     české odůvodnění z konkrétních čísel
src/analysis/recommend.js   seznamy koupi/short + skóre a třídy
src/analysis/briefing.js    denní zpravodaj
src/analysis/czech.js       české popisky a formátování
src/model/logreg.js         logistická regrese
src/model/backtest.js       walk-forward validace
public/index.html           dashboard (vanilka JS, bez buildu)
tests/                      testy (node:test)
tools/                      diagnostika, timing, smoke test, inspekce titulu
scripts/                    plánovač úloh
```

---

## Když něco nefunguje

| Problém | Řešení |
| --- | --- |
| `HTTP 429` / omezování | Snižte `scan.concurrency`, zkraťte seznam, počkejte pár minut |
| `Fundamenty nejsou dostupné` | Yahoo změnilo endpoint; Buffettovo skóre se u titulu nezobrazí, zbytek funguje |
| `Chart unavailable for X` | Neplatný nebo stažený titul – zkontrolujte jej na Yahoo Finance |
| Dashboard hlásí chybu skenu | Ověřte, že běží `node src\cli.js serve` |
| `npm` nejde spustit | Očekávané – projekt npm nepotřebuje, používejte `node` |
| Úloha se nespustila | `schtasks /Query /TN "Provisor Market Scan"`; instalátor spusťte jako správce |
