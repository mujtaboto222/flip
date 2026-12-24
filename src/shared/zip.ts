// A minimal zip writer (stored, not compressed: photos are compressed already). Entries become Blob parts, so the
// browser can keep them on disk. No zip64, so callers start a new file well before 4 GB.
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
export function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]!) & 255]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export class Zip {
  private parts: Blob[] = [];
  private central: Uint8Array[] = [];
  size = 0;

  add(name: string, data: Uint8Array) {
    const n = new TextEncoder().encode(name), crc = crc32(data);
    // The fields both headers share: version, flags (UTF-8 names), method 0, time, date (1980-01-01), CRC, sizes, name length, extra length.
    const shared = (v: DataView, o: number) => {
      v.setUint16(o, 20, true); v.setUint16(o + 2, 0x800, true); v.setUint16(o + 8, 0x21, true);
      v.setUint32(o + 10, crc, true); v.setUint32(o + 14, data.length, true); v.setUint32(o + 18, data.length, true); v.setUint16(o + 22, n.length, true);
    };
    const local = new Uint8Array(30 + n.length), l = new DataView(local.buffer);
    l.setUint32(0, 0x04034b50, true); shared(l, 4); local.set(n, 30);
    const dir = new Uint8Array(46 + n.length), d = new DataView(dir.buffer);
    d.setUint32(0, 0x02014b50, true); d.setUint16(4, 20, true); shared(d, 6); d.setUint32(42, this.size, true); dir.set(n, 46);
    this.parts.push(new Blob([local as BlobPart, data as BlobPart]));
    this.central.push(dir);
    this.size += local.length + data.length;
  }

  blob(): Blob {
    const dirSize = this.central.reduce((s, c) => s + c.length, 0), end = new Uint8Array(22), e = new DataView(end.buffer);
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, this.central.length, true); e.setUint16(10, this.central.length, true);
    e.setUint32(12, dirSize, true); e.setUint32(16, this.size, true);
    return new Blob([...this.parts, ...this.central as BlobPart[], end], { type: 'application/zip' });
  }
}
