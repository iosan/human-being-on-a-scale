# Changelog

All notable changes to this project are listed here. Versions follow
[Semantic Versioning](https://semver.org): the first number changes when something stops
working as before, the second for new features, the third for corrections.

## [1.3.0] - 2026-12-20

### Added

- Two new sequences, "Slide" and "Trip". Starting to pull the right pan can make
  someone standing slip or trip, and rocking it makes them stumble or trip.
- Touched five times in a row, the person ducks and covers until they are left alone.

### Changed

- Touching the right pan three times in a row makes the person angry even if it is only
  tapped, and they have more ways to be angry and to argue.
- In `config.json`, `stumble` has the lists `shaken` and `touched` instead of `sequence`.
- The buttons are a little narrower on medium-sized windows, so they still fit on one line.

## [1.2.0] - 2026-12-20

### Changed

- The scale has a new pole, a decorated bar and a new needle, all seen from the same low
  angle as the pans. The ornament on top is gone.
- The bar is one piece that turns around its bolt, and the pans hang from the rings at its
  ends.

## [1.1.1] - 2026-12-20

### Fixed

- After pulling the pan, the humanity watermarks stayed away when an unhappy action such as
  "Afraid" was chosen. Now they come back with any choice.

## [1.1.0] - 2026-12-20

### Added

- Humanity watermarks: peace, freedom, humanity, equality, individuality, faith, hope,
  freedom of thought, integrity, diversity and fraternity drift through the background and fade into each other,
  in 18 languages and changing fonts and sizes. Pulling the right pan shakes them off; they
  return when the person is in a good mood again.

### Changed

- On narrow screens the buttons wrap instead of scrolling sideways.

## [1.0.0] - 2026-12-20

First version.

### Added

- A little person on the front edge of the left pan, with 13 sequences and many small
  actions: sitting and dangling, happy, sad, angry, afraid, stumbling and more.
- A life of their own: relaxed actions in random order when nobody interferes.
- The right pan can be pulled with the mouse, a finger or the arrow keys. The person gets
  surprised, sad, angry or afraid, or loses their balance.
- A scale whose bar, needle and pans swing with the person's movements.
- 16 faces that can be combined with any body.
- Buttons and keys to choose every action, and a placement mode for positioning.
- Scripts that cut the image sheets into aligned frames and moving parts.
- Tests, including one that uses the site in a real browser.
- Automatic tests for branches, and publishing on GitHub Pages from `main`.

### Fixed

- The site no longer gets stuck while loading: images are requested a few at a time and
  repeated if the web host refuses them.
- An action chosen right after letting go of the pan is no longer replaced by a random one.
- Touching the pan gently while the scale still sways no longer makes the person stumble.

[1.3.0]: https://github.com/iosan/human-being-on-a-scale/releases/tag/v1.3.0
[1.2.0]: https://github.com/iosan/human-being-on-a-scale/releases/tag/v1.2.0
[1.1.1]: https://github.com/iosan/human-being-on-a-scale/releases/tag/v1.1.1
[1.1.0]: https://github.com/iosan/human-being-on-a-scale/releases/tag/v1.1.0
[1.0.0]: https://github.com/iosan/human-being-on-a-scale/releases/tag/v1.0.0
