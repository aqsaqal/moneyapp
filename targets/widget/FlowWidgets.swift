// Flow home-screen and lock-screen widgets.
//
// The app writes a JSON snapshot (utils/widget.ts) with every string
// already formatted in the user's language, currency and theme; these
// views only lay it out. The App Group id is derived from this
// extension's bundle id (<app>.widget), so the same code serves every
// flavor.

import SwiftUI
import WidgetKit

// MARK: - Snapshot

struct FwTop: Decodable { let label: String; let color: String; let value: String }
struct FwQuick: Decodable { let label: String; let color: String; let url: String }
struct FwColors: Decodable {
  let bg: String; let bg2: String; let accent: String; let text1: String; let text2: String; let text3: String
  let border: String
  var onAccent: String? = nil
}
struct FwDay: Decodable {
  let date: String; let perDay: String; let average: String; let daysLeft: String
  let verdict: String; let tone: String; let next: String; let nextColor: String
  var alert: String? = nil
}
struct FwSnapshot: Decodable {
  let pro: Bool
  let homeUrl: String
  let lockedText: String
  let lockedUrl: String
  let emptyText: String
  let colors: FwColors
  let title: String
  let aDay: String
  let topTitle: String
  let top: [FwTop]
  let quickTitle: String
  let quick: [FwQuick]
  /// Flow's own language decides the direction, not the phone's.
  var rtl: Bool? = nil
  // Missing in a snapshot from before 1.6.2, until Flow is opened once.
  var addUrl: String? = nil
  var staleText: String? = nil
  var days: [FwDay]? = nil

  /// What to say on a day; nil once the days the app sent have run out.
  func day(_ date: Date) -> FwDay? {
    let key = FwData.key(date)
    return days?.first { $0.date == key }
  }
}

enum FwData {
  static var group: String {
    let id = Bundle.main.bundleIdentifier ?? "com.moneyflow.generic.widget"
    let app = id.hasSuffix(".widget") ? String(id.dropLast(".widget".count)) : id
    return "group.\(app)"
  }

  static func load() -> FwSnapshot? {
    guard let raw = UserDefaults(suiteName: group)?.string(forKey: "snapshot"),
          let data = raw.data(using: .utf8) else { return nil }
    return try? JSONDecoder().decode(FwSnapshot.self, from: data)
  }

  static func key(_ date: Date) -> String {
    let f = DateFormatter()
    f.calendar = Calendar(identifier: .gregorian)
    f.locale = Locale(identifier: "en_US_POSIX")
    f.dateFormat = "yyyy-MM-dd"
    return f.string(from: date)
  }

  static let sample = FwSnapshot(
    pro: true, homeUrl: "flow://", lockedText: "Unlock Flow Pro for this widget", lockedUrl: "flow://paywall",
    emptyText: "Open Flow to set up",
    colors: FwColors(bg: "#0E0E18", bg2: "#1E1E2E", accent: "#00E09E", text1: "#EAEAF2", text2: "#8888AA", text3: "#7E7E9D", border: "#252538", onAccent: "#06060C"),
    title: "Safe to spend", aDay: "a day", topTitle: "Top this month",
    top: [FwTop(label: "Food", color: "#FF6B8A", value: "$541"), FwTop(label: "Shopping", color: "#FFBE44", value: "$412"), FwTop(label: "Transport", color: "#60A5FA", value: "$333")],
    quickTitle: "Quick add",
    quick: [FwQuick(label: "Food", color: "#FF6B8A", url: "flow://add"), FwQuick(label: "Transport", color: "#60A5FA", url: "flow://add"),
            FwQuick(label: "Shopping", color: "#FFBE44", url: "flow://add"), FwQuick(label: "More", color: "#7E7E9D", url: "flow://category-grid")],
    addUrl: "flow://add", staleText: "Open Flow to update",
    days: [FwDay(date: key(Date()), perDay: "$47", average: "You average $38", daysLeft: "12 days left", verdict: "On track to save ~$312",
                 tone: "#00E09E", next: "Next bill: Phone $25 · Mon", nextColor: "#8888AA")])
}

