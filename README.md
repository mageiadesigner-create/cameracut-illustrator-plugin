# CameraCut AI Plugin for Adobe Illustrator (2019 – 2026+)

A modern Adobe Illustrator **CEP Extension** + **ExtendScript** + native Windows IPC bridge for **CameraCutAI** (Skycut / CHIYAN contour-cutting plotters).

The official vendor plugin only shipped native C++ `.aip` binaries up to Adobe Illustrator CC 2019 (v23), which cannot load in Adobe Illustrator 2020–2026+. This plugin replaces the legacy `.aip` with an open-source CEP panel that talks directly to your existing `CameraCutAI.exe` installation using the exact same registration mark layout, QR/SubMark format, Win32 IPC messages, and HPGL (`.job`) export protocol.

## Compatibility

| Software | Supported Versions |
| --- | --- |
| **Adobe Illustrator** | CC 2019 (v23), 2020–2024 (v24–v28), 2025 (v29), 2026+ (v30+) |
| **Operating System** | Windows 10 / Windows 11 (64-bit) |
| **Cutting Software** | Official `CameraCutAI` installed at `C:\Program Files\CameraCutAI` |

## Features

- **Dockable Illustrator Panel** (`Window > Extensions > CameraCut AI`) that matches Illustrator's light/dark UI theme and auto-detects English / Chinese language from `CameraCut.cfg`.
- **Add Mark:** Opens CameraCutAI's native mark settings dialog and draws exact registration marks (Four Mark, Multi-Mark, PageMark, PageBox, SubMark, and QRCode) directly in Illustrator.
- **Send to Plotter:** Flattens cubic Bézier paths to HPGL (`skycutexport.job`) and dispatches the cut job straight to `CameraCutAI.exe`.
- **Setting:** Opens CameraCutAI's settings window directly from Illustrator.
- **Standalone Scripts:** Also installs shortcuts under `File > Scripts > CameraCut - ...`.
- **100% Source-Only Repo:** Contains no precompiled executables—the installer compiles `CameraCutBridge.cs` locally using Windows' built-in `.NET Framework 4` compiler (`csc.exe`).

## Prerequisites

1. **Adobe Illustrator** (2019 through 2026+) on Windows 10 or 11.
2. **CameraCutAI** desktop software already installed at `C:\Program Files\CameraCutAI\` (from your Skycut / plotter installer).
   > This repository does **not** redistribute the proprietary `CameraCutAI.exe` or `CameraCutMch.exe` binaries.

## One-Click Installation

1. Click **Code → Download ZIP** (or clone this repo) and **extract the entire ZIP** to a normal folder—do not run the installer from inside WinRAR/ZIP preview.
2. Close Adobe Illustrator if it is currently open.
3. Double-click **`Install_CameraCutAI_2026.bat`** and click **Yes** when Windows asks for Administrator permission.
4. Wait until you see **`Installation Complete!`** and press Enter.
5. Open Adobe Illustrator and go to **`Window > Extensions > CameraCut AI`**.

> If you install a newer version of Adobe Illustrator later, the panel will appear automatically because it is installed in the shared Adobe CEP directory (`C:\Program Files (x86)\Common Files\Adobe\CEP\extensions\com.cameracut.ai2026`).

## How to Use

### Contour Cutting (Print & Cut with Registration Marks)
1. Select your artwork or cut lines in Illustrator.
2. Click **Add Mark** — CameraCutAI's mark configuration dialog opens. Choose your mark style and click **OK** to draw the registration marks.
3. Select your cut lines **together with** the registration marks.
4. Click **Send to Plotter** — exports the paths + marks to `CameraCutAI.exe` ready to cut.

### Direct Cutting (Without Marks)
1. Select your vector cut lines.
2. Click **Send to Plotter**.

## Uninstall

Double-click **`Uninstall_CameraCutAI_2026.bat`** and accept the Administrator prompt. Your `C:\Program Files\CameraCutAI` folder and cutter calibration (`CameraCut.cfg`) are preserved.

## Project Structure

```text
├── com.cameracut.ai2026/          # Adobe CEP Extension (CSXS 9–14 / ILST v23–v99)
│   ├── CSXS/manifest.xml
│   ├── index.html
│   ├── css/style.css
│   ├── js/CSInterface.js
│   ├── js/main.js                 # Panel UI controller + Node.js bridge & safe job writer
│   ├── jsx/host.jsx               # ExtendScript mark generator & HPGL path exporter
│   └── bin/CameraCutBridge.cs     # Native Windows Win32 IPC bridge to CameraCutAI.exe
├── Scripts/                       # Optional File > Scripts menu shortcuts
├── Install_CameraCutAI_2026.bat   # One-click elevated Windows installer
├── Install_CameraCutAI_2026.ps1
├── Uninstall_CameraCutAI_2026.bat
└── Uninstall_CameraCutAI_2026.ps1
```

## Troubleshooting

- **Panel doesn't appear under `Window > Extensions`:**
  Make sure unsigned CEP extensions are enabled in the Windows Registry for your Illustrator version (`CSXS.12` for Illustrator 2025/2026):
  ```bat
  reg add HKCU\Software\Adobe\CSXS.12 /v PlayerDebugMode /t REG_SZ /d 1 /f
  ```
  Then restart Illustrator.
- **Panel says "Not installed" next to CameraCutAI:**
  Ensure the official `CameraCutAI.exe` is installed at `C:\Program Files\CameraCutAI\CameraCutAI.exe`.

## License

MIT License — see [LICENSE](LICENSE).
*Adobe Illustrator is a trademark of Adobe Inc. CameraCutAI / Skycut are trademarks of their respective owners. This project is an independent community bridge.*
