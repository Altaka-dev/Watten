# Kartenspiele online stellen (kostenlos, ohne IT-Kenntnisse)

Du brauchst dafür zwei kostenlose Konten: GitHub (dort liegen die Dateien) und Render (dort läuft das Spiel).

## 1. Dateien zu GitHub hochladen

1. Entpacke die ZIP-Datei auf deinem PC.
2. Leg auf https://github.com ein Konto an und melde dich an.
3. Klick oben rechts auf **+**, dann **New repository**. Name: `watten`. Dann **Create repository**.
4. Klick auf der neuen Seite auf **uploading an existing file**.
5. Öffne den entpackten Ordner `watten`, markiere **alles darin** (auch die Ordner `public` und `test`) und zieh es ins Browserfenster. Wichtig: den Inhalt ziehen, nicht den Ordner `watten` selbst.
6. Warte, bis alles hochgeladen ist, und klick auf **Commit changes**.

Zur Kontrolle: `package.json`, `server.js` und der Ordner `public` stehen direkt auf der Startseite des Repositorys.

## 2. Bei Render starten

1. Leg auf https://render.com ein Konto an, am einfachsten mit deinem GitHub-Konto.
2. Klick auf **New**, dann **Web Service**, und wähl dein Repository `watten` aus.
3. Prüf diese Einstellungen:
   - Language: **Node**
   - Region: **Frankfurt**
   - Build Command: `npm install`
   - Start Command: `npm start`
   - Instance Type: **Free**
4. Klick auf **Deploy Web Service** und warte ein paar Minuten.
5. Oben steht jetzt eure Adresse, zum Beispiel `https://watten-xyz.onrender.com`.

## 3. Spielen

Einer öffnet die Adresse, macht einen Tisch auf und schickt den Einladungslink an die andern. Am Tisch stellt er ein, ob ihr zu zweit oder zu viert spielt und auf wie viele Bummerl. Freie Plätze lassen sich mit Bots füllen.

## Mehrere Spiele, eine Adresse

Auf der Startseite wählt man **Watten**, **Schwimmen**, das **Stich-Ansage-Spiel**, **Schafkopf**, **Blackjack** oder das **Musikquiz**. Name, PIN und Figur gelten für alle, die Statistik ist getrennt. Einladungslinks führen immer gleich zum richtigen Spiel. Bei Schwimmen spielen zwei bis acht Leute. Leere Plätze am Tisch fallen beim Start einfach weg, oder der Gastgeber setzt Bots dazu.

## Gut zu wissen

- Nach 15 Minuten ohne Spieler schläft der kostenlose Server ein. Der nächste Aufruf dauert dann etwa eine Minute.
- Startet der Server neu, sind laufende Partien und Statistik weg, außer du richtest die Datenbank ein (siehe unten).
- Träumt jemand, wird er nach 30 Sekunden angestupst. Die andern können dann einen Bot für ihn einwechseln, bis er wieder selbst spielt.
- Verbindung weg oder Seite neu geladen: Ihr kommt automatisch an euren Platz zurück. Nach 20 Sekunden spielt so lange ein Bot für euch. Auf einem neuen Gerät gibst du Code und denselben Namen ein, dann muss dein Partner bestätigen. Zu zweit oder mit einem Bot als Partner bestätigt ein anderer Mitspieler.

## Neue Version einspielen

1. Entpacke die neue ZIP-Datei.
2. Öffne dein Repository `watten` auf GitHub, klick auf **Add file**, dann **Upload files**.
3. Zieh wieder den gesamten Inhalt des Ordners `watten` ins Fenster. Gleichnamige Dateien werden ersetzt. Alte Dateien, die es nicht mehr gibt, stören nicht.
4. Klick auf **Commit changes**. Render startet die neue Version nach ein paar Minuten von selbst. Falls nicht: bei Render **Manual Deploy** wählen.

Dabei startet der Server neu. Ohne Datenbank also nicht mitten in einer Partie machen.

## Auf dem eigenen PC ausprobieren

Node.js von https://nodejs.org installieren, im Ordner `watten` ein Terminal öffnen, dann `npm install` und `npm start`. Das Spiel läuft unter http://localhost:3000. Vier Fenster oder Tabs reichen zum Testen.

## Figuren, Zeichen und Emotes ändern

