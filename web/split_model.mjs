// Split the ONNX model into <=40 MB parts for static hosting; the browser reassembles them.
import { readFileSync, writeFileSync, readdirSync, unlinkSync } from "node:fs";
const src = process.argv[2];
const PART = 40 * 1024 * 1024;
const buf = readFileSync(src);
for (const f of readdirSync("public/model")) if (f.includes(".part")) unlinkSync(`public/model/${f}`);
const parts = [];
for (let i = 0, k = 0; i < buf.length; i += PART, k++) {
  const name = `backbone.onnx.part${k}`;
  writeFileSync(`public/model/${name}`, buf.subarray(i, i + PART));
  parts.push(name);
}
const name = src.split("/").pop();
writeFileSync("public/model/manifest.json", JSON.stringify({ name, bytes: buf.length, parts }, null, 1));
console.log(name, buf.length, parts);
