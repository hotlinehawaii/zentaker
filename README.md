# Zentaker

Fokus für deine Aufgaben. Fokus für dich. Zentaker ist ein Fokus-Timer für den Mac, bei dem in ruhigen 3D-Welten für jede erledigte Aufgabe ein Baum wächst. Die App liest Apple Erinnerungen, läuft lokal und sendet nichts ins Internet. Nur die Update-Suche fragt bei hotlinehawaii.com nach einer neuen Version.

*Focus for your tasks. Focus for you. Zentaker is a focus timer for the Mac in which every finished task grows a tree in calm 3D worlds. It reads Apple Reminders, runs locally and sends nothing to the internet. Only the update search asks hotlinehawaii.com for a new version. The app speaks German, English, French, Spanish, Italian and Japanese.*

## Was die App kann

- **Liste:** offene Erinnerungen, die heute oder früher fällig sind, dazu die heute erledigten. Neue Aufgaben legst du in der App oder in Erinnerungen an. Ohne Anbindung an Erinnerungen führt die App eine eigene Liste.
- **Abhaken:** Der Kiesel vor einer Aufgabe hakt sie ab, auch in Erinnerungen. In der Welt wächst ein Baum.
- **Fokus:** Ein Klick auf den Titel öffnet den Timer. Der Setzling wächst mit der Zeit.
- **Welten:** Wald, See, Meer und Berg, jede mit eigenem Klang. Licht und Himmel folgen der Tageszeit.
- **Weg und Serie:** Der Weg zeigt die erledigten Aufgaben der letzten Tage, unten links zählen die Tage in Folge.
- **Zen-Modus und Impulse:** ein ruhiger Platz ohne Aufgabe, dazu kurze Sätze, die sich in den Einstellungen abschalten lassen.

## Systemvoraussetzungen

Mac mit Apple-Chip, macOS 14 oder neuer.

## Bauen

Braucht Node und die Xcode Command Line Tools.

```bash
./build.sh            # Entwicklungsbau nach build/Zentaker.app
./build.sh --release  # Bau ohne Entwickleroptionen nach build/release/
```

Die Release-Fassung sucht mit [Sparkle](https://sparkle-project.org) (MIT) nach Updates: Das Menü „Nach Updates suchen …“ prüft auf Wunsch, beim zweiten Start fragt Sparkle, ob es selbst nachsehen soll, und installiert nie ohne Rückfrage. `build.sh` lädt Sparkle in einer festen Version nach `vendor/` und prüft die SHA-256. `scripts/release.sh` signiert den Release-Bau mit einer Developer ID und notarisiert ihn (braucht ein Apple-Developer-Konto). Zum Ausprobieren ohne eigene Daten: `open build/Zentaker.app --args --sample`. `npm test` im Ordner `web/` prüft Timer, Bäume, Licht und Serie.

## Aufbau

- `web/`: Oberfläche und Szene (React, three.js mit eigenen GLSL-Shadern). Schriften und Klänge liegen im Paket, es wird nichts aus dem Netz geladen.
- `mac/main.swift`: die Mac-App. Fenster mit WKWebView, EventKit für Erinnerungen, Menüleiste.
- Ihre eigenen Daten speichert die App in `~/Library/Application Support/Zentaker/garten.json`.

## Für die Entwicklung

Nur im Entwicklungsbau: `Zentaker --sample --size 1600x900 --query moment=dusk --snapshot bild.png` schreibt ein Bild des Fensters und beendet sich. Mit `--js "…"` lassen sich vorher Klicks auslösen, `--selftest` erlaubt der Seite eine Test-Erinnerung. `scripts/shots.sh` macht Standbilder, `scripts/vergleich.sh` vergleicht sie mit `test-bilder/`. Ein neu gebautes Swift-Programm bekommt eine neue Signatur, danach fragt macOS einmal neu nach Erinnerungen.

## Herkunft und Lizenzen

Der eigene Code steht unter der MIT-Lizenz (`LICENSE`). Name, Schriftzug und App-Symbol „Zentaker“ fallen nicht darunter. Die Vorlage des App-Symbols wurde mit ChatGPT erzeugt.

Zentaker baut auf „Grove“ von MF Consulting auf ([notion-custom-blocks](https://github.com/mf-consulting-opensource/notion-custom-blocks), MIT, siehe `THIRD_PARTY_LICENSE_MF_Consulting.txt`): Technik der Szene (Baumwachstum, Licht, Nebel, Bildnachbearbeitung) und Teile der Oberfläche. Neu sind die Anbindung an Erinnerungen, die Mac-App, three.js als Grundlage, die Welten, der Klang und die Grafik. Alle fremden Bestandteile mit ihren Lizenzen (three.js, React, Schriften unter SIL OFL, Klänge von Freesound unter CC0 u. a.) stehen in `THIRD_PARTY_NOTICES.txt`, die der Bau mit in die App legt.
