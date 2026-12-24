# Parkfreigabe für Lieferfahrzeuge

Der Empfang gibt pro Lieferung eine sechsstellige PIN und separat einen QR-Code aus.
Der Fahrer scannt den Code und bestätigt sein Kennzeichen mit der PIN. Ab diesem Moment ist das Fahrzeug
für genau 24 Stunden freigeschaltet. Der Empfang sieht aktive und abgelaufene
Freigaben. Der Prototyp simuliert die Freigabe lokal, ohne Schranke oder Kamera.

## Lokal starten

1. [Node.js](https://nodejs.org/) 24 mit npm installieren. Mit `node -v` prüfen.
2. Repository klonen oder entpacken und im Terminal in den Ordner mit
   `server.js` wechseln.
3. `node server.js` ausführen. Ein separates `npm install` ist nicht nötig.
4. [Empfang öffnen](http://127.0.0.1:8080). Zum Beenden im Terminal Strg+C drücken.

Die Anwendung braucht einen freien Port 8080 und Schreibrechte im Projektordner.
Die lokale SQLite-Datei wird beim ersten Start unter `data/parking.sqlite`
angelegt. Für einen vollständigen **Reset aller Testdaten** den Server stoppen
und diese Datei löschen. Bitte ausschließlich erfundene Kennzeichen verwenden.

## In zwei Minuten ausprobieren

1. Am Empfang **PIN erstellen** wählen. Die sechs Ziffern für die Demo merken,
   einschließlich führender Nullen. In der Praxis den Lieferauftrag prüfen und
   dem berechtigten Fahrer die PIN vertraulich mitteilen.
2. **PIN ausblenden und QR-Code zeigen** wählen. Mit **Am Rechner öffnen**
   den Link zweimal in separaten Tabs öffnen.
3. Im ersten Tab `B-AB 1234` und zunächst eine falsche sechsstellige PIN
   eingeben. Vier Versuche bleiben. Mit der richtigen PIN bestätigen. Die
   Bestätigung zeigt Kennzeichen und Ablaufzeit in Berliner Ortszeit.
4. Im zweiten Tab ein anderes Kennzeichen mit derselben PIN eingeben. Die App
   lehnt eine zweite Freigabe ab. Am Empfang erscheint nur die erste Freigabe.
5. Optional bei einer neuen Einladung fünfmal eine falsche PIN eingeben.
   Auch nach dem Neuladen bleibt der Code gesperrt. Am Empfang neu beginnen.
6. Mit `node --test` alle 14 Tests ausführen. Sie verwenden eigene Testdaten,
   unter anderem für parallele Anfragen, Zeitwechsel und Neustarts.

### Optional mit echter Handykamera

Im Standardmodus funktioniert der Link nur auf dem Rechner selbst.
Für den Handytest beide Geräte mit demselben vertrauenswürdigen WLAN verbinden.

1. Server beenden. Mit der IPv4-Adresse des Rechners neu starten, z. B.
   `node server.js 192.168.1.23`. Die eigene Adresse einsetzen. Beim normalen
   Start werden mögliche Adressen ausgegeben.
2. Den Empfang am Rechner wieder unter **http://127.0.0.1:8080** öffnen.
   PIN separat weitergeben, danach den QR-Code mit der Handykamera scannen.
3. Falls das Formular nicht lädt, die lokale IP, die Freigabe von TCP-Port
   8080 im privaten Netzwerk und die WLAN-Client-Isolation prüfen. Bei einem
   isolierten Gastnetz die Demo am Rechner verwenden.

Im Netzwerkmodus ist das Lieferantenformular zusätzlich an der angegebenen
Adresse erreichbar. Ausgabe der Codes und Liste der Kennzeichen sind auf
die lokale Loopback-Verbindung beschränkt. HTTP ist unverschlüsselt.
Kein Betrieb im öffentlichen Netz und keine echten Fahrzeugdaten.

## Technische Entscheidungen

- **Node.js, HTML, CSS, JavaScript.** Ein kleiner HTTP-Server und zwei
  Oberflächen ohne Build-Schritt. Alle Ressourcen liegen lokal.
- **SQLite** über `node:sqlite`. Eine Zeile pro Einladung reicht aus.
  Vor der Einlösung sind Kennzeichen, Start und Ende leer. Danach dient
  dieselbe Zeile als Freigabe. Der Status ergibt sich aus der aktuellen Zeit.
- **QR** über den mitgelieferten Encoder aus `qrcode-terminal` 0.12.0
  [inklusive Lizenzhinweisen](vendor/NOTICE.md). Die URL verlässt zur
  Bilderzeugung nie den Rechner.
- **KI-Einsatz.** OpenAI ChatGPT/Codex hat die technische Lösung entworfen,
  den Anwendungscode, die Tests und die Dokumentation erstellt, die
  Entwicklungsschritte in Git erfasst und automatisierte Prüfungen ausgeführt.
  Die Anwendung selbst verwendet keine KI.

## Wie schützt die Anwendung vor Missbrauch?

Ein Foto des QR-Codes verrät nur den Link. Für die Freigabe braucht der Fahrer
zusätzlich die PIN. Der lokale Empfang erhält beides einmalig vom Server. Die
Oberfläche entfernt die PIN aus der Anzeige, bevor sie den QR-Code zeigt.
Die PIN steht weder im Link noch im Freigabeverzeichnis.

- **Erzeugung:** Der Server erzeugt für jede Einladung einen zufälligen Token
  aus 24 Bytes und unabhängig davon eine PIN zwischen `000000` und `999999`.
  Beide gelten für zehn Minuten ab Erstellung. Ein Scan verbraucht keinen Versuch.
- **Speicherung:** SQLite enthält den SHA-256-Hash des Tokens und einen mit
  scrypt abgeleiteten PIN-Prüfwert. Der individuelle Token dient als Salt.
  Bei Erfolg oder Sperre wird der Prüfwert entfernt. Die Prüfung verwendet
  `timingSafeEqual` für den Vergleich der beiden gleich langen Werte.
- **Fehlversuche:** Bei einem plausiblen Kennzeichen zählt jede falsche oder
  fehlende PIN serverseitig. Eine unplausible Kennzeicheneingabe wird bereits
  vor dem PIN-Vergleich abgelehnt. Nach fünf Fehlversuchen bleibt genau diese
  Einladung gesperrt, auch nach einem Neustart. Der Empfang stellt nach
  erneuter Prüfung eine neue Einladung aus. Vor dem Update erzeugte Links
  ohne PIN sind gesperrt. Erteilte Freigaben bleiben erhalten.
- **Gleichzeitige Zugriffe:** Eine SQLite-Schreibtransaktion umfasst Prüfung,
  Fehlversuch oder Freigabe. Ein bedingtes UPDATE bestätigt nur eine noch
  offene, gültige Einladung. Dann laufen genau 86.400 Sekunden Parkzeit.

**Grenzen:** Die getrennte Übergabe setzt einen vertrauenswürdigen Empfang
voraus. Wer PIN und Link erhält, kann zuerst einlösen. Wer nur den Link kennt,
kann durch falsche Eingaben eine Sperre provozieren. Die App prüft keine
Identität. Für den produktiven Einsatz wären HTTPS, eine Anmeldung für den
Empfang und die Bindung an einen Lieferauftrag sinnvoll. Eine andere Einladung
für dasselbe Fahrzeug bleibt unabhängig gültig.

## Annahmen und offene Fragen

Der Prototyp geht von einem betreuten Empfang, einem vertrauenswürdigen
Arbeitsplatz und einer Parkfläche aus. Die Eingabeprüfung erlaubt 2–10
Buchstaben oder Ziffern mit mindestens einer Ziffer sowie Leerzeichen und
Bindestriche als Trenner. Sie ist kein amtlicher Kennzeichenabgleich.
Die Demo bewahrt erteilte Freigaben auch nach Ablauf auf. Alte ungenutzte
Einladungen werden bei der nächsten Ausgabe entfernt.

Vor einem produktiven Einsatz würde ich folgende Fragen klären:

- Wer prüft den Lieferauftrag und darf Codes ausstellen oder widerrufen?
  Soll ein Code an Auftrag, Standort oder ein vorab bekanntes Kennzeichen gebunden sein?
- Welche Formate erkennt das Kamerasystem? Wie gehen wir mit Tippfehlern,
  erneuter Anlieferung und bereits aktiven Freigaben um?
- Welche Schnittstelle bestätigt die Freischaltung? Wie verhalten wir uns,
  wenn die Anlage offline ist oder eine Antwort ausbleibt?
- Wer darf Kennzeichen sehen und wie schnell müssen wir sie löschen?
  Wie setzen wir Anmeldung, Rollen, HTTPS, Anfragelimits und protokollfreie
  Token-URLs in der Zielumgebung um?
