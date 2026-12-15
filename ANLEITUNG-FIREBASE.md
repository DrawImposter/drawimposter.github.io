# Firebase einrichten (einmalig, ca. 5 Minuten)

Die Konfiguration ist schon in `js/firebase-config.js` eingetragen. Es fehlen noch zwei Schritte in der Firebase-Konsole.

## 1. Anonyme Anmeldung einschalten

1. Links **Sicherheit → Authentication** öffnen und **Jetzt starten** klicken.
2. Reiter **Anmeldemethode** → **Anonym** → **Aktivieren** → **Speichern**.

Damit bekommt jedes Handy automatisch eine Kennung, ohne Registrierung.

## 2. Sicherheitsregeln eintragen

1. Links **Realtime Database** → Reiter **Regeln**.
2. Den ganzen Inhalt dort löschen.
3. Den Inhalt der Datei `database.rules.json` aus diesem Ordner einfügen.
4. **Veröffentlichen** klicken.

Was die Regeln sicherstellen:

- Nur angemeldete Geräte haben Zugriff.
- Nur der Gastgeber kann den Spielstand ändern und sieht Wort und Imposter.
- Jeder sieht nur seine eigene Rolle.
- Stimmzettel sieht nur der Gastgeber.
- Räume älter als 24 Stunden werden beim Erstellen neuer Räume aufgeräumt.

## Testmodus ohne Firebase

Hängt man `?test` an die Adresse (z. B. `http://localhost:8080/?test`), läuft der Online-Modus nur zwischen Tabs desselben Browsers. Das ist praktisch zum Ausprobieren.