func fwColor(_ hex: String) -> Color {
  var s = hex.trimmingCharacters(in: .whitespaces)
  if s.hasPrefix("#") { s.removeFirst() }
  var alpha: Double = 1
  if s.count == 8 { alpha = Double(Int(s.suffix(2), radix: 16) ?? 255) / 255; s = String(s.prefix(6)) }
  guard s.count == 6, let v = Int(s, radix: 16) else { return .gray }
  return Color(red: Double((v >> 16) & 0xFF) / 255, green: Double((v >> 8) & 0xFF) / 255, blue: Double(v & 0xFF) / 255, opacity: alpha)
}

struct FwEntry: TimelineEntry {
  let date: Date
  let snap: FwSnapshot?
}

struct FwProvider: TimelineProvider {
  func placeholder(in context: Context) -> FwEntry { FwEntry(date: Date(), snap: FwData.sample) }
  func getSnapshot(in context: Context, completion: @escaping (FwEntry) -> Void) {
    let s = FwData.load()
    completion(FwEntry(date: Date(), snap: context.isPreview && s == nil ? FwData.sample : s))
  }
  func getTimeline(in context: Context, completion: @escaping (Timeline<FwEntry>) -> Void) {
    // The app reloads the widget itself whenever its numbers change. In
    // between, a new entry at each midnight moves it on to the next day; the
    // last one finds no day left and asks to open Flow.
    let now = Date()
    let snap = FwData.load()
    let cal = Calendar.current
    let midnights = (1...max(1, snap?.days?.count ?? 1)).compactMap { cal.date(byAdding: .day, value: $0, to: cal.startOfDay(for: now)) }
    completion(Timeline(entries: ([now] + midnights).map { FwEntry(date: $0, snap: snap) }, policy: .never))
  }
}

// MARK: - Shared pieces

struct FwLocked: View {
  let snap: FwSnapshot
  var body: some View {
    VStack(spacing: 6) {
      Image(systemName: "lock.fill").font(.system(size: 18)).foregroundColor(fwColor(snap.colors.accent))
      Text(snap.lockedText).font(.system(size: 12, weight: .medium)).foregroundColor(fwColor(snap.colors.text2))
        .multilineTextAlignment(.center)
    }
    .padding(12)
    .widgetURL(URL(string: snap.lockedUrl))
  }
}

struct FwEmpty: View {
  let text: String
  var body: some View {
    Text(text).font(.system(size: 13)).foregroundColor(Color.gray).multilineTextAlignment(.center).padding(12)
  }
}

// MARK: - Safe to spend

struct SafeToSpendView: View {
  let snap: FwSnapshot
  let date: Date
  @Environment(\.widgetFamily) var family

