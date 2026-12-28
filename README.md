# Comic Reader

Comic Reader is a desktop app for organizing and reading CBZ, CBR, PDF and EPUB files. Drop a folder of issues into the library to create a collection, then pick up where you left off the next time you open a book.

## Reading a collection

1. Drag a folder into the library or choose **Import files**. The app copies books into local storage and leaves the originals in place.
2. Open a book. Press **D** for two-page spreads, **R** to switch reading direction or **W** to cycle through fit modes.
3. Use the arrow keys to turn pages. **Space** goes forward and **Shift + Space** goes back, regardless of reading direction.
4. At the end of a book, press **Enter** to open the next book when one is available.

## How it works

- **File detection.** Some CBZ and CBR files have the wrong extension. The [format detector](src/main/formats/index.js) checks the archive signature before choosing the ZIP or RAR reader.
- **Page rendering.** Each format exposes the same page interface. The [reader](src/main/reader.js) caches up to eight rendered pages so moving back a page can reuse an existing image.
- **Local storage.** [SQLite](src/main/db.js) tracks reading progress, ratings and collection membership. Removing a book from the library deletes the imported copy, leaving the original file alone.

The Electron main process handles files and database access. The [preload script](src/preload/index.js) exposes those operations to the [React interface](src/renderer/src/App.jsx).

## Run locally

Install Node.js 24 and npm. From the repository root, run

```sh
npm ci
npm run dev
```

Use your own books for testing. Password-protected PDFs are unsupported.

## Development

| Command | Purpose |
| --- | --- |
| `npm run lint` | Check the source with ESLint |
| `npm run build` | Build the main process, preload script and renderer |
| `npm run build:unpack` | Create an unpacked desktop build |
| `npm run build:win` | Package for Windows |
| `npm run build:mac` | Package for macOS |
| `npm run build:linux` | Package for Linux |
