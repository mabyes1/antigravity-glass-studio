// Windows 11 22621+ supports DWMWA_SYSTEMBACKDROP_TYPE (Acrylic/Clear).
export function getWindowsAppearancePolicy(osRelease = '') {
  const parts = String(osRelease).split('.').map(Number);
  const major = parts[0] || 0;
  const build = parts[2] || 0;
  const nativeBackdrop = major >= 10 && build >= 22621;
  return {
    osRelease: String(osRelease),
    build,
    nativeBackdrop,
    compatibility: !nativeBackdrop
  };
}
