# SCEM – Integrations- und End-to-End-Testprotokoll

**GitHub-Issue:** #26 – Integrationstests  
**Testzeitraum:** 17.–27.12.2026  
**Testumgebung:** lokale Entwicklungsumgebung (Angular-Frontend, ASP.NET Core WebAPI, SQLite, Keycloak, Tesseract-OCR und lokales Ollama)  
**Testkonto:** Megatron (angemeldeter Benutzer)  
**Testart:** manuelle Integrations- und End-to-End-Tests

## 1. Ziel

Überprüfen, ob Anmeldung, Navigation, Fahrzeug- und Gruppenverwaltung,
Ausgabenverwaltung, Backend, Datenbank und Statistiken zusammenarbeiten.
Ermittelte Fehler werden dokumentiert, behoben und erneut getestet.

## 2. Durchgeführte Tests

### 2.1 Navigation, Ausgaben und Kostenstatistik (17.12.2026)

| ID | Testfall | Erwartetes Ergebnis | Tatsächliches Ergebnis | Status |
| --- | --- | --- | --- | --- |
| IT-01 | Home und Dashboard mit angemeldetem Testkonto öffnen | Benutzername und Dashboard werden angezeigt. | Megatron wird begrüßt; Dashboard zeigt 620,00 € vor der neuen Ausgabe. | Bestanden |
| IT-02 | Vehicles öffnen | Fahrzeuge werden angezeigt. | BMW 300 wird angezeigt. | Bestanden |
| IT-03 | Groups und Test Group öffnen | Gruppen, Mitglieder und zugeordnete Fahrzeuge werden geladen. | Test Group zeigt drei Mitglieder und einen BMW 300. | Bestanden |
| IT-04 | Reservations öffnen | Reservierungsübersicht zeigt die vorhandenen Einträge. | Leere Liste wird korrekt angezeigt; 0 Reservierungen. | Bestanden |
| IT-05 | Fuel-Ausgabe für BMW 300 über 40,00 € erstellen | Neue Ausgabe wird gespeichert und in der Liste angezeigt. | Neue Ausgabe mit 40,00 € erscheint; Anzahl steigt von 9 auf 10. | Bestanden |
| IT-06 | Ausgabenübersicht nach dem Speichern neu laden (F5) | Ausgabe bleibt nach dem Neuladen vorhanden. | Neuladen wurde vom Tester bestätigt; Ergebnis nicht separat im Video dokumentiert. | Laut Tester bestanden |
| IT-07 | Statistics öffnen | Gesamt- und Kategoriekosten berücksichtigen die neue Ausgabe. | Gesamtkosten steigen von 620,00 € auf 660,00 €; Fuel von 330,00 € auf 370,00 €. | Bestanden |
| IT-08 | Fahrzeugkosten in Statistics prüfen | Die Ausgabe wird dem richtigen Fahrzeug zugeordnet. | BMW 300: 660,00 €. | Bestanden |
| IT-09 | Home-Kennzahlen nach Fehlerbehebung erneut prüfen | Startseite zeigt dieselben Bestandszahlen wie die Fachseiten. | 1 Fahrzeug, 0 Reservierungen, 0 Fahrten. | Bestanden |

### Kontrollrechnung

- Gesamtkosten: 620,00 € + 40,00 € = **660,00 €**
- Fuel: 330,00 € + 40,00 € = **370,00 €**
- Parking: 80,00 € (unverändert)
- Maintenance: 210,00 € (unverändert)
- Kontrolle: 370,00 € + 80,00 € + 210,00 € = 660,00 €
- Anzahl der Ausgaben: 9 + 1 = **10**

### 2.2 KI-Kostenanalyse, OCR und Belegspeicherung (17.–27.12.2026)

