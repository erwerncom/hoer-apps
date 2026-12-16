#!/usr/bin/env python3
"""Hör-Dienst der Claude-VM (Kopie für die Probe-VM des Vorleser-Selbsttests; Original: /home/ubuntu/hoer-dienst/hoer_dienst.py)

 für die drei iPhone-Apps (Vorleser, Reiseführer, Notizbuch).

Schnittstelle: Dokument „vm-schnittstelle“ (Stand 13.12.2026), Ablage: /home/ubuntu/hoer-dienst/ABLAGE.md.
- Liest NUR daten/spiegel/ und daten/abgleich.json (schreibt der tägliche Abgleich).
- Schreibt NUR daten/warteschlange/ (leert der tägliche Abgleich).
- Lauscht nur auf 127.0.0.1:8787; ins Tailscale-Netz bringt ihn `tailscale serve` (nie funnel).
Nur Python-Standardbibliothek.
"""
import hashlib
import json
import logging
import logging.handlers
import mimetypes
import os
import re
import shutil
import sys
import threading
import time
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

BASIS = os.environ.get("HOER_BASIS", "/home/ubuntu/hoer-dienst/daten")
LOGDATEI = os.environ.get("HOER_LOG", "/home/ubuntu/hoer-dienst/dienst.log")
HOST = os.environ.get("HOER_HOST", "127.0.0.1")
PORT = int(os.environ.get("HOER_PORT", "8787"))

SPIEGEL = os.path.join(BASIS, "spiegel")
WARTE = os.path.join(BASIS, "warteschlange")
ERLEDIGT = os.path.join(WARTE, "erledigt")
ABGLEICH = os.path.join(BASIS, "abgleich.json")

MAX_KOERPER = 20 * 1024 * 1024          # großzügige Grenze für POST-Inhalte (20 MB)
URSPRUNG = os.environ.get("HOER_URSPRUNG", "capacitor://localhost")   # die Apps laufen unter diesem Ursprung (Probe-VM im Selbsttest: anderer Ursprung möglich)
APPS = ("vorleser", "reisefuehrer")

# ---------------------------------------------------------------- Protokoll (Größe begrenzt)
log = logging.getLogger("hoer")
log.setLevel(logging.INFO)
try:
    _h = logging.handlers.RotatingFileHandler(LOGDATEI, maxBytes=2 * 1024 * 1024, backupCount=3, encoding="utf-8")
except OSError:
    _h = logging.StreamHandler(sys.stderr)   # Protokolldatei nicht schreibbar: wenigstens ins Journal
_h.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
log.addHandler(_h)


class Abgelehnt(Exception):
    """Eintrag, der nie gültig wird (falscher Pfad, kaputte Daten) → 4xx."""

    def __init__(self, text, status=400):
        super().__init__(text)
        self.status = status


# ---------------------------------------------------------------- Pfade
def kodiert(teil):
    """Wie encodeURIComponent im Browser (so heißen die Dateien im Spiegel)."""
    return urllib.parse.quote(teil, safe="-_.!~*'()")


def teile_aus_url(roh):
    """Zerlegt einen URL-Pfad in dekodierte Teile. Trennung vor dem Dekodieren, damit %2F im Teil bleibt.
    Lehnt leere Teile, „.“, „..“, Schrägstriche und Nullbytes ab (Schutz vor Pfad-Ausbruch)."""
    teile = []
    for t in roh.split("/"):
        if t == "":
            continue
        try:
            d = urllib.parse.unquote(t, encoding="utf-8", errors="strict")
        except UnicodeDecodeError:
            raise Abgelehnt("Ungültige Kodierung im Pfad")
        if d in (".", "..") or "/" in d or "\\" in d or "\x00" in d or d == "":
            raise Abgelehnt("Ungültiger Pfadteil")
        teile.append(d)
    return teile


def innerhalb(wurzel, pfad):
    """True, wenn pfad (nach Auflösen von Verknüpfungen) innerhalb von wurzel liegt."""
    w = os.path.realpath(wurzel)
    p = os.path.realpath(pfad)
    return p == w or p.startswith(w + os.sep)


