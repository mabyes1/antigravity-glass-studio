// Pure palette & readability math shared by Node tests and the injected renderer.
// Dynamically harmonizes panel chrome, frosted glass surfaces, focus accents, and highlights
// with each individual Zero-G / Aurora scene, custom Color palette, Image, or Clear glass mode.
export function createGlassAppearance(prefs, imageURL = '') {
  const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const mix = (a, b, amount) => a.map((v, i) => Math.round(v * (1 - amount) + b[i] * amount));
  const solid = value => `rgb(${value.join(',')})`;
  const alpha = (value, opacity) => `rgba(${value.join(',')},${opacity})`;
  const luminance = value => value.map(v => {
    v /= 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);

  const ZEROG_THEMES = {
    'obsidian-core':   { base: [8, 12, 26],  left: [56, 225, 255],  right: [139, 92, 246],  floatTint: [22, 42, 82],  floatLight: [110, 224, 255], link: '#7dd3fc' },
    'celestial-prism': { base: [12, 22, 42], left: [132, 235, 255], right: [244, 143, 190], floatTint: [34, 52, 88],  floatLight: [186, 214, 255], link: '#a5d8ff' },
    'solar-forge':     { base: [24, 14, 16], left: [255, 196, 86],  right: [236, 92, 128],  floatTint: [68, 36, 34],  floatLight: [255, 206, 124], link: '#fcd34d' },
    'emerald-nexus':   { base: [6, 22, 24],  left: [72, 240, 185],  right: [56, 198, 240],  floatTint: [18, 62, 62],  floatLight: [110, 242, 204], link: '#6ee7b7' }
  };

  const AURORA_THEMES = {
    'polar-cyan':  { base: [6, 16, 28],  left: [34, 230, 192],  right: [56, 189, 248],  floatTint: [18, 56, 72],  floatLight: [96, 232, 212],  link: '#67e8f9' },
    'cyber-rose':  { base: [22, 10, 32], left: [244, 114, 182], right: [168, 85, 247],  floatTint: [64, 28, 78],  floatLight: [248, 152, 212], link: '#f9a8d4' },
    'kyoto-jade':  { base: [8, 22, 20],  left: [72, 218, 176],  right: [54, 182, 196],  floatTint: [22, 60, 56],  floatLight: [126, 232, 196], link: '#6ee7b7' },
    'solar-dusk':  { base: [26, 13, 22], left: [251, 191, 36],  right: [244, 114, 182], floatTint: [72, 36, 52],  floatLight: [253, 200, 124], link: '#fde68a' }
  };

  const SAKURA_THEMES = {
    'meguro-night':   { base: [26, 12, 24],  left: [255, 178, 214], right: [255, 224, 236], floatTint: [74, 34, 58],  floatLight: [255, 192, 222], link: '#fbcfe8', light: false },
    'tokyo-twilight': { base: [22, 14, 34],  left: [249, 168, 212], right: [192, 154, 248], floatTint: [62, 38, 82],  floatLight: [249, 182, 222], link: '#f9a8d4', light: false },
    'spring-tunnel':  { base: [249, 236, 242], left: [244, 166, 202], right: [255, 240, 246], floatTint: [246, 226, 235], floatLight: [220, 108, 158], link: '#a82664', light: true }
  };

  const color = prefs.mode === 'color';
  const zerog = prefs.mode === 'zerog';
  const aurora = prefs.mode === 'aurora';
  const sakura = prefs.mode === 'sakura';
  const image = prefs.mode === 'image';
  const clear = prefs.mode === 'clear';

  const sceneTheme = zerog
    ? (ZEROG_THEMES[prefs.zeroGScene] || ZEROG_THEMES['obsidian-core'])
    : aurora
      ? (AURORA_THEMES[prefs.auroraScene] || AURORA_THEMES['polar-cyan'])
      : sakura
        ? (SAKURA_THEMES[prefs.sakuraScene] || SAKURA_THEMES['meguro-night'])
        : null;

  const base = sceneTheme
    ? sceneTheme.base
    : color
      ? rgb(prefs.colors.base)
      : image
        ? [16, 19, 24]
        : [0, 0, 0];
  const left = sceneTheme ? sceneTheme.left : color ? rgb(prefs.colors.left) : base;
  const right = sceneTheme ? sceneTheme.right : color ? rgb(prefs.colors.right) : base;
  const light = sceneTheme?.light === true || (color && luminance(base) > 0.28);

  const tint = (color || sceneTheme) ? mix(base, mix(left, right, 0.5), sceneTheme ? 0.14 : 0.10) : base;
  let glass = light ? mix(tint, [255, 255, 255], 0.68) : mix(tint, [20, 24, 34], 0.30);
  if (!light) {
    while (luminance(glass) > 0.115) glass = mix(glass, [14, 18, 26], 0.16);
  }

  const primary = light ? '#141c27' : '#f4f7fc';
  const secondary = light ? '#3c4654' : '#d6deec';
  const muted = light ? '#566272' : '#9fb0c8';
  const accent = (color || sceneTheme) ? mix(left, right, 0.42) : [168, 206, 240];
  const floatTint = sceneTheme ? sceneTheme.floatTint : color ? tint : image ? [30, 38, 52] : [22, 28, 38];
  const floatSurface = mix(floatTint, light ? [255, 255, 255] : [10, 14, 22], light ? 0.68 : 0.44);
  const floatLight = sceneTheme ? sceneTheme.floatLight : color ? accent : [182, 206, 234];
  const floatAccent = mix(floatLight, light ? [18, 26, 38] : [245, 250, 255], light ? 0.65 : 0.28);

  const link = light ? '#1a5cb8' : (sceneTheme?.link || '#7dd3fc');
  const stroke = light ? 'rgba(20,28,39,.13)' : alpha(mix(floatLight, [255, 255, 255], 0.55), 0.16);
  const gleam = light ? 'rgba(255,255,255,.76)' : alpha(mix(floatLight, [255, 255, 255], 0.45), 0.24);
  const strength = Number.isFinite(prefs.surfaceStrength) ? Math.max(0, Math.min(100, prefs.surfaceStrength)) : 48;
  const thickness = (opacity, ceiling) =>
    strength < 50
      ? opacity * (0.48 + 0.52 * strength / 50)
      : opacity + (ceiling - opacity) * (strength - 50) / 50;
  const accentInk = light ? mix(accent, [16, 24, 38], 0.62) : mix(accent, [255, 255, 255], 0.45);

  const background = zerog
    ? `radial-gradient(ellipse at 52% 38%, ${alpha(left, 0.18)}, transparent 60%), radial-gradient(ellipse at 82% 76%, ${alpha(right, 0.16)}, transparent 58%), linear-gradient(168deg, ${solid(base)} 0%, #050712 100%)`
    : aurora
      ? `radial-gradient(ellipse at 32% 10%, ${alpha(left, 0.18)}, transparent 60%), radial-gradient(ellipse at 74% 28%, ${alpha(right, 0.16)}, transparent 56%), linear-gradient(176deg, ${solid(base)} 0%, #040812 100%)`
      : sakura
        ? `radial-gradient(ellipse at 40% 18%, ${alpha(left, 0.22)}, transparent 62%), radial-gradient(ellipse at 80% 75%, ${alpha(right, 0.16)}, transparent 58%), ${solid(base)}`
        : color
        ? `radial-gradient(ellipse at 6% 8%,${alpha(left, 0.46)},transparent 58%),radial-gradient(ellipse at 94% 92%,${alpha(right, 0.42)},transparent 60%),radial-gradient(ellipse at 58% -24%,${alpha(mix(left, right, 0.5), 0.18)},transparent 64%),${solid(base)}`
        : image && imageURL
          ? `linear-gradient(rgba(0,0,0,${prefs.imageShade / 100}),rgba(0,0,0,${prefs.imageShade / 100})),url(${JSON.stringify(imageURL)}) center/cover no-repeat`
          : solid(base);

  return {
    theme: light ? 'light' : 'dark',
    background,
    variables: {
      '--ag-primary': primary,
      '--ag-secondary': secondary,
      '--ag-muted': muted,
      '--ag-inverse': light ? '#ffffff' : '#0f1724',
      '--ag-solid': light ? '#141c27' : '#f4f7fc',
      '--ag-main': alpha(glass, thickness(light ? 0.72 : clear ? 0.18 : 0.24, light ? 0.94 : 0.78)),
      '--ag-sidebar': alpha(glass, thickness(light ? 0.78 : clear ? 0.24 : 0.34, light ? 0.94 : 0.82)),
      '--ag-soft': clear ? 'rgba(255,255,255,.05)' : alpha(glass, light ? 0.30 : 0.26),
      '--ag-card': clear && strength <= 50
        ? alpha([255, 255, 255], thickness(0.065, 0.92))
        : alpha(glass, thickness(light ? 0.68 : clear ? 0.08 : image ? 0.44 : 0.38, 0.93)),
      '--ag-menu': solid(light ? mix(glass, [255, 255, 255], 0.38) : mix(glass, floatTint, 0.42)),
      '--ag-composer': clear && strength <= 50
        ? alpha([255, 255, 255], thickness(0.08, 0.95))
        : alpha(glass, thickness(light ? 0.76 : clear ? 0.10 : image ? 0.52 : 0.48, 0.95)),
      '--ag-bubble': clear
        ? 'rgba(255,255,255,.08)'
        : alpha(light ? mix(glass, accent, 0.14) : mix(glass, accent, 0.16), light ? 0.64 : 0.44),
      '--ag-hover': light ? 'rgba(20,28,39,.07)' : alpha(mix(floatLight, [255, 255, 255], 0.4), 0.11),
      '--ag-selected': light ? 'rgba(20,28,39,.13)' : alpha(floatLight, 0.21),
      '--ag-stroke': stroke,
      '--ag-gleam': gleam,
      '--ag-shadow': light ? 'rgba(18,26,38,.09)' : 'rgba(0,0,0,.30)',
      '--ag-text-shadow': light ? 'none' : '0 1px 2px rgba(0,0,0,.46)',
      '--ag-link': link,
      '--ag-success': light ? '#157347' : '#6ee7b7',
      '--ag-danger': light ? '#b42336' : '#fda4af',
      '--ag-warning': light ? '#9a5214' : '#fcd34d',
      '--ag-focus': solid(accentInk),
      '--ag-accent-wash': alpha(accent, light ? 0.15 : 0.16),
      '--ag-float': solid(floatSurface),
      '--ag-float-card': alpha(light ? [255, 255, 255] : floatLight, light ? 0.46 : 0.10),
      '--ag-float-shine': alpha(floatLight, light ? 0.34 : 0.26),
      '--ag-float-accent': solid(floatAccent),
      '--ag-scheme': light ? 'light' : 'dark'
    }
  };
}
