# SCEM – Benutzerhandbuch

**Projekt:** Smart Car Expense Manager  
**Dokumentationsstand:** 28.12.2026  
**GitHub-Issue:** #27

[Architektur](architektur.md) · [Datenbank](datenbank.md) · [REST-API](api.md)

## 1. Einführung

Mit SCEM können gemeinsam genutzte Fahrzeuge organisiert, Fahrten und Reservierungen erfasst, Fahrzeugkosten dokumentiert und unter Gruppenmitgliedern aufgeteilt werden. Die Anwendung besitzt eine englischsprachige Oberfläche mit einem dunklen schwarz-goldenen Design. Dieses Handbuch erklärt die Bedienung auf Deutsch anhand der vorhandenen Ansichten.

## 2. Anmeldung und Startseite

1. Die Anwendung im Browser öffnen (in der lokalen Entwicklungsumgebung üblicherweise `http://localhost:4200`).
2. Über Login anmelden und bei Keycloak die persönlichen Zugangsdaten eingeben.
3. Nach erfolgreicher Anmeldung zur Anwendung zurückkehren.
4. Über die Navigation den gewünschten Bereich öffnen.

Auf **Home** werden die Anzahl der Fahrzeuge, Reservierungen und Fahrten angezeigt. **Dashboard** bietet einen Überblick über die erfassten Daten. Ohne Anmeldung sind persönliche Zahlen nicht sichtbar. Striche anstelle von Kennzahlen können ebenfalls auf eine nicht erreichbare API hinweisen.

Die verfügbaren Aktionen hängen von der Rolle und den Berechtigungen des angemeldeten Benutzers ab.

## 3. Fahrzeuge – Vehicles

### Fahrzeug hinzufügen

1. **Vehicles** öffnen.
2. Die Schaltfläche zum Erstellen eines Fahrzeugs auswählen.
3. Marke, Modell, Kennzeichen und weitere vorgesehene Fahrzeugdaten eingeben.
4. Den Eintrag speichern.
5. In der Fahrzeugliste prüfen, dass das Fahrzeug angezeigt wird.

Über Suche und Filter lässt sich ein Fahrzeug finden. Durch Öffnen einer Fahrzeugkarte gelangt man zu den Details. Wenn die entsprechende Berechtigung vorhanden ist, können Fahrzeugdaten bearbeitet oder das Fahrzeug gelöscht werden.

## 4. Gruppen – Groups

Gruppen verbinden Benutzer und gemeinsam verwendete Fahrzeuge.

1. **Groups** öffnen und eine Gruppe erstellen.
2. Einen Namen und gegebenenfalls eine Beschreibung eingeben.
3. In der Gruppenverwaltung vorhandene Benutzer über ihre E-Mail-Adresse hinzufügen, sofern die Berechtigung vorhanden ist.
4. Die gewünschten Fahrzeuge der Gruppe zuordnen.
5. Die Übersicht der Mitglieder und Fahrzeuge kontrollieren.

Als Gruppenmitglied erhält man Zugriff auf die für die eigene Gruppe vorgesehenen Funktionen und Daten. Aktionen wie die Verwaltung von Mitgliedern können dem Gruppeneigentümer vorbehalten sein.

## 5. Reservierungen – Reservations

1. **Reservations** öffnen.
2. **+ New Reservation** auswählen.
3. Das Fahrzeug, Datum sowie Start- und Endzeit angeben.
4. Falls benötigt eine Notiz ergänzen.
5. Reservierung speichern und in der Übersicht kontrollieren.

Die Filter **All**, **Upcoming**, **Past**, **Completed** und **Cancelled** helfen, Reservierungen zu finden. Durch Öffnen einer Reservierung lassen sich ihre Details einsehen. Je nach Berechtigung und Status sind Änderungen bzw. Stornierungen möglich. Bei einem Belegungskonflikt muss ein anderer Zeitraum gewählt werden.

## 6. Fahrten – Trips

1. **Trips** öffnen und **+ Log Trip** auswählen.
2. Fahrzeug, Startort und Zielort eingeben.
3. Datum, Start- und Endzeit sowie die geforderten Kilometerstände erfassen.
4. Fahrt speichern.
5. Über die Detailansicht die Daten und den Status überprüfen.

