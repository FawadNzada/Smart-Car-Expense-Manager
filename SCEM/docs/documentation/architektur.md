# SCEM – Architektur und Implementierung

**Projekt:** Smart Car Expense Manager  
**Dokumentationsstand:** 28.12.2026  
**GitHub-Issue:** #27 – Projektdokumentation

Weitere Dokumente: [Datenbank](datenbank.md) · [REST-API](api.md) · [Benutzerhandbuch](benutzerhandbuch.md) · [Integrationstests](../testing/integrationstest.md)

## 1. Ziel und Systemübersicht

SCEM unterstützt die gemeinsame Nutzung von Fahrzeugen. Benutzer verwalten Fahrzeuge, Gruppen, Reservierungen, Fahrten und Ausgaben. Gemeinsame Kosten werden auf Gruppenmitglieder aufgeteilt; offene Forderungen können eingesehen und als bezahlt markiert werden. Statistiken geben einen Überblick über Kosten und Fahrzeugnutzung. Belege lassen sich per OCR erfassen, überprüfen und mit einer Ausgabe speichern. Eine lokale KI ergänzt die Kostenstatistik mit einer textlichen Beobachtung.

Das System ist als Webanwendung mit getrenntem Frontend und Backend aufgebaut.

```mermaid
flowchart LR
    U[Benutzer im Browser] --> F[Angular Frontend]
    F <-->|Anmeldung und Token| K[Keycloak]
    F <-->|REST API: JSON und Bilder| A[ASP.NET Core WebAPI]
    A -->|Token-Prüfung und Berechtigungen| K
    A --> P[Persistence / EF Core]
    P <--> D[(SQLite)]
    A --> T[Tesseract OCR]
    A --> O[Ollama lokal]
```

## 2. Technologien

| Bereich | Technologie | Aufgabe |
| --- | --- | --- |
| Frontend | Angular, TypeScript, HTML, CSS | Ansichten, Formulare, Navigation, Datenvisualisierung |
| Backend | ASP.NET Core Web API, .NET 9, C# | REST-Schnittstellen, Geschäftslogik, Eingabeprüfung und Berechtigungen |
| Persistenz | Entity Framework Core, SQLite | Lesen, Speichern und Migration des Datenmodells |
| Anmeldung | Keycloak, OpenID Connect, JWT | Authentifizierung und Rollen |
| API-Test | Swagger / OpenAPI | Endpunkte und Request-/Response-Formate prüfen |
| OCR | Tesseract mit deutschen und englischen Sprachdaten | Texterkennung aus Belegbildern |
| KI-Kostenanalyse | Ollama, Modell `qwen2.5:1.5b` | Lokale qualitative Kostenbeobachtung |
| Versionsverwaltung | Git / GitHub | Quellcode, Issues, Dokumentation und Teamarbeit |

## 3. Projektstruktur

Ausgehend vom Verzeichnis `SCEM/`:

```text
SCEM/
├── Backend/
│   ├── Base/                       Gemeinsame Basisbausteine
│   ├── Base.Web/                   Gemeinsame Web-Bausteine
│   ├── Core/Entities/              Fachliches Datenmodell
│   ├── Persistence/
│   │   ├── ApplicationDBContext.cs EF-Core-Datenbankkontext
│   │   ├── Mapping/                Tabellen- und Beziehungsdefinitionen
│   │   └── Migrations/             Versionierte Schemaänderungen
│   └── WebApi/
│       ├── Controllers/            REST-Endpunkte
│       ├── tessdata/               OCR-Sprachdaten
│       ├── Program.cs              Start, Dependency Injection, Konfiguration
│       └── appsettings.json        Umgebungskonfiguration
├── Frontend/
│   └── src/app/                    Angular-Komponenten, Routen, Dienste
└── docs/
    ├── documentation/              Projektdokumentation
    └── testing/                    Testprotokoll
```

### 3.1 Frontend

Angular-Komponenten trennen Darstellung (HTML/CSS) und Anwendungslogik (TypeScript). Die Router-Konfiguration bestimmt die Navigation. HTTP-Aufrufe verbinden Formulare und Übersichten mit dem Backend. Der Benutzer sieht nach dem Speichern die vom Server gelieferten Daten; die SQLite-Datenbank ist die maßgebliche Datenquelle.

