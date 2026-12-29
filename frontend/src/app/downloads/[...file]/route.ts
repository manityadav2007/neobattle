import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';

function getFilePath(fileParams: string[]): string | null {
  const fileName = fileParams.join('/');
  const root = path.resolve(process.cwd(), 'public', 'downloads');
  const resolved = path.resolve(root, fileName);

  // Strict canonical path containment check
  if (!resolved.startsWith(root + path.sep)) {
    return null;
  }

  if (!fs.existsSync(resolved)) {
    return null;
  }

  const stat = fs.statSync(resolved);
  if (stat.isDirectory()) {
    return null;
  }

  return resolved;
}

function createWebStreamFromFile(filePath: string): ReadableStream<Uint8Array> {
  const nodeStream = fs.createReadStream(filePath);
  return new ReadableStream<Uint8Array>({
    start(controller) {
      nodeStream.on('data', (chunk) => {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        controller.enqueue(new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength));
      });
      nodeStream.on('end', () => {
        controller.close();
      });
      nodeStream.on('error', (err) => {
        controller.error(err);
      });
    },
    cancel() {
      nodeStream.destroy();
    },
  });
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ file: string[] }> }
) {
  const { file } = await context.params;
  const filePath = getFilePath(file);

  if (!filePath) {
    return new NextResponse('File Not Found', {
      status: 404,
      headers: {
        'Content-Type': 'text/plain',
        'Cache-Control': 'no-store',
      },
    });
  }

  const stat = fs.statSync(filePath);
  const fileName = path.basename(filePath);
  const isApk = fileName.toLowerCase().endsWith('.apk');

  const headers: Record<string, string> = {
    'Content-Length': stat.size.toString(),
  };

  if (isApk) {
    headers['Content-Type'] = 'application/vnd.android.package-archive';
    headers['Content-Disposition'] = `attachment; filename="${fileName}"`;
  }

  return new NextResponse(createWebStreamFromFile(filePath), {
    status: 200,
    headers,
  });
}

export async function HEAD(
  _request: NextRequest,
  context: { params: Promise<{ file: string[] }> }
) {
  const { file } = await context.params;
  const filePath = getFilePath(file);

  if (!filePath) {
    return new NextResponse(null, {
      status: 404,
      headers: {
        'Content-Type': 'text/plain',
        'Cache-Control': 'no-store',
      },
    });
  }

  const stat = fs.statSync(filePath);
  const fileName = path.basename(filePath);
  const isApk = fileName.toLowerCase().endsWith('.apk');

  const headers: Record<string, string> = {
    'Content-Length': stat.size.toString(),
  };

  if (isApk) {
    headers['Content-Type'] = 'application/vnd.android.package-archive';
    headers['Content-Disposition'] = `attachment; filename="${fileName}"`;
  }

  return new NextResponse(null, {
    status: 200,
    headers,
  });
}
