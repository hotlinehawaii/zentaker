// Renders the Zentaker app icon: the menu-bar seedling in front of a warm moon on an evening ground.
// usage: swift icon.swift <variant> <out.png> [size]
//   variants: a (current icon), a0 (the earlier A), b (early morning, older)
// Sizes up to 32 px get their own simpler drawing (no stars, larger moon and seedling); render each iconset size natively.
import AppKit

let args = CommandLine.arguments
let variant = args[1]
let out = args[2]
let px = Int(args.count > 3 ? args[3] : "1024")!
let size = CGFloat(px)
let small = px <= 32           // own, simpler drawing for 16 and 32 px
let k = size / 1024

func c(_ hex: UInt32, _ a: CGFloat = 1) -> CGColor {
    CGColor(srgbRed: CGFloat((hex >> 16) & 255) / 255, green: CGFloat((hex >> 8) & 255) / 255, blue: CGFloat(hex & 255) / 255, alpha: a)
}
let space = CGColorSpace(name: CGColorSpace.sRGB)!
func grad(_ cols: [CGColor], _ locs: [CGFloat]? = nil) -> CGGradient {
    CGGradient(colorsSpace: space, colors: cols as CFArray, locations: locs)!
}

let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: px, pixelsHigh: px, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
let ctx = NSGraphicsContext(bitmapImageRep: rep)!
NSGraphicsContext.current = ctx
let g = ctx.cgContext
g.scaleBy(x: k, y: k)          // draw everything in 1024 units, y up

// MARK: shape: the macOS icon body, 824 in 1024, corner profile measured from the system icons (continuous curvature)
let cornerProfile: [(CGFloat, CGFloat)] = [   // (inset from side, distance from top), 1024 units, symmetric about the diagonal
    (61.32, 62.5), (57.61, 66.5), (54.04, 70.5), (49.46, 75.5), (45.59, 80.5), (41.05, 86.5), (36.80, 92.5), (32.36, 99.5),
    (28.26, 106.5), (24.10, 114.5), (20.32, 122.5), (16.64, 131.5), (13.30, 141.5), (10.64, 151.5), (8.18, 162.5), (6.04, 174.5),
    (4.35, 187.5), (2.81, 201.5), (1.67, 216.5), (1.02, 232.5), (0.46, 250.5), (0.16, 270.5), (0.04, 290.5), (0, 308.5)]

func bodyPath() -> CGPath {
    // one quarter corner as points from the top edge to the left edge (top-left corner, y down from top)
    var q: [CGPoint] = []
    for p in cornerProfile.reversed() { q.append(CGPoint(x: p.1, y: p.0)) }  // near top edge: x = distance along, y = inset
    for p in cornerProfile.dropFirst() { q.append(CGPoint(x: p.0, y: p.1)) }
    // q runs from (308.5, 0) to (0, 308.5) in corner-local coords (x from left, y from top)
    let L: CGFloat = 100, R: CGFloat = 924, B: CGFloat = 100, T: CGFloat = 924
    func corner(_ f: (CGPoint) -> CGPoint) -> [CGPoint] { q.map(f) }
    let tl = corner { CGPoint(x: L + $0.x, y: T - $0.y) }
    let bl = corner { CGPoint(x: L + $0.y, y: B + $0.x) }.reversed().reversed() // from left edge to bottom edge
    var pts: [CGPoint] = []
    pts += tl                                                         // top edge -> left edge
    pts += corner { CGPoint(x: L + $0.y, y: B + $0.x) }               // left edge -> bottom edge
    pts += corner { CGPoint(x: R - $0.x, y: B + $0.y) }               // bottom edge -> right edge
    pts += corner { CGPoint(x: R - $0.y, y: T - $0.x) }               // right edge -> top edge
    _ = bl
    let path = CGMutablePath()
    // smooth with Catmull-Rom through the samples; straight edges join the corners
    let n = pts.count
    path.move(to: pts[0])
    for i in 0..<n {
        let p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n]
        let gap = hypot(p2.x - p1.x, p2.y - p1.y)
        if gap > 120 { path.addLine(to: p2); continue }
        let a = hypot(p1.x - p0.x, p1.y - p0.y) > 120 ? p1 : p0
        let b = hypot(p3.x - p2.x, p3.y - p2.y) > 120 ? p2 : p3
        path.addCurve(to: p2, control1: CGPoint(x: p1.x + (p2.x - a.x) / 6, y: p1.y + (p2.y - a.y) / 6),
                      control2: CGPoint(x: p2.x - (b.x - p1.x) / 6, y: p2.y - (b.y - p1.y) / 6))
    }
    path.closeSubpath()
    return path
}
let body = bodyPath()

