# SCEM – Datenbankdokumentation

**Projekt:** Smart Car Expense Manager  
**Dokumentationsstand:** 28.12.2026  
**GitHub-Issue:** #27

[Architektur](architektur.md) · [REST-API](api.md) · [Benutzerhandbuch](benutzerhandbuch.md)

## 1. Datenbanktechnologie und Schema

SCEM verwendet SQLite mit Entity Framework Core. Die Datenbankdatei heißt in der lokalen Testumgebung `DemoSyp.db`. Ihr Pfad wird konfiguriert. Laufzeit und EF-Migrationswerkzeuge müssen auf dieselbe beabsichtigte Datenbank zugreifen.

Relevante Quellcodedateien:

- `Backend/Core/Entities/`: Entitäten des fachlichen Modells.
- `Backend/Persistence/ApplicationDBContext.cs`: Datenbankkontext.
- `Backend/Persistence/Mapping/`: Tabellen, Schlüssel, Fremdschlüssel und Beziehungen.
- `Backend/Persistence/Migrations/`: Änderungen am Schema.
- `Backend/Persistence/Migrations/ApplicationDbContextModelSnapshot.cs`: EF-Modellstand zur letzten Migration.

## 2. Fachliche Entitäten

Die folgende Übersicht beschreibt das **logische Datenmodell**. Sie ist kein vollständiger SQL-DDL-Export. Schreibweisen, Spaltentypen, Indizes und zusätzliche Felder sind verbindlich im aktuellen EF-Mapping und im Model-Snapshot definiert.

| Entität | Aufgabe | Relevante Eigenschaften |
| --- | --- | --- |
| User | Anwendungsbenutzer mit Bezug zu Keycloak | Id, Username, Email, FirstName, LastName, Profilbild |
| Vehicle | Fahrzeugstammdaten | Id, Brand, Model, LicensePlate, FuelLevel, Status, Image |
| Group | Gemeinsame Fahrzeugnutzung | Id, Name, Description, OwnerId, Mitglieder und Fahrzeuge |
| UserGroup | Mitgliedschaft eines Benutzers in einer Gruppe | UserId, GroupId |
| Reservation | Reservierung eines Fahrzeugs | Id, VehicleId, DriverId, Date, StartTime, EndTime, Status, Notes |
| Trip | Fahrt mit einem Fahrzeug | Id, VehicleId, DriverId, StartLocation, Destination, Date, StartTime, EndTime, StartMileage, EndMileage, Status, Notes |
| Expense | Fahrzeugbezogene Ausgabe | Id, Category, Amount, Date, PaidById, VehicleId, optional TripId, Notes |
| ExpenseShare | Kostenanteil bzw. Forderung | Id, ExpenseId, UserId, Amount, GroupId, IsPaid, PaidAt |
| ExpenseReceipt | Optionaler gespeicherter Beleg | ExpenseId, Image, ContentType, Merchant, CreatedAt |
| Settlement | Im EF-Modell vorhandene Ausgleichsentität | Details siehe Entität und Mapping im Repository; die dokumentierten Forderungsfunktionen verwenden ExpenseShare. |

### 2.1 Beziehungen

```mermaid
erDiagram
    USER ||--o{ USER_GROUP : Mitglied
    GROUP ||--o{ USER_GROUP : hat
    USER ||--o{ GROUP : besitzt
    USER ||--o{ RESERVATION : reserviert
    VEHICLE ||--o{ RESERVATION : betrifft
    USER ||--o{ TRIP : faehrt
    VEHICLE ||--o{ TRIP : betrifft
    USER ||--o{ EXPENSE : bezahlt
    VEHICLE ||--o{ EXPENSE : verursacht
    TRIP o|--o{ EXPENSE : optional_zugeordnet
    EXPENSE ||--o{ EXPENSE_SHARE : verteilt
    USER ||--o{ EXPENSE_SHARE : Anteil
    GROUP o|--o{ EXPENSE_SHARE : Gruppenkontext
    EXPENSE ||--o| EXPENSE_RECEIPT : Beleg
```

