import assert from "node:assert/strict";
import {readdirSync, readFileSync} from "node:fs";
import path from "node:path";
import {test} from "node:test";

const pages = (dir: string): string[] =>
  readdirSync(dir, {withFileTypes: true}).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    return entry.isDirectory() ? pages(file) : entry.name === "page.tsx" ? [file] : [];
  });

// A layout does not protect the pages under it: each page's data is sent to whoever asks for it directly.
test("every admin and stockist page checks who is asking before anything else", () => {
  const files = [...pages("app/mimin"), ...pages("app/stockist")];
  assert.ok(files.length > 20);
  const open = files.filter((file) => !/export default async function \w+\([^\n]*\{\r?\n {2}if \(await signedOut\(\)\) return null;/.test(readFileSync(file, "utf8")));
  assert.deepEqual(open, []);
});
