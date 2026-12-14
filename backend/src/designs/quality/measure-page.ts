// Runs inside the page (Playwright's `page.evaluate`): it must reference nothing outside itself.
// The same measures as `auditScreen()` in `e2e/flows.ts` (overflow, tap targets, tiny text), which
// the e2e checks keep their own copy of: keep the two in step.

/** A platform part the design must leave visible: a CSS selector and its name in the report. */
export interface PlatformPart {
  name: string;
  selector: string;
}

/** What `measurePage()` finds on one page at one width. */
export interface PageMeasure {
  viewportWidth: number;
  scrollWidth: number;
  /** Elements sticking out of the viewport and not inside a scrolling or clipping box. */
  overflowing: { selector: string; left: number; right: number }[];
  /** Visible controls smaller than 44 × 44 px (links inside a sentence are exempt). */
  smallTargets: { selector: string; text: string; width: number; height: number }[];
  /** Visible text under 12 px. */
  tinyText: { selector: string; text: string; fontSize: number }[];
  /** Platform parts missing from the page or hidden by the design's CSS. */
  hiddenParts: string[];
}

export function measurePage(parts: PlatformPart[]): PageMeasure {
  const vw = window.innerWidth;
  const describeOne = (el: Element): string => {
    const id = el.id ? `#${el.id}` : '';
    const label = el.getAttribute('aria-label');
    const cls = typeof el.className === 'string' ? el.className.split(/\s+/).slice(0, 3) : [];
    return `${el.tagName.toLowerCase()}${id}${label ? `[aria-label="${label}"]` : ''}${
      cls.length && cls[0] ? `.${cls.join('.')}` : ''
    }`;
  };
  // An element with no id, label or class (a bare « a ») is named after its nearest ancestor that
  // has one, so the repair call can find it (step 43: « a (43 × 44 px) » alone was never fixed).
  const describe = (el: Element): string => {
    const own = describeOne(el);
    if (own !== el.tagName.toLowerCase()) return own;
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const named = describeOne(p);
      if (named !== p.tagName.toLowerCase()) return `${named} ${own}`;
    }
    return own;
  };
  const isShown = (el: Element): boolean => {
    if (el.closest('[aria-hidden="true"]')) return false; // honeypot, decorative
    const style = getComputedStyle(el);
    if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0)
      return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  /** Inside a box that scrolls or clips horizontally (a scrolling table, a slider…). */
  const isContained = (el: Element): boolean => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const ox = getComputedStyle(p).overflowX;
      if (ox === 'auto' || ox === 'scroll' || ox === 'hidden' || ox === 'clip') {
        const r = p.getBoundingClientRect();
        if (r.right <= vw + 1 && r.left >= -1) return true;
      }
    }
    return false;
  };
  const srOnly = (el: Element): boolean => {
    const r = el.getBoundingClientRect();
    return r.width <= 1 && r.height <= 1;
  };
  /** Shown, an ancestor neither transparent nor clipping it away, and on the page horizontally. */
  const isVisiblePart = (el: Element): boolean => {
    if (!isShown(el) || srOnly(el)) return false;
    for (let p = el.parentElement; p; p = p.parentElement) {
      if (Number(getComputedStyle(p).opacity) === 0) return false;
    }
    const r = el.getBoundingClientRect();
    return r.right > 0 && r.left < vw;
  };

  const overflowing: PageMeasure['overflowing'] = [];
  const flagged = new Set<Element>();
  for (const el of Array.from(document.body.querySelectorAll('*'))) {
    if (!isShown(el) || srOnly(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.right <= vw + 1 && r.left >= -1) continue;
    if (r.right <= 0) continue; // parked off-screen on the left (honeypot): no scrolling
    if (getComputedStyle(el).position === 'fixed' && r.left >= vw) continue; // off-canvas panel
    if (isContained(el)) continue;
    if (el.parentElement && flagged.has(el.parentElement)) {
      flagged.add(el);
      continue;
    }
    flagged.add(el);
    overflowing.push({
      selector: describe(el),
      left: Math.round(r.left),
      right: Math.round(r.right),
    });
  }

  const controls = document.body.querySelectorAll(
    'a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="tab"], [role="link"]',
  );
  const smallTargets: PageMeasure['smallTargets'] = [];
  for (const el of Array.from(controls)) {
    if (!isShown(el) || srOnly(el)) continue;
    // A checkbox or radio inside its label: the label is the target.
    const target =
      el instanceof HTMLInputElement &&
      (el.type === 'checkbox' || el.type === 'radio') &&
      el.closest('label')
        ? (el.closest('label') as Element)
        : el;
    // Links inside a sentence are exempt (WCAG 2.5.8 « inline »).
    if (el.tagName === 'A' && getComputedStyle(el).display === 'inline') continue;
    const r = target.getBoundingClientRect();
    if (r.width >= 44 && r.height >= 44) continue;
    smallTargets.push({
      selector: describe(el),
      text: (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 50),
      width: Math.round(r.width),
      height: Math.round(r.height),
    });
  }

  const tinyText: PageMeasure['tinyText'] = [];
  for (const el of Array.from(document.body.querySelectorAll('*'))) {
    const own = Array.from(el.childNodes)
      .filter((n) => n.nodeType === Node.TEXT_NODE)
      .map((n) => n.textContent?.trim() ?? '')
      .join(' ')
      .trim();
    if (!own || !isShown(el) || srOnly(el)) continue;
    const size = parseFloat(getComputedStyle(el).fontSize);
    if (size < 12)
      tinyText.push({ selector: describe(el), text: own.slice(0, 50), fontSize: size });
  }

  const hiddenParts = parts
    .filter(({ selector }) => !Array.from(document.querySelectorAll(selector)).some(isVisiblePart))
    .map(({ name }) => name);

  return {
    viewportWidth: vw,
    scrollWidth: document.documentElement.scrollWidth,
    overflowing,
    smallTargets,
    tinyText,
    hiddenParts,
  };
}
