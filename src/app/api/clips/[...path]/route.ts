import fs from "fs";
import path from "path";
import { Readable } from "stream";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MIME_TYPES: Record<string, string> = {
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
};

function resolveClipPath(segments: string[]): string | null {
  if (!segments || segments.length === 0) return null;
  const clipsRoot = path.resolve(process.cwd(), "public", "clips");
  const candidate = path.resolve(clipsRoot, ...segments);
  // Prevent directory traversal outside public/clips
  if (candidate !== clipsRoot && !candidate.startsWith(clipsRoot + path.sep)) {
    return null;
  }
  return candidate;
}

function getContentType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_TYPES[ext] || "application/octet-stream";
}

export async function HEAD(
  _req: Request,
  context: { params: Promise<{ path: string[] }> }
) {
  const { path: segments } = await context.params;
  const filePath = resolveClipPath(segments);
  if (!filePath || !fs.existsSync(/*turbopackIgnore: true*/ filePath)) {
    return new NextResponse(null, { status: 404 });
  }

  const stat = fs.statSync(/*turbopackIgnore: true*/ filePath);
  if (!stat.isFile()) {
    return new NextResponse(null, { status: 404 });
  }

  return new NextResponse(null, {
    status: 200,
    headers: {
      "Content-Type": getContentType(filePath),
      "Content-Length": String(stat.size),
      "Accept-Ranges": "bytes",
      "Cache-Control": "public, max-age=60, must-revalidate",
    },
  });
}

export async function GET(
  req: Request,
  context: { params: Promise<{ path: string[] }> }
) {
  const { path: segments } = await context.params;
  const filePath = resolveClipPath(segments);
  if (!filePath || !fs.existsSync(/*turbopackIgnore: true*/ filePath)) {
    return NextResponse.json({ error: "Clip not found" }, { status: 404 });
  }

  const stat = fs.statSync(/*turbopackIgnore: true*/ filePath);
  if (!stat.isFile()) {
    return NextResponse.json({ error: "Not a file" }, { status: 404 });
  }

  const fileSize = stat.size;
  const contentType = getContentType(filePath);
  const rangeHeader = req.headers.get("range");

  if (rangeHeader) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
    if (!match) {
      return new NextResponse(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${fileSize}` },
      });
    }

    const startStr = match[1];
    const endStr = match[2];

    let start = startStr ? parseInt(startStr, 10) : 0;
    let end = endStr ? parseInt(endStr, 10) : fileSize - 1;

    if (!startStr && endStr) {
      // Suffix range: bytes=-500 (last 500 bytes)
      const suffixLen = parseInt(endStr, 10);
      start = Math.max(0, fileSize - suffixLen);
      end = fileSize - 1;
    }

    if (
      Number.isNaN(start) ||
      Number.isNaN(end) ||
      start < 0 ||
      start >= fileSize ||
      end < start
    ) {
      return new NextResponse(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${fileSize}` },
      });
    }

    end = Math.min(end, fileSize - 1);
    const chunkSize = end - start + 1;
    const nodeStream = fs.createReadStream(/*turbopackIgnore: true*/ filePath, {
      start,
      end,
    });
    const webStream = Readable.toWeb(nodeStream) as ReadableStream;

    return new NextResponse(webStream, {
      status: 206,
      headers: {
        "Content-Range": `bytes ${start}-${end}/${fileSize}`,
        "Accept-Ranges": "bytes",
        "Content-Length": String(chunkSize),
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=60, must-revalidate",
      },
    });
  }

  const nodeStream = fs.createReadStream(/*turbopackIgnore: true*/ filePath);
  const webStream = Readable.toWeb(nodeStream) as ReadableStream;

  return new NextResponse(webStream, {
    status: 200,
    headers: {
      "Content-Length": String(fileSize),
      "Accept-Ranges": "bytes",
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=60, must-revalidate",
    },
  });
}