| ID | Testfall | Erwartetes Ergebnis | Tatsächliches Ergebnis | Status |
| --- | --- | --- | --- | --- |
| IT-10 | KI-Kostenzusammenfassung mit lokalem Ollama (17.12.) | Errechnete Kosten und Trends werden korrekt dargestellt und verständlich zusammengefasst. | 660,00 € aus 10 Ausgaben, Fuel 370,00 €, 560,00 € gegenüber 100,00 € im gleichen Teilzeitraum des Vormonats; +460,00 € bzw. +460 %. Die KI-Beobachtung beschreibt den Kostenanstieg ohne falschen Jahresvergleich. | Bestanden nach Korrektur |
| IT-11 | Testbeleg per Swagger an `POST /Receipt/scan` senden (21.12.) | OCR-Service verarbeitet ein Bild und gibt ein Ergebnis zurück. | HTTP 200 wurde vom Tester gemeldet. Die erkannten Felder wurden anschließend auch im Angular-Frontend geprüft (IT-13). | Laut Tester bestanden |
| IT-12 | Beleg mit Ausgabe per `POST /Expense/with-receipt` speichern und abrufen (27.12.) | HTTP 201 für neue Ausgabe; Belegdaten und Bild sind mit derselben ID abrufbar. | HTTP 201 mit Expense-ID 12, 39,98 €, Fuel, 15.12.2026, BMW 300. Beide GET-Endpunkte lieferten nach erneuter Anmeldung HTTP 200 (vom Tester bestätigt). | Bestanden nach Korrektur |
| IT-13 | Beleg in Add Expense hochladen, scannen und speichern (27.12.) | Betrag, Datum und Händler werden erkannt; eine Kategorie wird vorgeschlagen; Ausgabe samt Beleg wird gespeichert. | Testbild `testbeleg.png`, OCR-Konfidenz-Anzeige 94 %, Händler Demo Tankstelle, 39,98 €, 15.12.2026 und Fuel. Ausgabe mit Beleg wurde erstellt (ID 13). | Bestanden |
| IT-14 | Gespeicherten Beleg in Expense Details ansehen und herunterladen | Händler und Bild werden angezeigt; heruntergeladenes Bild lässt sich öffnen. | Händlername und Belegbild sind sichtbar. Die heruntergeladene Datei `receipt-13.png` wurde geöffnet. | Bestanden |
| IT-15 | OCR-Vorschläge vor dem Speichern manuell bearbeiten | Betrag, Datum, Händler und Kategorie bleiben bearbeitbar. | Bearbeitbarkeit wurde vom Tester bestätigt. Es wurde für diesen Test keine zusätzliche Speicherung verlangt. | Laut Tester bestanden |
| IT-16 | Ältere Ausgabe ohne Beleg öffnen | Die Detailseite bleibt funktionsfähig und zeigt einen Hinweis statt eines fehlenden Bildes. | „No receipt attached“ wurde vom Tester bestätigt. | Laut Tester bestanden |

### 2.3 Reservierungen, Fahrten und Fehlerverhalten (27.12.2026)

| ID | Testfall | Erwartetes Ergebnis | Tatsächliches Ergebnis | Status |
| --- | --- | --- | --- | --- |
| IT-17 | Reservierung für BMW 300 erstellen | Reservierung erscheint in der Übersicht; Home aktualisiert die Anzahl. | Geplant am 28.12.2026, 10:00–12:00 Uhr; Home zeigt eine Reservierung. | Bestanden |
| IT-18 | Fahrt Linz → Wels erstellen | Fahrt wird als geplant angezeigt und erhöht die Anzahl auf Home. | Geplante Fahrt am 28.12.2026, Distanz 0 km; Home zeigt ein Fahrzeug, eine Reservierung und eine Fahrt. | Bestanden |
| IT-19 | Statistics nach den neuen Einträgen öffnen | Reservierungs- und Fahrtstatistik übernimmt die neuen Einträge. | Planned: 1, Upcoming: 1, Completed: 0, Total Distance: 0 km. BMW 300: 739,96 € Gesamtkosten. | Bestanden |
| IT-20 | Abmelden und Home öffnen | Öffentliche Startseite bleibt erreichbar; geschützte Kennzahlen sind nicht sichtbar. | Drei Striche statt Zahlen; Hinweis „Sign in to view your statistics“. | Bestanden |
| IT-21 | Home bei gestopptem Backend prüfen | Keine erfundenen Kennzahlen bei fehlender API-Verbindung; Home bleibt nutzbar. | Tester bestätigte die Anzeige von Strichen. | Laut Tester bestanden |

### Kontrollrechnung am 27.12.2026

- Kosten vor den Belegtests: 660,00 €
- Zwei künstliche Testbelege, je 39,98 € (IDs 12 und 13): 79,96 €
- Neue Gesamtkosten: **660,00 € + 79,96 € = 739,96 €**
- Die geplante Fahrt zählt zur Fahrtenanzahl, aber noch nicht zur abgeschlossenen Gesamtdistanz.

Die OCR-Konfidenz ist ein vom OCR-Service ausgegebener Schätzwert, keine allgemeine Garantie für die Erkennungsgenauigkeit.

## 3. Fehlerdokumentation und Nachtests

