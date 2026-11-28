"""Generate the stage aperture app icon. Standard library only."""
import struct, math, zlib, pathlib
size = 512
data = bytearray()
for y in range(size):
    data.append(0)
    for x in range(size):
        dx, dy = x - 256, y - 256
        radius = math.hypot(dx, dy)
        ring = min(1, max(0, 16 - abs(radius - 151))) if dx < 100 or abs(dy) > 74 else 0
        dot = min(1, max(0, 42 - math.hypot(dx-100, dy)))
        mix = max(ring, dot)
        data.extend(round(a + (b-a)*mix) for a,b in zip((20,27,28),(221,239,206)))
        data.append(255)
def chunk(kind, payload):
    return struct.pack('>I', len(payload)) + kind + payload + struct.pack('>I', zlib.crc32(kind+payload))
png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR',struct.pack('>IIBBBBB',size,size,8,6,0,0,0)) + chunk(b'IDAT', zlib.compress(data,9)) + chunk(b'IEND', b'')
pathlib.Path('scripts/icon.png').write_bytes(png)
