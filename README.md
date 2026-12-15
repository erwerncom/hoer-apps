# Hör-Apps: Vorleser, Reiseführer Vietnam, Vietnam-Notizbuch

> **Öffentlich seit 15.12.2026. Nur für diese vier Apps; neue Apps kommen in ein eigenes, privates Repository.**  
> Die vier Apps: Vorleser, Reiseführer Vietnam, Vietnam-Notizbuch und Tonpaar (Ordner `tonpaar/`).

Drei getrennte iPhone-Apps (Capacitor 9.2.0, Node ≥ 24). Gebaut nur in der Cloud (GitHub Actions), begleitet vom Tutor
„Vorleser, Reiseführer und Notizbuch als iPhone-Apps“ (https://claude.ai/artifact/F7GKafQ2wt87Tk9rfsPiqw).

- `<app>/web/` – die App (aus dem Original gebaut, Bauanleitung im Tutor-Speicher `dateien/bauanleitung`)
- `<app>/res/` – App-Symbol (1024) und Startbild (2732)
- `werkzeug/symbole-einbauen.py` – setzt beides nach `npx cap add ios` ein
- `.github/workflows/ios.yml` – Bau für den Simulator mit Fotos; TestFlight folgt nach Apples Freischaltung

Stimmen des Vorlesers in `vorleser/web/live/` (13.12.2026 aus der Originalquelle wiederhergestellt, Prüfsummen wie im Tutor):
- `supertonic.000–009.wasm`: Modell `sherpa-onnx-supertonic-3-tts-int8-2026-05-11` (k2-fsa/sherpa-onnx, Release „tts-models“), Dateien in der Reihenfolge von `supertonic.json` aneinandergereiht (145.295.768 Bytes), in Stücke zu 14 MiB als WebAssembly-Modul mit Abschnitt „lumen“ verpackt
- `sherpa-onnx-wasm-main-tts.wasm`: aus `sherpa-onnx-wasm-simd-1.13.8-sherpa-onnx-supertonic-3-tts-int8-2026-05-11.tar.bz2` (Release v1.13.8)