  var body: some View {
    ZStack(alignment: .topTrailing) {
      stack
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: family == .systemMedium ? .leading : .topLeading)
      if family != .systemSmall, let url = URL(string: snap.addUrl ?? "") {
        Link(destination: url) {
          Image(systemName: "plus").font(.system(size: 20, weight: .semibold)).foregroundColor(fwColor(snap.colors.onAccent ?? "#FFFFFF"))
            .frame(width: 42, height: 42)
            .background(Circle().fill(fwColor(snap.colors.accent)))
        }
        .accessibilityLabel(Text(snap.quickTitle))
      }
    }
    .padding(16)
    .widgetURL(URL(string: snap.homeUrl))
  }

  @ViewBuilder private var stack: some View {
    let c = snap.colors
    let small = family == .systemSmall
    VStack(alignment: .leading, spacing: 0) {
      caption(snap.title)
      if let d = snap.day(date) {
        HStack(alignment: .lastTextBaseline, spacing: 5) {
          Text(d.perDay).font(.system(size: small ? 32 : 36, weight: .bold)).foregroundColor(fwColor(c.text1))
            .minimumScaleFactor(0.5).lineLimit(1)
          Text(snap.aDay).font(.system(size: 13)).foregroundColor(fwColor(c.text2)).lineLimit(1).layoutPriority(1)
        }
        .padding(.top, 2)
        if small {
          if !d.average.isEmpty {
            Text(d.average).font(.system(size: 13)).foregroundColor(fwColor(c.text2)).lineLimit(2).minimumScaleFactor(0.8).padding(.top, 4)
          }
          Text(d.daysLeft).font(.system(size: 13)).foregroundColor(fwColor(c.text3)).lineLimit(2).minimumScaleFactor(0.8).padding(.top, 2)
          if let late = d.alert, !late.isEmpty {
            Text(late).font(.system(size: 13)).foregroundColor(fwColor(d.nextColor)).lineLimit(1).minimumScaleFactor(0.75).padding(.top, 4)
          }
        } else {
          (Text(d.average.isEmpty ? "" : d.average + " · ").foregroundColor(fwColor(c.text2)) + Text(d.daysLeft).foregroundColor(fwColor(c.text3)))
            .font(.system(size: 13)).lineLimit(1).minimumScaleFactor(0.75).padding(.top, 2)
          HStack(spacing: 7) {
            Circle().fill(fwColor(d.tone)).frame(width: 8, height: 8)
            Text(d.verdict).font(.system(size: 15, weight: .semibold)).foregroundColor(fwColor(d.tone)).lineLimit(1).minimumScaleFactor(0.75)
          }
          .padding(.top, 10)
          if !d.next.isEmpty {
            Text(d.next).font(.system(size: 13)).foregroundColor(fwColor(d.nextColor)).lineLimit(1).minimumScaleFactor(0.75).padding(.top, 4)
          }
          // Last month's categories mean nothing once a new month has begun.
          if family == .systemLarge && !snap.top.isEmpty && d.date.prefix(7) == (snap.days?.first?.date.prefix(7) ?? "") {
            Divider().overlay(fwColor(c.border)).padding(.vertical, 14)
            caption(snap.topTitle).padding(.bottom, 4)
            ForEach(Array(snap.top.enumerated()), id: \.offset) { _, r in
              HStack(spacing: 8) {
                Circle().fill(fwColor(r.color)).frame(width: 8, height: 8)
                Text(r.label).font(.system(size: 15)).foregroundColor(fwColor(c.text1)).lineLimit(1)
                Spacer()
                Text(r.value).font(.system(size: 15, weight: .semibold)).foregroundColor(fwColor(c.text1))
              }
              .padding(.vertical, 6)
            }
          }
        }
      } else {
        Text(snap.staleText ?? snap.emptyText).font(.system(size: 15, weight: .medium)).foregroundColor(fwColor(c.text1)).padding(.top, 6)
      }
    }
  }

  private func caption(_ text: String) -> some View {
    Text(text.uppercased()).font(.system(size: 11, weight: .semibold)).tracking(snap.rtl == true ? 0 : 0.8)
      .foregroundColor(fwColor(snap.colors.text2)).lineLimit(1).minimumScaleFactor(0.8)
  }
}

struct SafeToSpendAccessory: View {
  let snap: FwSnapshot
  let date: Date
  @Environment(\.widgetFamily) var family
  var body: some View {
    let d = snap.day(date)
    if family == .accessoryInline {
      Text(d.map { "\(snap.title): \($0.perDay) \(snap.aDay)" } ?? snap.staleText ?? snap.emptyText)
    } else {
      VStack(alignment: .leading, spacing: 1) {
        Text(snap.title).font(.system(size: 11, weight: .medium))
        if let d = d {
          Text("\(d.perDay) \(snap.aDay)").font(.system(size: 16, weight: .bold)).minimumScaleFactor(0.7).lineLimit(1)
          Text(d.alert.flatMap { $0.isEmpty ? nil : $0 } ?? d.daysLeft).font(.system(size: 10)).lineLimit(1)
        } else {
          Text(snap.staleText ?? snap.emptyText).font(.system(size: 12)).lineLimit(2)
        }
      }
      .widgetURL(URL(string: snap.homeUrl))
    }
  }
}