# ---------------------------------------------------------------- Abgleich und Spiegel lesen
def abgleich_lesen():
    try:
        with open(ABGLEICH, encoding="utf-8") as f:
            a = json.load(f)
        return a if isinstance(a, dict) else {}
    except (OSError, ValueError):
        return {}


def abgleich_am():
    try:
        return int(abgleich_lesen().get("am") or 0)
    except (TypeError, ValueError):
        return 0


def dok_lesen(datei):
    """Liest ein Spiegel-Dokument ({"data": {...}}) und gibt die Daten zurück."""
    with open(datei, encoding="utf-8") as f:
        inhalt = json.load(f)
    if isinstance(inhalt, dict) and "data" in inhalt:
        return inhalt["data"]
    return inhalt


# ---------------------------------------------------------------- Warteschlange
class Warteschlange:
    """Ablage der Schreibwünsche. Ein Schloss für alle Schreibvorgänge; Kopfdaten der Einträge im Zwischenspeicher."""

    NAME = re.compile(r"^(\d{13,})-([a-z]+)-([0-9a-f]{10})\.json$")

    def __init__(self):
        self.schloss = threading.Lock()
        self.kopf = {}   # Dateipfad → ((mtime_ns, Größe), {id, am, app, pfad, op})

    @staticmethod
    def schluessel(app, pfad):
        return app + "-" + hashlib.sha1(pfad.encode("utf-8")).hexdigest()[:10]

    def _kopf(self, datei):
        try:
            st = os.stat(datei)
        except OSError:
            return None
        marke = (st.st_mtime_ns, st.st_size)
        alt = self.kopf.get(datei)
        if alt and alt[0] == marke:
            return alt[1]
        try:
            with open(datei, encoding="utf-8") as f:
                e = json.load(f)
            k = {"id": e.get("id"), "am": e.get("am"), "app": e.get("app"), "pfad": e.get("pfad"), "op": e.get("op")}
        except (OSError, ValueError, AttributeError):
            k = {"id": None, "am": None, "app": None, "pfad": None, "op": None}
        self.kopf[datei] = (marke, k)
        return k

    def eintraege(self, ordner):
        """Liste (Dateipfad, Kopf) aller Einträge eines Ordners."""
        try:
            namen = os.listdir(ordner)
        except FileNotFoundError:
            return []
        aus = []
        for n in namen:
            if n.startswith(".") or not n.endswith(".json"):
                continue
            d = os.path.join(ordner, n)
            k = self._kopf(d)
            if k is not None:
                aus.append((d, k))
        return aus

    def aufraeumen(self):
        """Zwischenspeicher von verschwundenen Dateien befreien."""
        for d in list(self.kopf):
            if not os.path.exists(d):
                self.kopf.pop(d, None)

    def offene(self, app=None):
        """Offene (noch nicht übernommene) Einträge mit Daten, je Pfad nur der neueste."""
        neueste = {}
        for d, k in self.eintraege(WARTE):
            if app and k["app"] != app:
                continue
            try:
                with open(d, encoding="utf-8") as f:
                    e = json.load(f)
            except (OSError, ValueError):
                continue
            alt = neueste.get(e.get("pfad"))
            if alt is None or (e.get("am") or 0) > (alt.get("am") or 0):
                neueste[e.get("pfad")] = e
        return neueste

    def anzahl(self):
        return len(self.eintraege(WARTE))

    @staticmethod
    def dauerhaft_schreiben(ziel, inhalt):
        """Erst Zwischendatei, fsync, umbenennen, Ordner fsync – erst danach gilt der Eintrag als abgelegt."""
        ordner = os.path.dirname(ziel)
        tmp = os.path.join(ordner, "." + os.path.basename(ziel) + ".tmp")
        roh = json.dumps(inhalt, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o644)
        try:
            try:
                ansicht = memoryview(roh)
                while ansicht:
                    n = os.write(fd, ansicht)
                    ansicht = ansicht[n:]
                os.fsync(fd)
            finally:
                os.close(fd)
            os.replace(tmp, ziel)
        except OSError:
            try:
                os.remove(tmp)   # halbe Zwischendatei nicht liegen lassen
            except OSError:
                pass
            raise
        Warteschlange.ordner_sync(ordner)

    @staticmethod
    def ordner_sync(ordner):
        dfd = os.open(ordner, os.O_RDONLY)
        try:
            os.fsync(dfd)
        finally:
            os.close(dfd)

    def ablegen(self, app, pfad, op, data, am, eid):
        """Legt einen Wunsch ab. Rückgabe: Text für das Protokoll (neu, doppelt, ersetzt …)."""
        with self.schloss:
            os.makedirs(ERLEDIGT, exist_ok=True)
            sk = self.schluessel(app, pfad)
            offen = [(d, k) for d, k in self.eintraege(WARTE)]
            erledigt = self.eintraege(ERLEDIGT)
            # Wiederholung: gleiche id oder gleicher Pfad mit gleichem am → nichts ändern
            for d, k in offen + erledigt:
                if eid and k["id"] == eid:
                    return "doppelt (id)"
                if k["app"] == app and k["pfad"] == pfad and k["am"] == am:
                    return "doppelt (pfad+am)"
            gleich = [(d, k) for d, k in offen if k["app"] == app and k["pfad"] == pfad]
            neuer = [(d, k) for d, k in gleich if isinstance(k["am"], (int, float)) and k["am"] > am]
            if neuer:
                # Ein neuerer Wunsch für denselben Pfad liegt schon: dieser ist überholt.
                # Beim Stand des Reiseführers gehen seine Änderungen trotzdem nicht verloren.
                if ist_stand(app, pfad) and op == "set":
                    d, _ = max(neuer, key=lambda x: x[1]["am"])
                    with open(d, encoding="utf-8") as f:
                        e = json.load(f)
                    if isinstance(e.get("data"), dict):
                        zus = aenderungen_vereinen(data.get("aenderungen"), e["data"].get("aenderungen"))
                        if zus != e["data"].get("aenderungen"):
                            e["data"]["aenderungen"] = zus
                            self.dauerhaft_schreiben(d, e)
                            return "überholt, Änderungen übernommen"
                return "überholt"
            if any(k["app"] == app and k["pfad"] == pfad and isinstance(k["am"], (int, float)) and k["am"] > am
                   for _, k in erledigt):
                return "überholt (Neueres schon übernommen)"   # verspätete Wiederholung eines alten Wunschs
            if ist_stand(app, pfad) and op == "set":
                # Ältere offene Stände ersetzen, ihre Änderungsliste aber mitnehmen
                ges = data.get("aenderungen")
                for d, _ in gleich:
                    try:
                        with open(d, encoding="utf-8") as f:
                            e = json.load(f)
                        if isinstance(e.get("data"), dict):
                            ges = aenderungen_vereinen(e["data"].get("aenderungen"), ges)
                    except (OSError, ValueError):
                        pass
                if ges is not None and ges != data.get("aenderungen"):
                    data = dict(data)
                    data["aenderungen"] = ges
            name = str(int(am)).zfill(13) + "-" + sk + ".json"
            ziel = os.path.join(WARTE, name)
            eintrag = {"app": app, "pfad": pfad, "op": op, "data": data if op == "set" else None,
                       "am": am, "id": eid, "empfangen": int(time.time() * 1000)}
            self.dauerhaft_schreiben(ziel, eintrag)
            # Erst nach sicherem Ablegen die älteren Einträge desselben Pfads entfernen
            weg = 0
            for d, _ in gleich:
                if d != ziel:
                    try:
                        os.remove(d)
                        weg += 1
                    except FileNotFoundError:
                        pass
            if weg:
                self.ordner_sync(WARTE)
            self.aufraeumen()
            return "neu" + (" (ersetzt %d)" % weg if weg else "")


