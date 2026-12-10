import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";

export function readBuildCatalog(file, normalize) {
  const filename = file instanceof URL ? fileURLToPath(file) : file;
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(filename, "utf8").replace(/^\uFEFF/, ""));
  } catch (error) {
    throw new Error("Cannot read build catalog: " + filename, { cause: error });
  }
  if (!Array.isArray(parsed)) {
    throw new Error("Expected a JSON array in build catalog: " + filename);
  }
  const records = normalize(parsed);
  if (!records.length) {
    throw new Error("No valid records in build catalog: " + filename);
  }
  return records;
}

export function writeBuildOutput(file, contents) {
  const filename = file instanceof URL ? fileURLToPath(file) : file;
  if (fs.existsSync(filename) && fs.readFileSync(filename, "utf8") === contents) return;
  fs.mkdirSync(path.dirname(filename), { recursive: true });
  const temporary = filename + "." + randomUUID() + ".tmp";
  try {
    fs.writeFileSync(temporary, contents, { encoding: "utf8", flag: "wx" });
    fs.renameSync(temporary, filename);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}