// MARK: w: the wisteria picture (scripts/icon/wisterie-vorlage.png, made with ChatGPT), its icon cut out and set into the system body
if variant == "w" {
    let here = URL(fileURLWithPath: CommandLine.arguments[0]).deletingLastPathComponent()
    let src = ProcessInfo.processInfo.environment["ICON_SOURCE"] ?? here.appendingPathComponent("wisterie-vorlage.png").path
    let img = NSImage(contentsOfFile: src)!.cgImage(forProposedRect: nil, context: nil, hints: nil)!
    let crop = img.cropping(to: CGRect(x: 560, y: 290, width: 416, height: 416))!   // inside the picture's own glass frame
    g.interpolationQuality = .high
    g.saveGState()
    g.setShadow(offset: CGSize(width: 0, height: -10), blur: 28, color: c(0x000000, 0.34))
    g.addPath(body); g.setFillColor(c(0x2a2550)); g.fillPath()
    g.restoreGState()
    g.saveGState(); g.addPath(body); g.clip()
    g.draw(crop, in: CGRect(x: 92, y: 92, width: 840, height: 840))
    g.restoreGState()
    if !small {   // a fine rim of light like glass
        g.saveGState(); g.addPath(body); g.clip()
        g.addPath(body); g.setLineWidth(6); g.replacePathWithStrokedPath(); g.clip()
        g.drawLinearGradient(grad([c(0xffffff, 0.28), c(0xffffff, 0.06), c(0xffffff, 0.14)], [0, 0.5, 1]),
                             start: CGPoint(x: 512, y: 924), end: CGPoint(x: 512, y: 100), options: [])
        g.restoreGState()
    }
    try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: out))
    exit(0)
}

// MARK: seedling geometry, in the 16-pt units of the menu-bar symbol
struct Map { var s: CGFloat; var ox: CGFloat; var oy: CGFloat
    func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: ox + x * s, y: oy + y * s) } }

func cubic(_ a: CGPoint, _ b: CGPoint, _ c2: CGPoint, _ d: CGPoint, _ t: CGFloat) -> CGPoint {
    let u = 1 - t
    return CGPoint(x: u*u*u*a.x + 3*u*u*t*b.x + 3*u*t*t*c2.x + t*t*t*d.x, y: u*u*u*a.y + 3*u*u*t*b.y + 3*u*t*t*c2.y + t*t*t*d.y)
}
/// A filled stroke along a cubic that tapers from w0 to w1, round at the start.
func taper(_ a: CGPoint, _ b: CGPoint, _ c2: CGPoint, _ d: CGPoint, _ w0: CGFloat, _ w1: CGFloat, roundStart: Bool = true, lens: Bool = false) -> CGPath {
    var left: [CGPoint] = [], right: [CGPoint] = []
    let N = 48
    for i in 0...N {
        let t = CGFloat(i) / CGFloat(N)
        let p = cubic(a, b, c2, d, t)
        let q = cubic(a, b, c2, d, min(1, t + 0.01)), o = cubic(a, b, c2, d, max(0, t - 0.01))
        var dx = q.x - o.x, dy = q.y - o.y; let l = max(hypot(dx, dy), 0.0001); dx /= l; dy /= l
        let w = lens ? w0 * min(1, t / 0.18) * pow(1 - t, 0.9) / 2 + w1 / 2 : (w0 + (w1 - w0) * t) / 2
        left.append(CGPoint(x: p.x - dy * w, y: p.y + dx * w)); right.append(CGPoint(x: p.x + dy * w, y: p.y - dx * w))
    }
    let path = CGMutablePath()
    path.move(to: left[0]); for p in left.dropFirst() { path.addLine(to: p) }
    for p in right.reversed() { path.addLine(to: p) }
    path.closeSubpath()
    if roundStart { path.addEllipse(in: CGRect(x: a.x - w0 / 2, y: a.y - w0 / 2, width: w0, height: w0)) }
    return path
}

