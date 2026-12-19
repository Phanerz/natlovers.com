// Builds the hosted email pictures in public/email/. Gmail blocks SVG and base64 images, so emails need
// real files on the site. Run once with: npx tsx scripts/build-email-assets.ts
//   logo-natlovers.png   the original logo, trimmed and never redrawn
//   truck.png            the delivery icon
//   tape-top.png, tape-bottom.png   the strip of tape on the customer's note, cut in half because mail
//                        apps cannot overlap things: one half sits above the note's edge, one below it
//   paper-recycled.jpg   a seamless sheet of near-white recycled paper; the card colour stands in without it
// The logo and icon are transparent with a soft paper-coloured glow: invisible on the paper, and it keeps
// them readable in mail apps that darken the card.
// The other files in public/email/ stay only for emails sent before this design.
import path from "node:path";
import sharp from "sharp";

const dir = path.join(process.cwd(), "public", "email");
// CARD in lib/email-layout.ts.
const CARD = {r: 251, g: 250, b: 246};

async function withGlow(art: Buffer, pad: number, file: string) {
  const padded = await sharp(art).extend({top: pad, bottom: pad, left: pad, right: pad, background: {r: 0, g: 0, b: 0, alpha: 0}}).png().toBuffer();
  const {width = 0, height = 0} = await sharp(padded).metadata();
  const spread = await sharp(padded).extractChannel("alpha").blur(pad / 2).linear(30, -60).toColourspace("b-w").png().toBuffer();
  const mask = await sharp(spread).blur(0.8).toColourspace("b-w").raw().toBuffer();
  const glow = await sharp({create: {width, height, channels: 3, background: CARD}}).joinChannel(mask, {raw: {width, height, channels: 1}}).png().toBuffer();
  await sharp(glow).composite([{input: padded}]).png({compressionLevel: 9}).toFile(path.join(dir, file));
}

async function paper() {
  const size = 480;
  let seed = 1998;
  const next = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };
  // Everything is drawn on a 3 x 3 sheet and the middle tile is kept, so the edges meet.
  const noise = async (amount: number, blur: number) => {
    const raw = Buffer.alloc(size * size, 0).map(() => Math.round(128 + (next() - 0.5) * amount));
    const tile = await sharp(raw, {raw: {width: size, height: size, channels: 1}}).png().toBuffer();
    const sheet = await sharp({create: {width: size * 3, height: size * 3, channels: 3, background: "#808080"}}).composite([{input: tile, tile: true, gravity: "northwest"}]).png().toBuffer();
    const soft = await sharp(sheet).blur(blur).png().toBuffer();
    return sharp(soft).extract({left: size, top: size, width: size, height: size}).greyscale().raw().toBuffer();
  };
  const [grain, mottle] = [await noise(90, 0.7), await noise(255, 7)];
  const pixels = Buffer.alloc(size * size * 3);
  for (let i = 0; i < size * size; i += 1) {
    const shade = (grain[i] - 128) * 0.16 + (mottle[i] - 128) * 0.32;
    [CARD.r, CARD.g, CARD.b].forEach((value, c) => (pixels[i * 3 + c] = Math.max(0, Math.min(255, Math.round(value + shade)))));
  }
  let fibres = "";
  for (let i = 0; i < 30; i += 1) {
    const [x, y, turn, length] = [next() * size, next() * size, next() * Math.PI * 2, 5 + next() * 15];
    const [dx, dy, bend] = [Math.cos(turn) * length, Math.sin(turn) * length, (next() - 0.5) * 9];
    const colour = ["#8d7c5f", "#a39a86", "#6f7a68"][i % 3];
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
      fibres += `<path d="M${x + ox} ${y + oy}q${dx / 2 + bend} ${dy / 2 - bend} ${dx} ${dy}" stroke="${colour}" stroke-width="${(0.5 + (i % 4) * 0.15).toFixed(2)}" opacity="${(0.1 + (i % 5) * 0.03).toFixed(2)}" fill="none" stroke-linecap="round"/>`;
    }
  }
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">${fibres}</svg>`);
  await sharp(pixels, {raw: {width: size, height: size, channels: 3}}).composite([{input: svg}]).jpeg({quality: 82, chromaSubsampling: "4:4:4"}).toFile(path.join(dir, "paper-recycled.jpg"));
}

async function main() {
  const trimmed = await sharp(path.join(dir, "NATLOVERS® Logo by Anita Yan.png")).trim({threshold: 10}).toBuffer();
  await withGlow(await sharp(trimmed).resize({width: 528}).png().toBuffer(), 6, "logo-natlovers.png");
  const truck = `<svg xmlns="http://www.w3.org/2000/svg" width="84" height="84" viewBox="0 0 24 24" fill="none" stroke="#012b15" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M14 17.5V6.5a1 1 0 0 0-1-1H3a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h1.8M14 9.5h4l3.6 4.2c.3.3.4.6.4 1v1.8a1 1 0 0 1-1 1h-1.2M9.2 17.5h5.6"/><circle cx="7" cy="17.5" r="2.2"/><circle cx="17" cy="17.5" r="2.2"/></svg>`;
  await withGlow(await sharp(Buffer.from(truck)).trim().png().toBuffer(), 5, "truck.png");
  // The tape from the "Make it yours" note on the site (.pdp-customise::before), a shade deeper. Shown at 112 x 28.
  const tape = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="336" height="84" viewBox="0 0 336 84">
    <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#dfcd9f"/><stop offset="1" stop-color="#cfba86"/></linearGradient></defs>
    <g transform="rotate(1.5 168 42)"><polygon fill="url(#g)" fill-opacity="0.9" points="10,8 326,8 332,20 323,34 332,48 326,76 10,76 4,62 13,47 4,32"/>
    <path d="M14 22H322M14 61H322" stroke="#fff" stroke-opacity="0.28" stroke-width="2"/></g></svg>`)).png().toBuffer();
  await sharp(tape).extract({left: 0, top: 0, width: 336, height: 42}).png().toFile(path.join(dir, "tape-top.png"));
  await sharp(tape).extract({left: 0, top: 42, width: 336, height: 42}).png().toFile(path.join(dir, "tape-bottom.png"));
  await paper();
  console.log("Wrote logo-natlovers.png, truck.png, the tape and paper-recycled.jpg to public/email/");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