WS = Warteschlange()


# ---------------------------------------------------------------- Reiseführer: Stand zusammenführen
def ist_stand(app, pfad):
    return app == "reisefuehrer" and pfad == "data/users/ich/stand"


def aenderungen_vereinen(a, b):
    """Vereinigt zwei Änderungslisten (ohne Doppelte, nach am sortiert)."""
    if not isinstance(a, list) and not isinstance(b, list):
        return b
    gesehen, aus = set(), []
    for o in (a if isinstance(a, list) else []) + (b if isinstance(b, list) else []):
        s = json.dumps(o, sort_keys=True)
        if s not in gesehen:
            gesehen.add(s)
            aus.append(o)
    aus.sort(key=lambda o: (o.get("am") or 0) if isinstance(o, dict) else 0)
    return aus


def stand_anwenden(basis, wunsch):
    """Wendet die Änderungen eines offenen Stands auf den Stand aus dem Spiegel an (anwenden statt überschreiben)."""
    if not isinstance(basis, dict):
        basis = {"gehoert": dict((wunsch or {}).get("gehoert") or {}), "laenge": (wunsch or {}).get("laenge")}
    erg = json.loads(json.dumps(basis))
    g = erg.get("gehoert") if isinstance(erg.get("gehoert"), dict) else {}
    for o in (wunsch or {}).get("aenderungen") or []:
        if not isinstance(o, dict):
            continue
        if o.get("laenge"):
            erg["laenge"] = o["laenge"]
        elif "id" in o:
            if o.get("an"):
                g[str(o["id"])] = o.get("am")
            else:
                g.pop(str(o["id"]), None)
    erg["gehoert"] = g
    return erg