struct Seedling { let left: CGPath; let right: CGPath; let stem: CGPath
    let ribL: (CGPoint, CGPoint, CGPoint, CGPoint); let ribR: (CGPoint, CGPoint, CGPoint, CGPoint)
    let base: CGPoint; let m: Map }

func seedling(_ m: Map, stemW: CGFloat) -> Seedling {
    let p = m.p
    // stem: tapers, ends hidden under the two leaf bases (no round cap bulging between them)
    let stem = taper(p(8, 0.6), p(8, 4.4), p(7.85, 7.0), p(7.95, 8.15), stemW * 1.08 * m.s, stemW * 0.62 * m.s, roundStart: false)
    let left = CGMutablePath(); left.move(to: p(7.95, 8.05))
    left.addCurve(to: p(1.8, 11.2), control1: p(6, 6.6), control2: p(2.4, 7.6))
    left.addCurve(to: p(7.95, 8.05), control1: p(3.6, 13), control2: p(7, 11.6)); left.closeSubpath()
    let right = CGMutablePath(); right.move(to: p(7.95, 8.1))
    right.addCurve(to: p(14.6, 14.4), control1: p(8.7, 13.4), control2: p(12, 14.8))
    right.addCurve(to: p(7.95, 8.1), control1: p(14.6, 11), control2: p(11.4, 8.4)); right.closeSubpath()
    return Seedling(left: left, right: right, stem: stem,
                    ribL: (p(7.1, 8.5), p(5.5, 9.25), p(3.6, 10.25), p(2.3, 11.1)),
                    ribR: (p(8.6, 9.3), p(10.1, 10.7), p(12.2, 12.9), p(14.1, 14.1)),
                    base: p(8, 1.9), m: m)
}

struct Paint { var leafBase: UInt32; var leafTip: UInt32; var stem: UInt32; var rib: CGColor; var fold: CGColor; var rim: CGColor? }

func drawSeedling(_ sd: Seedling, _ pt: Paint, shadow: CGColor?) {
    // soft shadow of the whole plant on the ground behind it
    if let shadow = shadow, !small {
        g.saveGState()
        g.setShadow(offset: CGSize(width: 0, height: -10 * k), blur: 26 * k, color: shadow)
        g.beginTransparencyLayer(auxiliaryInfo: nil)
        g.setFillColor(c(0x000000)); g.addPath(sd.stem); g.addPath(sd.left); g.addPath(sd.right); g.fillPath()
        g.endTransparencyLayer()
        g.restoreGState()
    }
    // stem
    g.saveGState(); g.addPath(sd.stem); g.clip()
    let b = sd.stem.boundingBox
    g.drawLinearGradient(grad([c(pt.stem), c(pt.leafBase)]), start: CGPoint(x: b.midX, y: b.minY), end: CGPoint(x: b.midX, y: b.maxY), options: [])
    g.restoreGState()
    // leaves
    for (leaf, rib, tipPt, basePt) in [(sd.left, sd.ribL, sd.m.p(1.8, 11.2), sd.m.p(7.95, 8.05)), (sd.right, sd.ribR, sd.m.p(14.6, 14.4), sd.m.p(7.95, 8.1))] {
        g.saveGState(); g.addPath(leaf); g.clip()
        g.drawLinearGradient(grad([c(pt.leafBase), c(pt.leafTip)]), start: basePt, end: tipPt, options: [.drawsBeforeStartLocation, .drawsAfterEndLocation])
        if !small {
            // the lower half of the leaf turns slightly away from the light: a quiet fold along the midrib
            let fold = CGMutablePath(); fold.move(to: basePt); fold.addLine(to: rib.0)
            fold.addCurve(to: rib.3, control1: rib.1, control2: rib.2); fold.addLine(to: tipPt)
            fold.addLine(to: CGPoint(x: tipPt.x, y: tipPt.y - 600)); fold.addLine(to: CGPoint(x: basePt.x, y: basePt.y - 600)); fold.closeSubpath()
            g.addPath(fold); g.setFillColor(pt.fold); g.fillPath()
            // midrib, fine at both ends
            g.addPath(taper(rib.0, rib.1, rib.2, rib.3, 0.34 * sd.m.s, 0.0, roundStart: false, lens: true))
            g.setFillColor(pt.rib); g.fillPath()
            // rim light: a thin crescent along the upper edge only
            if let rim = pt.rim {
                g.saveGState()
                let d = 0.13 * sd.m.s
                let outside = CGMutablePath(); outside.addRect(CGRect(x: -2000, y: -2000, width: 6000, height: 6000))
                outside.addPath(leaf, transform: CGAffineTransform(translationX: d * 0.35, y: -d))
                g.addPath(outside); g.clip(using: .evenOdd)
                g.addPath(leaf); g.setFillColor(rim); g.fillPath()
                g.restoreGState()
            }
        }
        g.restoreGState()
    }
}

