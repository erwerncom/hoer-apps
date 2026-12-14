#!/usr/bin/env python3
"""Trägt die Store-Seite von Tonpaar per App Store Connect API ein. Reicht NICHT ein.

Aufruf (im Ablauf tonpaar-store.yml):
  python3 werkzeug/tonpaar-store.py --app 6847255069 --texte tonpaar/store --bilder-de <ordner> --bilder-en <ordner>
      [--build <nummer>] [--trocken]
Schlüssel aus den Umgebungsvariablen ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8 (werden nie ausgegeben).
Kontakt aus KONTAKT_VORNAME, KONTAKT_NACHNAME, KONTAKT_EMAIL (Eingaben des Ablaufs, nicht im Repo).
--trocken: nur Texte und Bilder lesen und prüfen, keine Schnittstelle.
--warte-telefon <minuten>: nur prüfen, ob in den Angaben für die Prüfung ein Telefon steht; alle 10 Minuten
  erneut, höchstens <minuten>; Ende 0 = Telefon steht, 3 = nach der Frist noch keins.
Vorhandener Kontakt der Prüfung wird nie überschrieben (nur Notiz und „Anmeldung nicht nötig“).
Verfügbarkeit: eine vorhandene bleibt, wie sie ist (China ist bewusst ausgenommen); nur wenn noch keine
besteht, werden alle Länder außer OHNE_LAENDER angelegt.
Am Ende ein Stand (STAND …) mit allem, was gesetzt ist und was fehlt.
"""
import argparse
import hashlib
import json
import os
import re
import sys
import time

API = "https://api.appstoreconnect.apple.com"
DATENSCHUTZ = "https://schrauberbits.github.io/tonpaar/datenschutz.html"
SUPPORT = "https://schrauberbits.github.io/tonpaar/"
UNTERTITEL = {"de-DE": "Tägliches Hörrätsel", "en-US": "Daily ear puzzle"}
BILDER = ["07-aufloesung-tonlinie", "06-tonlinie-teilweise", "08-ergebnis", "04-frage-stufe1", "10-statistik"]  # Reihenfolge des Nutzers vom 14.12.2026, 09 entfällt
OHNE_LAENDER = {"CHN"}   # China (Festland) auf Wunsch des Nutzers seit 14.12.2026 nicht verfügbar
ANZEIGE = "APP_IPHONE_67"   # 6,9-Zoll-Bilder (1320x2868) gehören in diese Größe
fehler = []
stand = {}


# ---------------- Texte ----------------
def lies_texte(pfad):
    zeilen = open(pfad, encoding="utf-8").read().splitlines()
    felder, beschreibung, in_b = {}, [], False
    for z in zeilen:
        m = re.match(r"^\*\*(.+?)\*\*(?:\s*\([^)]*\))?\s*:?\s*(.*)$", z)
        if m:
            name = m.group(1).strip().lower()
            if name in ("beschreibung", "description"):
                in_b = True
                continue
            in_b = False
            felder[name] = m.group(2).strip()
        elif in_b:
            beschreibung.append(z)
    felder["beschreibung"] = "\n".join(beschreibung).strip()
    return felder


def texte(ordner):
    de, en = lies_texte(f"{ordner}/texte-de.md"), lies_texte(f"{ordner}/texte-en.md")
    out = {
        "de-DE": {"description": de["beschreibung"], "keywords": de["schlüsselwörter"],
                  "promotionalText": de["werbetext"], "supportUrl": SUPPORT},
        "en-US": {"description": en["beschreibung"], "keywords": en["keywords"],
                  "promotionalText": en["promotional text"], "supportUrl": SUPPORT},
    }
    copyright_ = de["copyright"]
    for loc, t in out.items():
        for k, grenze in (("description", 4000), ("keywords", 100), ("promotionalText", 170)):
            if not t[k] or len(t[k]) > grenze:
                fehler.append(f"Text {loc} {k}: Länge {len(t[k])} (erlaubt 1–{grenze})")
        if re.search(r"teil|share|weitergeb|pass on", t["description"] + t["promotionalText"], re.I):
            fehler.append(f"Text {loc}: enthält noch einen Satz zum Teilen")
    notiz = open(f"{ordner}/review-notiz.md", encoding="utf-8").read()
    notiz = notiz.split("\n---", 1)[0]
    notiz = "\n".join(z for z in notiz.splitlines() if not z.startswith("#")).strip()
    if re.search(r"share|recording|video", notiz, re.I):
        fehler.append("Review-Notiz enthält noch Teilen oder Video")
    return out, copyright_, notiz