def ueberlagern(app, pfad, daten_spiegel, offen):
    """Liefert die Daten eines Dokuments mit einem offenen Wunsch darüber (None = gelöscht/fehlt)."""
    e = offen.get(pfad)
    if not e:
        return daten_spiegel
    if e.get("op") == "delete":
        return None
    if ist_stand(app, pfad):
        return stand_anwenden(daten_spiegel, e.get("data"))
    return e.get("data")


# ---------------------------------------------------------------- Prüfung der Schreibwünsche
ID = r"[^/]+"
REGELN = {
    "vorleser": [
        (re.compile(r"^eingang/" + ID + "$"), ("set", "delete"), None),
        (re.compile(r"^szenen_wertung/" + ID + "$"), ("set", "delete"), None),
        (re.compile(r"^turnier_(?!schluessel/)[A-Za-z0-9_]+/" + ID + "$"), ("set", "delete"), "_k"),
        (re.compile(r"^einstellungen/wertungspause$"), ("set", "delete"), None),
        (re.compile(r"^(paket|fotos)/" + ID + "$"), ("delete",), None),
        # Geräte-interne Schreibvorgänge der App (Doppelbetrieb, Befehle, Rechner, sonstige Einstellungen, Foto-Aufträge):
        # angenommen, damit die App nichts als „abgelehnt“ zeigt; der tägliche Abgleich überträgt sie NICHT und nennt sie im Protokoll.
        (re.compile(r"^(duo|befehle|rechner|einstellungen|fotos|kuendigungen|manager_status)/" + ID + "(/" + ID + ")*$"), ("set", "delete"), None),
    ],
    "reisefuehrer": [
        (re.compile(r"^data/users/ich/stand$"), ("set",), None),
        (re.compile(r"^data/users/ich/w-" + ID + "$"), ("set", "delete"), None),
        (re.compile(r"^auftraege/a-" + ID + "$"), ("set", "delete"), None),
    ],
}


