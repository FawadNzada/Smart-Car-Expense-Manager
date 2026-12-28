# SCEM – REST-API-Dokumentation

**Projekt:** Smart Car Expense Manager  
**Dokumentationsstand:** 28.12.2026  
**GitHub-Issue:** #27

[Architektur](architektur.md) · [Datenbank](datenbank.md) · [Benutzerhandbuch](benutzerhandbuch.md)

## 1. Allgemeine Angaben

| Eigenschaft | Wert |
| --- | --- |
| Lokale Basis-URL im Test | `http://localhost:5123` |
| Interaktive API-Dokumentation | `http://localhost:5123/swagger` |
| Standardformat | JSON (`application/json`) |
| Bild-Upload | `multipart/form-data` |
| Authentifizierung | Keycloak, JWT Bearer-Token |

Geschützte Endpunkte benötigen `Authorization: Bearer <access_token>`. In Swagger wird über **Authorize** ein gültiger Access Token hinterlegt. Das Backend prüft sowohl die Rollen-Policy als auch fachliche Berechtigungen. Die meisten Fachcontroller verwenden die Policy `NormalUser`; bestimmte Verwaltungsoperationen benötigen `AdminUser`.

IDs in den API-Pfaden sind numerische Datenbank-IDs. Ein Kennzeichen dient in verschiedenen Eingabe-DTOs als fachlicher Fahrzeugbezug. Die Angular-URL einer Fahrzeugdetailseite kann dagegen das Kennzeichen verwenden.

## 2. Fahrzeugverwaltung – Vehicle

| Methode | Endpunkt | Funktion |
| --- | --- | --- |
| GET | /Vehicle | Berechtigte Fahrzeuge auflisten |
| GET | /Vehicle/{id} | Fahrzeugdetails abrufen |
| POST | /Vehicle | Fahrzeug erstellen |
| PUT | /Vehicle/{id} | Fahrzeug bearbeiten |
| DELETE | /Vehicle/{id} | Fahrzeug löschen |

Fahrzeugdaten: Marke, Modell, Kennzeichen, Tankfüllstand, Status und Bild. Der Tankfüllstand muss zwischen 0 und 100 liegen. Im dokumentierten VehicleController sind PUT und DELETE an die AdminUser-Policy gebunden.

## 3. Gruppenverwaltung – Group

| Methode | Endpunkt | Funktion |
| --- | --- | --- |
| GET | /Group | Berechtigte Gruppen auflisten |
| GET | /Group/{id} | Gruppendetails |
| POST | /Group | Gruppe anlegen |
| PUT | /Group/{id} | Gruppe bearbeiten |
| DELETE | /Group/{id} | Gruppe löschen |
| PUT | /Group/{id}/vehicles | Fahrzeuge zuordnen |
| GET | /Group/{id}/members | Mitglieder auflisten |
| POST | /Group/{id}/members | Mitglied hinzufügen |
| DELETE | /Group/{id}/members/{userId} | Mitglied entfernen |

Beispiel für Fahrzeugzuordnung:

```json
{
  "licensePlates": ["L 678 W"]
}
```

Mitglieder werden im dokumentierten GroupController über eine vorhandene Benutzer-E-Mail hinzugefügt. Die Gruppe besitzt einen Eigentümer; die API prüft die erforderliche Berechtigung.

## 4. Reservierungen und Fahrten

| Methode | Endpunkt | Funktion |
| --- | --- | --- |
| GET | /Reservation | Reservierungen auflisten |
| GET | /Reservation/{id} | Reservierungsdetails |
| POST | /Reservation | Reservierung anlegen |
| PUT | /Reservation/{id} | Reservierung/Status ändern |
| DELETE | /Reservation/{id} | Reservierung stornieren |
| GET | /Trip | Fahrten auflisten |
| GET | /Trip/{id} | Fahrtdetails |
| POST | /Trip | Fahrt anlegen |
| PUT | /Trip/{id} | Fahrt/Status ändern |
| DELETE | /Trip/{id} | Fahrt stornieren |

Beispiel Reservierungsanlage (Kennzeichen und zukünftiges Datum anpassen):

```json
{
  "licensePlate": "L 678 W",
  "date": "2026-12-29",
  "startTime": "10:00:00",
  "endTime": "12:00:00",
  "notes": "Testreservierung"
}
```

Eine Fahrt enthält zusätzlich Startort, Zielort, Startkilometerstand und gegebenenfalls Endkilometerstand. Die API validiert die Zeitangaben und Fahrzeugbezüge. Statuswechsel und Stornierungen erfolgen über die vorgesehenen Endpunkte; DELETE bedeutet bei Reservierungen und Fahrten Stornierung und nicht zwingend physisches Löschen.

## 5. Ausgabenverwaltung – Expense