| Fehler-ID | Problem / Beobachtung | Ursache bzw. Befund | Behebung und Nachtest | Status |
| --- | --- | --- | --- | --- |
| INT-01 | Home zeigte 4 Fahrzeuge, 12 Reservierungen und 48 Fahrten statt 1/0/0. | Fest eingetragene Kennzahlen im HTML. | API-basierte Kennzahlen über `/Vehicle`, `/Reservation` und `/Trip`; Platzhalter bei nicht verfügbaren Daten. Nachtests: 1/0/0, später 1/1/1; Striche bei Abmeldung und API-Ausfall. | Behoben |
| INT-02 | KI-Zusammenfassung ordnete den Kostenanstieg der falschen Kategorie bzw. einem falschen Vergleichszeitraum zu. | Frei generierter Text des lokalen Sprachmodells enthielt sachliche Fehler. | Backend berechnet Beträge und Vergleichszeiträume deterministisch; KI liefert ergänzende qualitative Beobachtung. Nachtest zeigt die richtigen Fakten und einen korrekten Monatsvergleich. | Behoben |
| INT-03 | Beleg-Upload über Swagger lieferte HTTP 400 („Valid expense data is required“). | Das eingebettete JSON-Textfeld wurde bei der Multipart-Verarbeitung nicht wie erwartet übernommen; die genaue interne Ursache wurde nicht isoliert. | Upload-Endpunkt auf einzelne Multipart-Felder (Kennzeichen, Kategorie, Betrag, Datum usw.) umgestellt. Optionale IDs werden weggelassen, nicht als 0 übertragen. Nachfolgender Upload erreicht die Datenbank und liefert nach der Migration HTTP 201. | Behoben |
| INT-04 | Belegspeicherung lieferte HTTP 500 („no such table: ExpenseReceipt“). | Die bereits angewandte Migration `20261221160922_AddExpenseReceipt` enthielt leere Up-/Down-Methoden. | Neue Migration `20261227130935_AddExpenseReceiptTable` erzeugt die Tabelle mit Primär- und Fremdschlüssel. Alte Migration bleibt erhalten. Datenbank wurde vor der Aktualisierung gesichert; Upload und beide Abrufe funktionieren. | Behoben |
| AUTH-01 | Geschützte Swagger-Endpunkte lieferten zeitweise HTTP 401. | Es lag keine gültige Authentifizierung für die Anfrage vor. | Erneute Autorisierung über Keycloak; beide Beleg-GET-Endpunkte lieferten HTTP 200. Kein Authentifizierungsmechanismus wurde umgangen. | Nachtest erfolgreich |

## 4. Nachweise

- Bildschirmaufnahme „Demo Syp – Google Chrome 2026-12-17 16-47-37“: Navigation, Dashboard, Gruppen, Fahrzeuge und Ausgabenliste vor der Erstellung.
- Bildschirmaufnahme „Demo Syp – Google Chrome 2026-12-17 16-50-12“: Erstellung der 40-Euro-Ausgabe und aktualisierte Statistiken.
- Screenshot der korrigierten Home-Seite vom 17.12.2026; KI-Zusammenfassung mit berechneten Fakten und korrekter qualitativer Beobachtung.
- Swagger-Belegspeicherung vom 27.12.2026: HTTP 201 mit Expense-ID 12; die beiden HTTP-200-Abrufe sind durch den Tester bestätigt.
- Screenshots vom 27.12.2026: Add Expense mit OCR-Konfidenz von 94 %, Expense Details mit Händler und Bild sowie geöffneter Download `receipt-13.png`.
- Screenshots vom 27.12.2026: Reservierung, geplante Fahrt, aktualisierte Home-Zähler, Statistics und öffentliche Startseite ohne Anmeldung.
- Manuelle Testerbestätigungen: erneutes Laden der Ausgaben, Bearbeitbarkeit erkannter Werte, Ausgabe ohne Beleg, Anzeige bei API-Ausfall.
- Sensible Dokumente, Zugangsdaten, Tokens und echte Kundendaten sind nicht Bestandteil dieses Testprotokolls.

## 5. Testumfang und weiterführende Prüfungen

Der manuelle Integrationstest deckt die dokumentierten Abläufe der lokalen Entwicklungsumgebung ab. Nicht untersucht wurden alle Browser-/Gerätekombinationen für die Kameraaufnahme, eine repräsentative Menge realer Belege, die Distanzberechnung nach Abschluss der geplanten Fahrt, sämtliche Berechtigungsfälle oder die Produktionsumgebung. Diese sind sinnvolle weiterführende Prüfungen, jedoch nicht als bestanden ausgewiesen.

Die verwendeten Testausgaben (IDs 12 und 13) stammen aus künstlichen Belegen; die Reservierung und Fahrt sind ebenfalls Testeinträge. Vor einer Präsentation oder einem Produktivbetrieb sind Testdaten entsprechend zu kennzeichnen bzw. bei Bedarf kontrolliert zu entfernen.

## 6. Ergebnis

Die durchgeführten und dokumentierten End-to-End-Abläufe von Anmeldung, Navigation und Ausgabenerstellung bis zu Statistiken, Belegerkennung, Belegabruf, Reservierungen und geplanten Fahrten waren erfolgreich. Die gefundenen Fehler wurden dokumentiert, behoben und erneut getestet. Auch das Fehlerverhalten der Home-Kennzahlen ohne Anmeldung bzw. bei fehlender API-Verbindung wurde geprüft.

Damit sind die vereinbarten manuellen Integrationstests für Issue #26 abgeschlossen. Die Ergebnisse beziehen sich auf die dokumentierten Testfälle und sind keine umfassende Produktionsfreigabe.
