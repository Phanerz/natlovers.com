// The Natlovers email frame: one quiet card, the original logo, plain readable type.
//
// Pure functions only (no database, no mail client), so the same code renders the real emails, the
// preview script and the tests. Table layout and inline styles throughout, because mail clients ignore
// most of modern CSS. One document model goes in; HTML and a plain-text twin come out.
//
// It is a sheet of recycled paper with a running stitch: the stitch closes every email and edges
// the button. Without pictures the sheet is simply plain paper-white.
// Emails use only system fonts.

import {addressLink, instagramUrl, whatsappLink} from "@/lib/studio-contact";
import type {EmailLang, emailStrings} from "@/lib/email-copy";

export type EmailStrings = (typeof emailStrings)[EmailLang];

export type EmailContact = {
  address?: string;
  email?: string;
  whatsapp?: {name: string; number: string}[];
  instagram?: string;
};

export type EmailOption = {label: string; value: string; hex?: string | null};

export type EmailItemCard = {
  name: string;
  quantityLabel: string;
  // An absolute https URL that serves a JPEG or PNG. Null shows the card without a photo.
  imageUrl?: string | null;
  options: EmailOption[];
  note?: string | null;
  price: string;
};

export type EmailBlock =
  | {type: "greeting"; text: string}
  | {type: "p"; text: string}
  | {type: "rows"; heading?: string; rows: {label: string; value: string; spaced?: boolean}[]}
  | {type: "items"; heading: string; items: EmailItemCard[]; photoNote?: string}
  | {type: "promise"; heading: string; lines: string[]}
  // The numbered progress line. `current` is the position of the step the piece is at now.
  | {type: "progress"; steps: string[]; current: number}
  | {type: "button"; label: string; url: string}
  | {type: "small"; text: string; link?: {label: string; url: string}};

export type EmailDocument = {
  lang: EmailLang;
  t: EmailStrings;
  subject: string;
  preheader: string;
  // The small line above the title, for example the order reference.
  label?: string;
  title: string;
  blocks: EmailBlock[];
  contact: EmailContact;
  // Where hosted images live, for example https://natlovers.com (no trailing slash).
  baseUrl: string;
  // Owner emails skip the customer contact block.
  compactFooter?: boolean;
};

export type RenderedEmail = {subject: string; html: string; text: string};

// ---------------------------------------------------------------------------
// Tokens
// ---------------------------------------------------------------------------

// Also the colour behind the paper picture (scripts/build-email-assets.ts). Change both together.
const CARD = "#fbfaf6";
const PAGE = "#e9e6de";
const NOTE = "#f8eed3";
const INK = "#1c2a21";
const SOFT = "#454b42";
const MUTED = "#62655a";
const STITCH = "#b9b09b";
const GREEN = "#012b15";

const SERIF = "Georgia,'Times New Roman',serif";
const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";

const bodyStyle = `font-family:${SANS};font-size:16px;line-height:26px;color:${SOFT};`;
const smallStyle = `font-family:${SANS};font-size:14px;line-height:22px;color:${MUTED};`;
const headingStyle = `font-family:${SANS};font-size:16px;line-height:24px;font-weight:600;color:${INK};`;
const dotted = `1px dotted ${STITCH}`;
// Every table shares one label column, so the whole email lines up.
const LABEL_WIDTH = "34%";

// ---------------------------------------------------------------------------
// Escaping and small helpers
// ---------------------------------------------------------------------------

// Every customer-supplied value (name, note, address) goes through this before it reaches HTML.
export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Text for the plain-text part: control characters out, nothing else changed (plain text has no markup).
export function plain(value: unknown): string {
  // eslint-disable-next-line no-control-regex
  return String(value ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").replace(/\r\n?/g, "\n");
}

// A subject is one line of ordinary text.
export function cleanSubject(value: string): string {
  return plain(value).replace(/\s+/g, " ").trim();
}

function multiline(value: string): string {
  return escapeHtml(plain(value)).replace(/\n/g, "<br>");
}

// Only web and mail links are ever written into an href.
export function safeUrl(value: string | null | undefined): string | null {
  const url = (value ?? "").trim();
  return /^(https?:\/\/|mailto:)[^\s"'<>]+$/i.test(url) ? url : null;
}

function safeHex(value: string | null | undefined): string | null {
  const hex = (value ?? "").trim();
  return /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(hex) ? hex : null;
}

function absolute(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/$/, "")}${path}`;
}

// ---------------------------------------------------------------------------
// Pieces
// ---------------------------------------------------------------------------

function img(src: string, alt: string, width: number, extra = ""): string {
  return `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" width="${width}" style="display:block;width:${width}px;max-width:100%;height:auto;border:0;outline:none;text-decoration:none;${extra}">`;
}