def bilder(ordner):
    liste = []
    for n in BILDER:
        p = f"{ordner}/{n}.png"
        b = open(p, "rb").read()
        w, h = int.from_bytes(b[16:20], "big"), int.from_bytes(b[20:24], "big")
        if (w, h) != (1320, 2868):
            fehler.append(f"Bild {p}: {w}x{h} statt 1320x2868")
        if b[25] != 2:
            fehler.append(f"Bild {p}: Farbtyp {b[25]} statt 2 (RGB ohne Alphakanal)")
        liste.append((n + ".png", b))
    if len({hashlib.sha256(b).hexdigest() for _, b in liste}) != len(liste):
        fehler.append(f"Bilder in {ordner}: nicht alle verschieden")
    return liste


# ---------------- Schnittstelle ----------------
def kopf():
    import jwt
    j = int(time.time())
    t = jwt.encode({"iss": os.environ["ASC_ISSUER_ID"].strip(), "iat": j, "exp": j + 900, "aud": "appstoreconnect-v1"},
                   os.environ["ASC_KEY_P8"].strip(), algorithm="ES256",
                   headers={"kid": os.environ["ASC_KEY_ID"].strip(), "typ": "JWT"})
    return {"Authorization": "Bearer " + t, "Content-Type": "application/json"}


def anfrage(art, pfad, **kw):
    import requests
    r = requests.request(art, API + pfad if pfad.startswith("/") else pfad, headers=kopf(), timeout=60, **kw)
    if r.status_code >= 400:
        try:
            fs = [f"{e.get('status')} {e.get('code')}: {e.get('detail') or e.get('title')}" for e in r.json().get("errors", [])]
        except Exception:
            fs = [r.text[:300]]
        raise RuntimeError(f"{art} {pfad.split('?')[0]} → " + " | ".join(fs))
    return r.json() if r.text else {}