Zusätzlich können Gruppen Fahrzeuge über die Navigation `Group.Vehicles` zuordnen. Die dokumentierte Gruppenlogik prüft, ob Fahrzeuge bereits einer anderen Gruppe zugeordnet sind. Die technische Umsetzung dieser Zuordnung ist dem aktuellen EF-Mapping zu entnehmen. Settlement ist im Modell vorhanden, aber mangels verifizierter Beziehungsdetails nicht im Diagramm eingezeichnet.

## 3. Ausgaben und Belege

### 3.1 Expense

Jede Ausgabe gehört genau einem Fahrzeug und einem zahlenden Benutzer. Die Verknüpfung zu einer Fahrt ist optional. Der Betrag wird als `decimal` im C#-Modell verarbeitet; die API prüft positive Beträge und zulässige Nachkommastellen. Die Oberfläche zeigt Euro an. Eine Ausgabe ohne Beleg ist weiterhin zulässig.

### 3.2 ExpenseReceipt

Die am 27.12.2026 getestete Tabellenstruktur:

| Spalte | Inhalt / C#-Typ | Einschränkung |
| --- | --- | --- |
| ExpenseId | int | Primärschlüssel und Fremdschlüssel zu Expense |
| Image | byte[] | Pflichtfeld; Bild als BLOB |
| ContentType | string | Pflichtfeld, max. 32 Zeichen im Mapping |
| Merchant | string? | Optional, max. 120 Zeichen |
| CreatedAt | DateTime | Pflichtfeld; Anlagezeitpunkt, standardmäßig UTC |

Die gemeinsame Schlüsselspalte `ExpenseId` stellt eine 1:0..1-Beziehung her: Eine Ausgabe hat höchstens einen Beleg, und ein Beleg gehört genau einer Ausgabe. Wird die Ausgabe zulässig gelöscht, wird der zugehörige Beleg per Cascade Delete entfernt.

Bilder werden nicht als öffentliche Dateien im Frontend abgelegt. Das Backend liefert sie über geschützte API-Endpunkte und prüft die Zugriffsberechtigung. Der Händlername ist ein optionaler Bestandteil des Belegs. Die OCR-Rohdaten werden nicht als zusätzliche Belegspalten in diesem Mapping gespeichert.

### 3.3 ExpenseShare und Schulden

`ExpenseShare.ExpenseId` verweist auf die zugehörige Ausgabe. Der Schuldner ist der Benutzer des Kostenanteils; der Gläubiger wird aus `Expense.PaidById` bestimmt. `GroupId` stellt einen optionalen Gruppenkontext bereit. `IsPaid` und `PaidAt` dokumentieren den Zahlungsstatus. Die API kontrolliert die Berechtigung zum Markieren einer Forderung als bezahlt.

## 4. Datenintegrität

| Beziehung | Dokumentiertes Löschverhalten |
| --- | --- |
| Expense → ExpenseReceipt | Cascade: Beleg wird mit der Ausgabe entfernt |
| Expense → ExpenseShare | Cascade im Mapping; API kann Löschungen bei vorhandenen Anteilen verhindern |
| Expense → Vehicle / PaidBy | Restrict |
| Expense → Trip | SetNull bei optionalem Bezug |
| ExpenseShare → User | Restrict |
| ExpenseShare → Group | Optionaler Gruppenkontext, SetNull |
| Trip / Reservation → Vehicle / Driver | Restrict |

Die Geschäftslogik ergänzt die Fremdschlüssel. Dazu gehören die Berechtigungen für Fahrzeuge und Gruppen, die Vermeidung ungültiger bzw. überlappender Reservierungen, die Prüfung von Datums- und Zeitangaben sowie die centgenaue Aufteilung von Kosten. Die konkreten Prüfungen stehen in den betreffenden Controllern.

## 5. Migrationen

