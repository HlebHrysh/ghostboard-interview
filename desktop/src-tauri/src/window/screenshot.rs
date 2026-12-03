use base64::Engine;
use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc;
use std::sync::OnceLock;
use std::time::Duration;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ScreenCaptureResult {
    pub base64_png: String,
    pub width: u32,
    pub height: u32,
}

/// Encodes an RGBA image buffer (raw bytes with width and height) into a valid PNG buffer.
pub fn encode_rgba_to_png(rgba_raw: &[u8], width: u32, height: u32) -> Result<Vec<u8>, String> {
    let rgba = image::RgbaImage::from_raw(width, height, rgba_raw.to_vec())
        .ok_or_else(|| "Failed to construct RGBA image from buffer".to_string())?;

    let mut png_bytes = Vec::new();
    rgba.write_to(
        &mut std::io::Cursor::new(&mut png_bytes),
        image::ImageFormat::Png,
    )
    .map_err(|e| format!("Failed to encode PNG: {}", e))?;

    Ok(png_bytes)
}

/// Synthetic frame generator used by tests only; production capture reports errors instead.
#[cfg(test)]
pub fn create_fallback_capture(width: u32, height: u32) -> Result<ScreenCaptureResult, String> {
    let effective_width = if width == 0 { 1920 } else { width };
    let effective_height = if height == 0 { 1080 } else { height };

    // Fill with dark luxury foundation: #12141a
    let mut raw_bytes = vec![0u8; (effective_width * effective_height * 4) as usize];
    for chunk in raw_bytes.chunks_exact_mut(4) {
        chunk[0] = 18;
        chunk[1] = 20;
        chunk[2] = 26;
        chunk[3] = 255;
    }

    let png_bytes = encode_rgba_to_png(&raw_bytes, effective_width, effective_height)?;
    let base64_png = base64::engine::general_purpose::STANDARD.encode(&png_bytes);

    Ok(ScreenCaptureResult {
        base64_png,
        width: effective_width,
        height: effective_height,
    })
}

/// Parses (width, height) directly from a PNG buffer's IHDR chunk without full image decode.
pub fn parse_png_dimensions(bytes: &[u8]) -> Option<(u32, u32)> {
    if bytes.len() >= 24 && &bytes[0..8] == b"\x89PNG\r\n\x1a\n" && &bytes[12..16] == b"IHDR" {
        let w = u32::from_be_bytes([bytes[16], bytes[17], bytes[18], bytes[19]]);
        let h = u32::from_be_bytes([bytes[20], bytes[21], bytes[22], bytes[23]]);
        if w > 0 && h > 0 {
            return Some((w, h));
        }
    }
    None
}

/// Fast native capture on Linux Wayland (Hyprland / Sway / GNOME) avoiding slow XWayland hooks.
fn capture_wayland_native() -> Option<ScreenCaptureResult> {
    #[cfg(target_os = "linux")]
    {
        let is_wayland = std::env::var_os("WAYLAND_DISPLAY").is_some()
            || std::env::var_os("HYPRLAND_INSTANCE_SIGNATURE").is_some();
        if !is_wayland {
            return None;
        }

        // 1. Try `grim -` (standard Wayland screenshot tool, returns PNG to stdout)
        if let Ok(output) = std::process::Command::new("grim").arg("-").output() {
            if output.status.success() && output.stdout.len() >= 24 && &output.stdout[0..8] == b"\x89PNG\r\n\x1a\n" {
                let (width, height) = parse_png_dimensions(&output.stdout).unwrap_or((1920, 1080));
                let base64_png = base64::engine::general_purpose::STANDARD.encode(&output.stdout);
                tracing::info!(target: "ghostboard::window", "Captured display using native `grim` ({}x{})", width, height);
                return Some(ScreenCaptureResult {
                    base64_png,
                    width,
                    height,
                });
            }
        }

        // 2. Try file-based capture via grim, spectacle, or gnome-screenshot
        let temp_path = std::env::temp_dir().join("ghostboard_cap.png");
        let temp_str = temp_path.to_string_lossy().to_string();

        let attempts = [
            ("grim", vec![temp_str.clone()]),
            ("spectacle", vec!["-b".into(), "-n".into(), "-o".into(), temp_str.clone()]),
            ("gnome-screenshot", vec!["-f".into(), temp_str.clone()]),
        ];

        for (bin, args) in attempts {
            if let Ok(status) = std::process::Command::new(bin).args(&args).status() {
                if status.success() && temp_path.exists() {
                    if let Ok(bytes) = std::fs::read(&temp_path) {
                        let _ = std::fs::remove_file(&temp_path);
                        if bytes.len() >= 24 && &bytes[0..8] == b"\x89PNG\r\n\x1a\n" {
                            let (width, height) = parse_png_dimensions(&bytes).unwrap_or((1920, 1080));
                            let base64_png = base64::engine::general_purpose::STANDARD.encode(&bytes);
                            tracing::info!(target: "ghostboard::window", "Captured display using native `{}`", bin);
                            return Some(ScreenCaptureResult {
                                base64_png,
                                width,
                                height,
                            });
                        }
                    }
                }
            }
        }
    }
    None
}

