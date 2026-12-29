# Croplyst

[**Croplyst – Free Passport Photo Resizer & Image Compressor**](https://croplyst.vercel.app/)
![Croplyst with a sample portrait and the size rules for an application](dist/preview.png)

A job application asks for a 35 × 45 mm photograph at 300 DPI and under 200 KB. How many pixels should you use? How much can you compress it without wasting image quality? Croplyst reads a screenshot of the rules, lets you check the numbers, then prepares a file in your browser.

## Try the demo

1. Open **Read requirements with AI** and choose **Try a sample**. The demo renders an example form as pixels and processes it with the same OCR worker used for real screenshots.
2. Review the detected values and select **Apply settings**.
3. Drag the portrait inside the white frame and choose **Download photo**.

You can also paste text such as `Photo size 35 mm x 45 mm, JPG, 300 DPI, maximum 200 KB`. At 300 dots per inch this example rounds to **413 × 531 pixels**.

## What it does

- Reads English screenshots with Tesseract.js, or parses pasted instructions.
- Measures dimensions in pixels, millimetres, centimetres and inches.
- Supports JPG, PNG and WebP input. Exports JPG or PNG with resolution metadata.
- Checks the final byte count against the limit. If the file is too large, the download stays disabled.
- Runs in English, Hindi and Spanish. Custom size presets stay in the current browser.

## Run locally

Use a local HTTP server so the JavaScript modules, worker and WebAssembly files can load. No API keys or dependency installation are needed.

```sh
python3 -m http.server 8000 --directory dist
```

Open [localhost on port 8000](http://localhost:8000/). On Windows you can use `py -m http.server 8000 --directory dist`.

Run the tests with a recent version of Node.js.

```sh
node --test test.mjs
```

## Design decisions

| Question | Approach |
| --- | --- |
| How does it read screenshots? | A Web Worker loads the bundled English LSTM model on demand. OCR returns editable text. A separate set of rules extracts dimensions, units, file size, resolution and format. |
| How does the exported crop match the preview? | The browser canvas uses the same coordinate transform for the preview and the final bitmap. Normalized offsets keep framing consistent when the viewport changes. |
| How is the file limit enforced? | A bounded search tries JPEG quality levels. The app checks encoded bytes after writing metadata. PNG uses lossless browser encoding and may need smaller dimensions. |
| How is resolution preserved? | JPG uses JFIF density fields. PNG uses a pHYs chunk with a recalculated CRC. |

## Project structure

| File | Purpose |
| --- | --- |
| `dist/studio.mjs` | Editor, worker lifecycle, presets, download and UI events |
| `dist/core.mjs` | Requirement parsing, validation, crop geometry and image encoding |
| `dist/words.mjs` | Localized interface strings |
| `dist/ocr/` | Tesseract.js 7, WebAssembly core and English trained data |
| `test.mjs` | Tests for unit conversion, input limits, rule extraction, cropping and file metadata |

## Privacy and limitations

The app processes selected files locally. It saves language preferences and explicitly saved presets in browser storage. It does not save the input photos or screenshot text there. The portrait used in the demo is AI-generated.

Verify the suggested settings against the application. The tool does not check pose, background, eligibility, minimum upload size or whether editing is allowed. A file that meets the size limit may still be rejected.

When hosting the app, serve the contents of `dist/` together. Use JavaScript MIME types for modules and `application/wasm` for the OCR core. Third-party license notices are bundled in `dist/licenses/` and `dist/ocr/`.
