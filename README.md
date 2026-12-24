# Parkfreigabe für Lieferfahrzeuge

Der Empfang gibt pro Lieferung einen QR-Code aus. Der Fahrer öffnet damit ein
Formular und bestätigt sein Kennzeichen. Ab diesem Moment ist das Fahrzeug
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

1. Am Empfang **QR-Code erstellen** wählen. Über **Am Rechner öffnen** das
   Formular in einem zweiten Tab öffnen. Zum Test der Einmalsperre den Link
   vorab in einem weiteren Tab öffnen.
2. Zuerst `???` eingeben. Die Eingabe wird abgelehnt. Anschließend `B-AB 1234`
   bestätigen. Die Bestätigung zeigt Kennzeichen und Ablaufzeit in Berliner Ortszeit.
3. Im zweiten Formular denselben Code mit einem anderen Kennzeichen einlösen.
   Der Versuch wird abgelehnt. Am Empfang erscheint nach wenigen Sekunden nur
   die erste Freigabe. Server neu starten und die Übersicht erneut öffnen.
4. Automatische Tests im Projektordner mit `node --test` ausführen.
   Sie nutzen eigene Testdaten und eine steuerbare Uhr für Grenzfälle.
   Unter anderem werden parallele Anfragen, der Zeitwechsel und ein Neustart geprüft.

### Optional mit echter Handykamera

Im Standardmodus funktioniert der Link nur auf dem Rechner selbst.
Für den Handytest beide Geräte mit demselben vertrauenswürdigen WLAN verbinden.

1. Server beenden. Mit der IPv4-Adresse des Rechners neu starten, z. B.
   `node server.js 192.168.1.23`. Die eigene Adresse einsetzen. Beim normalen
   Start werden mögliche Adressen ausgegeben.
2. Den Empfang am Rechner wieder unter **http://127.0.0.1:8080** öffnen.
   Einen neuen Code erstellen und mit der Handykamera scannen.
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

## Warum ein Einmalcode?

Ein dauerhaft ausgehängter Code könnte fotografiert und weitergegeben werden.
Hier gibt der Empfang für jede berechtigte Lieferung einen neuen Link mit
24 zufälligen Bytes aus. Der Server speichert nur den SHA-256-Hash des Tokens.
Der Link ist zehn Minuten gültig. Ein Seitenaufruf oder eine fehlerhafte Eingabe
verbraucht ihn nicht, da auch eine automatische Linkvorschau die Seite laden kann.

Die Bestätigung aktualisiert in **einer** SQL-Anweisung nur den passenden,
noch freien und nicht abgelaufenen Datensatz. So können zwei gleichzeitige
Anfragen nicht beide gewinnen. Ab dem erfolgreichen Einlösen laufen 86.400
Sekunden, unabhängig von Sommer- oder Winterzeit. Anders als ein neuer Code
verlängert das bloße Öffnen des Links keine Freigabe.

**Grenze:** Wer einen gültigen Link vor dem Fahrer erhält, könnte ihn zuerst
einlösen. Der Prototyp prüft den Besitz des Links, nicht die Identität des
Fahrers. Eine zweite, separat ausgegebene Einladung bleibt bis zu ihrer
eigenen Frist nutzbar. Es gibt keine automatische Sperre pro Kennzeichen.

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