struct SafeToSpendWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "FlowSafeToSpend", provider: FwProvider()) { entry in
      FwRoot(entry: entry) { snap, family in
        if family == .accessoryInline || family == .accessoryRectangular {
          SafeToSpendAccessory(snap: snap, date: entry.date)
        } else if family != .systemSmall && !snap.pro {
          FwLocked(snap: snap)
        } else {
          SafeToSpendView(snap: snap, date: entry.date)
        }
      }
    }
    .configurationDisplayName("Safe to spend")
    .description("What you can spend today, and how the month is going.")
    .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .accessoryRectangular, .accessoryInline])
    .contentMarginsDisabled()
  }
}

// MARK: - Quick add

struct QuickAddView: View {
  let snap: FwSnapshot
  var body: some View {
    let c = snap.colors
    VStack(alignment: .leading, spacing: 8) {
      Text(snap.quickTitle.uppercased()).font(.system(size: 10, weight: .semibold)).tracking(snap.rtl == true ? 0 : 0.8).foregroundColor(fwColor(c.text2))
      HStack(spacing: 8) {
        ForEach(Array(snap.quick.prefix(4).enumerated()), id: \.offset) { _, q in
          Link(destination: URL(string: q.url) ?? URL(string: snap.homeUrl)!) {
            VStack(spacing: 5) {
              ZStack {
                Circle().fill(fwColor(q.color).opacity(0.2))
                Circle().fill(fwColor(q.color)).frame(width: 12, height: 12)
              }
              .frame(width: 30, height: 30)
              Text(q.label).font(.system(size: 11)).foregroundColor(fwColor(c.text1)).lineLimit(1).minimumScaleFactor(0.8)
            }
            .frame(maxWidth: .infinity)
          }
        }
      }
    }
    .padding(14)
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }
}

struct QuickAddWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "FlowQuickAdd", provider: FwProvider()) { entry in
      FwRoot(entry: entry) { snap, _ in
        if snap.pro { QuickAddView(snap: snap) } else { FwLocked(snap: snap) }
      }
    }
    .configurationDisplayName("Quick add")
    .description("Log an expense in your most used categories.")
    .supportedFamilies([.systemMedium])
    .contentMarginsDisabled()
  }
}

// MARK: - Root

/// Background in the theme's color, the empty state when the app has not written yet.
struct FwRoot<Content: View>: View {
  let entry: FwEntry
  let content: (FwSnapshot, WidgetFamily) -> Content
  @Environment(\.widgetFamily) var family

  init(entry: FwEntry, @ViewBuilder content: @escaping (FwSnapshot, WidgetFamily) -> Content) {
    self.entry = entry
    self.content = content
  }

  var body: some View {
    let bg = fwColor(entry.snap?.colors.bg ?? "#0E0E18")
    Group {
      if let snap = entry.snap { content(snap, family) } else { FwEmpty(text: "Open the app to set up") }
    }
    .environment(\.layoutDirection, entry.snap?.rtl == true ? .rightToLeft : .leftToRight)
    .widgetBackground(bg)
  }
}

extension View {
  @ViewBuilder
  func widgetBackground(_ color: Color) -> some View {
    if #available(iOSApplicationExtension 17.0, *) {
      containerBackground(for: .widget) { color }
    } else {
      background(color)
    }
  }
}

@main
struct FlowWidgetBundle: WidgetBundle {
  var body: some Widget {
    SafeToSpendWidget()
    QuickAddWidget()
  }
}
