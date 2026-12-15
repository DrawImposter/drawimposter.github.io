# Kritzel-Imposter – Web-App

Browser-Version des Zeichenspiels. Sie läuft auf iPhone und Android ohne Installation.
Phase 1: ein Handy, das herumgegeben wird (Pass & Play).

## Lokal testen (nur auf diesem PC)

```powershell
powershell -ExecutionPolicy Bypass -File KritzelWeb\server.ps1
```

Danach http://localhost:8080 öffnen.

## Aufbau

| Datei | Inhalt |
|---|---|
| `index.html`, `style.css` | Seite und Retro-Optik |
| `js/app.js` | alle Bildschirme und der Spielablauf |
| `js/game.js` | Spielkern: Regeln, Rollen, Punkte (ohne Anzeige, wiederverwendbar für den Online-Modus) |
| `js/board.js` | Zeichenfläche; Striche in Koordinaten 0..1, damit sie auf jedem Gerät gleich aussehen |
| `js/words.js`, `js/words-data.js` | 20 Kategorien × 3 Stufen (aus der Unity-Version übernommen) |
| `js/faces.js` | Pixel-Gesichter |
| `js/sfx.js` | 8-Bit-Sounds und Vibration |
| `fonts/` | Press Start 2P und VT323 (SIL Open Font License, siehe OFL-Dateien) |

Es gibt keinen Build-Schritt. Der Ordner kann direkt auf GitHub Pages oder einem anderen statischen Hosting veröffentlicht werden.