- **Zeichen für Max, Bell und Spitz, Pausen, Emote-Texte:** alles in `public/zeichen.js`.
- **Avatare:** Bilder in `public/avatare/`, Namen und Liste in `public/zeichen.js` unter `AVATARE`. Der Aufbau der Bilder ist dort beschrieben.
- **Absprache zum Stich:** Die Sätze, die Dauer der Sprechblase und die Pause stehen in `public/zeichen.js` bei `STICH`.
- **Kartendesigns:** Das Freunde-Deck liegt in `public/img/runde/`, gleiche Dateinamen wie das klassische, Verhältnis 340 zu 600. Name, Reihenfolge und die Ansagen beim Legen (Tiger, Flo, Mika) stehen in `public/cards.js` bei `DECKS`. Rückseite und Weli kommen vom klassischen Deck.
- **Kartenbilder, Tisch und Tafel:** `public/img/`. Gleicher Dateiname, dann wird das Bild ersetzt. Zähl danach in `public/cards.js` das `V` hoch, damit alle sofort die neuen Karten sehen.

- **Musikquiz:** Die Lieder stehen in `musikquiz/lieder.js`, eine Zeile je Lied. Genres, Zeiten und Punkte stehen in `public/musikquiz-regeln.js`. Die Ausschnitte kommen direkt von Deezer, gespeichert wird kein Ton. Setzt man bei Render die Variable `LIEDER_PRUEFEN` auf `1`, steht nach dem Start im Protokoll, zu welchen Liedern Deezer nichts hat.

## Partien und Statistik dauerhaft speichern (Neon, kostenlos)

Ohne Datenbank gehen beim kostenlosen Render-Server laufende Partien und die Statistik bei jedem Neustart verloren. Mit einer kostenlosen Datenbank bei Neon bleibt alles erhalten. Das richtest du einmal ein:

1. Leg auf https://neon.com ein kostenloses Konto an.
2. Leg ein Projekt an. Name: `watten`, Region: **AWS Europe (Frankfurt)**.
3. Klick im Projekt auf **Connect** und kopier die Verbindungsadresse. Sie beginnt mit `postgresql://`. Das Passwort muss dabei sichtbar mitkopiert sein, nicht als Sternchen.
4. Öffne bei Render deinen Dienst `watten` und klick links auf **Environment**.
5. Füg eine Variable hinzu. Key: `DATABASE_URL`, Value: die kopierte Adresse. Speicher mit **Save and deploy**.

Zur Kontrolle: Im Spiel steht unter **Menü, Statistik** jetzt „Wird dauerhaft gespeichert.“

In der Adresse steckt das Passwort deiner Datenbank. Trag sie nur bei Render ein, nicht bei GitHub, und schick sie niemandem.

Eine unterbrochene Partie lässt sich 14 Tage lang fortsetzen. Auf deinem eigenen PC brauchst du keine Datenbank, dort liegt alles im Ordner `data`.

## Namen, PIN und Statistik

- Auf der Startseite legt jeder unter **Mit PIN anmelden** einmal Name und PIN fest. Wer dabei genau seinen bisherigen Namen nimmt, bekommt seine alte Statistik mit. Groß und klein ist egal.
- Danach merkt sich das Gerät die Anmeldung. Unter **Konto** lassen sich Name und PIN ändern, die Statistik bleibt.
- Wer ohne PIN spielt, ist Gast und hat keine Statistik. Namen mit PIN können Gäste nicht verwenden.
- Nach fünf falschen PINs ist das Anmelden für diesen Namen fünf Minuten gesperrt, danach jedes Mal doppelt so lang.

**PIN vergessen:** Öffne bei Neon den **SQL Editor** und führ das aus, mit dem richtigen Namen in Kleinbuchstaben:

```sql
UPDATE watten_spieler SET pin = NULL WHERE schluessel = 'luisa';
```

Die nächste PIN, mit der sich jemand unter dem Namen anmeldet, gilt dann. Das sollte also gleich passieren.

## Schwimmen anpassen

- Regeln wählt der Gastgeber am Tisch unter **Regeln ändern**: Leben, Klopfen, erste Runde, Feuer, Gleichstand.
- Kartenwerte und Schalter stehen in `public/schwimmen-regeln.js`, der Ablauf in `schwimmen/engine.js`, dort auch die Wartezeiten bei `ZEIT`.
- Wie mutig Bots klopfen, steht in `schwimmen/bots.js` bei `KLOPFEN`: kleinere Zahlen, mutigere Bots.

## Stich-Ansage-Spiel anpassen

- **Name ändern:** Der angezeigte Name steht nur in `public/stiche-regeln.js` in der Zeile `const NAME = …`.
- **Eigene Kartenbilder:** kommen in den Ordner `public/img/stiche`, als `.webp` mit 351 x 450 Punkten. Die Dateinamen stehen dort in `LIESMICH.txt`. Fehlt ein Bild, zeigt das Spiel den Platzhalter.
- Regeln wählt der Gastgeber am Tisch. Der Ablauf steht in `stiche/engine.js`, dort auch die Wartezeiten bei `ZEIT`.

## Regeln ändern (Watten)