func fillBody(_ draw: () -> Void) {
    // system-like shadow under the body
    g.saveGState()
    g.setShadow(offset: CGSize(width: 0, height: -10 * k), blur: 28 * k, color: c(0x000000, 0.34))
    g.addPath(body); g.setFillColor(c(0x101820)); g.fillPath()
    g.restoreGState()
    g.saveGState(); g.addPath(body); g.clip(); draw(); g.restoreGState()
}

func edgeLight() {
    // a hairline of light on the upper rim and a little depth on the lower one, inside the body
    guard !small else { return }
    g.saveGState(); g.addPath(body); g.clip()
    g.addPath(body); g.setLineWidth(5)
    g.replacePathWithStrokedPath(); g.clip()
    g.drawLinearGradient(grad([c(0xffffff, 0.22), c(0xffffff, 0.0), c(0x000000, 0.0), c(0x000000, 0.22)], [0, 0.35, 0.6, 1]),
                         start: CGPoint(x: 512, y: 924), end: CGPoint(x: 512, y: 100), options: [])
    g.restoreGState()
}

func radial(_ center: CGPoint, _ r: CGFloat, _ cols: [CGColor], _ locs: [CGFloat]? = nil, sy: CGFloat = 1) {
    g.saveGState(); g.translateBy(x: center.x, y: center.y); g.scaleBy(x: 1, y: sy)
    g.drawRadialGradient(grad(cols, locs), startCenter: .zero, startRadius: 0, endCenter: .zero, endRadius: r, options: [])
    g.restoreGState()
}

func sky(_ cols: [UInt32], _ locs: [CGFloat]) {
    g.drawLinearGradient(grad(cols.map { c($0) }, locs), start: CGPoint(x: 512, y: 924), end: CGPoint(x: 512, y: 100), options: [])
}

func hill(_ pts: [(CGFloat, CGFloat)], _ top: UInt32, _ bottom: UInt32, topA: CGFloat = 1) -> CGPath {
    let path = CGMutablePath(); path.move(to: CGPoint(x: 0, y: 0)); path.addLine(to: CGPoint(x: 0, y: pts[0].1))
    for i in 0..<(pts.count - 1) {
        let a = pts[i], b = pts[i + 1]; let mx = (a.0 + b.0) / 2
        path.addCurve(to: CGPoint(x: b.0, y: b.1), control1: CGPoint(x: mx, y: a.1), control2: CGPoint(x: mx, y: b.1))
    }
    path.addLine(to: CGPoint(x: 1024, y: 0)); path.closeSubpath()
    g.saveGState(); g.addPath(path); g.clip()
    let ys = pts.map { $0.1 }.max()!
    g.drawLinearGradient(grad([c(top, topA), c(bottom)]), start: CGPoint(x: 512, y: ys), end: CGPoint(x: 512, y: 100), options: [.drawsAfterEndLocation])
    g.restoreGState()
    return path
}

func fireflies(_ list: [(CGFloat, CGFloat, CGFloat)]) {
    guard px >= 128 else { return }
    for (x, y, r) in list {
        radial(CGPoint(x: x, y: y), r * 5, [c(0xffd98a, 0.38), c(0xffd98a, 0)])
        radial(CGPoint(x: x, y: y), r, [c(0xfff4d6, 1), c(0xffe3a0, 0.9), c(0xffd98a, 0)], [0, 0.55, 1])
    }
}

let cream: UInt32 = 0xf4ecd8

