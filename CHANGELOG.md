# Changelog

## 0.11.0

- The `camera` permission: the plugin's page may capture the Mac's camera with `navigator.mediaDevices.getUserMedia({ video: true })`, from its main frame and without the microphone. The CLI accepts it in a manifest, and the mock host refuses `getUserMedia` without it, and refuses the microphone always, as RollRook does. It needs a RollRook that knows the permission; an older one refuses the install.

## 0.10.0

- `SegmentDisplay` no longer blinks: the `is_blinking` option, `SegmentDisplay.blink_delay_ms`, `BLINK_PERIOD_MS` and the `is-blinking` class and its keyframes are gone, and colons are drawn lit and steady with the other segments. Drop `is_blinking` from your options.
- `visibility`: whether the view shows, from RollRook's `visibility` event and the document's own visibility. `is_shown()`, `on_change(handler)`, and `every(interval_ms, tick)`, a timer on the wall clock that holds while the view is hidden and catches up when it shows again.
- While a view does not show, the SDK marks `<html>` with `data-rr-hidden` and `theme.css` pauses every CSS animation.
- Under Reduce Motion, `theme.css` now also plays every animation once: an `infinite` one shortened to 1 ms looped on every frame.
- The plugin guide asks plugins to cost nothing while idle: no looping animation, `requestAnimationFrame` loop or polling timer while nothing changes.
- The CLI moves to 0.10.0 with the SDK; it has no changes of its own.