| Methode | Endpunkt | Funktion |
| --- | --- | --- |
| GET | /Expense | Berechtigte Ausgaben auflisten |
| GET | /Expense/{id} | Ausgabendetails |
| GET | /Expense/payers?licensePlate=... | Mögliche zahlende Benutzer zum Fahrzeug |
| POST | /Expense | Ausgabe ohne Beleg erstellen |
| PUT | /Expense/{id} | Ausgabe bearbeiten |
| DELETE | /Expense/{id} | Ausgabe löschen, sofern zulässig |
| POST | /Expense/with-receipt | Ausgabe mit Bildbeleg anlegen |
| GET | /Expense/{id}/receipt/info | Belegmetadaten lesen |
| GET | /Expense/{id}/receipt | Belegbild abrufen |

### 5.1 Ausgabe ohne Beleg erstellen

`POST /Expense`, JSON:

```json
{
  "licensePlate": "L 678 W",
  "category": "Fuel",
  "amount": 39.98,
  "date": "2026-12-15",
  "paidById": 1,
  "tripId": null,
  "notes": "Testausgabe"
}
```

Beispielwerte: Fuel, Parking, Maintenance oder Other (entsprechend den im Frontend angebotenen Kategorien). Der Betrag muss positiv sein, das Datum darf nicht in der Zukunft liegen. Fahrzeug, zahlender Benutzer und optionale Fahrt müssen zulässig sein. IDs sind mit echten, berechtigten Datensätzen zu ersetzen.

### 5.2 Ausgabe mit Beleg erstellen

`POST /Expense/with-receipt`, **multipart/form-data**. Seit der Korrektur vom 27.12.2026 werden Ausgabenfelder einzeln übertragen, nicht als JSON-String im Feld Expense.

| Formularfeld | Typ | Pflicht | Beispiel |
| --- | --- | --- | --- |
| LicensePlate | string | Ja | L 678 W |
| Category | string | Ja | Fuel |
| Amount | string | Ja | 39.98 |
| Date | string | Ja | 2026-12-15 |
| PaidById | int | Nein | 1 (gültige ID) |
| TripId | int | Nein | Weglassen, falls keine Fahrt zugeordnet |
| Notes | string | Nein | OCR integration test |
| Merchant | string | Nein | Demo Tankstelle |
| File | binary | Ja | testbeleg.png |

Der Betrag wird kulturunabhängig mit Dezimalpunkt übertragen. Für optionale IDs nicht pauschal 0 einsetzen; bei fehlender Zuordnung weglassen. Der Beleg muss JPEG oder PNG sein und darf maximal 10 MB groß sein. Der Händlername ist auf 120 Zeichen begrenzt.

Erfolgreiche Erstellung: **HTTP 201 Created**, Ausgabendatensatz im Response und Location-Header mit dem Ressourcenpfad. Beispielhafte wesentliche Felder:

```json
{
  "id": 13,
  "category": "Fuel",
  "amount": 39.98,
  "date": "2026-12-15",
  "licensePlate": "L 678 W",
  "tripId": null,
  "paidById": 1
}
```

### 5.3 Gespeicherten Beleg abrufen

- `GET /Expense/13/receipt/info`: JSON mit `merchant`, `contentType` und `createdAt`.
- `GET /Expense/13/receipt`: Bildbytes mit dem passenden Content-Type (z. B. image/png). Das Frontend verwendet die Antwort zur Vorschau und zum Download.
- Die ID ist ein Beispiel. Es muss eine sichtbare Ausgabe mit Beleg existieren. Ohne Berechtigung oder Beleg ist kein Bild verfügbar.

## 6. OCR-Texterkennung – Receipt

`POST /Receipt/scan` erwartet multipart/form-data mit dem Feld `File`. Der Scan erkennt Text lokal mit Tesseract; er erstellt noch keine Ausgabe.

| Rückgabefeld | Bedeutung |
| --- | --- |
| text | Erkannter Rohtext |
| amount | Vorgeschlagener Betrag oder null |
| date | Vorgeschlagenes Datum oder null |
| merchant | Vorgeschlagener Händler oder null |
| category | Kategorievorschlag |
| confidence | Geschätzte OCR-Konfidenz |
| warnings | Hinweise auf mögliche Probleme |

Beispielhafte Antwort bei einem künstlichen Testbeleg:

```json
{
  "text": "DEMO TANKSTELLE\nDatum: 15.12.2026\nGESAMTBETRAG: 39,98 EUR",
  "amount": 39.98,
  "date": "2026-12-15",
  "merchant": "Demo Tankstelle",
  "category": "Fuel",
  "confidence": 94,
  "warnings": []
}
```

Ein Scan ist auf JPEG/PNG, maximal 10 MB, maximal 20 Millionen Pixel und maximal 10.000 Pixel je Seite begrenzt. Fehlende Sprachdaten können HTTP 503 auslösen. Konfidenz ist kein Beweis für richtig erkannte Beträge.

## 7. Kostenaufteilung – ExpenseSplit

| Methode | Endpunkt | Funktion |
| --- | --- | --- |
| GET | /Expense/{expenseId}/split | Verfügbare Gruppen und Mitglieder abrufen |
| POST | /Expense/{expenseId}/split | Kostenaufteilung speichern |

Beispiel gleichmäßige Aufteilung zwischen zwei berechtigten Mitgliedern (einschließlich zahlender Person):

```json
{
  "groupId": 1,
  "mode": "equal",
  "participants": [
    {"userId": 1},
    {"userId": 2}
  ]
}
```