Eine geplante Fahrt erscheint in der Übersicht mit dem entsprechenden Status. Die gefahrene Distanz ergibt sich aus den erfassten Kilometerständen; eine noch nicht absolvierte Fahrt kann mit 0 km erscheinen. Fahrten können abhängig vom Status und den vorhandenen Berechtigungen bearbeitet oder storniert werden.

## 7. Ausgaben – Expenses

### 7.1 Ausgabe manuell erfassen

1. **Expenses** öffnen und eine neue Ausgabe anlegen.
2. Das betreffende Fahrzeug auswählen.
3. Kategorie, Betrag und Kaufdatum eingeben.
4. Den zahlenden Benutzer auswählen, sofern das Formular dies vorsieht.
5. Optional eine Fahrt und Notizen zuordnen.
6. Ausgabe speichern.

Kategorien wie **Fuel**, **Parking** und **Maintenance** helfen bei der späteren Kostenanalyse. Eine Ausgabe muss nicht zwingend einen Beleg enthalten.

### 7.2 Beleg hochladen und automatisch auslesen

1. Eine neue Ausgabe öffnen.
2. Im Bereich **Receipt (optional)** auf **Upload Receipt** klicken.
3. Ein lesbares PNG- oder JPEG-Bild mit maximal 10 MB auswählen. Auf unterstützten Geräten kann **Take Photo** für die Aufnahme eines Fotos verwendet werden.
4. Über **Scan Receipt** die Texterkennung starten.
5. Den erkannten Text bei Bedarf unter **Recognized text** ansehen.
6. Betrag, Datum, Händler und Kategorievorschlag kontrollieren und gegebenenfalls korrigieren.
7. Die übrigen Pflichtfelder, insbesondere das Fahrzeug, ausfüllen.
8. Ausgabe speichern.

Die OCR-Konfidenz zeigt an, wie sicher der Dienst die Texterkennung einschätzt. Sie ersetzt nicht die Prüfung der Werte. Bei einem unscharfen oder unvollständigen Beleg hilft ein neues, gut beleuchtetes Foto. Es werden nur die überprüften und gespeicherten Angaben als Ausgabe übernommen.

**Beispiel:** Der künstliche Testbeleg von Demo Tankstelle enthält 39,98 EUR, das Datum 15.12.2026 und Diesel als Einkauf. Die Erkennung schlug Fuel und den Händler Demo Tankstelle vor. Der Benutzer prüfte die Werte und speicherte die Ausgabe.

### 7.3 Beleg ansehen oder herunterladen

1. In **Expenses** die gespeicherte Ausgabe anklicken.
2. In **Expense Details** nach unten zum Bereich **Receipt** scrollen.
3. Händler und Belegbild kontrollieren.
4. **Download Receipt** auswählen, um das Bild herunterzuladen.

Bei einer älteren Ausgabe ohne Beleg erscheint ein entsprechender Hinweis statt eines Bildes. Die Ausgabe bleibt verwendbar.

### 7.4 Ausgabe bearbeiten oder löschen

Über **Edit Expense** lassen sich Ausgabendaten bearbeiten, sofern die Berechtigung vorhanden ist. **Delete Expense** entfernt eine zulässige Ausgabe. Eine Ausgabe mit vorhandenen Kostenanteilen kann nicht ohne Weiteres gelöscht werden. Beim Löschen einer zulässigen Ausgabe wird der verknüpfte Beleg ebenfalls entfernt.

## 8. Kostenaufteilung und Forderungen – Debts

### 8.1 Kosten aufteilen

1. Die Detailansicht einer eigenen Ausgabe öffnen.
2. **Split Expense** auswählen.
3. Eine passende Gruppe und die beteiligten Mitglieder wählen.
4. Gleichmäßige oder individuelle Aufteilung auswählen.
5. Alle Beträge überprüfen. Ihre Summe muss dem Ausgabenbetrag entsprechen.
6. Aufteilung bestätigen.

Beispiel: Eine Ausgabe von 40,00 EUR wird unter zwei beteiligten Personen gleichmäßig aufgeteilt. Jede trägt 20,00 EUR. Die Person, die nicht im Voraus bezahlt hat, schuldet dem zahlenden Benutzer 20,00 EUR.

### 8.2 Forderungen und Zahlungsstatus

Im Bereich **Debts** werden offene und bezahlte Forderungen angezeigt, je nach Berechtigung und Gruppenauswahl. Forderungen können in der Detailansicht eingesehen werden.

