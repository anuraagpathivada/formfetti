// Finds private text in screenshots and GIFs with macOS Vision text recognition and covers it with a solid box.
// Used by scripts/build-docs.mjs before the docs go on a public address (the originals in docs/ are untouched).
// Usage: swift scripts/redact-images.swift <out dir> <pattern> <image>...
//   Prints one line per image: "<file>\t<hits>\t<matched texts>" (hits = boxes drawn). Every frame of a GIF is scanned.
import AppKit
import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers
import Vision

let args = CommandLine.arguments
guard args.count >= 4 else { FileHandle.standardError.write("usage: redact-images <out dir> <pattern> <image>...\n".data(using: .utf8)!); exit(2) }
let outDir = URL(fileURLWithPath: args[1])
let pattern = try NSRegularExpression(pattern: args[2], options: [.caseInsensitive])

func privateBoxes(_ image: CGImage) -> [(CGRect, String)] {
  let request = VNRecognizeTextRequest()
  request.recognitionLevel = .accurate
  request.usesLanguageCorrection = false
  try? VNImageRequestHandler(cgImage: image).perform([request])
  var found: [(CGRect, String)] = []
  let width = CGFloat(image.width), height = CGFloat(image.height)
  for observation in request.results ?? [] {
    guard let candidate = observation.topCandidates(1).first else { continue }
    let text = candidate.string
    let range = NSRange(text.startIndex..., in: text)
    for match in pattern.matches(in: text, range: range) {
      guard let swiftRange = Range(match.range, in: text), let box = try? candidate.boundingBox(for: swiftRange) else { continue }
      // Vision boxes are normalised with the origin at the bottom left; pad them so no edge of a glyph survives.
      let rect = VNImageRectForNormalizedRect(box.boundingBox, Int(width), Int(height)).insetBy(dx: -6, dy: -5)
      found.append((rect, String(text[swiftRange])))
    }
  }
  return found
}

/** The studio's account avatar (bottom-left corner) shows initials too small for recognition on the whole image: the
 * corner is read again at four times its size, and a match is covered there. */
func cornerBoxes(_ image: CGImage) -> [(CGRect, String)] {
  let side = max(48, Int(Double(image.width) * 72.0 / 1440.0)), zoom = 4
  guard image.height > side, let corner = image.cropping(to: CGRect(x: 0, y: image.height - side, width: side, height: side)),
    let context = CGContext(data: nil, width: side * zoom, height: side * zoom, bitsPerComponent: 8, bytesPerRow: 0,
      space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return [] }
  context.interpolationQuality = .high
  context.draw(corner, in: CGRect(x: 0, y: 0, width: side * zoom, height: side * zoom))
  guard let large = context.makeImage() else { return [] }
  // Boxes found in the enlarged corner, mapped back (both have their origin at the bottom left, like the image).
  return privateBoxes(large).map { (rect, text) in
    (CGRect(x: rect.minX / CGFloat(zoom), y: rect.minY / CGFloat(zoom), width: rect.width / CGFloat(zoom), height: rect.height / CGFloat(zoom)).insetBy(dx: -4, dy: -4), text)
  }
}

func redacted(_ image: CGImage, _ boxes: [(CGRect, String)]) -> CGImage {
  guard !boxes.isEmpty, let context = CGContext(data: nil, width: image.width, height: image.height, bitsPerComponent: 8, bytesPerRow: 0,
    space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return image }
  context.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
  context.setFillColor(CGColor(red: 0.45, green: 0.35, blue: 0.81, alpha: 1))
  for (rect, _) in boxes { context.fill(rect) }
  return context.makeImage() ?? image
}

for path in args.dropFirst(3) {
  let input = URL(fileURLWithPath: path)
  guard let source = CGImageSourceCreateWithURL(input as CFURL, nil), let type = CGImageSourceGetType(source) else { print("\(path)\t-1\tunreadable"); exit(1) }
  let count = CGImageSourceGetCount(source)
  let output = outDir.appendingPathComponent(input.lastPathComponent)
  guard let destination = CGImageDestinationCreateWithURL(output as CFURL, type, count, nil) else { print("\(path)\t-1\tcannot write"); exit(1) }
  if let props = CGImageSourceCopyProperties(source, nil) { CGImageDestinationSetProperties(destination, props) }
  var hits = 0
  var texts = Set<String>()
  var lastBoxes: [(CGRect, String)] = []
  for index in 0..<count {
    guard let frame = CGImageSourceCreateImageAtIndex(source, index, nil) else { continue }
    var boxes = privateBoxes(frame) + cornerBoxes(frame)
    // GIF frames can show the text mid-animation where recognition misses it: keep covering the last place it was seen.
    if count > 1 && boxes.isEmpty { boxes = lastBoxes } else { lastBoxes = boxes }
    hits += boxes.count
    boxes.forEach { texts.insert($0.1) }
    let frameProps = CGImageSourceCopyPropertiesAtIndex(source, index, nil)
    CGImageDestinationAddImage(destination, redacted(frame, boxes), frameProps)
  }
  guard CGImageDestinationFinalize(destination) else { print("\(path)\t-1\tcannot finalize"); exit(1) }
  print("\(input.lastPathComponent)\t\(hits)\t\(texts.sorted().joined(separator: ", "))")
}