// What the customer chose, one dotted row each, with the swatches lined up at the right edge.
function optionRows(options: EmailOption[]): string {
  const cell = `padding:10px 0;border-top:${dotted};`;
  const rows = options
    .map((option) => {
      const hex = safeHex(option.hex);
      const dot = hex
        ? `<table role="presentation" align="right" cellpadding="0" cellspacing="0" border="0"><tr><td width="14" height="14" bgcolor="${hex}" style="width:14px;height:14px;background-color:${hex};border:1px solid #a89f8b;border-radius:8px;font-size:0;line-height:0;">&nbsp;</td></tr></table>`
        : "&nbsp;";
      return `<tr><td width="${LABEL_WIDTH}" valign="middle" style="width:${LABEL_WIDTH};${cell}padding-right:14px;${smallStyle}">${escapeHtml(option.label)}</td><td valign="middle" style="${cell}font-family:${SANS};font-size:15px;line-height:22px;color:${INK};word-break:break-word;">${escapeHtml(option.value)}</td><td width="28" align="right" valign="middle" style="width:28px;${cell}font-size:0;line-height:0;">${dot}</td></tr>`;
    })
    .join("");
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin-top:18px;border-bottom:${dotted};">${rows}</table>`;
}

// The customer's note, taped to the page like the "Make it yours" note on the site. The tape is two
// pictures, one above the note's edge and one below it, because mail apps cannot overlap things.
// Apps that ignore the tilt, Gmail among them, show the note straight.
function stickyNote(label: string, note: string, baseUrl: string): string {
  const tape = (half: "top" | "bottom") =>
    `<img src="${escapeHtml(absolute(baseUrl, `/email/tape-${half}.png`))}" alt="" width="112" height="14" style="display:block;width:112px;height:14px;border:0;margin:0 auto;">`;
  const edge = "1px solid #e6d7b0";
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:24px 0 24px 0;border-collapse:separate;transform:rotate(-0.5deg);">
    <tr><td align="center" style="font-size:0;line-height:0;">${tape("top")}</td></tr>
    <tr><td bgcolor="${NOTE}" style="background-color:${NOTE};border-left:${edge};border-right:${edge};border-bottom:${edge};border-radius:2px 2px 5px 5px;box-shadow:0 1px 2px rgba(60,45,15,0.12),0 12px 18px -12px rgba(60,45,15,0.45);">
      <div style="font-size:0;line-height:0;text-align:center;">${tape("bottom")}</div>
      <div style="padding:8px 22px 22px 22px;"><div style="font-family:${SANS};font-size:14px;line-height:20px;color:#6b5c38;">${escapeHtml(label)}</div><div style="margin-top:4px;font-family:${SERIF};font-size:18px;line-height:28px;color:#2b241a;word-break:break-word;overflow-wrap:anywhere;">${multiline(note)}</div></div>
    </td></tr>
  </table>`;
}

function itemCard(item: EmailItemCard, t: EmailStrings, baseUrl: string): string {
  const photo = item.imageUrl && safeUrl(item.imageUrl)
    ? `<td class="nl-photo" width="156" valign="middle" style="width:156px;padding-right:20px;"><img class="nl-photo-img" src="${escapeHtml(item.imageUrl)}" alt="${escapeHtml(item.name)}" width="156" style="display:block;width:156px;max-width:100%;height:auto;border:0;border-radius:4px;"></td>`
    : "";
  const note = item.note?.trim() ? stickyNote(t.yourNote, item.note.trim(), baseUrl) : "";
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin-top:16px;"><tr><td>
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr>${photo}<td valign="middle">
      <div style="font-family:${SERIF};font-size:21px;line-height:27px;color:${GREEN};">${escapeHtml(item.name)}</div>
      <div style="margin-top:5px;font-family:${SANS};font-size:18px;line-height:25px;font-weight:600;color:${INK};">${escapeHtml(item.price)}</div>
      <div style="font-family:${SANS};font-size:15px;line-height:23px;color:${INK};">${escapeHtml(item.quantityLabel)}</div>
    </td></tr></table>
    ${item.options.length ? optionRows(item.options) : ""}
    ${note}
  </td></tr></table>`;
}