def schritt(name, f):
    try:
        f()
        print(f"✓ {name}")
    except Exception as e:  # weiter mit dem nächsten Schritt, Fehler sammeln
        fehler.append(f"{name}: {e}")
        print(f"✗ {name}: {e}")


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--app", required=True)
    a.add_argument("--texte", required=True)
    a.add_argument("--bilder-de", required=True)
    a.add_argument("--bilder-en", required=True)
    a.add_argument("--build", default="")
    a.add_argument("--trocken", action="store_true")
    a.add_argument("--warte-telefon", type=int, default=0)
    o = a.parse_args()
    if o.warte_telefon:
        sys.exit(warte_telefon(o.app, o.warte_telefon))

    tx, copyright_, notiz = texte(o.texte)
    bl = {"de-DE": bilder(o.bilder_de), "en-US": bilder(o.bilder_en)}
    print("Copyright:", copyright_)
    for loc in tx:
        print(loc, {k: len(v) for k, v in tx[loc].items()}, "Schlüsselwörter:", tx[loc]["keywords"])
    print("Review-Notiz:", len(notiz), "Zeichen")
    if o.trocken:
        print("TROCKEN Fehler:", fehler or "keine")
        sys.exit(1 if fehler else 0)

    app = o.app
    ctx = {}

    # a) App-Informationen
    def app_info():
        infos = anfrage("GET", f"/v1/apps/{app}/appInfos")["data"]
        offen = [i for i in infos if i["attributes"].get("state") not in ("READY_FOR_DISTRIBUTION", "REPLACED_WITH_NEW_INFO")] or infos
        info = offen[0]["id"]
        ctx["appInfo"] = info
        locs = {l["attributes"]["locale"]: l for l in anfrage("GET", f"/v1/appInfos/{info}/appInfoLocalizations")["data"]}
        for loc in ("de-DE", "en-US"):
            attr = {"name": "Tonpaar", "subtitle": UNTERTITEL[loc], "privacyPolicyUrl": DATENSCHUTZ}
            if loc in locs:
                anfrage("PATCH", f"/v1/appInfoLocalizations/{locs[loc]['id']}",
                        json={"data": {"type": "appInfoLocalizations", "id": locs[loc]["id"], "attributes": attr}})
            else:
                anfrage("POST", "/v1/appInfoLocalizations",
                        json={"data": {"type": "appInfoLocalizations", "attributes": dict(attr, locale=loc),
                                       "relationships": {"appInfo": {"data": {"type": "appInfos", "id": info}}}}})
    schritt("a) App-Informationen de-DE und en-US", app_info)

    # b) Version 1.0 mit Texten und Copyright
    def version():
        vs = anfrage("GET", f"/v1/apps/{app}/appStoreVersions?filter[platform]=IOS&filter[versionString]=1.0")["data"]
        if vs:
            vid = vs[0]["id"]
        else:
            vid = anfrage("POST", "/v1/appStoreVersions", json={"data": {"type": "appStoreVersions",
                          "attributes": {"platform": "IOS", "versionString": "1.0"},
                          "relationships": {"app": {"data": {"type": "apps", "id": app}}}}})["data"]["id"]
        ctx["version"] = vid
        anfrage("PATCH", f"/v1/appStoreVersions/{vid}", json={"data": {"type": "appStoreVersions", "id": vid,
                "attributes": {"copyright": copyright_}}})
        locs = {l["attributes"]["locale"]: l for l in anfrage("GET", f"/v1/appStoreVersions/{vid}/appStoreVersionLocalizations")["data"]}
        ctx["vlocs"] = {}
        for loc, attr in tx.items():
            if loc in locs:
                lid = locs[loc]["id"]
                anfrage("PATCH", f"/v1/appStoreVersionLocalizations/{lid}",
                        json={"data": {"type": "appStoreVersionLocalizations", "id": lid, "attributes": attr}})
            else:
                lid = anfrage("POST", "/v1/appStoreVersionLocalizations",
                              json={"data": {"type": "appStoreVersionLocalizations", "attributes": dict(attr, locale=loc),
                                             "relationships": {"appStoreVersion": {"data": {"type": "appStoreVersions", "id": vid}}}}})["data"]["id"]
            ctx["vlocs"][loc] = lid
    schritt("b) Version 1.0: Texte de-DE und en-US, Copyright", version)
    if "version" not in ctx:
        ende(ctx, app)
        return
    vid = ctx["version"]

    # c) Build anhängen
    def build():
        q = f"/v1/builds?filter[app]={app}&filter[processingState]=VALID&sort=-uploadedDate&limit=20&filter[expired]=false"
        bs = anfrage("GET", q)["data"]
        if o.build:
            bs = [b for b in bs if b["attributes"]["version"] == o.build]
        if not bs:
            raise RuntimeError(f"kein gültiger Build {o.build or ''}".strip())
        b = bs[0]
        anfrage("PATCH", f"/v1/appStoreVersions/{vid}/relationships/build", json={"data": {"type": "builds", "id": b["id"]}})
        ctx["build"] = b["attributes"]["version"]
    schritt("c) Build an Version 1.0", build)

    # d) Bildschirmfotos 6,9 Zoll
    def screenshots(loc):
        lid = ctx["vlocs"][loc]
        sets = anfrage("GET", f"/v1/appStoreVersionLocalizations/{lid}/appScreenshotSets")["data"]
        s = [x for x in sets if x["attributes"]["screenshotDisplayType"] == ANZEIGE]
        if s:
            sid = s[0]["id"]
            for alt in anfrage("GET", f"/v1/appScreenshotSets/{sid}/appScreenshots")["data"]:
                anfrage("DELETE", f"/v1/appScreenshots/{alt['id']}")
        else:
            sid = anfrage("POST", "/v1/appScreenshotSets", json={"data": {"type": "appScreenshotSets",
                          "attributes": {"screenshotDisplayType": ANZEIGE},
                          "relationships": {"appStoreVersionLocalization": {"data": {"type": "appStoreVersionLocalizations", "id": lid}}}}})["data"]["id"]
        import requests
        ids = []
        for name, daten in bl[loc]:
            r = anfrage("POST", "/v1/appScreenshots", json={"data": {"type": "appScreenshots",
                        "attributes": {"fileName": name, "fileSize": len(daten)},
                        "relationships": {"appScreenshotSet": {"data": {"type": "appScreenshotSets", "id": sid}}}}})["data"]
            for op in r["attributes"]["uploadOperations"]:
                h = {x["name"]: x["value"] for x in op.get("requestHeaders", [])}
                teil = daten[op["offset"]:op["offset"] + op["length"]]
                rr = requests.request(op["method"], op["url"], headers=h, data=teil, timeout=120)
                if rr.status_code >= 300:
                    raise RuntimeError(f"Hochladen {name}: {rr.status_code}")
            anfrage("PATCH", f"/v1/appScreenshots/{r['id']}", json={"data": {"type": "appScreenshots", "id": r["id"],
                    "attributes": {"uploaded": True, "sourceFileChecksum": hashlib.md5(daten).hexdigest()}}})
            ids.append(r["id"])
        anfrage("PATCH", f"/v1/appScreenshotSets/{sid}/relationships/appScreenshots",
                json={"data": [{"type": "appScreenshots", "id": i} for i in ids]})
    for loc in ("de-DE", "en-US"):
        if loc in ctx.get("vlocs", {}):
            schritt(f"d) Bildschirmfotos 6,9 Zoll {loc} ({len(bl[loc])})", lambda loc=loc: screenshots(loc))

    # e) Angaben für die Prüfung: vorhandenen Kontakt nie überschreiben
    def review():
        attr = {"contactFirstName": os.environ["KONTAKT_VORNAME"], "contactLastName": os.environ["KONTAKT_NACHNAME"],
                "contactEmail": os.environ["KONTAKT_EMAIL"], "notes": notiz, "demoAccountRequired": False}
        try:
            d = anfrage("GET", f"/v1/appStoreVersions/{vid}/appStoreReviewDetail").get("data")
        except RuntimeError:
            d = None
        if d:
            # Kontakt (Name, E-Mail, Telefon) bleibt, wie er in App Store Connect steht
            nur = {"notes": notiz, "demoAccountRequired": False}
            anfrage("PATCH", f"/v1/appStoreReviewDetails/{d['id']}", json={"data": {"type": "appStoreReviewDetails", "id": d["id"], "attributes": nur}})
        else:
            anfrage("POST", "/v1/appStoreReviewDetails", json={"data": {"type": "appStoreReviewDetails", "attributes": attr,
                    "relationships": {"appStoreVersion": {"data": {"type": "appStoreVersions", "id": vid}}}}})
    schritt("e) Angaben für die Prüfung (Notiz, keine Anmeldung; Kontakt bleibt)", review)

    # f) Preis kostenlos und Verfügbarkeit (vorhandene bleibt, China ausgenommen)
    def preis():
        pps = anfrage("GET", f"/v1/apps/{app}/appPricePoints?filter[territory]=USA&limit=200")["data"]
        frei = [p for p in pps if float(p["attributes"].get("customerPrice") or 0) == 0.0]
        if not frei:
            raise RuntimeError("kein Preispunkt 0 gefunden")
        anfrage("POST", "/v1/appPriceSchedules", json={
            "data": {"type": "appPriceSchedules",
                     "relationships": {"app": {"data": {"type": "apps", "id": app}},
                                       "baseTerritory": {"data": {"type": "territories", "id": "USA"}},
                                       "manualPrices": {"data": [{"type": "appPrices", "id": "${preis0}"}]}}},
            "included": [{"type": "appPrices", "id": "${preis0}", "attributes": {"startDate": None},
                          "relationships": {"appPricePoint": {"data": {"type": "appPricePoints", "id": frei[0]["id"]}}}}]})
    schritt("f) Preis kostenlos", preis)

    def verfuegbar():
        gebiete = []
        url = "/v1/territories?limit=200"
        while url:
            r = anfrage("GET", url)
            gebiete += [t["id"] for t in r["data"]]
            url = r.get("links", {}).get("next")
        try:
            vorhanden = anfrage("GET", f"/v1/apps/{app}/appAvailabilityV2").get("data")
        except RuntimeError:
            vorhanden = None
        if vorhanden:
            # vorhandene Verfügbarkeit bleibt unverändert (der Nutzer hat China abgewählt); nur lesen
            ta, url = [], f"/v2/appAvailabilities/{vorhanden['id']}/territoryAvailabilities?limit=200&include=territory"
            while url:
                r = anfrage("GET", url)
                ta += r["data"]
                url = r.get("links", {}).get("next")
            ctx["laender"] = sum(1 for t in ta if t["attributes"].get("available"))
            ctx["nichtVerfuegbar"] = sorted((t["relationships"].get("territory", {}).get("data") or {}).get("id") or t["id"]
                                            for t in ta if not t["attributes"].get("available"))
            return
        gebiete = [g for g in gebiete if g not in OHNE_LAENDER]
        inc = [{"type": "territoryAvailabilities", "id": f"${{t{i}}}", "attributes": {"available": True},
                "relationships": {"territory": {"data": {"type": "territories", "id": g}}}} for i, g in enumerate(gebiete)]
        anfrage("POST", "/v2/appAvailabilities", json={"data": {"type": "appAvailabilities",
                "attributes": {"availableInNewTerritories": True},
                "relationships": {"app": {"data": {"type": "apps", "id": app}},
                                  "territoryAvailabilities": {"data": [{"type": x["type"], "id": x["id"]} for x in inc]}}},
                "included": inc})
        ctx["laender"] = len(gebiete)
    schritt("f) Verfügbarkeit (vorhandene bleibt, ohne China)", verfuegbar)
    ende(ctx, app)


