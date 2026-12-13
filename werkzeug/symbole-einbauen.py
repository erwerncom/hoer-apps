#!/usr/bin/env python3
"""Setzt App-Symbol und Startbild einer App ins iOS-Projekt, das „npx cap add ios“ erzeugt hat.
Aufruf im Bauablauf (GitHub Actions), je App:  python3 werkzeug/symbole-einbauen.py vorleser
Erwartet: <app>/res/AppIcon-1024.png und <app>/res/splash-2732.png (RGB, ohne Transparenz).
Sucht die Ordner selbst, damit es nicht an Dateinamen einer bestimmten Capacitor-Fassung hängt."""
import json, os, shutil, sys, glob, re

app = sys.argv[1]
wurzel = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', app)
res = os.path.join(wurzel, 'res')
ios = os.path.join(wurzel, 'ios')
symbol = os.path.join(res, 'AppIcon-1024.png')
start = os.path.join(res, 'splash-2732.png')
for f in (symbol, start):
    if not os.path.isfile(f):
        sys.exit(f'➡ Fehlt: {f}')

icon_dirs = glob.glob(os.path.join(ios, '**', 'AppIcon.appiconset'), recursive=True)
splash_dirs = glob.glob(os.path.join(ios, '**', 'Splash.imageset'), recursive=True)
if len(icon_dirs) != 1 or len(splash_dirs) != 1:
    sys.exit(f'➡ iOS-Projekt unerwartet: {len(icon_dirs)} AppIcon-Ordner, {len(splash_dirs)} Splash-Ordner in {ios}')

# App-Symbol: ein 1024er Bild für alle Größen (Xcode 14+ erzeugt die übrigen selbst)
d = icon_dirs[0]
for alt in glob.glob(os.path.join(d, '*.png')):
    os.remove(alt)
shutil.copy(symbol, os.path.join(d, 'AppIcon-1024.png'))
json.dump({"images": [{"filename": "AppIcon-1024.png", "idiom": "universal", "platform": "ios", "size": "1024x1024"}],
           "info": {"author": "xcode", "version": 1}}, open(os.path.join(d, 'Contents.json'), 'w'), indent=2)

# Startbild: dieselbe Datei für 1x, 2x, 3x
d = splash_dirs[0]
namen = ['splash-2732x2732-2.png', 'splash-2732x2732-1.png', 'splash-2732x2732.png']
for alt in glob.glob(os.path.join(d, '*.png')):
    os.remove(alt)
for n in namen:
    shutil.copy(start, os.path.join(d, n))
json.dump({"images": [{"idiom": "universal", "filename": namen[0], "scale": "1x"},
                      {"idiom": "universal", "filename": namen[1], "scale": "2x"},
                      {"idiom": "universal", "filename": namen[2], "scale": "3x"}],
           "info": {"author": "xcode", "version": 1}}, open(os.path.join(d, 'Contents.json'), 'w'), indent=2)

# Startbild füllt den Bildschirm (Zeichen bleibt in der Mitte, Ränder des Verlaufs werden beschnitten)
for sb in glob.glob(os.path.join(ios, '**', 'LaunchScreen.storyboard'), recursive=True):
    s = open(sb, encoding='utf-8').read()
    s2 = re.sub(r'(<imageView[^>]*image="Splash"[^>]*contentMode=")[a-zA-Z]+(")', r'\1scaleAspectFill\2', s)
    s2 = re.sub(r'(<imageView[^>]*contentMode=")[a-zA-Z]+("[^>]*image="Splash")', r'\1scaleAspectFill\2', s2)
    if s2 != s:
        open(sb, 'w', encoding='utf-8').write(s2)

print(f'✓ {app}: Symbol und Startbild eingesetzt')