fn raw_rgba_capture() -> Result<(Vec<u8>, u32, u32), String> {
    let monitors = xcap::Monitor::all().map_err(|e| format!("Failed to enumerate displays: {e}"))?;
    let primary = monitors
        .iter()
        .find(|m| m.is_primary().unwrap_or(false))
        .or_else(|| monitors.first())
        .ok_or_else(|| "No display available for capture".to_string())?;

    let img = primary
        .capture_image()
        .map_err(|e| format!("Display capture failed: {e}"))?;
    let width = img.width();
    let height = img.height();
    Ok((img.into_raw(), width, height))
}

type XcapReply = std::thread::Result<Result<(Vec<u8>, u32, u32), String>>;
type XcapRequest = mpsc::Sender<XcapReply>;

/// `true` while the single persistent `xcap` capture worker is executing a driver call.
/// A hung OS capture driver call cannot be cancelled, so instead of spawning additional
/// threads on timeout we refuse new captures until the active call returns.
static XCAP_IN_FLIGHT: AtomicBool = AtomicBool::new(false);

/// Single persistent worker thread for `xcap` calls so timed-out captures never leak
/// additional OS threads across the lifetime of the application.
static XCAP_WORKER: OnceLock<Result<mpsc::Sender<XcapRequest>, String>> = OnceLock::new();

struct InFlightGuard;
impl Drop for InFlightGuard {
    fn drop(&mut self) {
        XCAP_IN_FLIGHT.store(false, Ordering::SeqCst);
    }
}

fn xcap_worker_sender() -> Result<&'static mpsc::Sender<XcapRequest>, String> {
    let entry = XCAP_WORKER.get_or_init(|| {
        let (req_tx, req_rx) = mpsc::channel::<XcapRequest>();
        std::thread::Builder::new()
            .name("ghostboard-xcap-worker".into())
            .spawn(move || {
                while let Ok(reply_tx) = req_rx.recv() {
                    let _guard = InFlightGuard;
                    let result = std::panic::catch_unwind(raw_rgba_capture);
                    let _ = reply_tx.send(result);
                }
            })
            .map(|_| req_tx)
            .map_err(|e| format!("Failed to start persistent xcap worker thread: {e}"))
    });
    entry.as_ref().map_err(|e| e.clone())
}

/// Captures the primary display as raw RGBA bytes using the single persistent `xcap` worker
/// with a bounded `timeout`. Never spawns a second thread if a prior driver call is hung.
pub fn capture_primary_rgba_with_timeout(timeout: Duration) -> Result<(Vec<u8>, u32, u32), String> {
    if XCAP_IN_FLIGHT
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return Err("A previous screen capture is still running (driver unresponsive)".to_string());
    }

    let worker_tx = match xcap_worker_sender() {
        Ok(tx) => tx,
        Err(e) => {
            XCAP_IN_FLIGHT.store(false, Ordering::SeqCst);
            return Err(e);
        }
    };

    let (reply_tx, reply_rx) = mpsc::channel();
    if worker_tx.send(reply_tx).is_err() {
        XCAP_IN_FLIGHT.store(false, Ordering::SeqCst);
        return Err("Capture worker thread disconnected".to_string());
    }

    match reply_rx.recv_timeout(timeout) {
        Ok(Ok(Ok(frame))) => Ok(frame),
        Ok(Ok(Err(e))) => {
            tracing::warn!(target: "ghostboard::window", "Display capture failed: {}", e);
            Err(e)
        }
        Ok(Err(_panic)) => Err("Display capture driver panicked".to_string()),
        Err(mpsc::RecvTimeoutError::Timeout) => {
            tracing::warn!(
                target: "ghostboard::window",
                "Display capture timed out; persistent xcap worker marked busy until driver returns"
            );
            Err("Display capture timed out".to_string())
        }
        Err(mpsc::RecvTimeoutError::Disconnected) => {
            XCAP_IN_FLIGHT.store(false, Ordering::SeqCst);
            Err("Capture worker terminated unexpectedly".to_string())
        }
    }
}

