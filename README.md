# Human being on a scale

A little person lives on the front edge of an old brass scale. Left alone, they dangle
their legs, dream, smile and sometimes jump for joy. Pull the other pan and they are not
amused: they get sad, angry or worried, slip, trip or stumble, and if you do not stop, they
duck and cover.

**[Try it here](https://iosan.github.io/human-being-on-a-scale/)**

![The person sitting on the left pan of the scale, with words such as hope and peace in the background](docs/screenshot.png)

The site is plain HTML, CSS and JavaScript on a canvas, without a framework or build step.

## Run it

You need [Node.js](https://nodejs.org) 22 or newer. There is nothing to install.

```
npm start
```

Then open http://localhost:5173. Opening `index.html` directly does not work, because
browsers do not let local files load other files.

## What you can do

| Control | Effect |
|---|---|
| Tap or pull the right pan, or hold the up or down arrow key | The person reacts (see below) |
| First row of buttons; keys 1 to 9 and 0 for the first ten sequences | Choose what the person does |
| Second row, or the left and right arrow keys | Repeat one small action |
| "On their own" | Back to relaxed, random behaviour |

How the person takes it depends on what you do with the pan:

| You | The person |
|---|---|
| pull gently | is surprised, then sad |
| start to pull while they stand | sometimes slips or trips |
| rock or jerk it | stumbles or trips until it stops |
| hold it for a long time, or touch it 3 times within 20 seconds | gets angry and argues |
| touch it 5 times within 20 seconds | ducks and covers, whatever else you do |
| pull very hard | is afraid |

A single tap does nothing, but every tap counts as a touch. A few seconds after you let go,
it is forgiven; coming out of cover takes about twice as
long. Every action starts and ends standing, so someone sitting always stands up first.

The words in the background, such as peace, freedom and hope, are shaken as well and fade
away. They come back when the person is in a good mood again, or when you choose an action.

## Project layout

```
site/            the website; this folder is all a web host needs
  js/app.js        loading, drawing, controls
  js/player.js     which frame comes next
  js/idle.js       what the person does when left alone
  js/temper.js     how pulling changes the mood
  js/scale.js      the swinging scale: bar, needle and hanging pans
  js/loader.js     loads the images, a few at a time
  js/humanity_watermarks.js    the words drifting in the background
  humanity_watermarks.json     these words in 18 languages
  config.json      all settings
  manifest.json    list of frames (generated)
  assets/          cut images (generated)
art/             original images, generated with Google Gemini
tools/           Python scripts that cut art/ into site/assets/
test/            tests, some of them in a real browser
server.js        local server for development
```

## Settings

Everything is in `site/config.json`; reload the page after a change.

| Setting | Meaning |
|---|---|
| `fps`, `hurry` | Playback speed, and how much faster it gets while another action waits |
| `idle` | Life alone: `often` a sequence is picked, chance to `stay` with it, `seconds` per action; `afterChoice`: seconds until they go back to it after a button |
| `moods` | Actions that can show each feeling (`surprised`, `sad`, `angry`, `afraid`, `hiding`); one is picked at random |
| `temper` | Limits for the feelings, not in the file until you add it, e.g. `{ "pulls": 4, "cover": 8 }`. `pulls` and `cover`: touches until they get angry or take cover; `within`: in how many seconds; `patience`: seconds of holding until they get angry; `calmAfter` and `hide`: seconds until it is forgiven or they come out of cover; the others are in `site/js/temper.js` |
| `stumble` | `shaken` and `touched`: sequences to choose from when the scale is shaken or someone starts to pull; `shake`: how heavy a movement must be; `chance`: how often starting to pull does it (0 to 1); `atLeast`: seconds it lasts; `pause`: seconds until it can happen again |
| `balance` | `rest`: resting angle; `give`: how far pulling moves the bar; `reaction`: how much the person's movements shake it; `swing`, `damping`, `max` |
| `humanity_watermarks` | Words in the background: how many are there `atOnce`, `opacity`, `size` in pixels (from, to), how many `words` fade into each other at one place (from, to), `seconds` per word, and for how many seconds they `shake` before they are gone |
| `edge`, `figureHeight` | Place and size of the person, in pixels of the scale |
| `frameAnchor` | Point in a frame that sits on the pan's edge (0 to 1) |
| `seated` | Sequences that are not standing |
| `sequences` | Overrides, e.g. `"02_sit": { "label": "Dangle", "fps": 6 }` |

To place the person by eye, press **C** on localhost, drag, resize with the mouse wheel and
click **Save placement**. Shift + drag moves only the current sequence.

## Change the drawings

This needs Python 3 and the packages in `tools/requirements.txt`:

```
pip install -r tools/requirements.txt
npm run frames     # cut the people and faces
npm run scale      # cut the scale
```

`npm run frames` replaces the sequence folders in `site/assets/human/`. `SEQUENCES` in
`tools/slice_sheets.py` says which of a sheet's frames (counted left to right, top to
bottom) form which action:

```
site/assets/human/02_sit/
  00_in/               sitting down, plays once
  01_act_look_left/    a small action, gets its own button
  ...
  99_out/              standing up, plays once
```

To add a sheet, save it in `art/`, add it to `SEQUENCES` and run the command again.
`face("proud", ANGRY, [36])` puts a face from `art/faces.jpeg` on another frame's body. A new sequence gets its button by itself; to
make it a reaction as well, name it under `moods` or `stumble` in `config.json`.

`npm run scale` puts the scale together from three images:

| Image in `art/` | Used for |
|---|---|
| `scale_variante_b.jpeg` | pole, bar and needle |
| `scale_variable.jpeg` | flat pans with chains, hooks, and the dial |
| `scale_flat_pan.png` | bolt |

The result is one picture per moving part in `site/assets/scale/`, and `scale.json` with
their places, the `pivot` the bar turns around, and the points where the pans `hang`.

## Tests

```
npm test             # all tests
npm run coverage     # the same, with the share of tested lines
```

`test/app.test.js` uses the site like a visitor, in an installed Chrome or Edge without a
window. Set `BROWSER_PATH` if it is not found.

## Branches, versions and publishing

- Every push to a branch, and every pull request, runs the tests
  (`.github/workflows/test.yml`).
- Every push to `main` runs the tests and, if they pass, publishes `site/` on GitHub Pages
  (`.github/workflows/pages.yml`).

For a new version, describe the changes in [CHANGELOG.md](CHANGELOG.md), set the same
number in `package.json`, and after merging to `main`:

```
git tag v1.2.3
git push origin v1.2.3
```

## Put it on a real web server

The site consists of static files only, so any web server will do. Node.js, Python and
`server.js` are not needed there.

1. Update the list of frames: `npm run manifest`
2. Copy the contents of `site/` to the server, for example:

   ```
   scp -r site/* user@example.com:/var/www/scale/
   ```

3. Point the web server to that folder. For **nginx**:

   ```nginx
   server {
       listen 80;
       server_name example.com;
       root /var/www/scale;
       index index.html;

       location / {
           add_header Cache-Control "no-cache";   # always check for a newer version
       }
   }
   ```

   Check and load it with `sudo nginx -t && sudo systemctl reload nginx`, then add HTTPS,
   for example with `sudo certbot --nginx -d example.com`.

With **Apache** or ordinary web space, copying the files into the web folder (often
`/var/www/html` or `htdocs`) is enough. A subfolder such as `example.com/scale/` works
too, because all paths are relative.

## Credits

All images (the person, the faces and the scale) were generated with Google Gemini. The
scripts in `tools/` cut them into frames and moving parts, level the figures and combine
faces with bodies.
