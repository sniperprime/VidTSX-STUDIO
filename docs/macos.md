# VidTSX Studio on a Mac

The Mac version is still being ported. **There is no Mac download yet:** releases are Windows only,
and on a Mac you build the app from source.

## What you need

- A Mac with Apple Silicon (M1 or later). Intel Macs are not supported.
- macOS 15 or later.
- [Git](https://git-scm.com/), [Node.js](https://nodejs.org/) 22 and
  [pnpm](https://pnpm.io/) (the version is in `package.json`).

So far the app has been run and tried on macOS 27. On macOS 15 only the build and the unit tests
have run, on a GitHub runner.

## Run it from source

```bash
git clone https://github.com/hassancs91/VidTSX-STUDIO.git
cd VidTSX-STUDIO
pnpm install
pnpm run dev
```

## Make your own app

```bash
pnpm run build
pnpm exec electron-builder --mac --arm64 --publish never -c.mac.identity=null
```

The app and a `.dmg` are written to `dist/`. If the build stops because it ran out of memory, set
`NODE_OPTIONS=--max-old-space-size=8192` and run it again.

This app is **not signed**. It is for your own testing on the computer that built it. macOS refuses
an unsigned app that was downloaded from somewhere else, and may call it damaged, so do not pass it
around. An unsigned app may also show **no notifications**, because Electron needs a signed app for them. The
app keeps working, so look at the Queue screen for the state of your renders.

## What works differently

- **Closing the window** does not quit the app. Click its icon in the Dock to get the window back,
  and press Cmd+Q to quit. If a render is running, the app asks first.
- **Settings, Background** can keep an icon in the menu bar while the window is closed.
- **Your API keys** are encrypted with a key that macOS keeps in the Keychain. macOS may ask you to
  allow access. If you refuse, nothing is saved and the app tells you.
- **Updates** are not automatic. Pull the new source, build again and replace the app. Your settings
  and projects stay.

## Where your files are

| What | Folder |
|---|---|
| Settings, keys, the asset library and models | `~/Library/Application Support/VidTSX Studio` |
| Studio projects | `~/Movies/VidTSX Studio` |
| Rendered videos | `~/Movies/VidTSX` |

You can change the project and output folders in the app.

## Not available on a Mac yet

The app switches these off and says "Not available on Mac yet."

| Feature | What to use instead |
|---|---|
| Local transcription (whisper.cpp) | A cloud provider with your key |
| Local image and video models | A cloud provider with your key |
| Background removal and image to 3D (local AI runtime) | Nothing yet |
| Faster proxy generation with the GPU | The standard proxy encoder, which needs no setup |
| Claude **Sign in** button | An API key |
| Google CLI subscription | An API key |
| Start at login | Open the app yourself |
| Automatic updates | Build again from new source |

## Known problems

- **Moving the asset library to another folder does not work.** The copy stops and says a file
  "didn't match its original". The library stays in the old folder and nothing is lost. The app
  offers to remove the unfinished copy.
- If a project folder is reached through a symbolic link, the TSX Creator may not show that a render
  is waiting. The Queue screen still lists it.

## Not checked yet

No AI provider has been called with a real key from a Mac, and using an existing Claude Code
sign-in has not been tried. Signed and notarized builds have not been made. Please
[report](https://github.com/hassancs91/VidTSX-STUDIO/issues) what you find.
