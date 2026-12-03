//! Hyprland (Wayland tiling compositor) integration for the detached Copilot HUD window.
//!
//! Wayland clients cannot position or pin their own windows, and a tiling compositor would
//! otherwise tile the transparent HUD like a regular app (blurred / black gaps). When the app
//! runs under Hyprland we therefore push a small batch of window rules through `hyprctl`
//! that target the HUD by its exact title, while the "Ghostboard Office" window stays a
//! normal tiled window.

use serde::{Deserialize, Serialize};
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};

/// Exact title of the HUD window (must match `HUD_TITLE` in `window::hud`).
pub const HUD_WINDOW_TITLE: &str = "Ghostboard HUD";

/// Regex selector Hyprland uses to match the HUD window.
pub fn hud_title_selector() -> String {
    format!("title:^({})$", HUD_WINDOW_TITLE)
}

/// `true` when running inside a Hyprland session.
pub fn is_hyprland() -> bool {
    std::env::var("HYPRLAND_INSTANCE_SIGNATURE")
        .map(|v| !v.trim().is_empty())
        .unwrap_or(false)
}

/// `true` when the session is Wayland (any compositor).
pub fn is_wayland() -> bool {
    std::env::var("XDG_SESSION_TYPE")
        .map(|v| v.eq_ignore_ascii_case("wayland"))
        .unwrap_or(false)
        || std::env::var_os("WAYLAND_DISPLAY").is_some()
}

/// Legacy (`windowrulev2`) rule bodies applied to the HUD, e.g. `float, title:^(Ghostboard HUD)$`.
/// `noscreenshare` blanks the HUD in portal / screencopy captures (OBS, Zoom, Meet, ...).
pub fn hud_windowrulev2_rules() -> Vec<String> {
    let sel = hud_title_selector();
    ["float", "pin", "noblur", "noshadow", "noborder", "noscreenshare"]
        .iter()
        .map(|effect| format!("{}, {}", effect, sel))
        .collect()
}

/// Hyprland >= 0.53 dropped `windowrulev2` in favour of `windowrule` with `match:` props.
/// Same effects, new syntax; used only as a fallback when the legacy keyword is rejected.
pub fn hud_windowrule_modern_rules() -> Vec<String> {
    let m = format!("match:title ^({})$", HUD_WINDOW_TITLE);
    vec![
        format!("float on, {}", m),
        format!("pin on, {}", m),
        format!("no_blur on, {}", m),
        format!("no_shadow on, {}", m),
        format!("border_size 0, {}", m),
        format!("no_screen_share on, {}", m),
    ]
}

/// Index of the `noscreenshare` rule inside the rule lists above.
const NOSCREENSHARE_RULE_IDX: usize = 5;

/// Set once the compositor has accepted the `noscreenshare` window rule for the HUD.
static NOSCREENSHARE_ACTIVE: AtomicBool = AtomicBool::new(false);

/// `true` when Hyprland confirmed the HUD `noscreenshare` rule (screen-share invisibility).
pub fn noscreenshare_active() -> bool {
    NOSCREENSHARE_ACTIVE.load(Ordering::Relaxed)
}

/// Outcome of pushing the rule batch to the compositor.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
pub struct HyprlandReport {
    pub detected: bool,
    pub rules_applied: u32,
    pub rules_failed: u32,
    pub noscreenshare: bool,
    pub errors: Vec<String>,
}

/// Builds a `hyprctl --batch` payload applying `rules` with the given `keyword`.
pub fn format_keyword_batch(keyword: &str, rules: &[String]) -> String {
    rules
        .iter()
        .map(|r| format!("keyword {} {}", keyword, r))
        .collect::<Vec<_>>()
        .join(" ; ")
}

