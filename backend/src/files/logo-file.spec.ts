import { detectLogoKind, sanitizeSvg } from './logo-file';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46]);
const svg = (s: string) => Buffer.from(s, 'utf8');

describe('detectLogoKind', () => {
  it('recognises PNG and JPEG by their signature', () => {
    expect(detectLogoKind(PNG)).toBe('png');
    expect(detectLogoKind(JPG)).toBe('jpg');
  });

  it('recognises SVG text, with BOM, XML declaration or comment first', () => {
    expect(detectLogoKind(svg('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBe('svg');
    expect(
      detectLogoKind(svg('﻿<?xml version="1.0"?>\n<!-- Illustrator -->\n<svg viewBox="0 0 1 1"/>')),
    ).toBe('svg');
  });

  it('refuses text posing as an image, HTML, DOCTYPE and GIF', () => {
    expect(detectLogoKind(svg('Ceci n’est pas une image'))).toBeNull();
    expect(detectLogoKind(svg('<html><svg></svg></html>'))).toBeNull();
    expect(detectLogoKind(svg('<!DOCTYPE svg [<!ENTITY x "y">]><svg></svg>'))).toBeNull();
    expect(detectLogoKind(Buffer.from('GIF89a', 'ascii'))).toBeNull();
    expect(detectLogoKind(Buffer.alloc(0))).toBeNull();
  });
});

describe('sanitizeSvg', () => {
  const clean = (s: string) => sanitizeSvg(svg(s))?.toString('utf8') ?? null;

  it('keeps the drawing', () => {
    const out = clean(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><defs><style>.cls-1{fill:#8a4b2a}</style><linearGradient id="g"/></defs><circle cx="5" cy="5" r="4" fill="url(#g)"/><rect class="cls-1" width="2" height="2"/></svg>',
    );
    expect(out).toContain('<circle');
    expect(out).toContain('.cls-1{fill:#8a4b2a}');
    expect(out).toContain('class="cls-1"');
    expect(out).toContain('fill="url(#g)"');
    expect(out).toContain('viewBox="0 0 10 10"');
  });

  it('removes scripts, event handlers and foreignObject', () => {
    const out = clean(
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(2)</script><rect onclick="alert(3)" width="1" height="1"/><foreignObject><div>x</div></foreignObject></svg>',
    )!;
    expect(out).not.toMatch(/script|alert|onload|onclick|foreignObject/i);
    expect(out).toContain('<rect');
  });

  it('removes external references and javascript: links', () => {
    const out = clean(
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><image href="https://evil.example/x.png"/><use xlink:href="https://evil.example/s.svg#a"/><use href="#local"/><rect style="fill:url(https://evil.example/f)"/><rect fill="url(http://evil.example/p)"/><style>@import url(https://evil.example/c.css);</style><a href="javascript:alert(1)"><rect/></a></svg>',
    )!;
    expect(out).not.toMatch(/evil\.example|javascript:|@import/);
    // DOMPurify's SVG profile drops <use> altogether, local or not.
    expect(out).not.toContain('<use');
    expect(out).toContain('<rect');
  });

  it('adds the SVG namespace when missing and returns null when nothing is left', () => {
    expect(clean('<svg viewBox="0 0 1 1"><rect/></svg>')).toMatch(
      /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/,
    );
    expect(clean('<script>alert(1)</script>')).toBeNull();
  });
});