| Ansichten | Verantwortlichkeit |
| --- | --- |
| Home / Dashboard | Einstieg und Kennzahlen |
| Vehicles | Fahrzeugliste, Details, Erstellen, Bearbeiten |
| Groups | Gruppen, Mitglieder, Fahrzeugzuordnung |
| Reservations / Trips | Planung, Fahrtdokumentation und Status |
| Expenses | Ausgaben, OCR, Beleganzeige und Kostenaufteilung |
| Debts | Forderungen, Zahlungsstatus und Optimierung |
| Statistics | Kosten-, Fahrt-, Reservierungs- und Schuldenübersicht |
| Profile / Admin | Benutzerprofil bzw. rollenabhängige Administration |

Ein nicht angemeldeter Benutzer sieht auf der Startseite keine persönlichen Kennzahlen. Nicht abrufbare Werte werden als Striche dargestellt, damit fehlende Daten nicht fälschlich als null interpretiert werden.

### 3.2 Backend

Controller empfangen HTTP-Anfragen, validieren Eingaben und verwenden DTOs (Data Transfer Objects) für den Datenaustausch. Geschäftsregeln wie Fahrzeugzuordnung, Gruppenmitgliedschaft, gültige Beträge und Zustandswechsel werden serverseitig kontrolliert. Der Datenzugriff erfolgt über die Persistence-Schicht und EF Core. Abhängigkeiten werden in `WebApi/Program.cs` registriert.

### 3.3 Persistenz

`ApplicationDBContext` verbindet die Entitäten mit SQLite. Die Mapping-Dateien definieren Schlüssel, Beziehungen und Einschränkungen. EF-Core-Migrationen ermöglichen eine nachvollziehbare Entwicklung des Schemas. Belege sind mit einer Ausgabe verknüpft und werden als Bildbytes in der Datenbank gespeichert.

## 4. Wichtige Abläufe

### 4.1 Anmeldung und geschützter Datenzugriff

1. Der Benutzer meldet sich über Keycloak an.
2. Das Frontend sendet einen gültigen Access Token als Bearer-Token an geschützte REST-Endpunkte.
3. Das Backend prüft den Token, die erforderliche Policy und die fachlichen Berechtigungen.
4. Zugelassene Daten werden aus SQLite gelesen bzw. gespeichert und über die API zurückgegeben.

Die Policies `NormalUser` und `AdminUser` regeln den Zugang zu Funktionen. Zusätzlich werden beispielsweise Gruppenmitgliedschaft, Eigentümerschaft und die Rolle als Gläubiger geprüft. Eine ausgeblendete Schaltfläche im Frontend allein ist kein ausreichender Zugriffsschutz.

### 4.2 Ausgabe mit Beleg und OCR

```mermaid
sequenceDiagram
    actor B as Benutzer
    participant F as Angular
    participant A as WebAPI
    participant T as Tesseract
    participant D as SQLite
    B->>F: Belegbild auswählen
    F->>A: POST /Receipt/scan
    A->>T: Bild lesen und Text erkennen
    T-->>A: Erkannter Text
    A-->>F: Betrag, Datum, Händler, Kategorie, Konfidenz
    B->>F: Vorschläge prüfen und gegebenenfalls korrigieren
    F->>A: POST /Expense/with-receipt
    A->>D: Ausgabe und Bild speichern
    A-->>F: HTTP 201 + Ausgabe-ID
    F->>A: GET /Expense/{id}/receipt/info
    F->>A: GET /Expense/{id}/receipt
    A-->>F: Metadaten und Bild
```

Der Scan speichert selbst noch keine Ausgabe. Tesseract verarbeitet JPEG- und PNG-Bilder lokal, maximal 10 MB und 20 Megapixel beim Scan. Betrag, Datum, Händler und Kategorie sind Vorschläge, keine garantierten Ergebnisse. Der Benutzer muss sie überprüfen. Ein Beleg ist optional: Manuell erfasste Ausgaben ohne Bild bleiben möglich.

### 4.3 Kostenaufteilung und Zahlungsoptimierung

Eine Ausgabe kann auf berechtigte Mitglieder derselben Gruppe aufgeteilt werden. Die Anteile werden gleichmäßig oder benutzerdefiniert berechnet. Die Summe der Anteile muss dem Ausgabenbetrag entsprechen. Aus offenen Anteilen ergeben sich Forderungen zwischen zahlendem Benutzer und den beteiligten Mitgliedern.

