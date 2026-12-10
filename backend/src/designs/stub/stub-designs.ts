import { designContractSource, type SiteDesignFiles } from '@siteforge/shared';

// The stub's custom designs (step 37, T071, decisions `design-model`, `design-full`): used when
// `GEMINI_API_KEY` is unset or `SITE_GENERATOR=stub` (dev, the e2e tests). **Interim (part G)**:
// the neutral contract (`designContractSource()`, every block of both packs) under one plain CSS
// written for its bare markup, in three looks (fonts, shapes, surfaces), picked from the business
// name and the number of designs already made. Part H replaces them with three hand-made complete
// designs, unlike Lina and unlike each other. Nothing of the standard template is under them: only
// the platform's behaviour CSS (`platform.css`).

/** A look: its own `:root` variables (surfaces, fonts, shapes); colours come from the palette. */
export interface StubLook {
  id: string;
  root: string;
}

export const STUB_LOOKS: readonly StubLook[] = [
  {
    id: 'papier',
    root: `--sf-surface:#fbf7f0;--sf-surface-alt:#f3ece0;--sf-ink:#2a241d;--sf-ink-muted:#5e554a;--sf-line:#ddd2c2;--dz-font:Georgia,'Times New Roman',serif;--dz-radius:4px;--dz-gap:1.5rem;--dz-case:none;`,
  },
  {
    id: 'net',
    root: `--sf-surface:#ffffff;--sf-surface-alt:#f1f4f8;--sf-ink:#14202e;--sf-ink-muted:#4a5868;--sf-line:#d5dde6;--dz-font:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;--dz-radius:12px;--dz-gap:1.25rem;--dz-case:none;`,
  },
  {
    id: 'affiche',
    root: `--sf-surface:#f6f6f2;--sf-surface-alt:#e9e9e1;--sf-ink:#161616;--sf-ink-muted:#4b4b47;--sf-line:#cfcfc6;--dz-font:'Trebuchet MS',Verdana,sans-serif;--dz-radius:0px;--dz-gap:2rem;--dz-case:uppercase;`,
  },
];