Die bisherige Schemaentwicklung wird durch EF-Core-Migrationen nachvollziehbar.

| Migration | Zweck |
| --- | --- |
| InitialScemModel | Initiales Modell |
| AddVehicleEntity | Fahrzeuge |
| AddGroupEntity | Gruppen |
| AddTripEntity | Fahrten |
| AddExpenseEntity | Ausgaben |
| AddExpenseShareEntity | Kostenanteile |
| AddReservationEntity | Reservierungen |
| AddSettlementEntity | Ausgleichsentität |
| AddExpenseSharePaymentStatus | Zahlungsstatus |
| AddUserProfileImage | Profilbild |
| AddGroupToExpenseShare | Gruppenkontext für Kostenanteile |
| 20261221160922_AddExpenseReceipt | Erste, im getesteten Stand leere Belegmigration |
| 20261227130935_AddExpenseReceiptTable | Erstellt ExpenseReceipt einschließlich PK und FK |

### 5.1 Migrationen anwenden

Im Verzeichnis `SCEM/Backend` zunächst den Server stoppen, eine konsistente Sicherung der Datenbank erstellen und den Datenpfad kontrollieren:

```cmd
dotnet ef dbcontext info --project Persistence\Persistence.csproj --startup-project WebApi\WebApi.csproj
dotnet ef migrations list --project Persistence\Persistence.csproj --startup-project WebApi\WebApi.csproj
dotnet ef database update --project Persistence\Persistence.csproj --startup-project WebApi\WebApi.csproj
```

Die Verbindung wird über `ConnectionStrings:DefaultConnection` konfiguriert. Den Pfad passend zur eigenen Umgebung festlegen. Die aktuelle Datenbank nicht löschen, um einen Migrationsfehler zu beheben. Bereits angewendete Migrationen nicht nachträglich umschreiben; eine erforderliche Schemaänderung durch eine neue Migration abbilden.

### 5.2 Beispiel eines behobenen Migrationsfehlers

Im Integrationstest führte das Speichern eines Belegs zunächst zu HTTP 500 mit SQLite-Fehler `no such table: ExpenseReceipt`. Die erste Migration war zwar registriert, enthielt aber keine Anweisung zur Tabellenerstellung. Eine zusätzliche Migration `AddExpenseReceiptTable` legte die Tabelle an. Danach konnte der Beleg erfolgreich mit HTTP 201 gespeichert und über die beiden GET-Endpunkte mit HTTP 200 abgerufen werden.

## 6. Beispiel für fachliche Daten

Ausschließlich illustrative Testdaten (kein echter Kauf):

| Objekt | Beispiel |
| --- | --- |
| Vehicle | BMW 300, Testkennzeichen |
| Expense | Fuel, 39,98 EUR, 15.12.2026 |
| ExpenseReceipt | Demo Tankstelle, PNG-Beleg |
| ExpenseShare | Beispiel bei zwei gleich beteiligten Personen: je 19,99 EUR |

Die zwei Kostenanteile ergeben zusammen 39,98 EUR. Der zahlende Benutzer trägt seinen eigenen Anteil; die andere Person schuldet ihm ihren Anteil. Ob und wann eine Forderung als bezahlt gilt, wird über den Zahlungsstatus dokumentiert.

## 7. Datensicherung und Datenschutz

SQLite-Dateien enthalten Benutzerdaten und gegebenenfalls private Belegbilder. Sie dürfen nicht versehentlich als Git-Artefakt veröffentlicht werden. Bei einer Sicherung laufender Datenbanken sind SQLite-WAL-Dateien und konsistente Backups zu berücksichtigen; für die lokale Entwicklung kann der Server vorher gestoppt werden. Schlüssel, Tokens und Zugangsdaten gehören nicht in die Dokumentation oder das Repository.

Die vollständigen physischen Spaltentypen, Indizes und Fremdschlüssel aller Tabellen sind vor einer endgültigen Schemafreigabe mit dem aktuellen EF-Modellstand zu vergleichen.
