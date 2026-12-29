# jasonkundu.github.io

My portfolio, built with [Jekyll](https://jekyllrb.com/) and hosted on GitHub Pages.

The home page is a scroll-driven 3D flight: an original stealth fighter (the VX-1, modelled entirely in code) flies above a sunset cloud deck while the camera cuts between shots. Scroll faster and the jet speeds up.

- `_src/scene.js`: the Three.js scene (procedural jet, painted normal and roughness maps, soft shadows, afterburners, bloom). It steps its own quality down on slower devices.
- `_src/clouds.js`: the volumetric clouds, ray marched through 3D noise, with the sky and the sea under them.
- `_src/effects.js`: ambient occlusion, light shafts from the sun, motion blur and vapour particles.
- `_src/airliners.js`: the Boeing 747, Airbus A380, Concorde and SR-71, built in metres from published dimensions, with baked soft shadows and vapour trails.
- `_src/paint.js`: the paint detail (panel lines, rivets, wear) shared by every aircraft.

  All bundled to `assets/js/scene.js` with esbuild and three 0.170:
  `npm i three@0.170.0 && npx esbuild _src/scene.js --bundle --minify --format=esm --outfile=assets/js/scene.js`
- `assets/js/story.js`: the scroll choreography (GSAP ScrollTrigger). Each section has a camera and pose "shot".
- `_projects/`: one Markdown file per featured project. `_data/`: skills and extras.

Credits: Three.js (MIT), GSAP.

Run locally: `bundle install && bundle exec jekyll serve`