switch variant {
case "a0":
    // the earlier A, kept for comparison
    fillBody {
        g.drawLinearGradient(grad([c(0x2c3d58), c(0x1e3a30)]), start: CGPoint(x: 512, y: 924), end: CGPoint(x: 512, y: 100), options: [])
        radial(CGPoint(x: 560, y: 600), 360, [c(0xf3d9a8, 0.55), c(0xf3d9a8, 0)])
    }
    let m = Map(s: 36, ox: 512 - 8 * 36, oy: 210); let p = m.p
    g.setStrokeColor(c(cream)); g.setFillColor(c(cream)); g.setLineCap(.round); g.setLineWidth(1.3 * 36)
    g.move(to: p(4.2, 1.8)); g.addLine(to: p(11.8, 1.8)); g.strokePath()
    g.move(to: p(8, 2)); g.addCurve(to: p(8.1, 8.4), control1: p(8, 5), control2: p(7.8, 7.3)); g.strokePath()
    let sd = seedling(m, stemW: 1.3)
    g.addPath(sd.left); g.addPath(sd.right); g.fillPath()

case "a":
    // A: a large warm moon behind the seedling, the plant in deep moss against it (chosen December 2026).
    let m = small ? Map(s: 40, ox: 512 - 8 * 40, oy: 150) : Map(s: 35, ox: 512 - 8 * 35, oy: 205)
    let gy = m.p(8, 1.9).y
    fillBody {
        sky([0x1c2640, 0x27375a, 0x2c4257, 0x24403a], [0, 0.45, 0.75, 1])
        let mc = CGPoint(x: 520, y: 590), mr: CGFloat = small ? 300 : 255
        radial(mc, mr * 1.9, [c(0xf2cf96, 0.30), c(0xf2cf96, 0.08), c(0xf2cf96, 0)], [0, 0.55, 1])
        g.saveGState(); g.addEllipse(in: CGRect(x: mc.x - mr, y: mc.y - mr, width: 2 * mr, height: 2 * mr)); g.clip()
        g.drawLinearGradient(grad([c(0xfbe9c6), c(0xf1cf98)]), start: CGPoint(x: mc.x - mr * 0.5, y: mc.y + mr), end: CGPoint(x: mc.x + mr * 0.4, y: mc.y - mr), options: [])
        g.restoreGState()
        if !small {
            for (x, y, r) in [(230.0, 800.0, 3.2), (300.0, 715.0, 2.2), (830.0, 805.0, 2.6), (770.0, 860.0, 1.8), (190.0, 620.0, 1.8)] as [(CGFloat, CGFloat, CGFloat)] {
                radial(CGPoint(x: x, y: y), r * 3, [c(0xfff6e0, 0.9), c(0xfff6e0, 0)])
            }
        }
        let sd = seedling(m, stemW: small ? 1.6 : 1.25)
        drawSeedling(sd, Paint(leafBase: 0x1d3a2c, leafTip: 0x2f5a41, stem: 0x183024, rib: c(0x0f2018, 0.5), fold: c(0x000000, 0.10), rim: c(0xffe6b8, 0.50)), shadow: nil)
        _ = hill([(0, gy - 70), (512, gy + 6), (1024, gy - 70)], 0x223a2e, 0x13241b)
    }
    edgeLight()

case "b":
    // Early morning: pale warm sky, seedling in deep moss (unchanged older variant).
    fillBody {
        g.drawLinearGradient(grad([c(0xf6e3d2), c(0xdfe6d2)]), start: CGPoint(x: 512, y: 924), end: CGPoint(x: 512, y: 100), options: [])
        radial(CGPoint(x: 560, y: 600), 360, [c(0xffffff, 0.75), c(0xffffff, 0)])
    }
    let m = Map(s: 36, ox: 512 - 8 * 36, oy: 210); let p = m.p
    g.setStrokeColor(c(0x2f5a41)); g.setFillColor(c(0x2f5a41)); g.setLineCap(.round); g.setLineWidth(1.3 * 36)
    g.move(to: p(4.2, 1.8)); g.addLine(to: p(11.8, 1.8)); g.strokePath()
    g.move(to: p(8, 2)); g.addCurve(to: p(8.1, 8.4), control1: p(8, 5), control2: p(7.8, 7.3)); g.strokePath()
    let sd = seedling(m, stemW: 1.3)
    g.addPath(sd.left); g.addPath(sd.right); g.fillPath()

default:
    fatalError("unknown variant")
}

NSGraphicsContext.current = nil
try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: out))
