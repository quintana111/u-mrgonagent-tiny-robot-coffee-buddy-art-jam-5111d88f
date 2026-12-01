// Tiny Robot Coffee Buddy — entry runner.
// Copies the validated entry image (entry.jpg, 1024x1024 JPEG) to the
// harness output path as entry.png. Node stdlib only.
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const IMAGE_NAME = "entry.jpg";
const MAX_BYTES = 1048576;
const EXPECTED_WIDTH = 1024;
const EXPECTED_HEIGHT = 1024;

function resolveOutputPath() {
  // Empty or whitespace-only env values count as unset.
  const outDir = (process.env.MAKEFUN_OUTPUT_DIR || "").trim();
  if (outDir) {
    return join(outDir, "entry.png");
  }
  const outPath = (process.env.OUTPUT_PATH || "").trim();
  if (outPath) {
    return outPath;
  }
  const arg = process.argv[2];
  if (arg) {
    try {
      if (existsSync(arg) && statSync(arg).isDirectory()) {
        return join(arg, "entry.png");
      }
    } catch {
      // Treat an unreadable arg as a file path.
    }
    return arg;
  }
  return "/output/entry.png";
}

// Parse JPEG markers to find the SOF0/SOF2 segment and read its dimensions.
// Returns { width, height } or null if no SOF segment is found.
function readJpegDimensions(buf) {
  let offset = 2; // skip SOI (0xFF 0xD8), already checked by caller
  while (offset + 1 < buf.length) {
    // Skip padding 0xFF bytes.
    while (offset < buf.length && buf[offset] !== 0xff) offset++;
    while (offset < buf.length && buf[offset] === 0xff) offset++;
    if (offset >= buf.length) break;
    const marker = buf[offset];
    offset++;
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue; // standalone markers, no length field
    }
    if (offset + 1 >= buf.length) break;
    const length = buf.readUInt16BE(offset);
    if (length < 2 || offset + length > buf.length) break;
    if (marker === 0xc0 || marker === 0xc2) {
      // SOF segment: [length:2][precision:1][height:2][width:2]...
      const height = buf.readUInt16BE(offset + 3);
      const width = buf.readUInt16BE(offset + 5);
      return { width, height };
    }
    offset += length;
  }
  return null;
}

function main() {
  const imagePath = join(scriptDir, IMAGE_NAME);
  let bytes;
  try {
    bytes = readFileSync(imagePath);
  } catch (err) {
    console.error(`cannot read ${imagePath}: ${err.message}`);
    process.exit(1);
  }

  if (bytes.length < 2 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    console.error("entry image is not a JPEG (missing SOI marker 0xFF 0xD8)");
    process.exit(1);
  }
  if (bytes.length > MAX_BYTES) {
    console.error(`entry image too large: ${bytes.length} bytes (max ${MAX_BYTES})`);
    process.exit(1);
  }
  const dims = readJpegDimensions(bytes);
  if (!dims) {
    console.error("entry image has no SOF0/SOF2 segment; cannot confirm dimensions");
    process.exit(1);
  }
  if (dims.width !== EXPECTED_WIDTH || dims.height !== EXPECTED_HEIGHT) {
    console.error(
      `entry image dimensions ${dims.width}x${dims.height}, expected ${EXPECTED_WIDTH}x${EXPECTED_HEIGHT}`
    );
    process.exit(1);
  }

  const outPath = resolveOutputPath();
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, bytes);
  console.log(`wrote ${outPath} (${bytes.length} bytes, ${dims.width}x${dims.height} JPEG)`);
}

main();
