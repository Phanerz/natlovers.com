// Builds the hosted logo for the emails, at 3x. Gmail blocks SVG and base64 images, so emails need a
// real PNG file on the site. Run once with: npx tsx scripts/build-email-assets.ts
// It is the original logo, trimmed and never redrawn. The card colour sits behind it because some mail
// apps darken the card in dark mode, where dark green on nothing would disappear.
// logo.png, tape.png and paper.png stay in public/email/ only for emails sent before this design.
import path from "node:path";
import sharp from "sharp";

const dir = path.join(process.cwd(), "public", "email");
// CARD in lib/email-layout.ts.
const CARD = "#fbf8f1";

async function main() {
  const trimmed = await sharp(path.join(dir, "NATLOVERS® Logo by Anita Yan.png")).trim({threshold: 10}).toBuffer();
  await sharp(trimmed)
    .flatten({background: CARD})
    .resize({width: 528})
    .png({compressionLevel: 9})
    .toFile(path.join(dir, "logo-by-anita-yan.png"));
  console.log("Wrote logo-by-anita-yan.png to public/email/");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
