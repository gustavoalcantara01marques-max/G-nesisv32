# AUREN v28: arquivo PMTiles SIMULADO (Overture) para os testes da cidade 3D.
# Gera blocos vetoriais (MVT) com uma camada "building" de quadrados perto de um ponto, comprimidos em gzip,
# e um arquivo PMTiles v3 com diretório raiz. Não usa a internet.
import gzip, math, struct

def _varint(v):
    o = bytearray()
    while True:
        b = v & 127; v >>= 7
        if v: o.append(b | 128)
        else: o.append(b); return bytes(o)

def _key(f, w): return _varint((f << 3) | w)
def _ld(f, b): return _key(f, 2) + _varint(len(b)) + b
def _zz(n): return (n << 1) ^ (n >> 31)

def tile_id(z, x, y):
    acc = sum(4 ** t for t in range(z)); n = 2 ** z; d = 0; X, Y = x, y; s = n // 2
    while s >= 1:
        rx = 1 if X & s else 0; ry = 1 if Y & s else 0
        d += s * s * ((3 * rx) ^ ry)
        if ry == 0:
            if rx == 1: X, Y = s - 1 - X, s - 1 - Y
            X, Y = Y, X
        s //= 2
    return acc + d

def lonlat_tile(lon, lat, z):
    n = 2 ** z; x = (lon + 180) / 360 * n
    s = math.sin(math.radians(lat)); y = (0.5 - math.log((1 + s) / (1 - s)) / (4 * math.pi)) * n
    return x, y

def mvt(polys, ext=4096, height=None):
    # polys: lista de anéis em coordenadas do bloco (sem repetir o 1º ponto)
    feats = b''
    keys = [b'height', b'num_floors']; vals = []
    for i, ring in enumerate(polys):
        g = []; cx = cy = 0
        x0, y0 = ring[0]
        g.append((1 & 7) | (1 << 3)); g += [_zz(x0 - cx), _zz(y0 - cy)]; cx, cy = x0, y0
        g.append((2 & 7) | ((len(ring) - 1) << 3))
        for (x, y) in ring[1:]:
            g += [_zz(x - cx), _zz(y - cy)]; cx, cy = x, y
        g.append(7 | (1 << 3))
        geom = b''.join(_varint(v) for v in g)
        tags = b''
        if height is not None and i % 2 == 0:
            tags = _varint(0) + _varint(0)
        f = _key(1, 0) + _varint(i + 1) + (_ld(2, tags) if tags else b'') + _key(3, 0) + _varint(3) + _ld(4, geom)
        feats += _ld(2, f)
    layer = _key(15, 0) + _varint(2) + _ld(1, b'building') + feats + _ld(3, keys[0]) + _ld(3, keys[1])
    if height is not None:
        layer += _ld(4, _key(3, 1) + struct.pack('<d', float(height)))
    layer += _key(5, 0) + _varint(ext)
    return _ld(3, layer)

def build(lat, lon, n_buildings=12, z=14, spacing_m=25, size_m=10):
    # quadrados em grade perto de lat/lon; devolve os bytes do PMTiles
    kx = math.cos(math.radians(lat)) * 111320; ky = 110574
    tiles = {}
    k = 0
    side = int(math.ceil(math.sqrt(n_buildings)))
    for i in range(side):
        for j in range(side):
            if k >= n_buildings: break
            k += 1
            dx = (i - side / 2) * spacing_m + 40; dy = (j - side / 2) * spacing_m - 30
            corners = [(dx, dy), (dx + size_m, dy), (dx + size_m, dy + size_m), (dx, dy + size_m)]
            pts = [lonlat_tile(lon + cx / kx, lat + cy / ky, z) for cx, cy in corners]
            tx, ty = int(pts[0][0]), int(pts[0][1])
            ring = [(int(round((px - tx) * 4096)), int(round((py - ty) * 4096))) for px, py in pts]
            # anel no sentido do formato (área positiva em coordenadas do bloco, y para baixo)
            a = sum((ring[i2][0] * ring[(i2 + 1) % 4][1] - ring[(i2 + 1) % 4][0] * ring[i2][1]) for i2 in range(4))
            if a < 0: ring = ring[::-1]
            tiles.setdefault((tx, ty), []).append(ring)
    entries = []
    blobs = b''
    for (tx, ty), rings in sorted(tiles.items(), key=lambda kv: tile_id(z, kv[0][0], kv[0][1])):
        data = gzip.compress(mvt(rings, height=9.5))
        entries.append((tile_id(z, tx, ty), len(blobs), len(data))); blobs += data
    d = _varint(len(entries))
    last = 0
    for (tid, _, _) in entries: d += _varint(tid - last); last = tid
    for _ in entries: d += _varint(1)
    for (_, _, ln) in entries: d += _varint(ln)
    for (_, off, _) in entries: d += _varint(off + 1)
    root = gzip.compress(d)
    meta = gzip.compress(b'{}')
    H = 127
    root_o = H; meta_o = root_o + len(root); leaf_o = meta_o + len(meta); data_o = leaf_o
    hdr = b'PMTiles' + bytes([3])
    hdr += struct.pack('<QQQQQQQQ', root_o, len(root), meta_o, len(meta), leaf_o, 0, data_o, len(blobs))
    hdr += struct.pack('<QQQ', len(entries), len(entries), len(entries))
    hdr += bytes([1, 2, 2, 1, 0, z])
    hdr += struct.pack('<iiii', int((lon - 1) * 1e7), int((lat - 1) * 1e7), int((lon + 1) * 1e7), int((lat + 1) * 1e7))
    hdr += bytes([z]) + struct.pack('<ii', int(lon * 1e7), int(lat * 1e7))
    assert len(hdr) == 127, len(hdr)
    return hdr + root + meta + blobs

if __name__ == '__main__':
    import sys
    b = build(float(sys.argv[1]), float(sys.argv[2]))
    open(sys.argv[3], 'wb').write(b); print(len(b))
