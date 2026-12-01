"""jpeg_check.py <file> <w> <h> [r g b tol] - exit 0 if Pillow decodes it at that size (and mean color within tol)."""
import sys
from PIL import Image, ImageStat


def main(a):
    if len(a) not in (3, 7):
        print("usage: jpeg_check.py file w h [r g b tol]")
        return 2
    im = Image.open(a[0])
    im.load()
    if im.format != "JPEG" or im.size != (int(a[1]), int(a[2])):
        print("bad format/size", im.format, im.size)
        return 1
    if len(a) == 7:
        mean = ImageStat.Stat(im.convert("RGB")).mean
        want = [float(x) for x in a[3:6]]
        tol = float(a[6])
        if any(abs(m - w) > tol for m, w in zip(mean, want)):
            print("bad mean", mean)
            return 1
    print("ok", im.size)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