function button(label: string, url: string): string {
  const href = safeUrl(url);
  if (!href) return "";
  const text = escapeHtml(label);
  const link = escapeHtml(href);
  // The VML block gives Outlook a real rounded button; every other client uses the padded link.
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" class="nl-button" style="margin:32px 0 0 0;"><tr><td align="center" bgcolor="${GREEN}" style="background-color:${GREEN};border-radius:6px;padding:4px;">
    <!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" href="${link}" style="height:48px;v-text-anchor:middle;width:220px;" arcsize="12%" stroke="f" fillcolor="${GREEN}"><w:anchorlock xmlns:w="urn:schemas-microsoft-com:office:word"/><center style="color:${CARD};font-family:Arial,sans-serif;font-size:15px;font-weight:bold;">${text}</center></v:roundrect><![endif]-->
    <!--[if !mso]><!--><a href="${link}" style="display:block;padding:13px 32px;border:1px dashed #7f9a88;border-radius:4px;font-family:${SANS};font-size:16px;line-height:22px;font-weight:600;color:${CARD};text-align:center;text-decoration:none;">${text}</a><!--<![endif]-->
  </td></tr></table>`;
}

function rowsTable(heading: string | undefined, rows: {label: string; value: string; spaced?: boolean}[]): string {
  const cell = `padding:10px 0;border-top:${dotted};`;
  const body = rows
    .map(
      (row) =>
        `<tr><td width="${LABEL_WIDTH}" valign="middle" style="width:${LABEL_WIDTH};${cell}padding-right:14px;${smallStyle}">${escapeHtml(row.label)}</td><td valign="middle" style="${cell}font-family:${SANS};font-size:15px;line-height:22px;color:${INK};${row.spaced ? "font-weight:600;letter-spacing:0.04em;" : ""}word-break:break-word;">${multiline(row.value)}</td></tr>`
    )
    .join("");
  return `${heading ? `<div style="margin:28px 0 10px 0;${headingStyle}">${escapeHtml(heading)}</div>` : ""}<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin-top:${heading ? "0" : "24px"};border-bottom:${dotted};">${body}</table>`;
}

function promise(heading: string, lines: string[], doc: EmailDocument): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:30px;"><tr><td valign="middle" style="padding-right:9px;">${img(absolute(doc.baseUrl, "/email/truck.png"), "", 28)}</td><td valign="middle" style="${headingStyle}">${escapeHtml(heading)}</td></tr></table>${lines
    .map((line) => `<div style="margin-top:6px;${bodyStyle}">${multiline(line)}</div>`)
    .join("")}`;
}

// Numbered steps joined by a thread: ticked when done, filled for where the piece is now.
function progress(steps: string[], current: number): string {
  const width = `${Math.floor(100 / steps.length)}%`;
  const thread = (shown: boolean, sewn: boolean) =>
    `<td valign="middle" style="font-size:0;line-height:0;">${shown ? `<div style="border-top:2px solid ${sewn ? GREEN : STITCH};font-size:0;line-height:0;">&nbsp;</div>` : "&nbsp;"}</td>`;
  const cells = steps
    .map((step, index) => {
      const reached = index <= current;
      const colours = reached ? `background-color:${GREEN};border:2px solid ${GREEN};color:${CARD};` : `border:2px solid ${STITCH};color:${MUTED};`;
      const mark = `<td width="32" style="width:32px;"><div style="width:28px;height:28px;border-radius:16px;${colours}font-family:${SANS};font-size:14px;line-height:28px;font-weight:600;text-align:center;">${index < current ? "&#10003;" : index + 1}</div></td>`;
      const text = index === current ? `color:${GREEN};font-weight:700;` : `color:${reached ? INK : MUTED};`;
      return `<td width="${width}" align="center" valign="top" style="width:${width};"><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="table-layout:fixed;"><tr>${thread(index > 0, reached)}${mark}${thread(index < steps.length - 1, index < current)}</tr></table><div style="padding:8px 2px 0 2px;font-family:${SANS};font-size:13px;line-height:18px;text-align:center;${text}">${escapeHtml(step)}</div></td>`;
    })
    .join("");
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:28px 0 6px 0;table-layout:fixed;"><tr>${cells}</tr></table>`;
}

type ContactLink = {text: string; href: string};