Nach tatsächlichem Zahlungseingang kann der Gläubiger über **Mark as Paid** die Forderung als bezahlt markieren. Die Schaltfläche ist nicht für den Schuldner vorgesehen. SCEM überweist kein Geld; eine Zahlung findet außerhalb der Anwendung statt und wird hier dokumentiert.

### 8.3 Zahlungsoptimierung

Die Zahlungsoptimierung schlägt Ausgleichszahlungen auf Basis offener Forderungen vor. Dadurch können unnötige gegenseitige Zahlungen reduziert werden. Vor einer tatsächlichen Überweisung müssen die beteiligten Personen und Beträge kontrolliert werden.

## 9. Statistics – Statistiken und KI-Kostenanalyse

Die Statistik fasst vorhandene Daten zusammen:

| Bereich | Inhalt |
| --- | --- |
| Kostenanalyse | Gesamtkosten, Kategorien, zeitliche Kostenentwicklung |
| Trip Status | Geplante, aktive, abgeschlossene und stornierte Fahrten |
| Costs by Vehicle | Kosten und Distanz je Fahrzeug |
| Reservations | Kommende, abgeschlossene und stornierte Reservierungen |
| Debt Overview | Offene und bezahlte Forderungen und Beträge |
| Vehicle Availability | Verfügbar, in Nutzung, reserviert oder nicht verfügbar |

Die Zahlen basieren auf den erfassten Daten. Ein leerer Bestand führt nicht automatisch zu einer Aussage über die tatsächliche Nutzung außerhalb von SCEM.

Für die KI-Kostenzusammenfassung im Kostenanalyse-Bereich **Generate Summary** auswählen. Das System zeigt berechnete Fakten und eine qualitative KI-Beobachtung. Die lokale Ollama-Instanz muss erreichbar sein. Die KI-Beobachtung dient der Orientierung und sollte anhand der angezeigten Zahlen überprüft werden.

## 10. Benutzerprofil und Abmeldung

Der Profilbereich ermöglicht Zugriff auf die eigenen Profildaten und die vorgesehenen Profilfunktionen. Über die Abmeldefunktion wird die Sitzung beendet. Auf gemeinsam genutzten Computern sollte der Benutzer sich nach Abschluss stets abmelden. Administratorfunktionen sind nur mit der vorgesehenen Rolle zugänglich.

## 11. Häufige Probleme und Lösungen

| Problem | Lösung |
| --- | --- |
| Anmeldung funktioniert nicht | Keycloak-Verbindung, Zugangsdaten und Benutzerberechtigung prüfen. |
| Home zeigt nur Striche | Anmelden; falls bereits angemeldet, API-Verbindung prüfen. |
| Fahrzeug oder Benutzer nicht auswählbar | Prüfen, ob der betreffende Datensatz vorhanden und der eigenen Gruppe zugeordnet ist. |
| Reservierung kann nicht gespeichert werden | Zeitraum und mögliche Überschneidungen prüfen. |
| Belegdatei wird abgelehnt | JPEG oder PNG verwenden; Dateigröße und Bildauflösung reduzieren. |
| OCR erkennt einen falschen Betrag | Vorschläge manuell korrigieren oder Beleg erneut fotografieren. |
| Beleg lässt sich nicht öffnen | Prüfen, ob ein Beleg gespeichert wurde und die Ausgabe zugänglich ist. |
| Mark as Paid ist nicht sichtbar | Prüfen, ob man der Gläubiger der Forderung ist. |
| KI-Zusammenfassung schlägt fehl | Lokalen Ollama-Dienst prüfen lassen; Kostenstatistik kann weiterhin ohne KI genutzt werden. |
| Daten werden nicht gespeichert | Fehlermeldung beachten und Backend-Verbindung prüfen; bei anhaltenden Fehlern Projektteam kontaktieren. |

## 12. Datenschutz und sichere Nutzung

Nur notwendige Belege hochladen. Persönliche Informationen und Bankdaten, die für die Erfassung nicht benötigt werden, gegebenenfalls vor dem Upload unkenntlich machen. Zugangsdaten nicht weitergeben und heruntergeladene Belege nicht unbeabsichtigt veröffentlichen.

**Dokumentationsstand:** Die Bedienungsabläufe entsprechen den vorhandenen Ansichten und den dokumentierten lokalen Tests. Kameraerfassung ist geräteabhängig; Beleg-Upload, OCR, Speicherung und Download wurden mit einem Testbild überprüft. Schaltflächen können sich zwischen Projektversionen geringfügig ändern.
