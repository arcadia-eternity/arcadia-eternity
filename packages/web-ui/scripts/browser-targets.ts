// Android Chrome and embedded WebViews report their Chromium engine version.
// Browserslist's and_chr only tracks recent releases, so use Chrome for that floor.
export const minimum = {
  Chrome: '100',
  Edge: '100',
  Firefox: '114',
  Safari: '16.4',
  iOS: '16.4',
}

export const modernTargets = Object.entries(minimum).map(([name, version]) => name + ' >= ' + version)