// One labelled entry per way to reach the studio. Anything missing is simply left out.
function contactLines(contact: EmailContact, t: EmailStrings): {label: string; links: ContactLink[]}[] {
  const lines: {label: string; links: ContactLink[]}[] = [];
  const numbers = (contact.whatsapp ?? []).filter((entry) => entry.number?.trim());
  if (numbers.length) {
    lines.push({label: t.contactWhatsApp, links: numbers.map((entry) => ({text: `${entry.number.trim()}${entry.name ? ` (${entry.name})` : ""}`, href: whatsappLink(entry.number)}))});
  }
  if (contact.email?.trim()) lines.push({label: t.contactEmail, links: [{text: contact.email.trim(), href: `mailto:${contact.email.trim()}`}]});
  const instagram = instagramUrl(contact.instagram);
  if (instagram) lines.push({label: t.contactInstagram, links: [{text: `@${instagram.replace(/^https:\/\/(www\.)?instagram\.com\//i, "").replace(/\/.*$/, "")}`, href: instagram}]});
  if (contact.address?.trim()) lines.push({label: t.contactAddress, links: [{text: contact.address.trim(), href: addressLink(contact.address)}]});
  return lines;
}

function logo(doc: EmailDocument, width: number): string {
  return img(absolute(doc.baseUrl, "/email/logo-natlovers.png"), "Natlovers by Anita Yan", width);
}

function copyright(t: EmailStrings): string {
  return t.copyright(new Date().getFullYear());
}

function signature(doc: EmailDocument): string {
  const lines = doc.compactFooter ? [] : contactLines(doc.contact, doc.t);
  const contactHtml = lines
    .map(({label, links}) => {
      const list = links
        .filter((link) => safeUrl(link.href))
        .map((link) => `<a href="${escapeHtml(link.href)}" target="_blank" style="display:block;padding:3px 0;color:${GREEN};text-decoration:underline;">${escapeHtml(link.text)}</a>`)
        .join("");
      return `<tr><td width="${LABEL_WIDTH}" valign="top" style="width:${LABEL_WIDTH};padding:3px 14px 3px 0;${smallStyle}">${escapeHtml(label)}</td><td valign="top" style="${smallStyle}">${list}</td></tr>`;
    })
    .join("");
  return `<div style="margin-top:38px;border-top:2px dashed ${STITCH};font-size:0;line-height:0;">&nbsp;</div>
    <div style="padding-top:22px;">${logo(doc, 116)}</div>
    ${contactHtml ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin-top:14px;">${contactHtml}</table>` : ""}
    <div style="margin-top:16px;font-family:${SANS};font-size:12px;line-height:18px;color:${MUTED};">${escapeHtml(copyright(doc.t))}</div>`;
}

function renderBlock(block: EmailBlock, doc: EmailDocument): string {
  switch (block.type) {
    case "greeting":
      return `<p style="margin:0 0 12px 0;${bodyStyle}color:${INK};">${escapeHtml(block.text)}</p>`;
    case "p":
      return `<p style="margin:0 0 14px 0;${bodyStyle}">${multiline(block.text)}</p>`;
    case "rows":
      return rowsTable(block.heading, block.rows);
    case "items": {
      const cards = block.items.map((item) => itemCard(item, doc.t, doc.baseUrl)).join("");
      const caption = block.photoNote ? `<p style="margin:14px 0 0 0;font-family:${SANS};font-size:13px;line-height:20px;color:${MUTED};">${escapeHtml(block.photoNote)}</p>` : "";
      return `<div style="margin-top:28px;${headingStyle}">${escapeHtml(block.heading)}</div>${cards}${caption}`;
    }
    case "promise":
      return promise(block.heading, block.lines, doc);
    case "progress":
      return progress(block.steps, block.current);
    case "button":
      return button(block.label, block.url);
    case "small": {
      const href = block.link ? safeUrl(block.link.url) : null;
      const link = block.link && href ? ` <a href="${escapeHtml(href)}" style="color:${SOFT};text-decoration:underline;">${escapeHtml(block.link.label)}</a>` : "";
      return `<p style="margin:20px 0 0 0;${smallStyle}">${multiline(block.text)}${link}</p>`;
    }
  }
}

// ---------------------------------------------------------------------------
// The document
// ---------------------------------------------------------------------------

export function renderEmail(doc: EmailDocument): RenderedEmail {
  const subject = cleanSubject(doc.subject);
  const body = doc.blocks.map((block) => renderBlock(block, doc)).join("\n");
  const paper = escapeHtml(absolute(doc.baseUrl, "/email/paper-recycled.jpg"));
  // The preheader is the grey line beside the subject. The padding stops the body text leaking into it.
  const preheader = `<div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">${escapeHtml(doc.preheader)}${"&#847;&zwnj;&nbsp;".repeat(40)}</div>`;

  const html = `<!doctype html>
<html lang="${doc.lang}" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<meta name="x-apple-disable-message-reformatting">
<meta name="format-detection" content="telephone=no, date=no, address=no, email=no">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(subject)}</title>
<!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]-->
<style>
  body, table, td, a { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
  table, td { mso-table-lspace: 0; mso-table-rspace: 0; }
  img { -ms-interpolation-mode: bicubic; }
  @media only screen and (max-width: 620px) {
    .nl-outer { padding: 10px 8px !important; }
    .nl-pad { padding: 28px 22px 30px 22px !important; }
    .nl-title { font-size: 26px !important; line-height: 33px !important; }
    .nl-photo { width: 124px !important; padding-right: 16px !important; }
    .nl-photo-img { width: 124px !important; }
    .nl-button { width: 100% !important; }
  }
</style>
</head>
<body bgcolor="${PAGE}" style="margin:0;padding:0;background-color:${PAGE};">
${preheader}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${PAGE}" style="background-color:${PAGE};">
<tr><td class="nl-outer" align="center" style="padding:32px 12px;">
  <!--[if mso]><table role="presentation" width="560" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
  <table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" bgcolor="${CARD}" background="${paper}" style="width:100%;max-width:560px;background-color:${CARD};background-image:url('${paper}');background-size:480px 480px;border:1px solid #d9d5c9;border-radius:4px;">
    <tr><td class="nl-pad" align="left" style="padding:40px 44px 38px 44px;">
      ${logo(doc, 176)}
      ${doc.label ? `<div style="margin-top:34px;${smallStyle}">${escapeHtml(doc.label)}</div>` : ""}
      <h1 class="nl-title" style="margin:${doc.label ? "4px" : "34px"} 0 18px 0;font-family:${SERIF};font-weight:400;font-size:29px;line-height:37px;color:${GREEN};">${escapeHtml(doc.title)}</h1>
      ${body}
      ${signature(doc)}
    </td></tr>
  </table>
  <!--[if mso]></td></tr></table><![endif]-->
</td></tr>
</table>
</body>
</html>`;

  return {subject, html, text: renderText(doc)};
}