Die Optimierung berechnet Nettosalden und schlägt Ausgleichszahlungen vor. Sie löst keine Banküberweisung aus. Der Gläubiger kann den Zahlungsstatus einer Forderung als bezahlt markieren.

### 4.4 Statistiken und lokale KI

Die Statistik aggregiert die vorhandenen Fahrzeug-, Ausgaben-, Fahrt-, Reservierungs- und Schuldendaten. Die Kostenanalyse betrachtet sechs Kalendermonate einschließlich des aktuellen Monats. Verglichen werden gleich lange Zeiträume des laufenden und vorherigen Monats.

Der Endpunkt `POST /AiCostSummary` prüft die vom Frontend gelieferten Aggregate und berechnet Differenz und Prozentänderung in C#. Bei einer Vergleichsbasis von null wird keine Prozentänderung ausgewiesen. Ollama erhält ausschließlich den qualitativen Trend und erstellt eine ergänzende Beobachtung. Die Zahlen werden nicht vom Sprachmodell erzeugt. Die Analyse ersetzt keine Prüfung der Buchungsdaten und ist keine Finanzberatung.

## 5. Lokale Entwicklungsumgebung

Voraussetzungen: .NET-9-SDK, zum Angular-Projekt passende Node.js-/npm-Version, Git, konfigurierte Keycloak-Instanz; für die KI-Funktion zusätzlich Ollama. Die folgenden Befehle sind für Windows-Terminals vorgesehen.

### Backend

Im Verzeichnis `SCEM/Backend`:

```cmd
dotnet restore WebApi\WebApi.csproj
dotnet build WebApi\WebApi.csproj
dotnet ef dbcontext info --project Persistence\Persistence.csproj --startup-project WebApi\WebApi.csproj
dotnet ef database update --project Persistence\Persistence.csproj --startup-project WebApi\WebApi.csproj
dotnet run --project WebApi\WebApi.csproj
```

Vor einem Datenbankupdate die bestehende Datenbank sichern und den richtigen Datenpfad prüfen; siehe [Datenbank](datenbank.md). Für EF-Befehle muss die passende EF-Core-CLI installiert sein. Die im Test verwendete API war unter `http://localhost:5123` erreichbar; Swagger unter `http://localhost:5123/swagger`.

### Frontend

In einem zweiten Terminal im Verzeichnis `SCEM/Frontend`:

```cmd
npm ci
npx ng serve
```

Bei fehlender Lockdatei wird anstelle von `npm ci` zunächst `npm install` verwendet. Anschließend die vom Entwicklungsserver angegebene URL öffnen (üblicherweise `http://localhost:4200`).

### Keycloak, OCR und Ollama

- Keycloak mit dem zum Projekt passenden Realm, Client, Rollen und Testkonten starten. Backend- und Frontend-Konfiguration müssen übereinstimmen.
- Die OCR-Sprachdateien `deu.traineddata` und `eng.traineddata` müssen unter `Backend/WebApi/tessdata/` bzw. im vorgesehenen Laufzeitverzeichnis verfügbar sein.
- Ollama installieren, starten und das Modell lokal herunterladen: `ollama pull qwen2.5:1.5b`. Die lokale Schnittstelle muss unter `http://127.0.0.1:11434` erreichbar sein. Bei nicht laufendem Server kann `ollama serve` gestartet werden.
- Lokale Verzeichnisse, Zugangsdaten, Tokens und Datenbankdateien nicht in Git einchecken. URLs und produktive Sicherheitskonfiguration sind umgebungsspezifisch.

## 6. Qualitätssicherung und Grenzen

Die manuelle Integrationsprüfung ist im [Testprotokoll](../testing/integrationstest.md) dokumentiert. Sie umfasst unter anderem Anmeldung, Ausgaben, OCR, Belegspeicherung, KI-Kostenanalyse, Reservierungen und Fahrten. OCR-Korrektheit hängt von Bildqualität und Layout ab; die KI kann trotz Formatprüfung unzutreffende qualitative Aussagen erzeugen.

Die aktuelle Dokumentation beschreibt die lokale Entwicklungsarchitektur anhand der vorliegenden Implementierung und Tests. Sie ist keine dokumentierte Produktionsfreigabe. Vor einer produktiven Bereitstellung sind beispielsweise HTTPS, sichere Konfigurationsverwaltung, Backups, Zugriffsschutz und Lasttests zu prüfen. Konkrete Umgebungswerte und neuere Änderungen sind mit dem aktuellen Repository abzugleichen.
