# jasonkundu.github.io

My portfolio, built with [Jekyll](https://jekyllrb.com/) and hosted on GitHub Pages.

The home page is a scroll-driven 3D flight: an original stealth fighter (the VX-1, modelled entirely in code) flies above a sunset cloud deck while the camera cuts between shots. Scroll faster and the jet speeds up.

- `_src/scene.js`: the Three.js scene (procedural jet, sky shader, clouds, afterburners, bloom). Bundled to `assets/js/scene.js` with esbuild:
  `npx esbuild _src/scene.js --bundle --minify --format=esm --outfile=assets/js/scene.js`
- `assets/js/story.js`: the scroll choreography (GSAP ScrollTrigger). Each section has a camera and pose "shot".
- `_projects/`: one Markdown file per featured project. `_data/`: skills and extras.

Credits: Three.js (MIT), GSAP.

Run locally: `bundle install && bundle exec jekyll serve`
