# Lizenzen der Stimmdateien (vorleser/web/live)

## Supertonic 3 (Sprachmodell)

- Dateien: `supertonic.000.wasm` bis `supertonic.009.wasm`, `supertonic.json`
- Herkunft: Modell „Supertonic 3“ von Supertone Inc. (https://huggingface.co/Supertone/supertonic-3), Copyright (c) 2026 Supertone Inc.
- Lizenz: BigScience Open RAIL-M License vom 18.08.2022, vollständiger Text in `LIZENZ-supertonic-3-OpenRAIL-M.txt`.
- **Nutzungsbeschränkungen:** Das Modell und alle davon abgeleiteten Modelle unterliegen Absatz 5 und Anlage A (Attachment A) dieser Lizenz. Wer diese Dateien nutzt oder weitergibt, muss diese Beschränkungen einhalten und an alle Empfänger weitergeben.
- **Geänderte Dateien:** Die Dateien enthalten nicht die Originaldateien von Supertone, sondern die int8-quantisierte Fassung `sherpa-onnx-supertonic-3-tts-int8-2026-05-11` aus dem Release „tts-models“ von k2-fsa/sherpa-onnx (https://github.com/k2-fsa/sherpa-onnx). Für den Vorleser wurden diese Dateien zu einem Paket zusammengefügt und in zehn Stücke `supertonic.NNN.wasm` geteilt; `supertonic.json` beschreibt die Aufteilung. Inhaltlich sind die Modellgewichte nicht weiter verändert.

## sherpa-onnx (Laufzeit)

- Dateien: `sherpa-onnx-tts.js`, `sherpa-onnx-wasm-main-tts.js`, `sherpa-onnx-wasm-main-tts.wasm` (aus `sherpa-onnx-wasm-simd-1.13.8-…`, Release v1.13.8)
- Herkunft: k2-fsa/sherpa-onnx, https://github.com/k2-fsa/sherpa-onnx
- Lizenz: Apache License 2.0, vollständiger Text in `LIZENZ-sherpa-onnx-Apache-2.0.txt`.

## Eigene Dateien

- `erzaehler-stimme.worker.js` gehört zum Vorleser.
