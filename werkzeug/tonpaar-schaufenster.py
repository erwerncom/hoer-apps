#!/usr/bin/env python3
"""Hängt das Schaufenster-Skript (tonpaar/web/schaufenster.js) in einen fertigen Web-Build ein.
NUR für den Simulator-Lauf von .github/workflows/tonpaar.yml (Store-Bilder), nie für TestFlight/Store.
Aufruf:  python3 werkzeug/tonpaar-schaufenster.py tonpaar/web/dist [sprache]
Kopiert schaufenster.js nach <dist>/ und setzt vor </head> zwei klassische Skripte ein
(laufen vor dem Modul der App, damit die Sprache vor dem ersten Laden feststeht)."""
import os, shutil, sys

dist = sys.argv[1]
sprache = sys.argv[2] if len(sys.argv) > 2 else 'de'
if sprache not in ('de', 'en'):
    sys.exit(f'➡ Sprache {sprache!r} unbekannt (de oder en)')
quelle = os.path.join(os.path.dirname(os.path.abspath(dist)), 'schaufenster.js')
if not os.path.isfile(quelle):
    sys.exit(f'➡ Fehlt: {quelle}')
index = os.path.join(dist, 'index.html')
html = open(index, encoding='utf-8').read()
if 'schaufenster.js' in html:
    sys.exit('➡ Schaufenster ist schon eingehängt')
if html.count('</head>') != 1:
    sys.exit('➡ </head> nicht genau einmal in index.html')
shutil.copy(quelle, os.path.join(dist, 'schaufenster.js'))
html = html.replace('</head>', f'<script>window.SCHAUFENSTER_SPRACHE = "{sprache}";</script>\n'
                                '<script src="./schaufenster.js"></script>\n</head>')
open(index, 'w', encoding='utf-8').write(html)
print(f'✓ Schaufenster eingehängt in {index} (Sprache {sprache})')
