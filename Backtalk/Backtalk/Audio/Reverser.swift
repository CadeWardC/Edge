import AVFoundation

enum ReverserError: LocalizedError {
    case empty
    case tooLong
    case unreadable

    var errorDescription: String? {
        switch self {
        case .empty: return "There is no sound in that recording."
        case .tooLong: return "That file is too long to reverse (the limit is 30 minutes)."
        case .unreadable: return "That file could not be read as audio."
        }
    }
}

/// Reads a whole audio file, and writes it out as WAV forwards and/or backwards.
enum Reverser {
    static let longestSeconds: Double = 30 * 60

    /// Returns the length of the sound in seconds.
    @discardableResult
    static func process(_ source: URL, forwardTo forward: URL? = nil, reversedTo reversed: URL) throws -> TimeInterval {
        let input = try AVAudioFile(forReading: source)
        let format = input.processingFormat
        guard input.length > 0 else { throw ReverserError.empty }
        guard Double(input.length) / format.sampleRate <= longestSeconds else { throw ReverserError.tooLong }
        guard let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(input.length)) else {
            throw ReverserError.unreadable
        }
        try input.read(into: buffer)
        let frames = Int(buffer.frameLength)
        guard frames > 0, let channels = buffer.floatChannelData else { throw ReverserError.empty }

        let settings: [String: Any] = [
            AVFormatIDKey: kAudioFormatLinearPCM,
            AVSampleRateKey: format.sampleRate,
            AVNumberOfChannelsKey: Int(format.channelCount),
            AVLinearPCMBitDepthKey: 16,
            AVLinearPCMIsFloatKey: false,
            AVLinearPCMIsBigEndianKey: false,
        ]
        if let forward {
            try write(buffer, to: forward, settings: settings)
        }
        for channel in 0..<Int(format.channelCount) {
            var samples = UnsafeMutableBufferPointer(start: channels[channel], count: frames)
            samples.reverse()
        }
        try write(buffer, to: reversed, settings: settings)
        return Double(frames) / format.sampleRate
    }

    private static func write(_ buffer: AVAudioPCMBuffer, to url: URL, settings: [String: Any]) throws {
        try? FileManager.default.removeItem(at: url)
        let output = try AVAudioFile(
            forWriting: url, settings: settings,
            commonFormat: buffer.format.commonFormat, interleaved: buffer.format.isInterleaved)
        try output.write(from: buffer)
    }
}