/// Runs a single `hyprctl --batch` invocation and returns one result string per command.
fn run_batch(batch: &str) -> Result<Vec<String>, String> {
    let output = Command::new("hyprctl")
        .args(["--batch", batch])
        .output()
        .map_err(|e| format!("hyprctl unavailable: {}", e))?;
    if !output.status.success() {
        return Err(format!(
            "hyprctl --batch failed: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        ));
    }
    Ok(parse_batch_output(&String::from_utf8_lossy(&output.stdout)))
}

/// `hyprctl --batch` prints one reply per command, separated by newlines.
fn parse_batch_output(stdout: &str) -> Vec<String> {
    stdout
        .lines()
        .map(|l| l.trim())
        .filter(|l| !l.is_empty())
        .map(|l| l.to_string())
        .collect()
}

fn reply_ok(reply: Option<&String>) -> bool {
    reply.map(|r| r.eq_ignore_ascii_case("ok")).unwrap_or(false)
}

/// Applies the float / pin / noblur / noshadow / noborder / noscreenshare rules for the HUD
/// using at most two `hyprctl --batch` spawns (legacy syntax, then the modern syntax only for
/// the rules the legacy parser rejected). No-op (detected = false) outside Hyprland.
pub fn apply_hud_rules() -> HyprlandReport {
    let mut report = HyprlandReport::default();
    if !is_hyprland() {
        return report;
    }
    report.detected = true;

    let legacy = hud_windowrulev2_rules();
    let modern = hud_windowrule_modern_rules();
    let mut accepted = vec![false; legacy.len()];

    match run_batch(&format_keyword_batch("windowrulev2", &legacy)) {
        Ok(replies) => {
            for (i, ok) in accepted.iter_mut().enumerate() {
                *ok = reply_ok(replies.get(i));
            }
        }
        Err(e) => report.errors.push(e),
    }

    let missing: Vec<usize> = (0..legacy.len()).filter(|i| !accepted[*i]).collect();
    if !missing.is_empty() {
        let rules: Vec<String> = missing.iter().map(|i| modern[*i].clone()).collect();
        match run_batch(&format_keyword_batch("windowrule", &rules)) {
            Ok(replies) => {
                for (n, idx) in missing.iter().enumerate() {
                    if reply_ok(replies.get(n)) {
                        accepted[*idx] = true;
                    } else {
                        let reply = replies.get(n).cloned().unwrap_or_default();
                        report.errors.push(format!("rule \"{}\" rejected: {}", legacy[*idx], reply));
                    }
                }
            }
            Err(e) => report.errors.push(e),
        }
    }

    report.rules_applied = accepted.iter().filter(|a| **a).count() as u32;
    report.rules_failed = accepted.len() as u32 - report.rules_applied;
    report.noscreenshare = accepted[NOSCREENSHARE_RULE_IDX];
    NOSCREENSHARE_ACTIVE.store(report.noscreenshare, Ordering::Relaxed);

    for e in &report.errors {
        tracing::debug!(target: "ghostboard::hyprland", "{}", e);
    }
    tracing::info!(
        target: "ghostboard::hyprland",
        applied = report.rules_applied,
        failed = report.rules_failed,
        noscreenshare = report.noscreenshare,
        "Hyprland HUD window rules pushed"
    );
    report
}

#[derive(Debug, Deserialize)]
struct HyprClient {
    #[serde(default)]
    title: String,
    #[serde(default)]
    floating: bool,
    #[serde(default)]
    pinned: bool,
}

/// Looks up the HUD window in `hyprctl -j clients` output.
fn parse_hud_client(json: &str) -> Option<HyprClient> {
    let clients: Vec<HyprClient> = serde_json::from_str(json).ok()?;
    clients.into_iter().find(|c| c.title == HUD_WINDOW_TITLE)
}

fn query_json(arg: &str) -> Option<String> {
    let out = Command::new("hyprctl").args(["-j", arg]).output().ok()?;
    if !out.status.success() {
        return None;
    }
    Some(String::from_utf8_lossy(&out.stdout).to_string())
}

/// Builds the `hyprctl --batch` payload that floats / pins / styles / moves the HUD.
/// `setfloating` / `pin` are only emitted when needed because `pin` is a toggle.
pub fn format_properties_batch(x: i32, y: i32, needs_float: bool, needs_pin: bool) -> String {
    let sel = hud_title_selector();
    let mut cmds: Vec<String> = Vec::new();
    if needs_float {
        cmds.push(format!("dispatch setfloating {}", sel));
    }
    if needs_pin {
        cmds.push(format!("dispatch pin {}", sel));
    }
    for prop in ["noblur", "noshadow", "noborder"] {
        cmds.push(format!("setprop {} {} 1", sel, prop));
    }
    cmds.push(format!("dispatch movewindowpixel exact {} {},{}", x, y, sel));
    cmds.join(" ; ")
}

/// Applies direct window properties after window creation with a single batched call
/// (plus one `clients` query to avoid toggling an already pinned window).
pub fn dispatch_hud_window_properties(x: i32, y: i32) {
    if !is_hyprland() {
        return;
    }
    let client = query_json("clients").and_then(|j| parse_hud_client(&j));
    let (needs_float, needs_pin) = match client {
        Some(c) => (!c.floating, !c.pinned),
        None => return, // window not mapped yet; caller retries
    };
    let _ = run_batch(&format_properties_batch(x, y, needs_float, needs_pin));
}

/// Top-centre placement in Hyprland layout (logical) coordinates for a monitor described by
/// its layout origin, pixel width and scale.
pub fn compute_top_center(
    monitor_x: i32,
    monitor_y: i32,
    monitor_width_px: u32,
    scale: f64,
    window_width: f64,
    top_padding: f64,
) -> (i32, i32) {
    let scale = if scale > 0.0 { scale } else { 1.0 };
    let logical_w = monitor_width_px as f64 / scale;
    let x = monitor_x as f64 + ((logical_w - window_width) / 2.0).max(0.0);
    let y = monitor_y as f64 + top_padding.max(0.0);
    (x.round() as i32, y.round() as i32)
}

/// Builds the `hyprctl --batch` payload that sizes and moves the HUD.
pub fn format_place_batch(x: i32, y: i32, width: u32, height: u32) -> String {
    let sel = hud_title_selector();
    format!(
        "dispatch resizewindowpixel exact {w} {h},{sel} ; dispatch movewindowpixel exact {x} {y},{sel}",
        w = width,
        h = height,
        x = x,
        y = y,
        sel = sel
    )
}

#[derive(Debug, Deserialize)]
struct HyprMonitor {
    x: i32,
    y: i32,
    width: u32,
    #[serde(default = "default_scale")]
    scale: f64,
    #[serde(default)]
    focused: bool,
}

fn default_scale() -> f64 {
    1.0
}

/// Picks the focused monitor (or the first one) out of `hyprctl -j monitors` output.
fn parse_focused_monitor(json: &str) -> Option<HyprMonitor> {
    let mut monitors: Vec<HyprMonitor> = serde_json::from_str(json).ok()?;
    if monitors.is_empty() {
        return None;
    }
    let idx = monitors.iter().position(|m| m.focused).unwrap_or(0);
    Some(monitors.swap_remove(idx))
}

/// Resizes the HUD to `width` x `height` and pins it to the top-centre of the focused monitor.
/// The compositor maps the window asynchronously, so the batch is retried a few times in the
/// background; it never blocks the caller.
pub fn place_hud_top_center(width: u32, height: u32, top_padding: f64) {
    if !is_hyprland() {
        return;
    }
    std::thread::spawn(move || {
        // Each attempt costs 2 queries + 1 batched write (3 spawns) instead of ~11; we stop
        // as soon as the HUD is mapped and the batch has been delivered.
        for delay_ms in [120u64, 260, 520, 900] {
            std::thread::sleep(std::time::Duration::from_millis(delay_ms));
            let Some(client) = query_json("clients").and_then(|j| parse_hud_client(&j)) else {
                continue;
            };
            let Some(m) = query_json("monitors").and_then(|j| parse_focused_monitor(&j)) else {
                continue;
            };
            let (x, y) = compute_top_center(m.x, m.y, m.width, m.scale, width as f64, top_padding);
            let batch = format!(
                "{} ; {}",
                format_place_batch(x, y, width, height),
                format_properties_batch(x, y, !client.floating, !client.pinned)
            );
            if run_batch(&batch).is_ok() {
                break;
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn legacy_rules_cover_float_pin_noblur_noshadow_noborder() {
        let rules = hud_windowrulev2_rules();
        assert_eq!(
            rules,
            vec![
                "float, title:^(Ghostboard HUD)$",
                "pin, title:^(Ghostboard HUD)$",
                "noblur, title:^(Ghostboard HUD)$",
                "noshadow, title:^(Ghostboard HUD)$",
                "noborder, title:^(Ghostboard HUD)$",
                "noscreenshare, title:^(Ghostboard HUD)$",
            ]
        );
    }

    #[test]
    fn modern_rules_match_hud_title_only() {
        let rules = hud_windowrule_modern_rules();
        assert_eq!(rules.len(), hud_windowrulev2_rules().len());
        assert!(rules.iter().all(|r| r.contains("match:title ^(Ghostboard HUD)$")));
        assert!(rules.iter().all(|r| !r.contains("Office")));
    }

    #[test]
    fn keyword_batch_is_single_command_line() {
        let b = format_keyword_batch("windowrulev2", &hud_windowrulev2_rules());
        assert_eq!(b.matches(" ; ").count(), 5);
        assert!(b.contains("keyword windowrulev2 noscreenshare, title:^(Ghostboard HUD)$"));
    }

    #[test]
    fn properties_batch_skips_toggles_when_already_set() {
        let b = format_properties_batch(10, 20, false, false);
        assert!(!b.contains("pin") && !b.contains("setfloating"));
        assert!(b.contains("movewindowpixel exact 10 20,"));
        let b = format_properties_batch(10, 20, true, true);
        assert!(b.contains("dispatch pin") && b.contains("dispatch setfloating"));
    }

    #[test]
    fn hud_client_is_found_by_title() {
        let json = r#"[{"title":"Other","floating":false,"pinned":false},
                       {"title":"Ghostboard HUD","floating":true,"pinned":false}]"#;
        let c = parse_hud_client(json).expect("hud");
        assert!(c.floating && !c.pinned);
        assert!(parse_hud_client("[]").is_none());
    }

    #[test]
    fn batch_output_is_split_per_command() {
        assert_eq!(parse_batch_output("ok\nok\n\nerr"), vec!["ok", "ok", "err"]);
    }

    #[test]
    fn office_window_is_never_targeted() {
        assert!(!hud_title_selector().contains("Office"));
    }

    #[test]
    fn top_center_on_1080p() {
        assert_eq!(compute_top_center(0, 0, 1920, 1.0, 680.0, 0.0), (620, 0));
    }

    #[test]
    fn top_center_on_scaled_secondary_monitor() {
        // 3840px wide at scale 2 => 1920 logical, origin 1920
        assert_eq!(compute_top_center(1920, 0, 3840, 2.0, 780.0, 8.0), (1920 + 570, 8));
    }

    #[test]
    fn top_center_never_goes_left_of_monitor() {
        assert_eq!(compute_top_center(100, 50, 400, 1.0, 680.0, 0.0), (100, 50));
    }

    #[test]
    fn place_batch_targets_hud_title() {
        let b = format_place_batch(620, 0, 680, 150);
        assert!(b.contains("resizewindowpixel exact 680 150,title:^(Ghostboard HUD)$"));
        assert!(b.contains("movewindowpixel exact 620 0,title:^(Ghostboard HUD)$"));
    }

    #[test]
    fn focused_monitor_is_preferred() {
        let json = r#"[{"x":0,"y":0,"width":1920,"scale":1.0,"focused":false},
                       {"x":1920,"y":0,"width":2560,"scale":1.0,"focused":true}]"#;
        let m = parse_focused_monitor(json).expect("monitor");
        assert_eq!(m.x, 1920);
        assert_eq!(m.width, 2560);
    }

    #[test]
    fn no_monitors_yields_none() {
        assert!(parse_focused_monitor("[]").is_none());
        assert!(parse_focused_monitor("not json").is_none());
    }
}
