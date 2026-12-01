import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('board thread uses a native top-layer modal without changing message submission', () => {
  const source = readFileSync(new URL('../src/app/components/network-exchange-workspace.tsx', import.meta.url), 'utf8');
  assert.match(source, /useRef<HTMLDialogElement>/);
  assert.match(source, /dialog\.showModal\(\)/);
  assert.match(source, /dialog\?\.open\) dialog\.close\(\)/);
  assert.match(source, /<dialog[\s\S]*?networkExchangeBackdrop/);
  assert.match(source, /onCancel=\{\(event\)/);
  assert.match(source, /path \+ "\/replies"/);
});

test('thread viewport shell cannot grow beyond the screen and content alone scrolls', () => {
  const css = readFileSync(new URL('../src/app/network-exchange.css', import.meta.url), 'utf8');
  assert.match(css, /dialog\.networkExchangeBackdrop\[open\][\s\S]*?height: 100dvh/);
  assert.match(css, /grid-template: minmax\(0, 1fr\) \/ minmax\(0, 1fr\)/);
  assert.match(css, /networkExchangeBackdrop:not\(\[open\]\)/);
  assert.match(css, /networkExchangeBackdrop > \.networkExchangeModal[\s\S]*?max-height: 100%/);
  assert.match(css, /overscroll-behavior: contain/);
});
