# Angaben in App Store Connect (Vorlage zum Abtippen; Baustein 04 prüft sie gegen das Programm)

Eintragen und Absenden machst du selbst.

## Datenschutz (App Privacy)
- Erhebt die App Daten? **Nein** → „Keine Daten erhoben“
  (gilt nur, wenn nichts das Gerät verlässt; sonst nach Bericht aus 01/02 anpassen)
- Datenschutz-URL: https://schrauberbits.github.io/tonpaar/datenschutz.html
- Geprüft in Baustein 04: stimmt. `web/dist` enthält keine Netzanfrage (nur Text mit Adressen in den
  Rechtstexten, keine Links), keine Drittanbieter-SDKs, Speicher nur lokal (Preferences).
  Die Webseite (GitHub Pages) protokolliert Besuche, die App ruft sie nie auf.
- Support-URL: https://schrauberbits.github.io/tonpaar/

## Altersfreigabe (Fragebogen, einmal je App)
- Gewalt, Horror, Sexualität, Nacktheit, Drogen, Alkohol, Tabak, Glücksspiel, Wettbewerbe,
  vulgäre Sprache, medizinische Inhalte: jeweils **Keine** (gegen den Inhalt prüfen)
- Uneingeschränkter Webzugriff: **Nein**
- Von Nutzern erstellte Inhalte, Chat, Nachrichten an andere: **Nein**
- Social-Media-Funktionen: **Keine** (Teilen nur über das Teilen-Blatt von iOS)
- Werbung: **Nein** · In-App-Käufe: **Nein**
- Geprüft in Baustein 04: stimmt alles weiter (reines Hörrätsel, keine Texteingabe, kein Web, kein Konto).
  Teilen nur über das iOS-Teilen-Blatt, kein eigenes soziales Netz.

## Exportkontrolle
- Verschlüsselung: **Nein** (Info.plist: ITSAppUsesNonExemptEncryption = NO)

## Händlerstatus (EU, DSA)
- **kein Händler** (festgehalten am 01.12.2026); ändert sich, sobald die App Geld bringt

## Preis und Verfügbarkeit
- Preis: kostenlos · nur iPhone · Länder: deine Wahl

## Bildschirmfotos
- Aus der echten App, iPhone 6,9 Zoll; erstes Bild zeigt den Kern
- Ab April 2027 zusätzlich Bilder für das iPhone Duo (laut Blatt)