def pruefen(app, pfad, koerper):
    """Prüft einen POST; gibt (op, data, am, id) zurück oder wirft Abgelehnt."""
    if app not in REGELN:
        raise Abgelehnt("Unbekannte App", 404)
    if not isinstance(koerper, dict):
        raise Abgelehnt("Inhalt ist kein JSON-Objekt")
    op = koerper.get("op")
    if op not in ("set", "delete"):
        raise Abgelehnt("op muss „set“ oder „delete“ sein")
    am = koerper.get("am")
    if isinstance(am, bool) or not isinstance(am, (int, float)) or am <= 0 or am >= 10 ** 15:
        raise Abgelehnt("am fehlt oder ist keine Zeit in Millisekunden")
    am = int(am)
    eid = koerper.get("id")
    if eid is not None and (not isinstance(eid, str) or not eid or len(eid) > 200):
        raise Abgelehnt("id ist ungültig")
    regel = next((r for r in REGELN[app] if r[0].match(pfad)), None)
    if regel is None:
        raise Abgelehnt("Pfad nicht erlaubt: " + pfad, 403)
    if op not in regel[1]:
        raise Abgelehnt("„%s“ ist für %s nicht erlaubt" % (op, pfad), 403)
    data = koerper.get("data")
    if op == "set":
        if not isinstance(data, dict):
            raise Abgelehnt("data muss ein JSON-Objekt sein")
        if regel[2] and regel[2] not in data:
            raise Abgelehnt("Turnier-Daten müssen verschlüsselt sein (_k fehlt)")
        if ist_stand(app, pfad) and "aenderungen" in data and not isinstance(data["aenderungen"], list):
            raise Abgelehnt("aenderungen muss eine Liste sein")
        if app == "reisefuehrer" and pfad.startswith("auftraege/") and not isinstance(data.get("art"), str):
            raise Abgelehnt("Auftrag ohne art")
    else:
        data = None
    return op, data, am, eid


# ---------------------------------------------------------------- HTTP
TYPEN = {
    ".json": "application/json; charset=utf-8", ".html": "text/html; charset=utf-8", ".htm": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".txt": "text/plain; charset=utf-8",
    ".svg": "image/svg+xml", ".webp": "image/webp", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
    ".gif": "image/gif", ".avif": "image/avif", ".ico": "image/x-icon", ".mp3": "audio/mpeg", ".m4a": "audio/mp4",
    ".ogg": "audio/ogg", ".opus": "audio/ogg", ".wav": "audio/wav", ".pdf": "application/pdf", ".woff2": "font/woff2",
}


def inhaltstyp(name):
    ext = os.path.splitext(name)[1].lower()
    return TYPEN.get(ext) or mimetypes.guess_type(name)[0] or "application/octet-stream"


