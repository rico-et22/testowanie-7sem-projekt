# Zestaw Testów Wydajnościowych Frontendu: Klub Absolwenta WSIiZ

Projekt z przedmiotu: **Testowanie i jakość oprogramowania** (semestr 7).  
Testowana aplikacja: **Klub Absolwenta Wyższej Szkoły Informatyki i Zarządzania w Rzeszowie**  
Adres URL: [https://absolwent.wsiz.edu.pl/](https://absolwent.wsiz.edu.pl/)  
Platforma: **WordPress** z wtyczką optymalizacyjną **WP Rocket**, siecią **RocketCDN** oraz silnikiem widoków **Toolset**.

---

## 1. Cel i zakres projektu

Zgodnie z wytycznymi zaliczenia projektu ([wytyczne.md](wytyczne.md)):
- Wybrano oficjalny portal uczelniany WSIiZ.
- Zrealizowano testy wydajnościowe po stronie klienta i serwera WWW (Core Web Vitals, czasy TTFB, audyt protokołów sieciowych, struktury wagowej zasobów oraz badanie interaktywności i metryki INP).
- Wyniki są automatycznie agregowane do formatów CSV, JSON oraz tabelarycznych zestawień Markdown w celu przygotowania końcowej dokumentacji w formacie PDF.
- Projekt nie realizuje inwazyjnych testów przeciążeniowych (DDoS / Stress testing) w celu poszanowania stabilności produkcyjnej infrastruktury uczelni i uniknięcia blokad przez WAF.

---

## 2. Architektura zestawu testowego

```
Testowanie_7sem_projekt/
├── config/
│   ├── pages.js            # Lista 7 reprezentatywnych podstron WordPressa
│   ├── profiles.js         # 8 konfiguracji urządzeń, sieci i stanów pamięci podręcznej
│   └── budgets.js          # Progi Core Web Vitals (Good/Warn/Error) oraz budżety zasobów
├── scripts/
│   ├── lighthouse-matrix.js# Rdzeń: macierz Lighthouse headless (3 powtórzenia z medianą)
│   ├── user-flows.js       # Pomiary interakcji (Lighthouse User Flows + Puppeteer: INP, TBT)
│   ├── server-timing.js    # Badanie TTFB: cache WP Rocket vs pominięcie cache (PHP/MySQL)
│   ├── http-audit.js       # Rejestracja HAR, analiza HTTP/1.1, kompresji, nagłówków i grafik
│   ├── crux.js             # Pobieranie danych terenowych z bazy Chrome UX Report (Google API)
│   ├── budget.js           # Weryfikacja budżetów wydajności (LHCI assert) na zebranych danych
│   ├── summarize.js        # Agregator wszystkich wyników do CSV i Markdown
│   └── lib/                # Moduły pomocnicze (Chrome launcher, Puppeteer, statystyka, I/O)
├── results/                # Katalog wyjściowy ze wszystkimi surowymi danymi i raportami
│   ├── lighthouse/         # Raporty JSON ze wszystkich przebiegów oraz raporty HTML
│   ├── flows/              # Interaktywne raporty HTML i JSON ze ścieżek użytkownika
│   ├── server/             # Surowe czasy żądań (timing.csv) i statystyki TTFB (summary.json)
│   ├── http/               # Pliki HAR dla każdej podstrony oraz resources.csv
│   ├── crux/               # Zapisane dane z API Chrome UX Report
│   ├── lhci/               # Zestawienie asercji budżetów wydajności (budget-assertions.csv)
│   └── summary/            # Ostateczne pliki CSV i summary.md do wklejenia do sprawozdania
├── lighthouserc.cjs        # Konfiguracja reguł Lighthouse CI
├── package.json
└── README.md
```

---

## 3. Wymagania i instalacja

- **Node.js**: wersja `>= 20.x`
- **pnpm**: wersja `>= 10.x`
- Zainstalowana przeglądarka **Google Chrome** w systemie macOS/Linux/Windows.

Instalacja zależności:
```bash
pnpm install
```

Opcjonalnie (dla danych CrUX): Utwórz plik `.env` i podaj klucz Google API z włączoną usługą *Chrome UX Report API*:
```env
CRUX_API_KEY=twoj_klucz_api
```
*(Brak klucza nie blokuje pozostałych testów — skrypt po prostu pominie zapytania do CrUX).*

---

## 4. Instrukcja uruchamiania testów

Każdy moduł testowy można uruchomić niezależnie:

### A. Szybki test weryfikacyjny (Smoke / Quick)
Wykonuje po 1 przebiegu dla 4 kluczowych stron na wszystkich 8 profilach (zajmuje ~5-6 minut):
```bash
pnpm test:lh:quick
```

### B. Pełna macierz Lighthouse
Wykonuje 3 powtórzenia z kalkulacją mediany dla wszystkich 7 stron i 8 profili urządzeń/sieci:
```bash
pnpm test:lh
```
*Parametry opcjonalne:*
- `pnpm test:lh --runs=3` (domyślnie 3)
- `pnpm test:lh --pages=home,news-list` (ograniczenie do wybranych stron)
- `pnpm test:lh --profiles=mobile-4g,desktop` (ograniczenie do profili)
- `pnpm test:lh --resume` (wznawia przerwane testy, pomijając już zapisane pliki JSON)

### C. Testy interakcji i opóźnionego JavaScriptu (User Flows / INP)
Mierzy rzeczywisty koszt wykonania skryptów po zdarzeniach użytkownika (akceptacja cookie, rozwinięcie menu, scroll, filtrowanie, wyszukiwarka):
```bash
pnpm test:flows
```

### D. Badanie czasu serwera (TTFB: Cache vs PHP)
Wykonuje lekkie zapytania HTTP po sam dokument HTML, porównując czas generowania statycznego pliku przez WP Rocket z zapytaniem z ominięciem cache:
```bash
pnpm test:server
```

### E. Audyt HTTP i rejestracja plików HAR
Uruchamia bezgłowy Chrome z przechwytywaniem zdarzeń CDP, zapisuje pełne archiwa HAR dla każdej strony oraz analizuje nagłówki bezpieczeństwa, kompresję i formaty grafik:
```bash
pnpm test:http
```

### F. Weryfikacja budżetów wydajności (LHCI Assert)
Sprawdza zebrane raporty Lighthouse pod kątem przekroczenia progów Core Web Vitals i rozmiarów zasobów bez wykonywania dodatkowych zapytań do serwera:
```bash
pnpm test:budget
```

### G. Pobranie danych terenowych (CrUX)
```bash
pnpm test:crux
```

### H. Zbiorcza agregacja wyników
Zbiera dane ze wszystkich testów i tworzy zestawienia CSV oraz dokument `results/summary/summary.md`:
```bash
pnpm summarize
```

### I. Uruchomienie całego zestawu po kolei
```bash
pnpm test:all
```

---

## 5. Metodologia pomiarowa

### Dlaczego 3 przebiegi z medianą?
Pojedynczy wynik testu Lighthouse jest podatny na losowe fluktuacje sieciowe, opóźnienia DNS, obciążenie serwera uczelnianego w danym momencie oraz cykle pracy procesora lokalnej maszyny. Zgodnie z oficjalną metodologią Google Chrome Performance Team, seria powtórzeń i odrzucenie wartości skrajnych na rzecz **mediany** pozwala uzyskać deterministyczny i obiektywny wynik.

### Profile testowe w macierzy
1. `mobile-4g` — emulacja urządzenia mobilnego (Moto G Power), symulowany throttling 4G (150 ms RTT, 1.6 Mb/s), zimny cache.
2. `mobile-3g` — symulacja ograniczonego zasięgu komórkowego (300 ms RTT, 700 Kb/s), zimny cache.
3. `desktop` — okno 1350×940 px, symulowane łącze stacjonarne (40 ms RTT, 10 Mb/s).
4. `desktop-nothrottle` — brak symulacji, pomiar na rzeczywistym łączu fizycznym.
5. `mobile-4g-warm` — ciepła pamięć podręczna przeglądarki (tzw. repeat view; symulacja ponownych odwiedzin użytkownika).
6. `desktop-warm` — ciepły cache przeglądarki na desktopie.
7. `mobile-4g-nocache` — wymuszenie ominięcia pamięci podręcznej serwera WP Rocket przez parametr URL (`?nocache=timestamp`).
8. `desktop-nocache` — wymuszenie ominięcia cache serwera na desktopie.

### Wpływ mechanizmu "Delay JS" w WP Rocket
Portal stosuje technikę opóźniania ładowania skryptów (`RocketLazyLoadScripts`), która blokuje wstrzykiwanie znaczników `<script>` aż do momentu wykrycia fizycznego zdarzenia w oknie przeglądarki (np. `mousemove`, `scroll`, `touchstart`). W standardowym teście Lighthouse strona notuje sztucznie zaniżony wskaźnik TBT (często 0 ms). Zastosowany w projekcie test **User Flows** celowo generuje pierwsze interakcje, dzięki czemu raportuje realny koszt wykonania odroczonego kodu (tzw. Long Tasks i metryka INP).

---

## 6. Kluczowe wnioski techniczne do raportu PDF

Podczas badań zidentyfikowano następujące fakty inżynierskie, które warto omówić w dokumentacji:

1. **Brak wsparcia dla protokołu HTTP/2**: Serwer uczelniany obsługuje wyłącznie protokół **HTTP/1.1**. Przeglądarka może otworzyć maksymalnie 6 równoległych połączeń TCP do domeny głównej, co powoduje zjawisko blokowania kolejki (Head-of-Line blocking) przy pobieraniu ponad 50 zasobów.
2. **Krytyczny element LCP**: Głównym elementem wpływającym na czas Largest Contentful Paint strony głównej jest nieskompresowany plik tła graficznego `Tlo_1.png` o wadze **~2.2 MB** serwowany z RocketCDN w formacie PNG. Na łączu mobilnym skutkuje to LCP przekraczającym 15 sekund.
3. **Drastyczna różnica TTFB przy braku cache**: Serwowanie strony z pliku statycznego WP Rocket daje odpowiedź w ~100–150 ms. Wszelkie operacje dynamiczne (np. wyszukiwarka `?s=`, żądania bez nagłówka cache) wymagają pełnego uruchomienia silnika PHP i zapytań do bazy MySQL, co wydłuża TTFB do **1200–1400 ms** (spadek wydajności ponad 8-krotny).
4. **Brak nowoczesnych formatów WebP/AVIF**: Mimo wdrożenia RocketCDN, duża część zasobów graficznych nie jest konwertowana do formatów następnej generacji, generując zbędny transfer.

---

## 7. Przygotowanie dokumentu końcowego (PDF na Moodle)

Aby spełnić wymóg z `wytyczne.md` (złożenie dokumentacji w formacie PDF):
1. Uruchom `pnpm test:all` lub poszczególne polecenia.
2. Otwórz wygenerowany plik `results/summary/summary.md`.
3. Wykorzystaj zawarte w nim tabele wyników, porównania oraz wykresy z raportów HTML (z katalogów `results/lighthouse/` i `results/flows/`).
4. Wygeneruj końcowy raport PDF z opisem założeń, tabelami wyników i rekomendacjami naprawczymi.
