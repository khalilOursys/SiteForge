/**
 * The building blocks of the platform's e-mails (step 28): one list of blocks gives both the plain
 * text and a simple HTML version (inline styles only, a 600 px column, no image or tracking), so
 * the two never say different things.
 */
export type EmailBlock =
  | { kind: 'p'; text: string }
  /** A short bold line (a heading inside the e-mail). */
  | { kind: 'h'; text: string }
  /** A highlighted note (a refund to make, an expired link). */
  | { kind: 'note'; text: string }
  | { kind: 'button'; label: string; url: string }
  /** Label / value rows (order lines, totals, customer details). `strong` rows are bold. */
  | { kind: 'rows'; rows: { label: string; value: string; strong?: boolean }[] }
  /** Small grey print at the bottom. */
  | { kind: 'small'; text: string };

export interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Only http(s) links reach an e-mail. */
function safeUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null;
  } catch {
    return null;
  }
}

/** Keeps the text's line breaks in HTML. */
const htmlLines = (text: string) => escapeHtml(text).replace(/\r?\n/g, '<br>');

function blockText(block: EmailBlock): string {
  switch (block.kind) {
    case 'p':
    case 'small':
      return block.text;
    case 'h':
      return block.text.toUpperCase();
    case 'note':
      return `> ${block.text.replace(/\n/g, '\n> ')}`;
    case 'button': {
      const url = safeUrl(block.url);
      return url ? `${block.label} :\n${url}` : '';
    }
    case 'rows':
      return block.rows.map((row) => `${row.label} : ${row.value}`).join('\n');
  }
}

const FONT = 'font-family:Arial,Helvetica,sans-serif;color:#1f2933;';

function blockHtml(block: EmailBlock): string {
  switch (block.kind) {
    case 'p':
      return `<p style="${FONT}font-size:15px;line-height:1.5;margin:0 0 16px">${htmlLines(block.text)}</p>`;
    case 'h':
      return `<p style="${FONT}font-size:16px;font-weight:bold;margin:24px 0 8px">${htmlLines(block.text)}</p>`;
    case 'note':
      return `<p style="${FONT}font-size:15px;line-height:1.5;margin:0 0 16px;padding:12px 14px;background:#fff7e6;border-left:4px solid #d97706">${htmlLines(block.text)}</p>`;
    case 'small':
      return `<p style="${FONT}font-size:13px;line-height:1.5;color:#52606d;margin:24px 0 0">${htmlLines(block.text)}</p>`;
    case 'button': {
      const url = safeUrl(block.url);
      if (!url) return '';
      return `<p style="margin:8px 0 24px"><a href="${escapeHtml(url)}" style="${FONT}display:inline-block;background:#1f2933;color:#ffffff;font-size:15px;font-weight:bold;text-decoration:none;padding:12px 20px;border-radius:6px">${escapeHtml(block.label)}</a></p>`;
    }
    case 'rows': {
      const rows = block.rows
        .map((row) => {
          const weight = row.strong ? 'font-weight:bold;' : '';
          return `<tr><td style="${FONT}${weight}font-size:14px;padding:6px 12px 6px 0;border-bottom:1px solid #e4e7eb;vertical-align:top">${htmlLines(row.label)}</td><td style="${FONT}${weight}font-size:14px;padding:6px 0;border-bottom:1px solid #e4e7eb;text-align:right;white-space:nowrap;vertical-align:top">${htmlLines(row.value)}</td></tr>`;
        })
        .join('');
      return `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;margin:0 0 16px">${rows}</table>`;
    }
  }
}

export function renderEmail(subject: string, blocks: readonly EmailBlock[]): RenderedEmail {
  const text = `${blocks
    .map(blockText)
    .filter((part) => part !== '')
    .join('\n\n')}\n`;
  const html = `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:#f5f7fa">
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:#f5f7fa"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:600px;background:#ffffff;border-radius:8px"><tr><td style="padding:28px 24px">
${blocks.map(blockHtml).join('\n')}
</td></tr></table>
</td></tr></table>
</body></html>
`;
  return { subject, text, html };
}