Für eine individuelle Aufteilung wird `mode: "custom"` verwendet und je Teilnehmer `amount` angegeben. Die Summe muss exakt dem Ausgabenbetrag entsprechen. Eine bereits vorhandene Aufteilung kann einen Konflikt verursachen. Die Berechtigung liegt beim zahlenden Benutzer; Teilnehmer müssen zur zulässigen Gruppe gehören.

## 8. Forderungen – Debt und Zahlungsoptimierung

| Methode | Endpunkt | Funktion |
| --- | --- | --- |
| GET | /Debt | Forderungen auflisten, optional query `groupId` |
| GET | /Debt/{id} | Forderungsdetails |
| POST | /Debt | Forderung anlegen |
| PUT | /Debt/{id}/paid | Zahlungsstatus ändern |
| DELETE | /Debt/{id} | Forderung löschen, sofern zulässig |
| GET | /Debt/optimization/mine | Ausgleichsvorschläge zu eigenen Forderungen |
| GET | /Debt/optimization/group/{groupId} | Ausgleichsvorschläge einer Gruppe |
| GET | /Debt/optimization/demo | Demonstrationsdaten optimieren |
| POST | /Debt/optimization/preview | Übergebene Zahlungsliste optimieren |

Beispiel Statusänderung:

```json
{
  "isPaid": true
}
```

Das Markieren als bezahlt ist dem berechtigten Gläubiger vorbehalten. Die Optimierung schlägt Zahlungen anhand der offenen Forderungen vor; sie führt keine Überweisung aus.

## 9. Lokale KI-Kostenanalyse – AiCostSummary

`POST /AiCostSummary`, JSON:

```json
{
  "total": 660.00,
  "count": 10,
  "highestCategory": "Fuel",
  "highestCategoryAmount": 370.00,
  "currentMonthAmount": 560.00,
  "previousMonthAmount": 100.00
}
```

Das Frontend stellt statistische Aggregate bereit. Das Backend prüft die Beträge und berechnet die Differenz und Prozentsätze; nur eine qualitative Trendbeschreibung geht an Ollama. Die Antwort enthält `summary` (berechnete Fakten und KI-Beobachtung). Bei keinem Vorperiodenbetrag gibt es keine Prozentänderung. Bei ungültigen Daten oder einem nicht erreichbaren bzw. fehlerhaften Modell gibt es eine Fehlerantwort.

## 10. HTTP-Statuscodes und Fehlersuche

| Code | Allgemeine Bedeutung | Vorgehen |
| --- | --- | --- |
| 200 | Erfolgreicher Abruf bzw. erfolgreiches Ergebnis | Antwort prüfen |
| 201 | Ressource erstellt | ID für Detailabruf übernehmen |
| 204 | Erfolgreiche Aktion ohne Response Body | Daten neu laden |
| 400 | Ungültige Eingabe | Response-Meldung und Formularfelder prüfen |
| 401 | Fehlende oder ungültige Authentifizierung | Neu anmelden und Swagger autorisieren |
| 403 | Fehlende Berechtigung | Benutzerrolle und fachliche Berechtigung prüfen |
| 404 | Ressource nicht gefunden oder nicht sichtbar | ID und Zugriff prüfen |
| 409 | Fachlicher Konflikt | Vorhandene Zuordnung bzw. Aufteilung prüfen |
| 500 | Interner Serverfehler | Backend-Log, Konfiguration und Migrationen prüfen |
| 502 / 503 / 504 | Lokaler Zusatzdienst liefert Fehler, fehlt oder antwortet zu spät | OCR-Sprachdaten, Ollama und Serverlog prüfen |

Nicht jeder Endpunkt liefert alle genannten Codes. Fehler können als JSON-Nachricht oder ASP.NET-Validation-Problem zurückgegeben werden.

## 11. Prüfung mit Swagger

1. Backend und Keycloak starten, Swagger öffnen.
2. Mit gültigem Access Token autorisieren.
3. `GET /Vehicle` ausführen und ein verfügbares Kennzeichen übernehmen.
4. `POST /Receipt/scan` mit einem künstlichen JPEG-/PNG-Beleg testen.
5. Erkannte Werte prüfen und `POST /Expense/with-receipt` mit den einzelnen Formularfeldern ausführen.
6. Bei HTTP 201 die Ausgabe-ID übernehmen und die beiden Receipt-GET-Endpunkte ausführen.
7. Ausgabe im Angular-Frontend öffnen und Bild herunterladen.

Die Ergebnisse der durchgeführten Tests stehen im [Integrationstestprotokoll](../testing/integrationstest.md).

**Geltungsbereich:** Die Tabelle dokumentiert die anhand vorliegender Fachcontroller und Tests nachvollziehbaren Kernrouten. Die jeweils aktuelle Swagger/OpenAPI-Ausgabe ist maßgeblich für sämtliche DTO-Details, zusätzliche Benutzer-/Admin-Endpunkte und spätere Änderungen. Statistikansichten aggregieren die Fachendpunkte; hier wird kein nicht verifizierter separater Statistics-Endpunkt behauptet.
