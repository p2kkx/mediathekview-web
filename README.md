# MediathekView Web

Browser version of the MediathekView smartphone app (sibling projects
[mediathekview-android](https://github.com/p2kkx/mediathekview-android) and
[mediathekview-tv](https://github.com/p2kkx/mediathekview-tv)): <https://p2kkx.github.io/mediathekview-web/>

Android apps: [phone APK](https://github.com/p2kkx/mediathekview-android/releases/latest/download/mediathekview-smartphone-release.apk) · [TV APK](https://github.com/p2kkx/mediathekview-tv/releases/latest/download/mediathekview-tv-release.apk)

> **Original project:** [MediathekView](https://mediathekview.de), the desktop application for Windows, macOS and
> Linux ([source](https://github.com/mediathekview/MediathekView)). The search uses
> [MediathekViewWeb](https://github.com/mediathekview/mediathekviewweb). This is an independent, unofficial client.

The user interface is German. Everything runs in the browser; there is no server of its own.

Features: search with filters, favorites, playlist, recent searches, list / tile / image-list views, live TV with
"on now" info, player with autoplay, subtitles (live streams) and a kids timer with PIN. All data stays in the
browser's local storage.

## Limits compared with the apps
- Download (entry menu): Chromium browsers save straight to a file; others open the video in a new tab to save it
  from there. HLS streams cannot be saved.
- 3sat, ORF and ARTE offer no preview image a browser may read: a frame of the video is shown instead. The live view has
  no programme pictures for ZDF, ORF, KiKA and Sport1 (logos there).
- The kids timer only guards this page: clearing the browser data or using another site gets around it.
- Some streams are only available in Germany.

## Development
No build step: `public/` is the site. Serve it with `python3 -m http.server -d public`, run the tests with
`node --test`. `public/index.html` is the page of the smartphone app; `bridge.js` and `player.js` replace its
Java parts.

## Licence and credits
Licensed under the [GNU General Public License v3.0](LICENSE), like MediathekView and MediathekViewWeb.
Films, streams and programme data belong to the broadcasters and are only linked and played. Programme data:
ARD programme API, and [epg.pw](https://epg.pw/) for ZDF, KiKA, ORF and Sport1. The channel logos in `public/logos` are
trademarks of the broadcasters, shown only to identify the channels, and not covered by the GPL.
Includes [hls.js](https://github.com/video-dev/hls.js) (Apache-2.0, `public/hls.LICENSE.txt`).
