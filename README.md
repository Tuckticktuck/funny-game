# Stillwater — A Little Fishing Escape

A small, self-contained browser fishing game built with Three.js. Cast from the old wooden pier, wait for a bite, keep the line steady, and build a catch journal as you explore Cedar Lake.

## Play

The game is a static website. To publish it with GitHub Pages:

1. Open this repository's **Settings → Pages**.
2. Under **Build and deployment**, choose **Deploy from a branch**.
3. Select **main** and the **/(root)** folder, then save.
4. Open the Pages URL shown on that screen after deployment completes.

## Controls

- **Cast / Set the hook / Reel:** use the large on-screen action button.
- **Keyboard:** press **Space** to perform the current action.
- **Look around:** drag the 3D scene with a mouse or touch.

## Features

- First-person 3D lake, wooden pier, trees, shoreline, and animated water.
- Cast-and-wait fishing loop with a bite alert.
- A lightweight reeling challenge with fish progress and line tension.
- Six fish varieties, including rare catches.
- Catch journal, coin rewards, and personal-best tracking.
- Progress saved locally in the browser with `localStorage`.
- Responsive layout for phones, tablets, laptops, and desktop screens.

## Tech

- Vanilla HTML, CSS, and JavaScript.
- Three.js imported as a browser ES module from jsDelivr.
- No backend, database, account, or build step.

The Three.js module is loaded from a CDN, so the first page load requires an internet connection. Gameplay progress is stored on the device/browser used to play; it does not sync between devices.
