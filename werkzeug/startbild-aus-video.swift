// Holt aus einer Simulator-Aufnahme (simctl io recordVideo) die Bilder des Startbildschirms (LaunchScreen).
// Aufruf: swift startbild-aus-video.swift <video.mov> <ordner-fuer-alle-bilder> <ziel-startbild.png> <hexfarbe>[,<hexfarbe>…]
// Legt alle 0,05 s ein Bild in den Ordner und kopiert das mittlere Bild, dessen linker Rand die Startfarbe zeigt,
// nach <ziel-startbild.png>. Exit 2, wenn kein Bild die Startfarbe zeigt.
import AVFoundation
import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

let a = CommandLine.arguments
guard a.count >= 5 else { print("Aufruf: video ordner ziel farben"); exit(1) }
let asset = AVURLAsset(url: URL(fileURLWithPath: a[1]))
let ordner = a[2], ziel = a[3]
let farben: [(Int, Int, Int)] = a[4].split(separator: ",").map { (h: Substring) -> (Int, Int, Int) in
  let v = Int(h.replacingOccurrences(of: "#", with: ""), radix: 16)!
  return ((v >> 16) & 255, (v >> 8) & 255, v & 255)
}
try? FileManager.default.createDirectory(atPath: ordner, withIntermediateDirectories: true)

let gen = AVAssetImageGenerator(asset: asset)
gen.requestedTimeToleranceBefore = .zero
gen.requestedTimeToleranceAfter = .zero
let dauer = CMTimeGetSeconds(asset.duration)
print("Video \(String(format: "%.2f", dauer)) s")

func speichern(_ bild: CGImage, _ pfad: String) {
  let d = CGImageDestinationCreateWithURL(URL(fileURLWithPath: pfad) as CFURL, UTType.png.identifier as CFString, 1, nil)!
  CGImageDestinationAddImage(d, bild, nil)
  CGImageDestinationFinalize(d)
}

func randfarbe(_ bild: CGImage) -> (Int, Int, Int) {
  let w = bild.width, h = bild.height
  var px = [UInt8](repeating: 0, count: 4)
  let ctx = CGContext(data: &px, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4,
                      space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
  // Punkt am linken Rand, auf halber Höhe (außerhalb des mittigen Motivs)
  ctx.draw(bild, in: CGRect(x: -Double(w) * 0.06, y: -Double(h) * 0.5, width: Double(w), height: Double(h)))
  return (Int(px[0]), Int(px[1]), Int(px[2]))
}

var treffer: [String] = []
var t = 0.0, n = 0
while t < dauer {
  n += 1
  if let bild = try? gen.copyCGImage(at: CMTime(seconds: t, preferredTimescale: 600), actualTime: nil) {
    let pfad = "\(ordner)/bild-\(String(format: "%03d", n)).png"
    speichern(bild, pfad)
    let f = randfarbe(bild)
    let passt = farben.contains { abs($0.0 - f.0) <= 12 && abs($0.1 - f.1) <= 12 && abs($0.2 - f.2) <= 12 }
    print(String(format: "%.2f s  #%02x%02x%02x %@", t, f.0, f.1, f.2, passt ? "Startfarbe" : ""))
    if passt { treffer.append(pfad) }
  }
  t += 0.05
}
if treffer.isEmpty { print("ERGEBNIS Startbild: kein Bild mit der Startfarbe"); exit(2) }
let mitte = treffer[treffer.count / 2]
try? FileManager.default.removeItem(atPath: ziel)
try FileManager.default.copyItem(atPath: mitte, toPath: ziel)
print("ERGEBNIS Startbild: \(treffer.count) Bilder mit Startfarbe, gewählt \(mitte)")
