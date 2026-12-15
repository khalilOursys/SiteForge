import { readStorage, STORAGE_KEYS, writeStorage } from './storage';

/**
 * The Step 6 preview's formats (step 48, T096): « Grand écran » renders the page at a real PC
 * width and scales it down to the panel (decision `preview-pc-width`), « Tablette » fills the panel
 * (about 820 px on a 1280 px screen, under the templates' 992 px desktop breakpoint), « Mobile » is
 * a 390 px frame.
 */
export type PreviewDevice = 'large' | 'tablet' | 'mobile';

/** The width « Grand écran » renders the page at, before scaling it to the panel. */
export const PREVIEW_LARGE_WIDTH = 1440;

/**
 * The tab Step 6 opens on (decision `preview-default-device`), until one is chosen. On a builder
 * narrower than Tailwind's `sm` (640 px), « Grand écran » would scale the page to about a quarter,
 * so it opens on « Mobile » there.
 */
export const DEFAULT_PREVIEW_DEVICE: PreviewDevice = 'large';
const NARROW_SCREEN = '(max-width: 639.98px)';

export const PREVIEW_DEVICE_LABELS: Record<PreviewDevice, string> = {
  large: 'Grand écran',
  tablet: 'Tablette',
  mobile: 'Mobile',
};

const PREVIEW_DEVICES = Object.keys(PREVIEW_DEVICE_LABELS) as PreviewDevice[];

function isPreviewDevice(value: unknown): value is PreviewDevice {
  return typeof value === 'string' && (PREVIEW_DEVICES as string[]).includes(value);
}

/** The tab chosen last in this browser (decision `preview-device-memory`), else the default. */
export function loadPreviewDevice(): PreviewDevice {
  const saved = readStorage<unknown>(STORAGE_KEYS.previewDevice, null);
  if (isPreviewDevice(saved)) return saved;
  return window.matchMedia(NARROW_SCREEN).matches ? 'mobile' : DEFAULT_PREVIEW_DEVICE;
}

export function savePreviewDevice(device: PreviewDevice): void {
  writeStorage(STORAGE_KEYS.previewDevice, device);
}
