# Antigravity Glass Studio

**Zero-gravity frosted glass, live token-powered physics, optical-refraction aurora rain, real-time quota HUD, and DPAPI multi-account switching for Google Antigravity Desktop on Windows 11.**

[English](README.md) · [繁體中文](README.zh-TW.md)

![Antigravity Glass Studio — Zero-G Obsidian Singularity & Studio Panel](docs/images/zerog-sanctuary.png)

*Zero-G Orbital Sanctuary (Obsidian Singularity) with 3D PBR biomech crafts, floating parallax monoliths, live Token Energy Crystals, Quota HUD, and the interactive Studio panel.*

Inspired by [codex-glass-themes](https://github.com/mabyes1/codex-glass-themes) and engineered specifically for **Antigravity Desktop (Windows x64)**. It attaches via standard loopback Chrome DevTools Protocol (`--remote-debugging-port`) without modifying `Antigravity.exe` or `app.asar`.

---

## Showcase

### Aurora Rain Observatory — Optical Raindrop Refraction & Scene-Adaptive Glass
![Tokyo Cyber Rain Observatory with plum-rose harmonized Studio Panel](docs/images/aurora-cyber-rain.png)

*Tokyo Cyber Rain: silky zero-banding aurora ribbons, multi-depth falling rain streaks, inverted-lens optical raindrops, and the Studio panel automatically harmonized in plum-rose glass.*

### Immersive Fullscreen Worlds
| Zero-G · Solar Forge (Molten Gold) | Aurora Rain · Kyoto Bamboo Garden (Emerald Jade) |
| :---: | :---: |
| ![Zero-G Solar Forge](docs/images/zerog-solar.png) | ![Aurora Rain Kyoto Jade](docs/images/aurora-kyoto-rain.png) |

---

## Highlights

- **Zero-G Orbital Sanctuary (反重力星環)**
  Four 16:9 3D PBR space sanctuary backdrops (*Obsidian Singularity*, *Celestial Prism*, *Solar Forge*, *Emerald Nexus*) paired with chroma-matted 3D PBR biomech crafts (Celestial Manta, Origami Phoenix, Astral Jellyfish, colossal Sky-Whale Leviathan) with undulating pose animation, floating parallax monoliths, mouse gravity field, Gravity Pulse, and Gravity Flip toys.
- **Tokens Become Anti-Gravity Energy Crystals**
  Read-only incremental tailing of `%USERPROFILE%\.gemini\antigravity\brain\<id>\.system_generated\logs\transcript.jsonl` (only numeric token counts & model tiers cross CDP — zero prompt or message content). Every turn launches color-coded crystals floating **upward** against gravity (**Neon** cyan-violet, **Hydrogen** molten gold, **Flash** emerald) that up to 3 nearby crafts race to capture; turns with ≥ 50% prompt cache reuse pulse an ice-blue **Cache Aegis** shield ring.
- **Aurora Rain Observatory (極光雨)**
  Four nocturnal 16:9 scenes (*Polar Fjord*, *Tokyo Cyber Rain*, *Kyoto Bamboo Garden*, *Icelandic Volcanic Dusk*) beneath silky bilinear zero-banding aurora ribbons, multi-depth wind-slanted rain streaks, and **real optical-refraction glass droplets** (inverted background lens refraction, contact shadows, caustic crescents, beaded wake trails, and drop coalescence).
- **Scene-Adaptive Glass UI**
  Every single Zero-G and Aurora scene harmonizes the entire frosted UI — Studio panel, quota pills, account dialog, sidebar, chat bubbles, and focus borders — alongside 6 curated color palettes, custom local photos (IndexedDB, up to 12 MB), pure Clear Acrylic glass, Surface Strength readability slider, and instant one-click Restore Original.
- **Native Windows 11 DWM Acrylic + Event-Driven Repair**
  Uses `DwmSetWindowAttribute` (`DWMWA_SYSTEMBACKDROP_TYPE`) and a lightweight Win32 `SetWinEventHook` watcher (`NativeBackdropWatch.cs`) so frosted glass survives minimize, restore, and snap events without turning black.
- **Live Quota HUD & DPAPI Account Switcher**
  Mirrors Antigravity's rendered React `UserStatus` into a sleek topbar quota HUD (Gemini / Claude remaining % & exact reset times). The isolated-world Account panel backs up and switches Windows Credential Manager sessions (`gemini:antigravity-unified`) encrypted strictly on-device with Windows **DPAPI (`DataProtectionScope.CurrentUser`)**.

---

## Quick Start

### Requirements
- Windows 11 (Build 22621+ for native DWM Acrylic; older Windows 10 builds automatically fall back to in-window glass)
- **Antigravity Desktop** installed at `%LOCALAPPDATA%\Programs\antigravity\Antigravity.exe`
- **Node.js 22+** (zero npm packages required — uses built-in `WebSocket`, `fetch`, and `node:test`)

### 1. Try the Interactive Preview Immediately (No Restart Needed)
Open [Preview-Studio.html](Preview-Studio.html) directly in any Chromium/Edge browser to test all 5 modes, live physics toys, and color harmonization.

### 2. Run on Live Antigravity Desktop
1. Fully quit any running Antigravity Desktop instance (including the system tray icon).
2. Double-click **`Start-Antigravity-Glass.cmd`** (on first run, it automatically compiles `ThemeWindow.dll` and `NativeBackdropWatch.exe` using Windows' built-in `csc.exe`, launches Antigravity with `--remote-debugging-port=9233`, and starts the single-instance background host).
3. Optional: run **`Install-Shortcut.ps1`** to append `--remote-debugging-port=9233` to your Start Menu Antigravity shortcut (with automatic backup; revert anytime via **`Restore-Shortcut.ps1`**).
4. Stop and restore native appearance anytime via **`Stop-Glass.cmd`** or **佈景 → 還原原始外觀**.

---

## Scripts & Tests

```powershell
# Run unit tests (palette math, token/cache-hit accuracy, credential parser, Win11 compat)
npm test

# Rebuild standalone Preview-Studio.html
npm run build:preview

# Manually compile Windows 11 native DWM helpers
npm run build:native
```

## Privacy & Architecture

- **No binary patching**: Official `Antigravity.exe` and `app.asar` are never modified.
- **Zero cloud uploads**: Custom wallpaper images stay in local IndexedDB; local transcript scanning sends only token totals, cache hit percentages, and model family names.
- **Isolated credential handling**: Saved accounts are encrypted with Windows DPAPI under `CurrentUser` in `%LOCALAPPDATA%\Antigravity Glass\accounts\accounts.json`. Raw tokens never cross CDP into the page context.
- **Single-instance safety**: `theme/host-lease.mjs` acquires an OS-owned named pipe lock so helper processes never duplicate and clean up immediately on crash.

## License

[MIT](LICENSE) — © 2026 mabyes1. Independent community project; not affiliated with Google.
