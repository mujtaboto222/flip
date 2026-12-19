# Synthetic test images (gradients, no patient content) carrying metadata that the pipeline must remove.
# Run: python3 tests/fixtures/make_images.py
import io, os, struct, zlib
from PIL import Image, PngImagePlugin

HERE = os.path.dirname(os.path.abspath(__file__))

def gradient(w, h):
    im = Image.new('RGB', (w, h))
    im.putdata([(x * 255 // w, y * 255 // h, 128) for y in range(h) for x in range(w)])
    return im

def exif(orientation):
    e = Image.Exif()
    e[0x010F] = 'SECRETCAM Make'          # Make
    e[0x0110] = 'Model X'                  # Model
    e[0x0112] = orientation               # Orientation
    e[0x0132] = '2026:01:02 03:04:05'      # DateTime
    gps = {1: 'N', 2: (24.0, 42.0, 0.0), 3: 'E', 4: (46.0, 43.0, 0.0)}
    e[0x8825] = gps
    return e

def save(name, data):
    with open(os.path.join(HERE, name), 'wb') as f: f.write(data)

im = gradient(120, 80)
xmp = b'<x:xmpmeta xmlns:x="adobe:ns:meta/">SECRETXMP</x:xmpmeta>'
buf = io.BytesIO(); im.save(buf, 'JPEG', quality=90, exif=exif(6), comment=b'SECRETCOMMENT', xmp=xmp)
save('exif-gps-rot6.jpg', buf.getvalue() + b'MotionPhoto_Data SECRETTRAILER' + b'\x00' * 64)

buf = io.BytesIO(); im.save(buf, 'JPEG', quality=90, progressive=True, exif=exif(1))
save('progressive-exif.jpg', buf.getvalue())

info = PngImagePlugin.PngInfo(); info.add_text('Author', 'SECRETAUTHOR'); info.add_itxt('Comment', 'SECRETITXT')
buf = io.BytesIO(); im.save(buf, 'PNG', pnginfo=info, exif=exif(1))
save('text-exif.png', buf.getvalue())
print('ok')
