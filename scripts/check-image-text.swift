import Foundation
import AppKit
import Vision

// Print recognized text candidates for human review; do not treat OCR as proof by itself.
for path in CommandLine.arguments.dropFirst() {
  guard let image = NSImage(contentsOfFile: path) else {
    print("ERROR\t\(path)\tcannot open image")
    continue
  }
  var proposedRect = CGRect.zero
  guard let cgImage = image.cgImage(forProposedRect: &proposedRect, context: nil, hints: nil) else {
    print("ERROR\t\(path)\tcannot create CGImage")
    continue
  }
  let request = VNRecognizeTextRequest()
  request.recognitionLevel = .accurate
  request.usesLanguageCorrection = false
  request.minimumTextHeight = 0.015
  let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])
  do {
    try handler.perform([request])
    let observations = request.results ?? []
    let candidates = observations.compactMap { observation -> String? in
      guard let candidate = observation.topCandidates(1).first, candidate.confidence >= 0.35 else { return nil }
      return candidate.string
    }
    if candidates.isEmpty {
      print("CLEAR\t\(path)")
    } else {
      print("REVIEW\t\(path)\t\(candidates.joined(separator: " | "))")
    }
  } catch {
    print("ERROR\t\(path)\t\(error.localizedDescription)")
  }
}
