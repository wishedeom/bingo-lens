# Bingo Lens

[Open Bingo Lens](https://wishedeom.github.io/bingo-lens/) · [Download the Android APK](https://wishedeom.github.io/bingo-lens/Bingo-Lens.apk)

Scan a standard 75-ball bingo card or enter it manually. Choose any line, four corners, or blackout. Log calls to compare your cards and see their chance of completing the pattern within the selected number of draws. Before any calls, standard cards have equal individual odds.

The web app can be installed from a supported browser. It stores cards and calls in that browser and can reopen offline after the first successful visit. The text reader runs locally and is cached after the first scan. The signed Android debug APK supports Android 7.0 and later.

## Web bundle

The repository is a static web app. Serve its files from an HTTPS web server or from `localhost` for development. All app URLs are relative, so the bundle also works at a site subpath. If you change the static assets, update the cache version in `sw.js` so installed copies pick up the new assets.

Text recognition uses [Tesseract.js 6.0.1](https://github.com/naptha/tesseract.js/tree/v6.0.1), [Tesseract.js Core 6.0.0](https://github.com/naptha/tesseract.js-core), and the English language data from [Tesseract.js-data](https://github.com/naptha/tesseract.js-data). License notices are in `vendor/`.
