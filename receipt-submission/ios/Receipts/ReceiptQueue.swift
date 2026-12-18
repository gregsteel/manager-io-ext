import Foundation
import Observation
import UIKit

struct HeldReceipt: Codable, Identifiable, Equatable {
  let id: UUID
  let capturedAt: Date
  var attempts: Int
  var lastError: String?
  /// `APIClient.serverID` of the server it was captured for. It is only ever
  /// uploaded there. Nil in records written before this was tracked.
  var server: String?
}

/// Receipts that failed to upload live on disk here until the server accepts
/// them. Nothing is ever dropped just because the server was down.
@MainActor
@Observable
final class ReceiptQueue {
  static let shared = ReceiptQueue()

  enum Outcome {
    case saved
    case held(reason: String)
    case failed(String)
  }

  enum RetryResult: Equatable {
    case idle
    case needsSignIn
    case uploaded(Int)
    /// Still sitting on the phone; `message` is the latest error to show.
    case pending(remaining: Int, message: String)
  }

  /// Everything on disk, for every server.
  private var records: [HeldReceipt] = []
  /// The configured server, mirrored here so views update when it changes.
  private var server = APIClient.baseURL.map(APIClient.serverID)
  private(set) var isRetrying = false

  private let folder: URL

  private init() {
    let documents = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
    folder = documents.appendingPathComponent("HeldReceipts", isDirectory: true)
    try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    records = loadIndex()
    adoptUntaggedRecords()
  }

  /// Held receipts for the configured server.
  var held: [HeldReceipt] {
    records.filter { $0.server != nil && $0.server == server }
  }

  /// How many are kept back for a different server.
  var heldForOtherServers: Int { records.count - held.count }

  /// Call after the server setting changes.
  func serverChanged() {
    server = APIClient.baseURL.map(APIClient.serverID)
  }

  /// Receipts held by an earlier version of the app have no server recorded;
  /// they belong to the one that was configured when the app was updated.
  private func adoptUntaggedRecords() {
    guard let server, records.contains(where: { $0.server == nil }) else { return }
    for index in records.indices where records[index].server == nil {
      records[index].server = server
    }
    saveIndex()
  }

  /// Latest error across held receipts, for the home dashboard.
  var lastError: String? {
    held.reversed().compactMap(\.lastError).first
  }

  // MARK: - Submitting

  func submit(image: UIImage, capturedAt: Date, token: String) async -> Outcome {
    guard let data = ReceiptImage.jpegData(from: image) else {
      return .failed("Could not encode that photo.")
    }
    guard let target = APIClient.baseURL else {
      return .failed("No server configured.")
    }

    do {
      try await APIClient.upload(imageData: data, capturedAt: capturedAt, token: token, to: target)
      return .saved
    } catch {
      var record = HeldReceipt(
        id: UUID(),
        capturedAt: capturedAt,
        attempts: 1,
        lastError: Self.displayMessage(for: error),
        server: APIClient.serverID(target)
      )
      guard write(&record, imageData: data) else {
        return .failed("Could not reach the server or save the photo on this phone.")
      }
      return .held(reason: Self.reason(for: error))
    }
  }

  private static func reason(for error: Error) -> String {
    guard let upload = error as? APIClient.UploadError, upload.reachedServer else {
      return "Couldn't reach the server"
    }
    if upload.status == 401 { return "Sign-in expired" }
    if upload.status == 413 { return "The scan is too large" }
    return "Server refused the upload"
  }

  private static func displayMessage(for error: Error) -> String {
    (error as? APIClient.UploadError)?.message ?? error.localizedDescription
  }

  // MARK: - Retrying

  @discardableResult
  func retryHeld(token: String? = nil) async -> RetryResult {
    guard !isRetrying else { return .idle }
    guard !held.isEmpty, let target = APIClient.baseURL else { return .idle }

    let resolved =
      token
      ?? UserDefaults.standard.string(forKey: SessionStore.tokenKey)
    guard let resolved, !resolved.isEmpty else {
      return .needsSignIn
    }

    isRetrying = true
    defer { isRetrying = false }

    var uploaded = 0
    var lastMessage = "Upload failed."

    for record in held {
      // Stop if the server was changed mid-run: the rest wait for their own.
      guard APIClient.baseURL == target else { return .idle }

      guard var data = try? Data(contentsOf: imageURL(record.id)) else {
        discard(record.id)
        continue
      }

      // Receipts held before downscaling can still be several MB; shrink them
      // in place so a 413 doesn't keep failing forever.
      if data.count > ReceiptImage.maxUploadBytes, let smaller = ReceiptImage.jpegData(from: data) {
        data = smaller
        try? data.write(to: imageURL(record.id), options: .atomic)
      }

      do {
        try await APIClient.upload(
          imageData: data, capturedAt: record.capturedAt, token: resolved, to: target)
        discard(record.id)
        uploaded += 1
      } catch {
        let message = Self.displayMessage(for: error)
        lastMessage = message
        update(record.id) {
          $0.attempts += 1
          $0.lastError = message
        }
        if let upload = error as? APIClient.UploadError, upload.status == 401 {
          // A rejection from a server we've since left says nothing about the
          // current sign-in.
          guard APIClient.baseURL == target else { return .idle }
          return .needsSignIn
        }
      }
    }

    if held.isEmpty {
      return .uploaded(uploaded)
    }
    return .pending(remaining: held.count, message: lastMessage)
  }

  // MARK: - Storage

  private var indexURL: URL { folder.appendingPathComponent("index.json") }

  private func imageURL(_ id: UUID) -> URL {
    folder.appendingPathComponent("\(id.uuidString).jpg")
  }

  private func loadIndex() -> [HeldReceipt] {
    guard let data = try? Data(contentsOf: indexURL) else { return [] }
    return (try? JSONDecoder().decode([HeldReceipt].self, from: data)) ?? []
  }

  private func saveIndex() {
    guard let data = try? JSONEncoder().encode(records) else { return }
    try? data.write(to: indexURL, options: .atomic)
  }

  private func write(_ record: inout HeldReceipt, imageData: Data) -> Bool {
    do {
      try imageData.write(to: imageURL(record.id), options: .atomic)
    } catch {
      return false
    }
    records.append(record)
    saveIndex()
    return true
  }

  private func update(_ id: UUID, _ change: (inout HeldReceipt) -> Void) {
    guard let index = records.firstIndex(where: { $0.id == id }) else { return }
    change(&records[index])
    saveIndex()
  }

  /// Loads the JPEG for a held receipt, if it is still on disk.
  func image(for id: UUID) -> UIImage? {
    guard let data = try? Data(contentsOf: imageURL(id)) else { return nil }
    return UIImage(data: data)
  }

  /// Removes one held receipt from local storage. It will not be retried.
  func remove(_ id: UUID) {
    discard(id)
  }

  /// Clears the retry queue for the configured server. Receipts held for
  /// other servers are kept.
  func removeAll() {
    for record in held {
      discard(record.id)
    }
  }

  private func discard(_ id: UUID) {
    try? FileManager.default.removeItem(at: imageURL(id))
    records.removeAll { $0.id == id }
    saveIndex()
  }
}
