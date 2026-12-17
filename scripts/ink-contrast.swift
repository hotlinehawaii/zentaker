// Contrast behind the words of the list, from three pictures of the same moment:
//   show.png  the page as it is, mask.png  the words in pure magenta (no shadow), back.png  the words hidden.
// Lines are found from the magenta; for each line the ink is the 90th percentile luminance of its letters in show.png,
// the ground the ring of pixels right at the strokes in back.png (shadows kept): for light letters its brightest 1 %,
// for dark letters its darkest 1 %, the worst place either way. Also the contrast against the middle of the ring and
// the share of the ring below 3:1. Prints one row per line and the worst values last.
// swiftc -O scripts/ink-contrast.swift -o /tmp/ink-contrast && /tmp/ink-contrast show.png mask.png back.png
import CoreGraphics
import Foundation
import ImageIO

func load(_ path: String) -> (w: Int, h: Int, px: [UInt8]) {
    let src = CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, nil)!
    let img = CGImageSourceCreateImageAtIndex(src, 0, nil)!
    let w = img.width, h = img.height
    var px = [UInt8](repeating: 0, count: w * h * 4)
    let ctx = CGContext(data: &px, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    ctx.draw(img, in: CGRect(x: 0, y: 0, width: w, height: h))
    return (w, h, px)
}
func lin(_ c: UInt8) -> Double { let v = Double(c) / 255; return v <= 0.04045 ? v / 12.92 : pow((v + 0.055) / 1.055, 2.4) }
func lum(_ p: [UInt8], _ i: Int) -> Double { 0.2126 * lin(p[i]) + 0.7152 * lin(p[i + 1]) + 0.0722 * lin(p[i + 2]) }
func pct(_ a: [Double], _ q: Double) -> Double { let s = a.sorted(); return s.isEmpty ? 0 : s[min(s.count - 1, Int(Double(s.count) * q))] }

let a = CommandLine.arguments
if a.count == 2 {
    let p = load(a[1]); var sum = 0.0
    for i in stride(from: 0, to: p.px.count, by: 4) { sum += lum(p.px, i) }
    print(String(format: "mean %.4f", sum / Double(p.w * p.h))); exit(0)
}
let show = load(a[1]), mask = load(a[2]), back = load(a[3])
let w = show.w, h = show.h
// The part of the picture to look at, as fractions of its width (default the left part: list and finished tasks).
let minX = Int(Double(w) * (a.count > 4 ? Double(a[4])! : 0))
let maxX = Int(Double(w) * (a.count > 5 ? Double(a[5])! : 0.55))
// With only one picture given: the mean luminance of the whole picture, for comparing the overall brightness.

func magenta(_ x: Int, _ y: Int) -> Bool { let i = (y * w + x) * 4; let p = mask.px; return p[i] > 200 && p[i + 1] < 90 && p[i + 2] > 200 }
var rows = [(Int, Int, Int)]() // y, x0, x1
for y in 0..<h {
    var x0 = -1, x1 = -1
    for x in minX..<maxX where magenta(x, y) { if x0 < 0 { x0 = x }; x1 = x }
    if x0 >= 0 { rows.append((y, x0, x1)) }
}
// Group rows into lines.
var lines = [(y0: Int, y1: Int, x0: Int, x1: Int)]()
for r in rows {
    if var l = lines.last, r.0 - l.y1 <= 2 { l.y1 = r.0; l.x0 = min(l.x0, r.1); l.x1 = max(l.x1, r.2); lines[lines.count - 1] = l }
    else { lines.append((r.0, r.0, r.1, r.2)) }
}
// Required: 4.5:1, or 3:1 for large text (WCAG: 24 px type and up). Large is read from the height of the line's ink:
// at 1905x1043 the list rows (24.5 px type) reach 22 px, the date and the finished tasks (about 22 px type) 16 px,
// so LARGE = 20 holds for this window size only (smaller windows shrink the type, --u in index.css).
// The ring of 2 px is the background right at the strokes, where the letters are read against it; fixed, not tuned. The ground is what lies right around the
// letters, within RING pixels (default 2, env RING) of a stroke but not on one, with the shadow as drawn (back.png keeps the shadows).
let LARGE = 20, RING = Int(ProcessInfo.processInfo.environment["RING"] ?? "") ?? 2
var worst = 99.0, worstNeed = 99.0, weakMax = 0.0, medMin = 99.0
for l in lines where l.y1 - l.y0 >= 6 {
    var ink = [Double](), ground = [Double]()
    for y in l.y0...l.y1 { for x in l.x0...l.x1 where magenta(x, y) { ink.append(lum(show.px, (y * w + x) * 4)) } }
    var seen = Set<Int>()
    for y in l.y0...l.y1 { for x in l.x0...l.x1 where magenta(x, y) {
        for dy in -RING...RING { for dx in -RING...RING where dx * dx + dy * dy <= RING * RING {
            let yy = y + dy, xx = x + dx
            guard yy >= 0, yy < h, xx >= 0, xx < w, !magenta(xx, yy) else { continue }
            let k = yy * w + xx
            if seen.insert(k).inserted { ground.append(lum(back.px, k * 4)) }
        } }
    } }
    // Light letters are worst against the brightest ground, dark letters against the darkest.
    let i = pct(ink, 0.9), dark = i < pct(ground, 0.5), g = dark ? pct(ground, 0.01) : pct(ground, 0.99)
    let c = (max(i, g) + 0.05) / (min(i, g) + 0.05)
    let cr = { (x: Double) in (max(i, x) + 0.05) / (min(i, x) + 0.05) }
    let gm = pct(ground, 0.5), cm = cr(gm)
    let weak = Double(ground.filter { cr($0) < 3 }.count) / Double(max(1, ground.count)) * 100
    weakMax = max(weakMax, weak); medMin = min(medMin, cm)
    print(String(format: "  median ground %.3f  contrast %5.2f  ring below 3:1 %4.1f %%", gm, cm, weak))

    let large = l.y1 - l.y0 >= LARGE
    let need = large ? 3.0 : 4.5
    worst = min(worst, c); worstNeed = min(worstNeed, c / need)
    print(String(format: "y %4d-%4d  x %4d-%4d  ink %.3f  ground %.3f  contrast %5.2f  %@", l.y0, l.y1, l.x0, l.x1, i, g, c, large ? "groß (3:1)" : "(4,5:1)"))
}
print(String(format: "worst %.2f  median-worst %.2f  weak-max %.1f %%", worst, medMin, weakMax))
