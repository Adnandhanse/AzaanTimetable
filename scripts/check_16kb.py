import sys, zipfile, struct
with zipfile.ZipFile(sys.argv[1]) as z:
    libs = [n for n in z.namelist() if n.endswith('.so')]
    if not libs:
        raise SystemExit('No native libraries found')
    bad = []
    for n in libs:
        d = z.read(n)
        if d[:4] != b'\x7fELF':
            raise SystemExit('Invalid ELF: ' + n)
        endian = '<' if d[5] == 1 else '>'
        is64 = d[4] == 2
        if is64:
            off = struct.unpack_from(endian+'Q', d, 32)[0]
            size, count = struct.unpack_from(endian+'HH', d, 54)
        else:
            off = struct.unpack_from(endian+'I', d, 28)[0]
            size, count = struct.unpack_from(endian+'HH', d, 42)
        for i in range(count):
            p = off+i*size
            if struct.unpack_from(endian+'I', d, p)[0] == 1:
                align = struct.unpack_from(endian+('Q' if is64 else 'I'), d, p+(48 if is64 else 28))[0]
                if align < 16384:
                    bad.append((n, align))
        print(n)
    if bad:
        raise SystemExit('Incompatible LOAD segments: '+str(bad))
    print('All native LOAD segments meet 16 KB alignment')
