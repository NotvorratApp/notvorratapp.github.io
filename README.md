# NotvorratApp

Inventarliste für den Notvorrat eines Haushalts: Was haben wir? Was läuft ab? Was fehlt noch?
Die App läuft im Browser und auf dem Handy, auch ganz ohne Internet. Die Daten liegen auf dem Gerät und, wenn
eingerichtet, im eigenen Google Drive. Hier im Repository steht nur das Programm, nie der Bestand.

## Auf dem Handy einrichten (Android, einmalig je Gerät)

1. Adresse der App in **Chrome** öffnen. Menü (drei Punkte) → **Zum Startbildschirm hinzufügen** → **Installieren**.
2. App vom Startbildschirm öffnen: **Einstellungen → Google Drive → Einrichten**.
3. Eintragen:
   - einen eigenen Namen für das Gerät, zum Beispiel „Handy 1“
   - die Adresse des **gemeinsamen Familienkontos**, auf allen Geräten dieselbe
   - die Client-ID (endet auf `.apps.googleusercontent.com`)
4. **Speichern und anmelden**. Im Google-Fenster das Familienkonto wählen und den Zugriff erlauben. Die App sieht in
   Drive nur Dateien, die sie selbst angelegt hat.
5. Prüfen: Oben steht „✓ Aktuell“, und unter Einstellungen steht bei „Start ohne Internet“ „bereit“.

Zuerst ein Gerät fertig einrichten, dann das nächste.

## Im Alltag

| Anzeige oben | Bedeutung |
|---|---|
| ✓ Aktuell | Alles ist abgeglichen. |
| ⟳ Wartet (1) | 1 Änderung wird in wenigen Sekunden hochgeladen. |
| ☁ Anmelden (3) | 3 Änderungen sind noch nicht hochgeladen. Antippen und anmelden. |
| ⌁ Offline | Kein Internet. Alles funktioniert, abgeglichen wird später. |
| ? Entscheiden | Beide Geräte haben denselben Eintrag geändert. Antippen und auswählen. |
| ! Falsches Konto | Angemeldet ist ein anderes Konto als eingetragen. Antippen und das Familienkonto wählen. |

- Die Google-Anmeldung gilt etwa eine Stunde und endet beim Schließen der App. Danach meldet dich das erste Antippen
  irgendwo in der App wieder an, das Google-Fenster erscheint dabei meist nur kurz. Ohne Internet, über einem Formular und
  30 Minuten nach einem Abbruch öffnet es sich nicht. Ein Tipp auf „☁ Anmelden“ geht immer.
- Nach dem Einkaufen oder Umräumen kurz antippen, damit das andere Gerät die Änderungen bekommt.
- Erscheint „Neue Version“, auf **Jetzt neu laden** tippen.
- Gelöschtes liegt im Papierkorb der App. Ältere Stände: Einstellungen → Google Drive → **Backups ansehen**.

## Notfallliste auf Papier

**Übersicht → Notfallliste drucken**: Bestand nach Lagerort, Sicherheitshinweise, Notrufnummern und leere Zeilen für eigene
Nummern. Nach dem Drucken fragt die App, ob es geklappt hat, und erinnert nach 6 Monaten an einen neuen Ausdruck. Notizen und
Bargeld stehen nicht auf dem Blatt. Bewahrt es dort auf, wo es alle auch im Dunkeln finden.

## Blackout-Probe (einmal im Jahr, je Handy)

1. **Ohne Netz:** Flugmodus ein, App ganz schließen, neu öffnen. Sie muss sofort starten und den Bestand zeigen.
2. Etwas ändern. Nach dem Ausschalten des Flugmodus oben antippen, bis „✓ Aktuell“ erscheint.
3. **Netz ohne Internet:** Mobile Daten aus, WLAN an, am Router das Internetkabel ziehen. App ganz schließen, neu öffnen. Sie
   muss genauso schnell starten. Der Abgleich gibt nach spätestens etwa 20 Sekunden auf, die Änderungen bleiben gespeichert.
4. Kabel wieder einstecken und mobile Daten einschalten.

## Google-Client-ID anlegen (einmalig, im Familienkonto)

1. [console.cloud.google.com](https://console.cloud.google.com) öffnen, mit dem Familienkonto anmelden, neues Projekt anlegen.
2. **APIs und Dienste → Bibliothek**: „Google Drive API“ suchen und aktivieren.
3. **Google Auth Platform**: App-Name und Kontaktadresse eintragen, Zielgruppe „Extern“. Unter „Datenzugriff“ den Bereich
   `https://www.googleapis.com/auth/drive.file` hinzufügen. Unter „Zielgruppe“ die App veröffentlichen.
4. **Clients → Client erstellen → Webanwendung**. Unter „Autorisierte JavaScript-Quellen“ die Adresse der App ohne
   Schrägstrich am Ende eintragen, zum Beispiel `https://beispiel.github.io`.
5. Die Client-ID kopieren. Ein Clientschlüssel wird nicht gebraucht.

Die Menünamen bei Google ändern sich gelegentlich.

## Für Entwickler

Reines HTML, CSS und JavaScript ohne Pakete und ohne Build-Schritt.

- Starten: `node server.js`, dann <http://localhost:8081>
- Testen: `npm test`
- Nach jeder Änderung an Programmdateien die Cache-Version in `sw.js` erhöhen.

Mengen nach Bundesamt für Bevölkerungsschutz und Katastrophenhilfe (BBK) und Bundesanstalt für Landwirtschaft und
Ernährung (BLE); Einträge mit der Quelle „Vorschlag“ oder „Schätzung“ sind keine amtlichen Empfehlungen.
