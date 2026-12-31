# SCEM – Live-Demo zur Abschlusspräsentation

**Issue:** #28 – Abschlusspräsentation  
**Projektstand:** 31.12.2026  
**Geplante Dauer:** ca. 5 Minuten (zuzüglich Folien und Fragen)

Die Demo führt anhand eines künstlichen Tankbelegs von der Anmeldung bis zur aktualisierten Kostenübersicht. Die Präsentation enthält bereits Screenshots der erfolgreich getesteten Ansichten als Ersatz, falls ein Dienst während des Vortrags nicht erreichbar ist.

## 1. Vorbereitung vor der Präsentation

### Entwicklungsumgebung

- [ ] Keycloak starten und die Anmeldung mit einem Demo-Testkonto testen.
- [ ] Die passende Demo-Datenbank verwenden und deren Daten sichern. Keine produktiven Daten oder echten Belege für die Vorführung verwenden.
- [ ] Backend starten und Swagger unter `http://localhost:5123/swagger` prüfen (sofern die lokale Portkonfiguration unverändert ist).
- [ ] Frontend starten und `http://localhost:4200` öffnen.
- [ ] Die OCR-Sprachdateien für Deutsch und Englisch prüfen.
- [ ] Ollama mit dem lokal vorhandenen Modell `qwen2.5:1.5b` starten und die Kostenanalyse einmal vorab testen.
- [ ] Benachrichtigungen, persönliche Browser-Tabs und vertrauliche Daten ausblenden.

Backend, aus `SCEM/Backend`:

```cmd
dotnet run --project WebApi\WebApi.csproj
```

Frontend, aus `SCEM/Frontend`:

```cmd
npx ng serve
```

Ollama prüfen:

```cmd
ollama list
```

Wenn der Dienst nicht läuft, `ollama serve` starten. Falls das Modell noch nicht installiert ist, rechtzeitig vor dem Vortrag `ollama pull qwen2.5:1.5b` ausführen.

### Demodaten

- [ ] Ein Testkonto mit gültiger Anmeldung und passender Gruppenmitgliedschaft.
- [ ] Ein zugeordnetes Testfahrzeug, z. B. BMW 300.
- [ ] Eine Testgruppe mit mindestens zwei berechtigten Mitgliedern.
- [ ] Ein vorhandener Beispieldatensatz mit gespeicherter Ausgabe und Beleg für den Ersatzablauf.
- [ ] Den künstlichen Beleg `testbeleg.png` bereitlegen. Erwartete Angaben: Demo Tankstelle, 39,98 EUR, 15.12.2026, Kategorie Fuel.
- [ ] Bei einer optionalen Reservierungsdemo einen zukünftigen freien Zeitraum auswählen.

Bereits vorhandene Datensätze nicht löschen, um einen Vorführeffekt zu erzeugen. Falls mehrfach geübt wird, eine separate Demodatenbank bzw. eindeutig gekennzeichnete Testausgaben verwenden.

## 2. Live-Demo (ca. 5 Minuten)

| Zeit | Aktion | Was erklären? | Erwartetes Ergebnis |
| --- | --- | --- | --- |
| 0:00–0:40 | Anmelden und Home öffnen | Keycloak authentifiziert den Benutzer. Das Frontend lädt die berechtigten Daten. | Home zeigt persönliche Kennzahlen. |
| 0:40–1:20 | Vehicles und Groups öffnen | Fahrzeuge und Mitglieder werden einer gemeinsamen Gruppe zugeordnet. | Vorhandenes Testfahrzeug und Gruppe sichtbar. |
| 1:20–2:40 | Expenses → neue Ausgabe → Upload Receipt → Scan Receipt | Tesseract erkennt den Text lokal und schlägt Betrag, Datum, Händler und Kategorie vor. | Testbeleg erscheint. Werte können übernommen und korrigiert werden. |
| 2:40–3:40 | Pflichtfelder prüfen, Fahrzeug wählen, Ausgabe speichern, Expense Details öffnen | Die API speichert die Ausgabe und den Beleg in SQLite. Bild und Metadaten bleiben mit der Ausgabe verknüpft. | 39,98 EUR und Beleg erscheinen. Download Receipt funktioniert. |
| 3:40–5:00 | Statistics öffnen und Generate Summary auswählen | Die Statistik berücksichtigt die Ausgaben. C# berechnet den Monatsvergleich; Ollama gibt eine ergänzende qualitative Beobachtung aus. | Aktualisierte Kennzahlen und eine Zusammenfassung, sofern Ollama erreichbar ist. |

