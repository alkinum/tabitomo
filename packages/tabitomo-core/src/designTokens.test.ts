import assert from 'node:assert/strict';
import { test } from 'node:test';
import { displayTheme } from './designTokens';
import { selectVisionSource, visionSource, VISION_SOURCES } from './inputOptions';
import { DEFAULT_SETTINGS } from './settings';

function luminance(hex: string) {
  assert.match(hex, /^#[a-f\d]{6}$/i);
  const [red, green, blue] = hex.slice(1).match(/../g)!.map(pair => {
    const c = parseInt(pair, 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return red * .2126 + green * .7152 + blue * .0722;
}

function check(foreground: string, background: string, minimum: number) {
  const a = luminance(foreground);
  const b = luminance(background);
  const ratio = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
  assert.ok(ratio >= minimum, foreground + ' on ' + background + ' gives ' + ratio.toFixed(2));
}

for (const dark of [false, true]) {
  test((dark ? 'dark' : 'light') + ' travel colors keep text, actions and increased contrast controls legible', () => {
    for (const increased of [false, true]) {
      const colors = displayTheme(dark, increased);
      const minimum = increased ? 7 : 4.5;
      assert.equal(colors.name, dark ? 'dark' : 'light');
      check(colors.inverseText, colors.accent, 4.5);
      check(colors.switchThumbOff, colors.switchTrackOff, 3);
      check(colors.switchTrackOff, colors.card, 3);
      check(colors.placeholder, colors.field, minimum);
      check(colors.accentStrong, colors.activeSurface, minimum);
      check(colors.mutedText, colors.activeSurface, minimum);
      for (const surface of [colors.travelCanvas, colors.card]) {
        for (const text of [colors.travelInk, colors.travelMuted, colors.accentStrong, colors.travelDanger]) {
          check(text, surface, minimum);
        }
        if (increased) check(colors.travelOutline, surface, 3);
      }
    }
  });
}

test('image translation choices are exclusive and keep the configured custom model', () => {
  let settings = { ...DEFAULT_SETTINGS.vlm, modelName: 'local-model' };
  for (const mode of [...VISION_SOURCES, 'general', 'custom'] as const) {
    settings = { ...settings, ...selectVisionSource(mode) };
    assert.equal(visionSource(settings), mode);
    assert.equal(settings.useGeneralAI && settings.useCustom, false);
    assert.equal(settings.modelName, 'local-model');
  }
});