class Anfrage(BaseHTTPRequestHandler):
    server_version = "HoerDienst/1.0"
    sys_version = ""

    # --- Hilfen
    def log_message(self, fmt, *args):   # eigenes Protokoll statt stderr
        pass

    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", URSPRUNG)
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Methods", "GET, HEAD, POST, OPTIONS")
        self.send_header("Access-Control-Max-Age", "86400")

    def _json(self, status, obj):
        roh = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self._status = status
        self.send_response(status)
        self._cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(roh)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(roh)

    def _fehler(self, status, text):
        self._json(status, {"ok": False, "fehler": text})

    def _datei(self, pfad, typ):
        try:
            f = open(pfad, "rb")
        except OSError:
            return self._fehler(404, "Datei fehlt")
        with f:
            groesse = os.fstat(f.fileno()).st_size
            self._status = 200
            self.send_response(200)
            self._cors()
            self.send_header("Content-Type", typ)
            self.send_header("Content-Length", str(groesse))
            self.send_header("Cache-Control", "no-cache")
            self.end_headers()
            if self.command != "HEAD":
                shutil.copyfileobj(f, self.wfile, 256 * 1024)

    def _teile(self):
        """Pfad ohne Anfrageteil, mit oder ohne Vorsilbe /hoer."""
        roh = urllib.parse.urlsplit(self.path).path
        teile_roh = [t for t in roh.split("/") if t != ""]
        if teile_roh and teile_roh[0] == "hoer":
            teile_roh = teile_roh[1:]
        return teile_aus_url("/".join(teile_roh))

    def _ablauf(self, fn):
        t0 = time.time()
        self._status = 0
        try:
            fn()
        except Abgelehnt as e:
            self._fehler(e.status, str(e))
        except (BrokenPipeError, ConnectionResetError):
            self._status = self._status or 499
        except Exception as e:   # noqa: BLE001 – jeder unerwartete Fehler gilt als „später erneut“
            log.exception("Fehler bei %s %s", self.command, self.path)
            try:
                self._fehler(503, "Vorübergehender Fehler: " + type(e).__name__)
            except Exception:   # noqa: BLE001
                pass
        wer = self.headers.get("X-Forwarded-For") or self.client_address[0]
        log.info("%s %s → %s (%d ms) %s", self.command, self.path[:300], self._status,
                 int((time.time() - t0) * 1000), wer)

    # --- Methoden
    def do_OPTIONS(self):
        def f():
            self._status = 204
            self.send_response(204)
            self._cors()
            self.send_header("Content-Length", "0")
            self.end_headers()
        self._ablauf(f)

    def do_GET(self):
        self._ablauf(self._get)

    def do_HEAD(self):
        self._ablauf(self._get)

    def do_POST(self):
        self._ablauf(self._post)

    # --- Lesen
    def _get(self):
        t = self._teile()
        if t == ["status"] or t == []:
            a = abgleich_lesen()
            return self._json(200, {"ok": True, "abgleich": abgleich_am(), "ergebnis": a.get("ergebnis"),
                                    "notiz": a.get("notiz"), "wartend": WS.anzahl()})
        if len(t) >= 2 and t[0] == "notizbuch" and t[1] == "datei":
            return self._notizbuch(t[2:])
        if len(t) == 3 and t[0] == "vorleser" and t[1] == "blob":
            return self._blob(t[2])
        if len(t) >= 3 and t[0] in APPS and t[1] == "db":
            return self._db(t[0], t[2:])
        raise Abgelehnt("Unbekannte Adresse", 404)

    def _blob(self, aid):
        wurzel = os.path.join(SPIEGEL, "vorleser", "blob")
        for name in (aid, kodiert(aid)):
            p = os.path.join(wurzel, name)
            if innerhalb(wurzel, p) and os.path.isfile(p):
                return self._datei(p, "application/octet-stream")
        raise Abgelehnt("Teil nicht im Spiegel", 404)

    def _notizbuch(self, teile):
        wurzel = os.path.join(SPIEGEL, "notizbuch", "datei")
        if not teile:
            teile = ["index.html"]
        # Dateien liegen roh (dekodiert) im Spiegel; zur Sicherheit auch die kodierte Schreibweise versuchen
        for p in (os.path.join(wurzel, *teile), os.path.join(wurzel, *[kodiert(x) for x in teile])):
            if innerhalb(wurzel, p) and os.path.isfile(p):
                return self._datei(p, inhaltstyp(p))
        raise Abgelehnt("Datei nicht im Spiegel", 404)

    def _db(self, app, teile):
        wurzel = os.path.join(SPIEGEL, app, "db")
        pfad = "/".join(teile)
        ort = os.path.join(wurzel, *[kodiert(x) for x in teile])
        if not innerhalb(wurzel, ort):
            raise Abgelehnt("Ungültiger Pfad")
        ist_datei, ist_ordner = os.path.isfile(ort + ".json"), os.path.isdir(ort)
        if ist_datei != ist_ordner:
            sammlung = ist_ordner
        else:
            sammlung = len(teile) % 2 == 1   # wie im Speicher: ungerade Zahl der Teile = Sammlung
        am = abgleich_am()
        offen = WS.offene(app)
        if sammlung:
            docs = {}
            if ist_ordner:
                for n in sorted(os.listdir(ort)):
                    if n.startswith(".") or not n.endswith(".json"):
                        continue
                    d = os.path.join(ort, n)
                    if not os.path.isfile(d):
                        continue
                    did = urllib.parse.unquote(n[:-5])
                    try:
                        docs[did] = dok_lesen(d)
                    except (OSError, ValueError):
                        log.warning("Spiegel-Dokument unlesbar: %s", d)
            # offene Wünsche aus der Warteschlange darüberlegen (sonst springt die App bis zum Abgleich zurück)
            for p in offen:
                if p and p.rsplit("/", 1)[0] == pfad and "/" in p:
                    did = p.rsplit("/", 1)[1]
                    v = ueberlagern(app, p, docs.get(did), offen)
                    if v is None:
                        docs.pop(did, None)
                    else:
                        docs[did] = v
            liste = [{"id": k, "data": docs[k]} for k in sorted(docs)]
            return self._json(200, {"docs": liste, "abgleich": am})
        daten = None
        if ist_datei:
            try:
                daten = dok_lesen(ort + ".json")
            except ValueError:
                log.warning("Spiegel-Dokument unlesbar: %s", ort + ".json")
                return self._fehler(503, "Spiegel-Dokument unlesbar")
        daten = ueberlagern(app, pfad, daten, offen)
        if daten is None:
            return self._json(200, {"exists": False, "abgleich": am})
        return self._json(200, {"exists": True, "data": daten, "abgleich": am})

    # --- Schreiben
    def _koerper(self):
        if "chunked" in (self.headers.get("Transfer-Encoding") or "").lower():
            teile, summe = [], 0
            while True:
                zeile = self.rfile.readline(1024)
                try:
                    n = int(zeile.split(b";")[0].strip(), 16)
                except ValueError:
                    raise Abgelehnt("Ungültige Übertragung")
                if n == 0:
                    while self.rfile.readline(1024) not in (b"\r\n", b"\n", b""):
                        pass
                    break
                summe += n
                if summe > MAX_KOERPER:
                    raise Abgelehnt("Inhalt zu groß", 413)
                teile.append(self.rfile.read(n))
                self.rfile.readline(16)
            return b"".join(teile)
        try:
            laenge = int(self.headers.get("Content-Length") or "0")
        except ValueError:
            raise Abgelehnt("Ungültige Länge")
        if laenge > MAX_KOERPER:
            raise Abgelehnt("Inhalt zu groß", 413)
        if laenge <= 0:
            raise Abgelehnt("Inhalt fehlt")
        return self.rfile.read(laenge)

    def _post(self):
        t = self._teile()
        if len(t) < 3 or t[1] != "db" or t[0] not in APPS:
            if t and t[0] == "notizbuch":
                raise Abgelehnt("Das Notizbuch ist nur lesbar", 405)
            raise Abgelehnt("Unbekannte Adresse", 404)
        app, pfad = t[0], "/".join(t[2:])
        roh = self._koerper()
        try:
            koerper = json.loads(roh.decode("utf-8"))
        except (UnicodeDecodeError, ValueError):
            raise Abgelehnt("Inhalt ist kein gültiges JSON")
        op, data, am, eid = pruefen(app, pfad, koerper)
        try:
            ergebnis = WS.ablegen(app, pfad, op, data, am, eid)
        except OSError as e:
            log.error("Ablegen fehlgeschlagen (%s %s): %s", app, pfad, e)
            return self._fehler(503, "Ablage gerade nicht möglich, bitte später erneut")
        log.info("Wunsch %s %s %s am=%s id=%s: %s", app, op, pfad, am, eid, ergebnis)
        self._json(200, {"ok": True})


class Dienst(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True
    request_queue_size = 64


def main():
    for d in (SPIEGEL, WARTE, ERLEDIGT):
        os.makedirs(d, exist_ok=True)
    srv = Dienst((HOST, PORT), Anfrage)
    log.info("Hör-Dienst gestartet auf %s:%d, Ablage %s", HOST, PORT, BASIS)
    try:
        srv.serve_forever()
    finally:
        log.info("Hör-Dienst beendet")


if __name__ == "__main__":
    main()