/** The CSS of the contract's bare markup, through the look's variables and the palette. */
const BASE_CSS = `*,*::before,*::after{box-sizing:border-box;}
html{scroll-behavior:smooth;}
body{margin:0;font-family:var(--dz-font);font-size:1rem;line-height:1.6;color:var(--sf-ink);background:var(--sf-surface);overflow-x:hidden;}
img{display:block;max-width:100%;height:auto;}
svg{width:1.5rem;height:1.5rem;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round;}
svg.sf-ph{width:100%;height:auto;max-height:22rem;}
h1,h2,h3{line-height:1.2;margin:0 0 .75rem;text-transform:var(--dz-case);letter-spacing:.01em;}
h1{font-size:clamp(2rem,5vw,3.25rem);}
h2{font-size:clamp(1.5rem,3.5vw,2.25rem);}
h3{font-size:1.125rem;}
p{margin:0 0 1rem;}
a{color:var(--sf-ink);text-decoration-color:var(--sf-primary);text-underline-offset:3px;}
:focus-visible{outline:2px solid var(--sf-ink);outline-offset:3px;}
ul,ol{margin:0;padding:0;list-style:none;}
li>a,nav a,footer a,[data-sf-panel] a{display:inline-flex;align-items:center;min-height:44px;min-width:44px;}
button,summary{display:inline-flex;align-items:center;justify-content:center;gap:.5rem;min-height:44px;min-width:44px;padding:.5rem .75rem;font-family:inherit;font-size:inherit;color:var(--sf-ink);background:var(--sf-surface);border:1px solid var(--sf-line);border-radius:var(--dz-radius);cursor:pointer;}
input,select,textarea{min-height:44px;padding:.5rem .75rem;font-family:inherit;font-size:inherit;color:var(--sf-ink);background:var(--sf-surface);border:1px solid var(--sf-ink-muted);border-radius:var(--dz-radius);max-width:100%;}
label{display:inline-flex;align-items:center;gap:.5rem;min-height:44px;}
main>*,body>aside,footer{padding-inline:1.25rem;}
main>section,main>div{padding-block:2.5rem;}
main>section>*,main>div>*,footer>*{max-width:72rem;margin-inline:auto;}
body>aside{background:var(--sf-ink);color:var(--sf-surface);font-size:.875rem;}
body>aside p{margin:0;padding:.5rem 0;display:flex;flex-wrap:wrap;gap:1rem;justify-content:center;}
body>aside a{color:var(--sf-surface);}
header[data-sf=header]{position:sticky;top:0;z-index:40;display:flex;align-items:center;gap:.5rem;padding:.5rem .75rem;background:var(--sf-surface);border-bottom:1px solid var(--sf-line);}
header[data-sf=header].is-scrolled{box-shadow:0 4px 18px rgba(0,0,0,.08);}
header[data-sf=header]>a{flex:1 1 auto;min-width:0;margin-right:auto;font-weight:700;font-size:1.25rem;text-decoration:none;min-height:44px;display:inline-flex;align-items:center;}
header[data-sf=header]>a span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis;}
header[data-sf=header]>a img{max-height:3rem;width:auto;}
header[data-sf=header]>nav{display:none;}
header[data-sf=header]>nav>ul{display:flex;gap:var(--dz-gap);}
header[data-sf=header]>nav li{position:relative;display:flex;align-items:center;}
header[data-sf=header] a{text-decoration:none;}
header[data-sf=header] a[aria-current=page]{text-decoration:underline;text-decoration-color:var(--sf-primary);}
header[data-sf=header] [data-sf-panel]{position:absolute;top:100%;left:0;z-index:5;min-width:14rem;padding:.75rem 1rem;background:var(--sf-surface);border:1px solid var(--sf-line);border-radius:var(--dz-radius);}
header[data-sf=header]>div{display:flex;flex-shrink:0;align-items:center;gap:0;}
header[data-sf=header]>div a{display:inline-flex;align-items:center;justify-content:center;min-width:44px;min-height:44px;}
@media (min-width:992px){header[data-sf=header]{gap:1.5rem;padding-inline:1.25rem;}header[data-sf=header]>a{flex:0 1 auto;}header[data-sf=header]>nav{display:block;margin-left:auto;}header[data-sf=header]>button{display:none;}}
[data-sf=menu],[data-sf=drawer].is-active{background:rgba(0,0,0,.45);}
[data-sf=menu]>*,[data-sf=drawer].is-active>*{min-height:100%;width:min(24rem,88vw);padding:1.25rem;background:var(--sf-surface);display:flex;flex-direction:column;gap:.5rem;}
[data-sf=menu] li{border-bottom:1px solid var(--sf-line);}
[data-sf=menu] [data-sf=dropdown]{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;}
[data-sf=menu] [data-sf-panel]{width:100%;padding-left:1rem;}
main>div:first-child{background:var(--sf-surface-alt);text-align:center;}
nav[aria-label="Fil d’Ariane"] ol{display:flex;flex-wrap:wrap;justify-content:center;gap:.25rem .75rem;font-size:.9375rem;color:var(--sf-ink-muted);}
main section{padding-block:2.5rem;}
main section>p:first-child{color:var(--sf-ink-muted);font-size:.875rem;letter-spacing:.08em;text-transform:uppercase;}
main section ul{display:grid;gap:var(--dz-gap);}
@media (min-width:768px){main section ul{grid-template-columns:repeat(auto-fit,minmax(14rem,1fr));}}
main section ul>li{padding:1rem;background:var(--sf-surface-alt);border-radius:var(--dz-radius);}
section>a,section>div>a,[data-sf-tabpanel]>a,section [role=group] a,section>div:not([data-sf]) a:not(li a){display:inline-flex;align-items:center;justify-content:center;min-height:44px;margin:.5rem .5rem .5rem 0;padding:.5rem 1.25rem;color:var(--sf-on-primary);background:var(--sf-primary);border-radius:var(--dz-radius);text-decoration:none;font-weight:600;}
[data-sf=slider] [data-sf-track]{display:grid;grid-auto-flow:column;grid-auto-columns:85%;gap:var(--dz-gap);grid-template-columns:none;}
@media (min-width:768px){[data-sf=slider] [data-sf-track]{grid-auto-columns:calc((100% - 2 * var(--dz-gap)) / 3);}}
[data-sf-nav],[data-sf-dots]{display:flex;gap:.5rem;margin-block:.75rem;}
.sf-slider__dot{min-width:44px;min-height:44px;padding:0;}
.sf-slider__dot[aria-current=true]{background:var(--sf-ink);}
[data-sf=tabs] [role=tablist]{display:flex;flex-wrap:wrap;gap:.5rem;}
[role=tab][aria-selected=true]{border-color:var(--sf-ink);border-width:2px;}
details{border-bottom:1px solid var(--sf-line);}
summary{width:100%;justify-content:space-between;border:0;background:none;padding-inline:0;}
[data-sf=drawer]{margin-block:1rem;}
@media (min-width:992px){button[data-sf-open=sf-filterpanel],[data-sf=drawer] [data-sf-close]{display:none;}}
footer{margin-top:2rem;padding-block:2.5rem;background:var(--sf-surface-alt);border-top:1px solid var(--sf-line);}
footer>div,footer>nav{margin-bottom:1.5rem;}
footer ul{display:flex;flex-wrap:wrap;gap:0 1.25rem;}
footer h2{font-size:1rem;}
mark{background:var(--sf-surface-alt);color:var(--sf-ink);outline:1px dashed var(--sf-ink-muted);}
.sf-skip{padding:.75rem 1rem;background:var(--sf-ink);color:var(--sf-surface);}
.sf-toast{padding:1rem;background:var(--sf-ink);color:var(--sf-surface);border-radius:var(--dz-radius);}
.sf-alert{padding:.75rem 1rem;border:1px solid var(--sf-ink-muted);border-radius:var(--dz-radius);background:var(--sf-surface-alt);}
[aria-invalid=true]{border-color:#a3120f;box-shadow:0 0 0 1px #a3120f;}`;

/** FNV-1a, enough to spread names over the looks. */
function hash(text: string): number {
  let value = 0x811c9dc5;
  for (const char of text.trim().toLowerCase()) {
    value ^= char.codePointAt(0) ?? 0;
    value = Math.imul(value, 0x01000193) >>> 0;
  }
  return value;
}

/**
 * The stub's design number `index` (0 for the site's first) for a business: the looks in turn,
 * from a start set by the name, so each new request gives another one until they all came.
 */
export function stubDesign(businessName: string, index: number): SiteDesignFiles & { id: string } {
  const look = STUB_LOOKS[(hash(businessName) + index) % STUB_LOOKS.length];
  return {
    id: look.id,
    // `dz` on the body tells the stub's designs apart in the e2e tests (`e2e/design-tab.spec.ts`).
    html: designContractSource().replace(
      '<body data-theme="{{theme}}">',
      `<body class="dz dz--${look.id}" data-theme="{{theme}}">`,
    ),
    css: `:root{${look.root}}\n${BASE_CSS}`,
  };
}
