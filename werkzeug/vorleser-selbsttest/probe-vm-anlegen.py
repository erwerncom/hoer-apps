#!/usr/bin/env python3
"""Legt die Daten einer Probe-VM für den Selbsttest des Vorlesers an (16.12.2026, Wertungs-Reparatur G).

Erzeugt im Ordner BASIS (Argument 1) einen Spiegel wie auf der Claude-VM mit einem erfundenen Strang
„Selbsttest“ (ein Ziel, ein Teil, 12 Sätze, 4 Szenen mit einfacher Grafik, ohne Ton und ohne Fotos) als
fertiges Paket (Format „VLC2“, wie es der Rechner ablegt). Die App holt ihn wie jeden Strang von selbst.
Inhalte sind frei erfunden; nichts aus echten Strängen.

Aufruf: python3 probe-vm-anlegen.py <BASIS>
Danach: HOER_BASIS=<BASIS> HOER_LOG=<BASIS>/dienst.log python3 hoer_dienst.py
"""
import json
import os
import struct
import sys
import time

SID = "SELBSTTEST-1"
ZID = SID + "-1"
SAETZE = [
    "Der Leuchtturm steht seit hundert Jahren auf dem Felsen.",
    "Jeden Abend steigt die Wärterin die Treppe hinauf.",
    "Oben putzt sie die große Linse, bis sie glänzt.",
    "Draußen zieht ein Sturm über das Meer heran.",
    "Die Wellen schlagen hoch gegen die Mauer.",
    "Ein kleines Boot kämpft sich zum Hafen durch.",
    "Die Wärterin schaltet das Licht ein.",
    "Der Strahl wandert langsam über das Wasser.",
    "Der Fischer im Boot sieht das Licht und findet die Einfahrt.",
    "Am Morgen ist das Meer wieder ruhig.",
    "Der Fischer bringt der Wärterin einen Korb mit Fischen.",
    "Sie lachen beide und trinken einen heißen Tee.",
]
FARBEN = ["#2B4C7E", "#7E2B4C", "#2B7E5D", "#7E6A2B"]


def svg(i, titel):
    return ("<svg viewBox='0 0 1600 900'><rect width='1600' height='900' fill='%s'/>"
            "<circle cx='800' cy='420' r='%d' fill='#F2B35E'/>"
            "<text x='800' y='800' font-size='72' text-anchor='middle' fill='#FFFFFF'>%s</text></svg>") % (FARBEN[i], 120 + 30 * i, titel)


def strang():
    jetzt = int(time.time() * 1000)
    szenen = []
    for i in range(4):
        titel = "Szene %d" % (i + 1)
        szenen.append({
            "von": i * 3, "bis": i * 3 + 2, "idee": "Selbsttest " + titel, "typ": "frei", "titel": titel,
            "untertitel": "Erfundene Szene für den Selbsttest", "kamera": "total", "svg": svg(i, titel),
            "vid": "selbsttest-regie", "agentName": "Test", "art": "frei", "zufall": False,
            "zug": {"stelle": "regie", "variante": "selbsttest-regie", "duell": "selbsttest", "index": i, "auszug": ""},
        })
    return {
        "id": SID, "titel": "Selbsttest Leuchtturm", "einstieg": "Ein erfundener Strang für den automatischen Test.",
        "dauer": "1 Minute", "niveau": 1, "vorwissen": [], "roterFaden": "Eine Wärterin hilft einem Fischer im Sturm.",
        "kernpunkte": [{"id": "k1", "text": "Das Licht zeigt den Weg."}], "offen": [], "breite": {ZID: "kurz"},
        "teil": 1, "bisher": "",
        "agents": {"ST-A": {"id": "ST-A", "name": "Erzähler Test", "charakter": "ruhig", "praesentation": "erzählt",
                            "ziel": "testen", "stimme": {"raw": "männlich", "gender": "m", "pitch": 1.0, "rate": 1.0}}},
        "agentOrder": ["ST-A"],
        "ziele": [{"id": ZID, "agent": "ST-A", "text": "Wie der Leuchtturm dem Fischer hilft", "eigen": False, "entfernt": False}],
        "gehoertSek": 0, "fertig": False, "abgebrochen": False, "eigenZaehler": 0, "angelegt": jetzt, "kernFinal": None,
        "vorrat": True, "fakten": {}, "fotos": [], "fotoGebucht": {},
        "teile": {ZID: {
            "ziel": ZID, "agent": "ST-A", "sents": SAETZE, "paras": [0, 3, 6, 9], "kern": "Das Licht zeigt den Weg.",
            "kernIds": ["k1"], "complete": True, "begonnen": False, "error": None, "basis": [], "letzter": True,
            "nachtrag": False, "recherche": False, "fakten": True, "sa": ["ST-A"] * len(SAETZE),
            "holo": {"dim": "2d", "am": jetzt, "stil": None, "neuObjekte": [], "jeSzene": True, "geeicht": True,
                     "szenen": szenen},
        }},
    }


def main():
    basis = os.path.abspath(sys.argv[1])
    db = os.path.join(basis, "spiegel", "vorleser", "db")
    blob = os.path.join(basis, "spiegel", "vorleser", "blob")
    for d in (os.path.join(db, "paket"), os.path.join(db, "rechner"), blob, os.path.join(basis, "warteschlange", "erledigt")):
        os.makedirs(d, exist_ok=True)
    version = int(time.time() * 1000)
    kopf = json.dumps({"v": 2, "version": version, "von": "selbsttest", "strang": strang(), "ton": [], "fotos": [], "tempo": 1},
                      ensure_ascii=False).encode("utf-8")
    paket = b"VLC2" + struct.pack("<I", len(kopf)) + bytes([0]) + kopf   # Kopf ungepackt (z = 0)
    chunk = "selbsttest0000000000000000000001"
    with open(os.path.join(blob, chunk), "wb") as f:
        f.write(paket)
    doc = {"am": version, "bereit": True, "bytes": len(paket), "chunks": [chunk], "eingang": "", "fehlt": 0, "fotos": 0,
           "mp3": 0, "pcm": 0, "saetze": len(SAETZE), "teile": 1, "titel": "Selbsttest Leuchtturm", "version": version,
           "von": "selbsttest"}
    with open(os.path.join(db, "paket", SID + ".json"), "w", encoding="utf-8") as f:
        json.dump({"data": doc}, f, ensure_ascii=False)
    with open(os.path.join(db, "rechner", "haupt.json"), "w", encoding="utf-8") as f:
        json.dump({"data": {"am": version, "arbeit": 0, "geraet": "selbsttest", "warnung": ""}}, f)
    with open(os.path.join(basis, "abgleich.json"), "w", encoding="utf-8") as f:
        json.dump({"am": version, "ergebnis": "ok", "notiz": "Probe-VM"}, f)
    print("Probe-VM angelegt:", basis)


if __name__ == "__main__":
    main()
