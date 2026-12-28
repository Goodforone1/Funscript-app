Funscript generator - standalone copy
=====================================

Inside Claude, the page can't reach the Handy servers, because Claude's page viewer
blocks connections to outside websites. This copy has the same app and runs in a normal
browser, where connecting the Handy works.

The app has to be opened from a web address (http:// or https://), not by
double-clicking index.html, because the AI detector can only load that way.
Two easy options:

1) On a computer (simplest)
   - Unzip this folder.
   - Open a terminal in the folder and run:   python3 -m http.server 8000
   - In your browser go to:                    http://localhost:8000
   - Phone on the same Wi-Fi: use your computer's local IP instead,
     e.g. http://192.168.1.20:8000

2) Put it online (works from your phone anywhere)
   - Upload the whole folder to any static web host, for example
     GitHub Pages, Netlify or Cloudflare Pages.
   - Keep it private or unlisted; anyone with the address could open it.

Notes
- The gallery is saved in that browser on that device. A gallery made inside Claude
  doesn't carry over automatically. Download a script from a gallery card, then use
  "Import video + script" in this copy.
- Your Handy connection key is stored only in that browser.
- The AI detector is NudeNet (open source, AGPL-3.0); it runs on your device.
- Comic mode (Comic tab): load pages as images, a PDF or a CBZ, tap a pace for each panel, and
  press Play. PDF reading uses PDF.js (Mozilla, Apache-2.0, in the pdfjs folder).
- Voices: Comic mode can read the bubbles (Tesseract.js, Apache-2.0, in the tess folder; English only) and
  speak them with the voices on your device. Voices marked "online" send the text to that voice's maker.
- Natural voices: Kokoro-82M (Apache-2.0) with eSpeak NG pronunciation through phonemizer.js (eSpeak NG is
  GPL-3.0), in the voices folder. The first use downloads about 100 MB from this app; the voices are then made on the device.