**Wichtig:** Vor der Erstellung die aktuelle Gesamtsumme notieren. Bei exakt einer zusätzlichen gespeicherten Testausgabe muss die Summe im passenden Statistikfilter um 39,98 EUR steigen. Die frühere Testsumme von 739,96 EUR ist ein dokumentierter Wert vom 27.12.2026, kein fest vorausgesetztes Ergebnis der neuen Demo.

## 3. Optionale Funktionen bei zusätzlicher Zeit

- **Reservations:** vorhandene Reservierungen zeigen; bei Bedarf neue Reservierung mit freiem zukünftigem Zeitfenster erstellen.
- **Trips:** geplante Fahrt öffnen, Route und Status erklären. Bei nicht abgeschlossener Fahrt kann die Distanz 0 km sein.
- **Split Expense:** Demo-Ausgabe von 39,98 EUR auf zwei berechtigte Mitglieder aufteilen, einschließlich des zahlenden Benutzers. Jeder Anteil beträgt 19,99 EUR.
- **Debts:** erklären, dass nur der berechtigte Gläubiger den Zahlungseingang markieren darf. In der Demo ausschließlich Testforderungen verwenden.
- **Zahlungsoptimierung:** Ausgleichsvorschläge erläutern. Das System führt keine echte Banküberweisung durch.

## 4. Ersatzablauf bei technischen Problemen

| Problem | Ersatz |
| --- | --- |
| Keycloak / API nicht erreichbar | Folie 3 (Home) und Folie 4 (Systemarchitektur) zeigen. Keine Zugangsdaten vorführen. |
| OCR fehlt oder reagiert nicht | Folie 7 mit dem bereits getesteten Beleg zeigen. Manuelle Eingabe bleibt möglich. |
| Speicherung schlägt fehl | Folie 8 mit dem gespeicherten Beleg und dem dokumentierten HTTP-201-/200-Test zeigen. |
| Ollama antwortet nicht rechtzeitig | Berechnete Statistiken und Folie 10 zeigen. Erläutern, dass KI optional ist. |
| Gesamte Demo nicht verfügbar | Präsentation anhand der echten Screenshots fortsetzen und auf das Integrationstestprotokoll verweisen. |

Eine Störung offen nennen. Die Screenshots belegen frühere Tests; sie ersetzen nicht die Behauptung, dass ein fehlgeschlagener Live-Aufruf erfolgreich war.

## 5. Vor Abschluss der User Story

- [ ] Teamnamen, Zuständigkeiten und tatsächlichen Präsentationstermin auf der Titelfolie ergänzen.
- [ ] Präsentation einmal komplett ansehen und die Dauer mit den Vorgaben der Schule abgleichen.
- [ ] Live-Demo vollständig mit Testdaten durchspielen.
- [ ] Ergebnis mit dem Team abstimmen.
- [ ] Präsentation als PPTX exportieren und zusammen mit diesem Ablauf in `SCEM/docs/presentation/` ablegen.
- [ ] Nur diese Präsentationsdateien gezielt committen und auf GitHub pushen.

## 6. Nachweise

- Architektur: [architektur.md](../documentation/architektur.md)
- Datenbank: [datenbank.md](../documentation/datenbank.md)
- REST-API: [api.md](../documentation/api.md)
- Benutzerhandbuch: [benutzerhandbuch.md](../documentation/benutzerhandbuch.md)
- Integrationstests: [integrationstest.md](../testing/integrationstest.md)

Die fünfminütige Demo-Dauer und die Reihenfolge sind ein Vorschlag. Das tatsächliche Zeitlimit und die Aufteilung auf die Teammitglieder werden vor dem Vortrag festgelegt.
