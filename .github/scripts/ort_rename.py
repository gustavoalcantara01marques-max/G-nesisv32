"""
Dá outro nome ao motor do ONNX Runtime usado pela escuta da palavra "AUREN".

A voz nativa (sherpa-onnx) já traz um libonnxruntime.so de outra versão. As duas bibliotecas têm o
mesmo nome, e no APK só cabe uma: a ponte Java da escuta (libonnxruntime4j_jni.so) acabava ligada ao
motor errado ("cannot locate symbol OrtGetApiBase"). Aqui o motor da escuta passa a se chamar
libortwakeword.so (mesmo número de letras, então o arquivo não muda de tamanho nem de estrutura) e a
ponte passa a procurar esse nome.

uso: python3 ort_rename.py <libonnxruntime.so> <libonnxruntime4j_jni.so>
     (o primeiro arquivo é alterado no lugar; renomeie-o depois para libortwakeword.so)
"""
import struct
import sys

OLD = b"libonnxruntime.so"
NEW = b"libortwakeword.so"
assert len(OLD) == len(NEW)


def elf_hash(name: bytes) -> int:
    h = 0
    for c in name:
        h = ((h << 4) + c) & 0xFFFFFFFF
        g = h & 0xF0000000
        if g:
            h ^= g >> 24
        h &= ~g & 0xFFFFFFFF
    return h


def sections(b: bytes):
    if b[:4] != b"\x7fELF" or b[4] != 2 or b[5] != 1:
        raise SystemExit("não é uma biblioteca ELF de 64 bits little-endian")
    shoff = struct.unpack_from("<Q", b, 0x28)[0]
    shentsize, shnum = struct.unpack_from("<HH", b, 0x3A)
    out = []
    for i in range(shnum):
        o = shoff + i * shentsize
        name, typ, flags, addr, off, size, link, info, align, entsize = struct.unpack_from("<IIQQQQIIQQ", b, o)
        out.append({"type": typ, "off": off, "size": size, "link": link, "info": info})
    return out


def dynstr_range(b: bytes):
    """faixa do .dynstr (seção ligada ao .dynamic)"""
    sh = sections(b)
    for s in sh:
        if s["type"] == 6:  # SHT_DYNAMIC
            d = sh[s["link"]]
            return d["off"], d["off"] + d["size"], sh
    raise SystemExit("biblioteca sem .dynamic")


def rename(path: str, must: bool) -> int:
    b = bytearray(open(path, "rb").read())
    a, z, sh = dynstr_range(b)
    n = 0
    i = b.find(b"\x00" + OLD + b"\x00", a - 1, z)
    while i >= 0:
        b[i + 1:i + 1 + len(OLD)] = NEW
        n += 1
        i = b.find(b"\x00" + OLD + b"\x00", i + 1, z)
    # definição de versão "base" (o próprio nome da biblioteca): corrige o hash do nome
    for s in sh:
        if s["type"] == 0x6FFFFFFD:  # SHT_GNU_verdef
            o, cnt = s["off"], s["info"]
            for _ in range(cnt):
                ver, flags, ndx, vcnt, vhash, vaux, vnext = struct.unpack_from("<HHHHIII", b, o)
                if flags & 1:  # VER_FLG_BASE
                    vda_name = struct.unpack_from("<I", b, o + vaux)[0]
                    nm = bytes(b[a + vda_name:b.index(b"\x00", a + vda_name)])
                    struct.pack_into("<I", b, o + 8, elf_hash(nm))  # vd_hash fica no byte 8
                if not vnext:
                    break
                o += vnext
    if must and n == 0:
        raise SystemExit(f"{path}: não encontrei '{OLD.decode()}' na tabela de nomes")
    open(path, "wb").write(b)
    return n


if __name__ == "__main__":
    ort, jni = sys.argv[1], sys.argv[2]
    a = rename(ort, True)
    b = rename(jni, True)
    print(f"motor: {a} troca(s); ponte: {b} troca(s) -> {NEW.decode()}")
