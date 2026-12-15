#!/usr/bin/env python3
"""Neue Version von Tonpaar per App Store Connect API anlegen und (optional) zur Prüfung einreichen.

Übernimmt alle Angaben der Vorlage-Version (Texte, Links, Copyright, Angaben für die Prüfung),
setzt nur „Neuerungen“ (whatsNew), ordnet den Build zu und reicht auf Wunsch ein.
Das Repository ist öffentlich: ausgegeben werden nur Status und Längen, nie Schlüssel,
Kontaktdaten oder Antworten der Schnittstelle mit Kontaktdaten.
Schlüssel aus den Umgebungsvariablen ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8.
"""
import argparse
import json
import os
import sys
import time

API = "https://api.appstoreconnect.apple.com"
TEXT_FELDER = ("description", "keywords", "marketingUrl", "promotionalText", "supportUrl")
PRUEF_FELDER = ("contactFirstName", "contactLastName", "contactPhone", "contactEmail",
                "demoAccountName", "demoAccountPassword", "demoAccountRequired", "notes")
fehler = []


def kopf():
    import jwt
    j = int(time.time())
    t = jwt.encode({"iss": os.environ["ASC_ISSUER_ID"].strip(), "iat": j, "exp": j + 900, "aud": "appstoreconnect-v1"},
                   os.environ["ASC_KEY_P8"].strip(), algorithm="ES256",
                   headers={"kid": os.environ["ASC_KEY_ID"].strip(), "typ": "JWT"})
    return {"Authorization": "Bearer " + t, "Content-Type": "application/json"}


