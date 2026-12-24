import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { crc32, Zip } from './zip';

describe('zip', () => {
  it('has the standard CRC', () => expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926));
  it('is read back by another program', async () => {
    const z = new Zip();
    z.add('data.json', new TextEncoder().encode('{"a":"عربي"}'));
    z.add('photos/1 é.bin', Uint8Array.from({ length: 5000 }, (_, i) => i & 255));
    const file = join(mkdtempSync(join(tmpdir(), 'zip-')), 't.zip');
    writeFileSync(file, new Uint8Array(await z.blob().arrayBuffer()));
    const out = execFileSync('python3', ['-I', '-X', 'utf8', '-c', 'import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);print(z.testzip(),[(i.filename,i.file_size) for i in z.infolist()],z.read("data.json").decode())', file], { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf8' } });
    expect(out.trim()).toBe(`None [('data.json', 16), ('photos/1 é.bin', 5000)] {"a":"عربي"}`);
  });
});