/// Captures the primary or active display. On Wayland tries `grim` / `spectacle` first (<50ms).
/// Falls back to `xcap` via the single persistent worker with a 2000ms timeout.
/// Real failures are returned as `Err` — callers must never receive a fabricated blank frame.
pub fn capture_screen_native() -> Result<ScreenCaptureResult, String> {
    if let Some(res) = capture_wayland_native() {
        return Ok(res);
    }

    let (raw_bytes, width, height) = capture_primary_rgba_with_timeout(Duration::from_millis(2000))?;
    let png_bytes = encode_rgba_to_png(&raw_bytes, width, height)?;
    Ok(ScreenCaptureResult {
        base64_png: base64::engine::general_purpose::STANDARD.encode(&png_bytes),
        width,
        height,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_create_fallback_capture_dimensions() {
        let res = create_fallback_capture(800, 600).expect("Fallback capture failed");
        assert_eq!(res.width, 800);
        assert_eq!(res.height, 600);
        assert!(!res.base64_png.is_empty());

        let decoded = base64::engine::general_purpose::STANDARD
            .decode(&res.base64_png)
            .expect("Valid base64 PNG");
        // Check PNG magic header: \x89PNG\r\n\x1a\n
        assert_eq!(&decoded[0..8], b"\x89PNG\r\n\x1a\n");
    }

    #[test]
    fn test_create_fallback_zero_dimensions_defaults() {
        let res = create_fallback_capture(0, 0).expect("Zero dimensions handled");
        assert_eq!(res.width, 1920);
        assert_eq!(res.height, 1080);
    }

    #[test]
    fn test_capture_screen_native_returns_real_frame_or_error() {
        // Headless CI has no display: an honest Err is expected, never a fake blank frame.
        match capture_screen_native() {
            Ok(res) => {
                assert!(res.width > 0 && res.height > 0);
                let decoded = base64::engine::general_purpose::STANDARD
                    .decode(&res.base64_png)
                    .expect("Base64 string decodable");
                assert_eq!(&decoded[0..8], b"\x89PNG\r\n\x1a\n");
            }
            Err(e) => assert!(!e.is_empty()),
        }
    }

    #[test]
    fn test_xcap_in_flight_prevents_concurrent_spawn() {
        let prev = XCAP_IN_FLIGHT.swap(true, Ordering::SeqCst);
        let err = capture_primary_rgba_with_timeout(Duration::from_millis(50))
            .expect_err("must reject concurrent capture while prior driver call is in flight");
        XCAP_IN_FLIGHT.store(prev, Ordering::SeqCst);
        assert!(err.contains("still running"), "unexpected error: {err}");
    }

    #[test]
    fn test_screen_capture_result_serde_roundtrip() {
        let original = ScreenCaptureResult {
            base64_png: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==".to_string(),
            width: 1920,
            height: 1080,
        };
        let json = serde_json::to_string(&original).expect("JSON serialization");
        let deserialized: ScreenCaptureResult = serde_json::from_str(&json).expect("JSON deserialization");
        assert_eq!(original, deserialized);
    }

    #[test]
    fn test_encode_rgba_to_png_magic_bytes() {
        let dummy_rgba = vec![255u8; 10 * 10 * 4];
        let png = encode_rgba_to_png(&dummy_rgba, 10, 10).expect("Encoding succeeds");
        assert_eq!(&png[0..8], b"\x89PNG\r\n\x1a\n");
    }
}