Der Gastgeber wählt die Regeln am Tisch unter **Regeln ändern**, solange das Spiel nicht läuft. Voreingestellt sind die Hausregeln. Es gibt Vorlagen (Bayerisch bis 11, Tirol, Tirol kritisch, Südtirol mit Guatem) und einzelne Schalter für Punktzahl, Kritische, Weli, Guaten und Trumpfzwang. Vorlagen und Kartenstärken stehen in `public/regeln.js`, dort lassen sich auch weitere Vorlagen ergänzen.

Rundenwerte, der Abstand für Gestrichen und die Bummerl-Voreinstellung stehen oben in `engine.js` unter `RULES`. Wie die Bots spielen, steht in `bots.js`. `npm test` prüft danach das Regelwerk.

## Musik und Bilder austauschen

- Musik und Sprüche liegen in `public/ton/`: `wizard-1.mp3` und `wizard-2.mp3` (Wizard, im Wechsel), `entspannt.mp3` (Watten, Schwimmen und Schafkopf), `zauberer.mp3` und `narr.mp3` (bei jedem Zauberer und jedem Narren). Zum Austauschen eine MP3 mit demselben Namen hineinlegen.
- Karten- und Chipgeräusche liegen in `public/ton/karten/` (aus „Casino Audio“ von Kenney, kenney.nl, frei nutzbar, CC0).
- Die Startseite zeigt zuerst Kategorien (Stammtisch, Glücksspiel). Jede Kategorie ist ein Abschnitt `gruppe` in `public/start.html`, ihr Bild heißt `public/img/start-gruppe-<name>.webp`. Ein neues Spiel kommt als Kachel in den passenden Abschnitt.
- Die Startseite „Kartenrunde“ nutzt die Bilder `public/img/start-….webp`, die Karten in den Kacheln sind die echten Spielkarten.
- Die 40 runden Figuren für Wizard stehen in `public/img/stiche-figuren.webp`, ihre Namen in `public/stiche-regeln.js`.

## Spieleabend, letzter Stich und App-Symbol

- Der Spieleabend steht in `abend/raum.js` (Server), `public/abend.*` (Seite) und `public/abend-regeln.js` (Spiele, Auswahl, Punkte). Dabei sind Watten, Schwimmen, das Stich-Ansage-Spiel und Schafkopf (nur zu viert, es zählt der Endstand). Der Erste bekommt 3 Punkte, der Zweite 2, der Dritte 1, der Letzte keinen.
- `public/gemeinsam.js` gehört zu allen drei Spielen: Wechsel zwischen den Spielen und das Fenster „Letzter Stich“.
- Das App-Symbol liegt in `public/img/app-….png`, Name und Farben der App in `public/app.webmanifest`.

## Schafkopf anpassen

- Geier, Farbwenz und Farbgeier sind am Anfang an und lassen sich am Tisch unter „Regeln“ einzeln ausschalten.
- Alle Regeln stehen in `public/schafkopf-regeln.js`: Spielarten bei `ARTEN`, Einstellungen bei `SCHALTER`, dazu Bedienen, gerufene Sau und Abrechnung. Der Ablauf steht in `schafkopf/engine.js`, dort auch die Wartezeiten bei `ZEIT`.
- Neue Spielarten wie Farbwenz oder Geier kommen als weitere Zeile zu `ARTEN` dazu.
- Wie mutig Bots ansagen, steht in `schafkopf/bots.js` bei `P`: kleinere Zahlen, mutigere Bots.
- `schafkopf/kontrolle.js` ist eine zweite, unabhängige Regelprüfung. Sie wird nur von den Tests benutzt und vergleicht 10.000 Zufallsspiele.
- `test/schafkopf-pruefblatt.test.js` rechnet die 20 Situationen vom Prüfblatt nach.

## Blackjack anpassen

- Regeln, Abrechnung und Tipp-Hilfe stehen in `public/blackjack-regeln.js`, Plätze, Chips und Rundenablauf in `blackjack/engine.js`, dort auch die Zeiten bei `ZEIT`.
- Die Kartenbilder liegen in `public/img/blackjack/`. Welche Dateinamen gelten, steht dort in `LIES-MICH.txt`. Was fehlt, zeichnet die Seite selbst.
- Der Tisch liegt als `public/img/casino-tisch.webp` (PC) und `casino-tisch-hoch.webp` (Handy), die Chips als `public/img/chips/<Wert>.webp`. 1, 5, 25 und 1000 sind noch unbenutzt und für ein späteres Spiel wie Poker da.
- Wie mutig Bots setzen und wie oft sie sich irren, steht in `blackjack/bots.js` bei `CHARAKTERE`.
- Vorteil der Bank nachmessen: `node blackjack/simulation.js 10000000`. Mit den Standardregeln müssen etwa 0,2 bis 0,7 % herauskommen.
