<p align="center">
  <img src="assets/icon.png" width="112" alt="TDownloader icon" />
</p>

<h1 align="center">TDownloader</h1>

<p align="center">
  A desktop app for downloading videos, documents and pictures from your own Telegram channels.
</p>

<p align="center">
  <a href="#features">Features</a> ·
  <a href="#getting-started">Getting started</a> ·
  <a href="#building-the-installer">Build</a> ·
  <a href="#project-structure">Project structure</a> ·
  <a href="#license">License</a>
</p>

<p align="center">
  <img alt="Platform" src="https://img.shields.io/badge/platform-Windows-0078D4?logo=windows&logoColor=white" />
  <img alt="Electron" src="https://img.shields.io/badge/Electron-31-47848F?logo=electron&logoColor=white" />
  <img alt="Node.js" src="https://img.shields.io/badge/Node.js-22-339933?logo=node.js&logoColor=white" />
  <img alt="License" src="https://img.shields.io/badge/license-MIT-green" />
</p>

| Dark | Light |
| --- | --- |
| ![Connect screen, dark mode](assets/screenshot-connect.png) | ![Connect screen, light mode](assets/screenshot-connect-light.png) |
| ![Main window, dark mode](assets/screenshot-main.png) | ![Main window, light mode](assets/screenshot-main-light.png) |
| ![Settings, dark mode](assets/screenshot-settings.png) | ![Settings, light mode](assets/screenshot-settings-light.png) |

## Features

- **Sign in with your own account** — uses the official Telegram API (`api_id` / `api_hash`) with phone, login code and optional two-step verification.
- **Scan any channel you can access** — browse a channel's history and collect videos, documents and pictures into a local library. Previously scanned channels are remembered and can be reopened from the channel picker on the main screen.
- **Choose what to find** — filter scans by file type (video, document, photo); `.mkv` and other video formats sent as generic documents are detected automatically.
- **Powerful file list** — search, sort by name/size/date/type/status/progress, filter by status and page through large channels.
- **Batch downloads** — select a page, select all, invert selection, retry failed files or clear the list.
- **Controllable transfer queue** — start, pause, resume and stop downloads, with configurable concurrency and automatic retries.
- **Live progress** — per-file progress, overall progress, speed and ETA.
- **Background downloads** — close the window during an active queue to keep downloads running in the system tray; get a Windows notification when the queue finishes.
- **In-app updates** — check GitHub Releases from Settings, download an available update and restart to install it.
- **Persistent history** — scan results and download state are stored in a local SQLite database, so nothing is lost between launches.
- **Light, dark or system appearance** across the whole app, switchable from the toggle in the top-right corner.

## Tech stack

| Layer | Technology |
| --- | --- |
| Desktop shell | [Electron](https://www.electronjs.org/) 31 |
| Telegram client | [GramJS](https://github.com/gram-js/gramjs) (`telegram` npm package) |
| Local database | [better-sqlite3](https://github.com/WiseLibs/better-sqlite3) |
| Settings storage | [electron-store](https://github.com/sindresorhus/electron-store) |
| In-app updates | [electron-updater](https://www.electron.build/auto-update) via GitHub Releases |
| UI | HTML, CSS, vanilla JavaScript, [Tailwind CSS](https://tailwindcss.com/) + [daisyUI](https://daisyui.com/) |
| Packaging | [electron-builder](https://www.electron.build/) (NSIS installer) |

## Getting started

### Prerequisites

- **Windows 10/11** (the app targets Windows; Electron itself is cross-platform)
- **Node.js 22+** and npm
- **Python 3.11** and **Visual Studio Build Tools (MSVC)** if a prebuilt binary for `better-sqlite3` is not available for your Node version

### Install and run

```bash
git clone https://github.com/Syber-Tek/tdownloader.git
cd tdownloader
npm install
npm start
```

`npm start` builds the Tailwind stylesheet first, then launches the app.

### Connect your Telegram account

1. Open [my.telegram.org](https://my.telegram.org) and sign in with your phone number.
2. Go to **API development tools** and create an application if you haven't already.
3. Copy the **API ID** and **API hash** into TDownloader.
4. Enter your phone number (including country code), then the login code Telegram sends you. If two-step verification is enabled, enter your password when asked.

Your credentials and session stay on your computer.

## Usage

1. Paste a channel username (for example `@channel_username`) and click **Scan Channel**.
2. Pick files in the table, then click **Start** to queue them.
3. Use **Pause**, **Resume** or **Stop** to control the transfer. Failed files can be retried from the toolbar.
4. Choose the download folder in **Settings**. Use **Check for updates** there to install new releases.

Closing the window during an active download hides TDownloader in the system tray instead of stopping the queue. Open the tray menu to return to the app; the **Quit** option stays disabled until downloads stop. A Windows notification summarizes the queue when it finishes.

### Where data is stored

Everything is local to your machine:

- Settings and the Telegram session string: `%APPDATA%\TDownloader\config.json` (via `electron-store`)
- Scan results and download state: `%APPDATA%\TDownloader\data\downloads.db` (SQLite)
- Downloaded files: the folder chosen in Settings (defaults to your Downloads folder)

## Scripts

| Command | Description |
| --- | --- |
| `npm start` | Build the CSS and launch the app |
| `npm run dev` | Same as `npm start` (development launch) |
| `npm test` | Run the unit tests with the Node.js test runner |
| `npm run build:css` | Compile `src/styles.css` into `src/tailwind.css` |
| `npm run pack` | Build an unpacked app directory with electron-builder |
| `npm run dist` | Build the Windows NSIS installer into `dist/` |

## Building the installer

```bash
npm run dist
```

The installer is written to `dist/TDownloader-Setup-<version>.exe`. Running a newer installer upgrades the existing installation in place and creates desktop and Start Menu shortcuts.

Pushing a tag such as `v1.0.0` triggers the GitHub Actions workflow in [`.github/workflows/build.yml`](.github/workflows/build.yml), which runs the tests, builds the installer on Windows and publishes it as a GitHub release.

## Project structure

```text
tdownloader/
├─ main.js                  # Electron main process: Telegram client, SQLite, download queue, IPC
├─ preload.js               # Safe bridge between the renderer and the main process
├─ src/
│  ├─ index.html            # Application shell and views
│  ├─ renderer.js           # UI logic
│  ├─ styles.css            # Tailwind source styles
│  ├─ tailwind.css          # Generated stylesheet (gitignored)
│  ├─ phone.js              # Phone number normalization
│  ├─ telegram-media.js     # Telegram media type and filename helpers
│  └─ file-sort.js          # File table sorting helpers
├─ test/                    # Node.js test runner unit tests
├─ assets/                  # App icons and README screenshots
├─ licenses/                # Third-party license notices
└─ .github/workflows/       # CI: tests, Windows installer, release publishing
```

## Testing

```bash
npm test
```

The unit tests cover phone normalization, Telegram media detection and file sorting.

## Notes and limitations

- TDownloader is not affiliated with Telegram. Use it only for content you have the right to download.
- Telegram rate limits apply to very large channels; the app retries failed downloads automatically.
- The app only downloads from channels your signed-in account can already access.

## Third-party notices

The bundled icon set is [React Iconly](https://github.com/gorhom/react-iconly) by Junior García, licensed under MIT (see [`licenses/react-iconly-MIT.txt`](licenses/react-iconly-MIT.txt)). Runtime dependencies and their licenses are listed in `package-lock.json` and in each package under `node_modules/`.

## License

[MIT](LICENSE) © 2026 Syber Tek
