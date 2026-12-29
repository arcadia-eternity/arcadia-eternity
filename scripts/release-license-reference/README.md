# Bundled runtime license sources

The build uses these verbatim copies only when the installed name and version match, the package declares MIT, and its npm archive lacks a standalone license. The web manifest records the corresponding upstream URL in `licenseSource`.

- `jsondiffpatch-0.7.7.txt` comes from [MIT-LICENSE.txt at the package's npm gitHead](https://github.com/benjamine/jsondiffpatch/blob/ce76b39942891bbbeb60bf6a2ab3b7cbdb758923/MIT-LICENSE.txt).
- `pixi-colord-2.9.6.txt` comes from [LICENSE.md at the gitHead](https://github.com/pixijs/colord/blob/5344fbf77b736f81cd33c21050021bc09bc9dd1d/LICENSE.md) of [@pixi/colord 2.9.6](https://registry.npmjs.org/@pixi%2fcolord/2.9.6). Its SHA-256 is `7613d4594ee8b6163926af3435dae61c9e3d5a27cd137bd76a543ba40002d8fc`.

## Review before distribution

Each `licenses/web.json` or `licenses/sw.json` lists missing standalone files in `missingLicenseFiles`. Its separate `review` entries flag the following items when shipped, even if a license file is available.

- GSAP 3.15.1 provides a copyright header in `gsap-core.js` and a README link to the [standard license](https://gsap.com/standard-license/). Both notices are retained.
- UAParser.js 2.0.10 declares `AGPL-3.0-or-later`. The manifest preserves its [license text](https://github.com/faisalman/ua-parser-js/blob/2.0.10/LICENSE.md) and the copyright header from `src/main/ua-parser.mjs`. Check the applicable license and distribution obligations.
- For the local `expedition-phantom` archive matching the [pinned integrity](../../packages/expedition/standard-packages.json), `projectCode` carries the [repository license](../../LICENSE) for [project code](../../packages/expedition/content/phantom). External game media have separate rights as described in the [repository README](../../README.md). Review the listed asset paths separately.
- The [offline Toy SDK](https://s1.hdslb.com/bfs/seed/toy/app/sdk/toy-sdk.js) has a [pinned download digest](../../packages/web-ui/scripts/toy-offline-media.mjs). The manifest records the bundled bytes' SHA-256 and leaves `license` null pending confirmation of redistribution terms.
