import { expect, it } from 'vitest';
import { rewriteAssetUrls, versioned } from './assets';

const versions = {
  '/hero/models/tree.glb': '0123456789',
  '/hero/day.webp': 'abcdef1234',
  '/fonts/jp.woff2': '9876543210',
};

it('uses the hash of the requested file', () => {
  expect(versioned('/hero/models/tree.glb', versions)).toBe('/hero/models/tree.glb?v=0123456789');
  expect(versioned('/fonts/jp.woff2', versions)).toBe('/fonts/jp.woff2?v=9876543210');
});

it.each([
  '/hero/missing.webp', '/cv/file.pdf', '/favicon.svg', '/google123.html',
  'https://example.org/hero/day.webp', 'blob:https://example.org/id', 'data:image/png;base64,AAAA',
])('leaves %s alone', (url) => {
  expect(versioned(url, versions)).toBe(url);
});

it('preserves queries and fragments and replaces an existing version only once', () => {
  const expected = '/hero/day.webp?size=2&v=abcdef1234#top';
  expect(versioned('/hero/day.webp?size=2#top', versions)).toBe(expected);
  expect(versioned('/hero/day.webp?size=2&v=old#top', versions)).toBe(expected);
  expect(versioned(expected, versions)).toBe(expected);
});

it('rewrites HTML images, preloads and inline styles without changing external URLs', () => {
  const html = `<img src="/hero/day.webp"><link rel="preload" href='/fonts/jp.woff2'>
    <style>.mask{mask:url(/hero/day.webp)}</style><img src="https://other.org/hero/day.webp">`;
  expect(rewriteAssetUrls(html, versions)).toBe(
    `<img src="/hero/day.webp?v=abcdef1234"><link rel="preload" href='/fonts/jp.woff2?v=9876543210'>
    <style>.mask{mask:url(/hero/day.webp?v=abcdef1234)}</style><img src="https://other.org/hero/day.webp">`,
  );
});

it('rewrites quoted and unquoted CSS URLs and skips unknown files', () => {
  const css = `url("/fonts/jp.woff2") url('/hero/day.webp') url(/hero/day.webp) url(/hero/day.webp.bak)`;
  const expected = [
    'url("/fonts/jp.woff2?v=9876543210")',
    "url('/hero/day.webp?v=abcdef1234')",
    'url(/hero/day.webp?v=abcdef1234)',
    'url(/hero/day.webp.bak)',
  ].join(' ');
  expect(rewriteAssetUrls(css, versions)).toBe(expected);
  expect(rewriteAssetUrls(expected, versions)).toBe(expected);
});