def anfrage(art, pfad, **kw):
    import requests
    for versuch in range(4):
        r = requests.request(art, API + pfad, headers=kopf(), timeout=60, **kw)
        if r.status_code in (429, 500, 502, 503, 504) and versuch < 3:
            time.sleep(10 * (versuch + 1))
            continue
        break
    if r.status_code >= 400:
        try:
            fs = [f"{e.get('status')} {e.get('code')}: {e.get('detail') or e.get('title')}" for e in r.json().get("errors", [])]
        except Exception:
            fs = [f"Status {r.status_code}"]
        raise RuntimeError(f"{art} {pfad.split('?')[0]} → " + " | ".join(fs))
    return r.json() if r.text else {}


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--app", required=True)
    a.add_argument("--version", required=True)
    a.add_argument("--vorlage", required=True)
    a.add_argument("--build", required=True)
    a.add_argument("--neu-de", required=True)
    a.add_argument("--neu-en", required=True)
    a.add_argument("--warte-minuten", type=int, default=90)
    a.add_argument("--einreichen", action="store_true")
    o = a.parse_args()
    app = o.app
    stand = {"version": o.version, "build": o.build}

    # 1) Vorlage lesen
    vs = anfrage("GET", f"/v1/apps/{app}/appStoreVersions?filter[platform]=IOS&limit=50")["data"]
    nach = {v["attributes"]["versionString"]: v for v in vs}
    if o.vorlage not in nach:
        print("➡ Vorlage-Version", o.vorlage, "nicht gefunden; vorhanden:", sorted(nach)); sys.exit(1)
    alt = nach[o.vorlage]
    aa = alt["attributes"]
    print("Vorlage", o.vorlage, "Status:", aa.get("appStoreState"), "| Veröffentlichung:", aa.get("releaseType"))
    alt_locs = {l["attributes"]["locale"]: l["attributes"] for l in
                anfrage("GET", f"/v1/appStoreVersions/{alt['id']}/appStoreVersionLocalizations")["data"]}
    print("Vorlage Sprachen:", sorted(alt_locs))
    try:
        alt_pruef = (anfrage("GET", f"/v1/appStoreVersions/{alt['id']}/appStoreReviewDetail").get("data") or {}).get("attributes") or {}
    except RuntimeError:
        alt_pruef = {}
    print("Vorlage Angaben für die Prüfung:", "vorhanden" if alt_pruef else "fehlen")
    release = "AFTER_APPROVAL"
    if aa.get("releaseType") != release:
        print("Hinweis: Vorlage hat", aa.get("releaseType"), "– gesetzt wird", release, "(automatisch nach Freigabe)")

    # 2) Auf den Build warten (VALID)
    ende = time.time() + o.warte_minuten * 60
    build = None
    while True:
        bs = anfrage("GET", f"/v1/builds?filter[app]={app}&filter[version]={o.build}&limit=5")["data"]
        zustand = bs[0]["attributes"].get("processingState") if bs else "noch nicht sichtbar"
        print(time.strftime("%H:%M:%S"), "Build", o.build, zustand, flush=True)
        if zustand == "VALID":
            build = bs[0]
            break
        if zustand in ("FAILED", "INVALID") or time.time() > ende:
            print("➡ Build", o.build, "ist nicht VALID:", zustand); sys.exit(1)
        time.sleep(60)

    # 3) Version anlegen oder vorhandene nehmen
    if o.version in nach:
        neu = nach[o.version]
        print("Version", o.version, "vorhanden, Status:", neu["attributes"].get("appStoreState"))
    else:
        neu = anfrage("POST", "/v1/appStoreVersions", json={"data": {"type": "appStoreVersions",
                      "attributes": {"platform": "IOS", "versionString": o.version, "releaseType": release,
                                     "copyright": aa.get("copyright")},
                      "relationships": {"app": {"data": {"type": "apps", "id": app}}}}})["data"]
        print("Version", o.version, "angelegt")
    vid = neu["id"]
    anfrage("PATCH", f"/v1/appStoreVersions/{vid}", json={"data": {"type": "appStoreVersions", "id": vid,
            "attributes": {"releaseType": release, "copyright": aa.get("copyright")}}})
    print("✓ Veröffentlichung automatisch nach Freigabe, Copyright wie", o.vorlage)

    # 4) Texte übernehmen, Neuerungen setzen
    neu_locs = {l["attributes"]["locale"]: l for l in
                anfrage("GET", f"/v1/appStoreVersions/{vid}/appStoreVersionLocalizations")["data"]}
    for loc, at in alt_locs.items():
        attr = {k: at.get(k) for k in TEXT_FELDER if at.get(k)}
        attr["whatsNew"] = o.neu_de if loc.startswith("de") else o.neu_en
        if loc in neu_locs:
            lid = neu_locs[loc]["id"]
            anfrage("PATCH", f"/v1/appStoreVersionLocalizations/{lid}",
                    json={"data": {"type": "appStoreVersionLocalizations", "id": lid, "attributes": attr}})
        else:
            anfrage("POST", "/v1/appStoreVersionLocalizations",
                    json={"data": {"type": "appStoreVersionLocalizations", "attributes": dict(attr, locale=loc),
                                   "relationships": {"appStoreVersion": {"data": {"type": "appStoreVersions", "id": vid}}}}})
        print(f"✓ Texte {loc} übernommen ({', '.join(sorted(k for k in attr if k != 'whatsNew'))}), Neuerungen gesetzt")

    # 5) Bildschirmfotos prüfen (übernimmt App Store Connect beim Anlegen)
    def bilder(version_id):
        z = {}
        for l in anfrage("GET", f"/v1/appStoreVersions/{version_id}/appStoreVersionLocalizations")["data"]:
            n = 0
            for s in anfrage("GET", f"/v1/appStoreVersionLocalizations/{l['id']}/appScreenshotSets")["data"]:
                n += len(anfrage("GET", f"/v1/appScreenshotSets/{s['id']}/appScreenshots")["data"])
            z[l["attributes"]["locale"]] = n
        return z
    b_alt, b_neu = bilder(alt["id"]), bilder(vid)
    print("Bildschirmfotos Vorlage:", b_alt, "| neu:", b_neu)
    if any(b_neu.get(k, 0) < v for k, v in b_alt.items()):
        fehler.append("Bildschirmfotos nicht vollständig übernommen")

    # 6) Angaben für die Prüfung übernehmen (Werte werden nicht ausgegeben)
    try:
        d = anfrage("GET", f"/v1/appStoreVersions/{vid}/appStoreReviewDetail").get("data")
    except RuntimeError:
        d = None
    pa = {k: alt_pruef.get(k) for k in PRUEF_FELDER if alt_pruef.get(k) is not None}
    if d:
        fehlt = {k: v for k, v in pa.items() if not (d.get("attributes") or {}).get(k)}
        if fehlt:
            anfrage("PATCH", f"/v1/appStoreReviewDetails/{d['id']}",
                    json={"data": {"type": "appStoreReviewDetails", "id": d["id"], "attributes": fehlt}})
        print("✓ Angaben für die Prüfung vorhanden,", len(fehlt), "Felder aus", o.vorlage, "ergänzt")
    elif pa:
        anfrage("POST", "/v1/appStoreReviewDetails", json={"data": {"type": "appStoreReviewDetails", "attributes": pa,
                "relationships": {"appStoreVersion": {"data": {"type": "appStoreVersions", "id": vid}}}}})
        print("✓ Angaben für die Prüfung aus", o.vorlage, "übernommen (", len(pa), "Felder )")
    else:
        fehler.append("keine Angaben für die Prüfung in der Vorlage")

    # 7) Build zuordnen
    anfrage("PATCH", f"/v1/appStoreVersions/{vid}/relationships/build", json={"data": {"type": "builds", "id": build["id"]}})
    print("✓ Build", o.build, "zugeordnet")

    # 8) Einreichen
    if fehler:
        print("➡ Nicht eingereicht wegen:", fehler)
    elif o.einreichen:
        offen = anfrage("GET", f"/v1/reviewSubmissions?filter[app]={app}&filter[platform]=IOS"
                               f"&filter[state]=READY_FOR_REVIEW,WAITING_FOR_REVIEW,IN_REVIEW,UNRESOLVED_ISSUES")["data"]
        offen = [s for s in offen if s["attributes"].get("state") == "READY_FOR_REVIEW"]
        if offen:
            sid = offen[0]["id"]
        else:
            sid = anfrage("POST", "/v1/reviewSubmissions", json={"data": {"type": "reviewSubmissions",
                          "attributes": {"platform": "IOS"},
                          "relationships": {"app": {"data": {"type": "apps", "id": app}}}}})["data"]["id"]
        items = anfrage("GET", f"/v1/reviewSubmissions/{sid}/items")["data"]
        if not items:
            anfrage("POST", "/v1/reviewSubmissionItems", json={"data": {"type": "reviewSubmissionItems",
                    "relationships": {"reviewSubmission": {"data": {"type": "reviewSubmissions", "id": sid}},
                                      "appStoreVersion": {"data": {"type": "appStoreVersions", "id": vid}}}}})
        anfrage("PATCH", f"/v1/reviewSubmissions/{sid}", json={"data": {"type": "reviewSubmissions", "id": sid,
                "attributes": {"submitted": True}}})
        s = anfrage("GET", f"/v1/reviewSubmissions/{sid}")["data"]["attributes"]
        stand["einreichung"] = s.get("state")
        print("✓ Zur Prüfung eingereicht, Status:", s.get("state"))
    else:
        print("Nicht eingereicht (Eingabe einreichen = nein)")

    v = anfrage("GET", f"/v1/appStoreVersions/{vid}")["data"]["attributes"]
    stand.update({"appStoreState": v.get("appStoreState"), "appVersionState": v.get("appVersionState"),
                  "releaseType": v.get("releaseType")})
    print("STAND " + json.dumps(stand, ensure_ascii=False))
    print("FEHLER " + json.dumps(fehler, ensure_ascii=False))
    sys.exit(1 if fehler else 0)


if __name__ == "__main__":
    try:
        main()
    except RuntimeError as e:
        print("✗", e)
        print("FEHLER " + json.dumps([str(e)], ensure_ascii=False))
        sys.exit(1)