def warte_telefon(app, minuten):
    """Prüft, ob in den Angaben für die Prüfung der Version 1.0 ein Telefon steht (Wert wird nie ausgegeben)."""
    bis = time.time() + minuten * 60
    while True:
        try:
            vs = anfrage("GET", f"/v1/apps/{app}/appStoreVersions?filter[platform]=IOS&filter[versionString]=1.0")["data"]
            d = anfrage("GET", f"/v1/appStoreVersions/{vs[0]['id']}/appStoreReviewDetail").get("data") if vs else None
            tel = bool(d and (d.get("attributes") or {}).get("contactPhone"))
        except RuntimeError as e:
            print("Prüfung des Telefons:", e); tel = False
        print(time.strftime("%H:%M:%S"), "Telefon in den Angaben für die Prüfung:", "steht" if tel else "fehlt noch", flush=True)
        if tel:
            return 0
        if time.time() + 600 > bis + 1:
            print("➡ Nach", minuten, "Minuten noch kein Telefon: Store-Seite nicht geändert")
            return 3
        time.sleep(600)


def ende(ctx=None, app=None):
    # g) Stand auslesen
    if ctx and app:
        def lesen():
            info = ctx.get("appInfo")
            if info:
                stand["appInfo"] = {l["attributes"]["locale"]: {k: l["attributes"].get(k) for k in ("name", "subtitle", "privacyPolicyUrl")}
                                    for l in anfrage("GET", f"/v1/appInfos/{info}/appInfoLocalizations")["data"]}
                ai = anfrage("GET", f"/v1/appInfos/{info}?include=primaryCategory,ageRatingDeclaration")
                stand["appInfoStatus"] = ai["data"]["attributes"].get("state") or ai["data"]["attributes"].get("appStoreState")
                stand["kategorie"] = (ai["data"]["relationships"].get("primaryCategory", {}).get("data") or {}).get("id")
            vid = ctx.get("version")
            if vid:
                v = anfrage("GET", f"/v1/appStoreVersions/{vid}?include=build")
                stand["version"] = {k: v["data"]["attributes"].get(k) for k in ("versionString", "appStoreState", "appVersionState", "copyright", "releaseType")}
                b = [x for x in v.get("included", []) if x["type"] == "builds"]
                stand["build"] = b[0]["attributes"]["version"] if b else None
                stand["texte"] = {}
                for l in anfrage("GET", f"/v1/appStoreVersions/{vid}/appStoreVersionLocalizations")["data"]:
                    at = l["attributes"]
                    sets = anfrage("GET", f"/v1/appStoreVersionLocalizations/{l['id']}/appScreenshotSets")["data"]
                    bild = {}
                    for s in sets:
                        shots = anfrage("GET", f"/v1/appScreenshotSets/{s['id']}/appScreenshots")["data"]
                        bild[s["attributes"]["screenshotDisplayType"]] = [
                            (x["attributes"].get("fileName"), (x["attributes"].get("assetDeliveryState") or {}).get("state")) for x in shots]
                    stand["texte"][at["locale"]] = {"beschreibung": len(at.get("description") or ""), "schluesselwoerter": at.get("keywords"),
                                                    "werbetext": len(at.get("promotionalText") or ""), "supportUrl": at.get("supportUrl"),
                                                    "wasIstNeu": at.get("whatsNew"), "bilder": bild}
                try:
                    rd = anfrage("GET", f"/v1/appStoreVersions/{vid}/appStoreReviewDetail").get("data") or {}
                    ra = rd.get("attributes", {})
                    stand["pruefung"] = {"vorname": ra.get("contactFirstName"), "nachname": ra.get("contactLastName"),
                                         "email": "gesetzt" if ra.get("contactEmail") else None,
                                         "telefon": "gesetzt" if ra.get("contactPhone") else "fehlt (trägt der Nutzer ein)",
                                         "notiz": len(ra.get("notes") or ""), "anmeldungNoetig": ra.get("demoAccountRequired")}
                except RuntimeError as e:
                    stand["pruefung"] = str(e)
            try:
                ps = anfrage("GET", f"/v1/apps/{app}/appPriceSchedule?include=manualPrices,baseTerritory")
                stand["preis"] = {"basis": (ps["data"]["relationships"].get("baseTerritory", {}).get("data") or {}).get("id"),
                                  "preise": len([x for x in ps.get("included", []) if x["type"] == "appPrices"])}
            except RuntimeError as e:
                stand["preis"] = str(e)
            try:
                av = anfrage("GET", f"/v1/apps/{app}/appAvailabilityV2").get("data") or {}
                stand["verfuegbarkeit"] = {"neueLaender": av.get("attributes", {}).get("availableInNewTerritories"),
                                           "laender": ctx.get("laender"), "nichtVerfuegbar": ctx.get("nichtVerfuegbar")}
            except RuntimeError as e:
                stand["verfuegbarkeit"] = str(e)
        schritt("g) Stand auslesen", lesen)
    print("STAND " + json.dumps(stand, ensure_ascii=False))
    print("FEHLER " + json.dumps(fehler, ensure_ascii=False))
    sys.exit(1 if fehler else 0)


if __name__ == "__main__":
    main()
