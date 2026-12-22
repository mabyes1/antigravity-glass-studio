# Antigravity Glass Studio

**Zero-gravity frosted glass, live token-powered physics, optical-refraction aurora rain, real-time quota HUD, and DPAPI multi-account switching for Google Antigravity Desktop on Windows 11.**

[English](README.md) · [繁體中文](README.zh-TW.md)

![Antigravity Glass Studio — Zero-G Obsidian Singularity & Studio Panel](docs/images/zerog-sanctuary.png)

*Zero-G Orbital Sanctuary (Obsidian Singularity) with 3D PBR biomech crafts, floating parallax monoliths, live Token Energy Crystals, Quota HUD, and the interactive Studio panel.*

> 🎬 **[Watch the 28s Demo Video (MP4)](docs/media/antigravity-glass-demo.mp4)** — Q-version 哈基米娘, draggable thinking effort slider, Tokyo Sakura / Aurora Rain / Zero-G outfits, and live command reactions.

Inspired by [codex-glass-themes](https://github.com/mabyes1/codex-glass-themes) and engineered specifically for **Antigravity Desktop (Windows x64)**. It attaches via standard loopback Chrome DevTools Protocol (`--remote-debugging-port`) without modifying `Antigravity.exe` or `app.asar`.

---

## Showcase

### Aurora Rain Observatory — Optical Raindrop Refraction & Scene-Adaptive Glass
![Tokyo Cyber Rain Observatory with plum-rose harmonized Studio Panel](docs/images/aurora-cyber-rain.png)

*Tokyo Cyber Rain: silky zero-banding aurora ribbons, multi-depth falling rain streaks, inverted-lens optical raindrops, and the Studio panel automatically harmonized in plum-rose glass.*

### Tokyo Sakura Rain — Interwoven Pink & White Blossoms + Token-Triggered Sakura Blizzard 🌸
| Meguro Night Sakura (Dark Glass + Studio Panel) | Shinjuku Spring Blossom Tunnel (Auto Light Glass) |
| :---: | :---: |
| ![Tokyo Meguro Night Sakura](docs/images/sakura-meguro.png) | ![Tokyo Spring Sakura Tunnel](docs/images/sakura-daylight.png) |

*Every model turn sweeps a diagonal wind gust of 3D tumbling notched sakura petals across your screen (Neon glowing rose, Hydrogen warm gold-blush, Flash snow-white) with mouse-breeze interaction and automatic light/dark glass switching.*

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
- **Tokyo Sakura Rain (東京櫻花雨 🌸)**
  Three lush 16:9 Tokyo cherry blossom canopies (*Meguro Night Sakura*, *Tokyo Twilight Sakura*, *Shinjuku Spring Blossom Tunnel* with automatic **Light Frosted Glass** switching). True 3D tumbling notched sakura petals with mouse breeze swirl and **Token-triggered Sakura Blizzards (櫻吹雪)** on every model turn.
- **Aurora Rain Observatory (極光雨)**
  Four nocturnal 16:9 scenes (*Polar Fjord*, *Tokyo Cyber Rain*, *Kyoto Bamboo Garden*, *Icelandic Volcanic Dusk*) beneath silky bilinear zero-banding aurora ribbons, multi-depth wind-slanted rain streaks, and **real optical-refraction glass droplets** (inverted background lens refraction, contact shadows, caustic crescents, beaded wake trails, and drop coalescence).
- **Scene-Adaptive Glass UI**
  Every single Zero-G and Aurora scene harmonizes the entire frosted UI — Studio panel, quota pills, account dialog, sidebar, chat bubbles, and focus borders — alongside 6 curated color palettes, custom local photos (IndexedDB, up to 12 MB), pure Clear Acrylic glass, Surface Strength readability slider, and instant one-click Restore Original.
- **Native Windows 11 DWM Acrylic + Event-Driven Repair**
  Uses `DwmSetWindowAttribute` (`DWMWA_SYSTEMBACKDROP_TYPE`) and a lightweight Win32 `SetWinEventHook` watcher (`NativeBackdropWatch.cs`) so frosted glass survives minimize, restore, and snap events without turning black.
- **Live Quota HUD & DPAPI Account Switcher**
  Mirrors Antigravity's rendered React `UserStatus` (and `cloudCodeService.retrieveUserQuotaSummary()`) into a sleek **bottom composer dock** (Gemini / Claude 5h & Weekly limits on the left; Account, Token/Cache %, and Studio button on the right — zero titlebar collision). The isolated-world Account panel backs up and switches Windows Credential Manager sessions (`gemini:antigravity-unified`) encrypted strictly on-device with Windows **DPAPI (`DataProtectionScope.CurrentUser`)**.
- **Draggable Thinking Effort Slider**
  Docked natively inside the composer footer next to the model selector (`Low / Med / High / XHigh` for Neon/Helium/Hydrogen; `Low / Med / High` for Carbon/Opus/Sonnet; auto-hides on Orchestrator). Adapts its gradient to the active model family and emits a spark trail at `XHigh`.
- **Chibi Mascot Pet (Q-Version 哈基米娘)**
  A calm, adorable catgirl mascot strolling along the top ledge of the composer box: swaps outfits per mode (clear vinyl umbrella in Aurora Rain, weightless winglet thrusters in Zero-G, sakura blossom in Tokyo Sakura, chin-on-hands peek while you type), celebrates command successes (`exit_code === 0`), trips face-down on failures, chases falling petals/token orbs, shows model/effort auras, 90%+ cache-hit ice crystals, low-quota sweatdrops, and short speech bubbles. Click to headpat or drag her anywhere along the ledge.
- **SHA-256 Verified GitHub Releases OTA Updates**
  Starting from **v8.9.0**, `theme-host.mjs` silently checks `releases/latest/download/manifest.json` on startup and every 6 hours. When a newer release arrives, a notification dot appears on the `佈景` button for one-click verified download, backup, automatic rollback on error, and hot restart (optional background auto-apply toggle, **off by default**). *(Users on pre-v8.9 installs update manually once to enable OTA.)*

---

## Quick Start

### Requirements
- Windows 11 (Build 22621+ for native DWM Acrylic; older Windows 10 builds automatically fall back to in-window glass)
- **Antigravity Desktop** installed at `%LOCALAPPDATA%\Programs\antigravity\Antigravity.exe`
- **Node.js 22+** (zero npm packages required — uses built-in `WebSocket`, `fetch`, and `node:test`)

### 1. Try the Interactive Preview Immediately (No Restart Needed)
Open [Preview-Studio.html](Preview-Studio.html) directly in any Chromium/Edge browser to test all 5 modes, live physics toys, and color harmonization.

### 2. Seamless Auto-Start Install (Recommended — Zero Console Window)
1. **Download to a permanent folder** (keep this folder in place while using the theme):
   ```powershell
   git clone https://github.com/mabyes1/antigravity-glass-studio.git
   ```
   *(Or click **Code → Download ZIP** on GitHub and extract it anywhere you won't delete.)*
2. Double-click **`Install-AutoStart.cmd`**. It automatically:
   - Compiles the tiny Windows native helpers (`ThemeWindow.dll`, `NativeBackdropWatch.exe`, and the GUI-subsystem zero-window `GlassHostLauncher.exe`) using built-in `csc.exe` (no .NET SDK or admin rights required).
   - Backs up and updates your Start Menu, Taskbar, and Desktop `Antigravity` shortcuts to pass `--remote-debugging-port=9233`.
   - Registers a current-user Windows logon Scheduled Task (**`Antigravity Glass Studio`**) with a 5-minute silent watchdog so the theme attaches automatically every time you open Antigravity or reboot.
3. If Antigravity was already open without the flag, fully quit it once (including tray icon) and reopen from your normal Start Menu icon. *(If you previously pinned an older Taskbar icon, unpin and re-pin from the Start Menu once.)*
4. Want to move/delete the folder or uninstall cleanly? Double-click **`Uninstall-AutoStart.cmd`** first — it stops the host, removes the scheduled task, and restores all original shortcuts.

*(Prefer manual one-off runs instead of auto-start? Use **`Start-Antigravity-Glass.cmd`** and **`Stop-Glass.cmd`**.)*

---

## Scripts & Tests

```powershell
# Run unit tests (palette math, token/cache-hit accuracy, credential parser, Win11 compat)
npm test

# Rebuild standalone Preview-Studio.html
npm run build:preview

# Manually compile Windows 11 native DWM helpers
npm run build:native

# Package OTA release zip + manifest.json (SHA-256) into dist/
npm run package:release -- "Release notes"
```

## Privacy & Architecture

- **No binary patching**: Official `Antigravity.exe` and `app.asar` are never modified.
- **Zero cloud uploads**: Custom wallpaper images stay in local IndexedDB; local transcript scanning sends only token totals, cache hit percentages, and model family names.
- **Isolated credential handling**: Saved accounts are encrypted with Windows DPAPI under `CurrentUser` in `%LOCALAPPDATA%\Antigravity Glass\accounts\accounts.json`. Raw tokens never cross CDP into the page context.
- **Single-instance safety**: `theme/host-lease.mjs` acquires an OS-owned named pipe lock so helper processes never duplicate and clean up immediately on crash.

## License

[MIT](LICENSE) — © 2026 mabyes1. Independent community project; not affiliated with Google.
