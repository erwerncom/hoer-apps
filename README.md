# Hör-Apps: Vorleser, Reiseführer Vietnam, Vietnam-Notizbuch

Drei getrennte iPhone-Apps (Capacitor 9.2.0, Node ≥ 24). Gebaut nur in der Cloud (GitHub Actions), begleitet vom Tutor
„Vorleser, Reiseführer und Notizbuch als iPhone-Apps“ (https://claude.ai/artifact/F7GKafQ2wt87Tk9rfsPiqw).

- `<app>/web/` – die App (aus dem Original gebaut, Bauanleitung im Tutor-Speicher `dateien/bauanleitung`)
- `<app>/res/` – App-Symbol (1024) und Startbild (2732)
- `werkzeug/symbole-einbauen.py` – setzt beides nach `npx cap add ios` ein
- `.github/workflows/ios.yml` – Bau für den Simulator mit Fotos; TestFlight folgt nach Apples Freischaltung

Fehlt noch: Stimmen des Vorlesers in `vorleser/web/live/` (sherpa-onnx-wasm-main-tts.wasm, supertonic.000–009.wasm, rund 160 MB).