// ---------------------------------------------------------------------------
// The plain-text twin
// ---------------------------------------------------------------------------

function renderText(doc: EmailDocument): string {
  const {t} = doc;
  const out: string[] = [...(doc.label ? [plain(doc.label)] : []), plain(doc.title), ""];
  for (const block of doc.blocks) {
    switch (block.type) {
      case "greeting":
      case "p":
        out.push(plain(block.text), "");
        break;
      case "rows":
        if (block.heading) out.push(plain(block.heading));
        for (const row of block.rows) out.push(`${plain(row.label)}: ${plain(row.value)}`);
        out.push("");
        break;
      case "items":
        out.push(plain(block.heading), "");
        for (const item of block.items) {
          out.push(`${plain(item.name)} (${plain(item.quantityLabel)})`);
          for (const option of item.options) out.push(`  ${plain(option.label)}: ${plain(option.value)}`);
          if (item.note?.trim()) out.push(`  ${plain(t.yourNote)}: ${plain(item.note.trim())}`);
          out.push(`  ${plain(t.price)}: ${plain(item.price)}`, "");
        }
        if (block.photoNote) out.push(plain(block.photoNote), "");
        break;
      case "promise":
        out.push(plain(block.heading), ...block.lines.map(plain), "");
        break;
      case "progress":
        out.push(block.steps.map((step, index) => (index === block.current ? `[${plain(step)}]` : plain(step))).join(" > "), "");
        break;
      case "button":
        if (safeUrl(block.url)) out.push(`${plain(block.label)}: ${block.url}`, "");
        break;
      case "small":
        out.push(plain(block.text) + (block.link && safeUrl(block.link.url) ? ` ${plain(block.link.label)}: ${block.link.url}` : ""), "");
        break;
    }
  }
  out.push("--", "Natlovers by Anita Yan");
  if (!doc.compactFooter) for (const {label, links} of contactLines(doc.contact, t)) for (const link of links) out.push(`${plain(label)}: ${plain(link.text)}${link.href.startsWith("mailto:") ? "" : ` ${link.href}`}`);
  out.push("", plain(copyright(t)));
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}
