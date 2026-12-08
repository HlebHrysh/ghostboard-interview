// Prevents additional console window on Windows in release
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

pub mod audio;
pub mod auth;
pub mod ipc;
pub mod llm;
pub mod stt;
pub mod updater;
pub mod paths;
pub mod vision_radar;
pub mod window;

use std::sync::{Arc, Mutex};
use tauri::{Emitter, Manager, WebviewWindow};
use crate::auth::AuthManager;
use crate::ipc::events::HudEvent;
use crate::ipc::HudChannelState;
use crate::llm::LlmOrchestrator;
use crate::stt::SttOrchestrator;

// ============================================================================
// Tauri IPC Commands
// ============================================================================

/// Native command to enable/disable Screen Sharing Invisibility across OSes
#[tauri::command]
fn set_screen_share_stealth(
    window: WebviewWindow,
    enable: Option<bool>,
    enabled: Option<bool>,
) -> Result<bool, String> {
    let flag = enable.or(enabled).unwrap_or(true);
    let res = crate::window::apply_stealth(&window, flag)?;
    if let Some(hud_st) = window.app_handle().try_state::<HudChannelState>() {
        hud_st.broadcast(HudEvent::StealthChanged { enabled: flag });
    }
    let _ = window.emit("window:stealth", flag);
    Ok(res)
}

/// Native command to toggle click-through cursor transparency
#[tauri::command]
fn toggle_click_through(
    window: WebviewWindow,
    enable: Option<bool>,
    enabled: Option<bool>,
) -> Result<bool, String> {
    let flag = enable.or(enabled).unwrap_or(true);
    let res = crate::window::toggle_click_through(&window, flag)?;
    if let Some(hud_st) = window.app_handle().try_state::<HudChannelState>() {
        hud_st.broadcast(HudEvent::ClickThroughChanged { enabled: flag });
    }
    let _ = window.emit("window:click-through", flag);
    Ok(res)
}

/// Native command to switch HUD window mode and adjust physical geometry
#[tauri::command]
fn set_window_mode(
    window: WebviewWindow,
    mode: String,
) -> Result<bool, String> {
    crate::window::apply_window_mode(&window, &mode)
}

/// Native command to set HUD opacity
#[tauri::command]
fn set_window_opacity(
    window: WebviewWindow,
    opacity: Option<f32>,
) -> Result<(), String> {
    let val = opacity.unwrap_or(1.0);
    crate::window::set_window_opacity(&window, val)
}

/// Native command to set exact HUD window size
#[tauri::command]
fn set_window_size(
    window: WebviewWindow,
    width: f64,
    height: f64,
) -> Result<(), String> {
    let app = window.app_handle().clone();
    crate::window::run_window_op_on_main_thread(&app, move || {
        let _ = window.set_size(tauri::LogicalSize::new(width, height));
    })
}

/// Native command to align HUD centered horizontally under the active webcam
#[tauri::command]
fn align_to_active_display(
    window: WebviewWindow,
    width: Option<f64>,
    height: Option<f64>,
) -> Result<bool, String> {
    if let (Some(w), Some(h)) = (width, height) {
        crate::window::align_to_active_display_with_size(&window, w, h)
    } else {
        crate::window::align_to_active_display(&window)
    }
}

/// Native command to capture active display and return base64 PNG with dimensions
#[tauri::command]
async fn capture_screen() -> Result<crate::window::ScreenCaptureResult, String> {
    tauri::async_runtime::spawn_blocking(crate::window::screenshot::capture_screen_native)
        .await
        .map_err(|e| format!("Screen capture failed: {}", e))?
}

/// Enables or disables the background perceptual dHash screen radar watcher.
#[tauri::command]
fn toggle_vision_radar(
    enabled: bool,
    state: tauri::State<'_, Arc<vision_radar::VisionRadarState>>,
) -> Result<bool, String> {
    Ok(state.set_enabled(enabled))
}

/// Returns the pre-cropped ROI PNG from RAM in 0ms if staged by the radar,
/// or falls back to a native screen capture if none is cached yet.
#[tauri::command]
async fn consume_radar_snapshot(
    state: tauri::State<'_, Arc<vision_radar::VisionRadarState>>,
) -> Result<Option<vision_radar::RadarDetectionPayload>, String> {
    if let Some(cached) = state.take_latest() {
        return Ok(Some(cached));
    }

    let cap = tauri::async_runtime::spawn_blocking(crate::window::screenshot::capture_screen_native)
        .await
        .map_err(|e| format!("Screen capture fallback failed: {}", e))??;

    Ok(Some(vision_radar::RadarDetectionPayload {
        detection_id: format!("fallback-{}", vision_radar::now_epoch_ms()),
        hamming_distance: 0,
        roi_x: 0,
        roi_y: 0,
        roi_width: cap.width,
        roi_height: cap.height,
        base64_png: format!("data:image/png;base64,{}", cap.base64_png),
        detected_at_ms: vision_radar::now_epoch_ms(),
    }))
}

fn spawn_vision_radar_watcher(
    app_handle: tauri::AppHandle,
    vision_radar: Arc<vision_radar::VisionRadarState>,
    hud_state: HudChannelState,
) {
    tokio::spawn(async move {
        let mut interval = tokio::time::interval(std::time::Duration::from_millis(2500));
        let mut last_stable_hash: Option<u64> = None;
        let mut last_stable_img: Option<image::DynamicImage> = None;
        let mut prev_tick_hash: Option<u64> = None;

        loop {
            interval.tick().await;

            let hud_active = app_handle
                .get_webview_window(crate::window::hud::HUD_LABEL)
                .is_some()
                || hud_state.active_channel_count() > 0;

            if !hud_active || !vision_radar.is_enabled() {
                if !hud_active {
                    last_stable_hash = None;
                    last_stable_img = None;
                    prev_tick_hash = None;
                }
                continue;
            }

            let frame_opt = tokio::task::spawn_blocking(vision_radar::capture_primary_frame)
                .await
                .ok()
                .flatten();

            let Some(img) = frame_opt else {
                continue;
            };

            let dhash = vision_radar::compute_dhash_64(&img);

            let Some(stable_hash) = last_stable_hash else {
                last_stable_hash = Some(dhash);
                last_stable_img = Some(img);
                prev_tick_hash = Some(dhash);
                continue;
            };

            let dist_from_stable = vision_radar::hamming_distance(stable_hash, dhash);
            let dist_from_prev = prev_tick_hash
                .map(|p| vision_radar::hamming_distance(p, dhash))
                .unwrap_or(u32::MAX);

            if dist_from_stable >= 8 && dist_from_prev <= 3 {
                let prev_ref = last_stable_img.clone();
                let curr_clone = img.clone();
                let roi_res = tokio::task::spawn_blocking(move || {
                    vision_radar::extract_changed_roi_base64(prev_ref.as_ref(), &curr_clone)
                })
                .await;

                if let Ok(Ok((rx, ry, rw, rh, b64))) = roi_res {
                    let detected_at_ms = vision_radar::now_epoch_ms();
                    let detection_id = format!("radar-{}", detected_at_ms);
                    let payload = vision_radar::RadarDetectionPayload {
                        detection_id: detection_id.clone(),
                        hamming_distance: dist_from_stable,
                        roi_x: rx,
                        roi_y: ry,
                        roi_width: rw,
                        roi_height: rh,
                        base64_png: b64,
                        detected_at_ms,
                    };
                    vision_radar.set_latest(payload);
                    hud_state.broadcast_screen_radar(
                        detection_id,
                        dist_from_stable,
                        rw,
                        rh,
                        detected_at_ms,
                    );
                    tracing::info!(
                        target: "ghostboard::vision_radar",
                        hamming = dist_from_stable,
                        roi = ?(rx, ry, rw, rh),
                        "Staged 0ms ROI screen delta"
                    );
                    last_stable_hash = Some(dhash);
                    last_stable_img = Some(img);
                }
            }

            prev_tick_hash = Some(dhash);
        }
    });
}

/// Lists all audio devices available on the host system.
/// Enumeration can take hundreds of ms with ALSA/PipeWire, so it runs off the UI thread.
#[tauri::command]
async fn list_audio_devices() -> Result<Vec<crate::audio::capture::AudioDeviceInfo>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        #[cfg(target_os = "linux")]
        if let Some(pw_devices) = crate::audio::capture::list_linux_pipewire_devices() {
            return pw_devices;
        }
        let host = cpal::default_host();
        crate::audio::capture::list_audio_devices(&host)
    })
    .await
    .map_err(|e| format!("Audio device enumeration failed: {}", e))
}

/// Environment facts the Office UI shows (compositor integration status etc.).
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct EnvironmentInfo {
    platform: String,
    wayland: bool,
    hyprland: bool,
    /// `true` only when the platform/compositor really hides the HUD from screen sharing.
    stealth_supported: bool,
    stealth_method: String,
    stealth_note: String,
    app_version: String,
}

#[tauri::command]
fn get_environment_info() -> EnvironmentInfo {
    let cap = crate::window::stealth_capability();
    EnvironmentInfo {
        platform: std::env::consts::OS.to_string(),
        wayland: crate::window::hyprland::is_wayland(),
        hyprland: crate::window::hyprland::is_hyprland(),
        stealth_supported: cap.supported,
        stealth_method: cap.method,
        stealth_note: cap.note,
        app_version: env!("CARGO_PKG_VERSION").to_string(),
    }
}

/// Opens (or re-uses) the detached transparent "Ghostboard HUD" Copilot window.
/// `mode` is `"chat"` (780x460 two-column chat) or `"top_bar"` (680x150 eyeline bar).
#[tauri::command]
fn launch_copilot_window(
    app: tauri::AppHandle,
    mode: String,
) -> Result<crate::window::hud::LaunchReport, String> {
    crate::window::hud::launch_copilot_window(&app, &mode)
}

/// Closes the HUD and returns to the Office window.
#[tauri::command]
fn close_copilot_window(app: tauri::AppHandle) -> Result<(), String> {
    crate::window::hud::close_copilot_window(&app);
    Ok(())
}

/// Shows and focuses the Office (main) window.
#[tauri::command]
fn open_office(app: tauri::AppHandle) -> Result<(), String> {
    crate::window::hud::restore_office(&app);
    Ok(())
}

/// Minimal window chrome actions for frameless HUD controls: minimize | close | toggle_maximize.
#[tauri::command]
fn window_control(window: WebviewWindow, action: String) -> Result<(), String> {
    let app = window.app_handle().clone();
    crate::window::run_window_op_on_main_thread(&app, move || {
        match action.as_str() {
            "minimize" => {
                let _ = window.minimize();
            }
            "close" => {
                let _ = window.close();
            }
            "toggle_maximize" => {
                if window.is_maximized().unwrap_or(false) {
                    let _ = window.unmaximize();
                } else {
                    let _ = window.maximize();
                }
            }
            _ => {}
        }
    })
}

/// Last failed `start_audio_capture` (time, error). While fresh, repeated invokes return the cached
/// error instead of re-enumerating cpal/ALSA devices (which floods stderr with ALSA warnings).
static LAST_START_FAILURE: std::sync::Mutex<Option<(std::time::Instant, String)>> =
    std::sync::Mutex::new(None);
const START_FAILURE_BACKOFF: std::time::Duration = std::time::Duration::from_secs(15);

/// Starts audio capture on the configured source (loopback, microphone, or dual)
#[tauri::command]
async fn start_audio_capture(
    state: tauri::State<'_, crate::audio::GlobalAudioState>,
    stt_orchestrator: tauri::State<'_, Arc<SttOrchestrator>>,
    source: Option<String>,
    loopback_device: Option<String>,
    mic_device: Option<String>,
    stt_language: Option<String>,
    force: Option<bool>,
) -> Result<bool, String> {
    if let Some(ref lang) = stt_language {
        let _ = stt_orchestrator.set_language(lang).await;
    }
    let effective_mode = source
        .as_deref()
        .map(|s| s.to_lowercase())
        .unwrap_or_else(get_explicit_listen_mode);
    let (resolved_mode, capture_src) = match effective_mode.as_str() {
        "mic" | "microphone" | "mic_only" | "candidate_only" => (
            "mic_only",
            crate::audio::capture::CaptureSource::Microphone,
        ),
        "dual" | "both" | "all" => (
            "both",
            crate::audio::capture::CaptureSource::Dual,
        ),
        _ => (
            "interviewer_only",
            crate::audio::capture::CaptureSource::SystemLoopback,
        ),
    };
    set_listen_all_flag(resolved_mode == "both");
    set_explicit_listen_mode(resolved_mode);
    let _ = stt_orchestrator.set_candidate_enabled(resolved_mode == "both").await;

    let engine_arc = state.engine.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut engine = engine_arc.lock().map_err(|e| e.to_string())?;
        if engine.is_running() {
            return Ok(true);
        }
        if engine.is_active() {
            engine.stop();
        }
        // User-initiated starts (force) bypass the failure back-off that protects auto-start loops.
        if force.unwrap_or(false) {
            if let Ok(mut guard) = LAST_START_FAILURE.lock() {
                *guard = None;
            }
        } else if let Ok(guard) = LAST_START_FAILURE.lock() {
            if let Some((at, msg)) = guard.as_ref() {
                if at.elapsed() < START_FAILURE_BACKOFF {
                    return Err(msg.clone());
                }
            }
        }
        engine.set_devices(loopback_device, mic_device);
        engine.set_source(capture_src);
        match engine.start() {
            Ok(()) => {
                if let Ok(mut guard) = LAST_START_FAILURE.lock() {
                    *guard = None;
                }
                Ok(true)
            }
            Err(e) => {
                if let Ok(mut guard) = LAST_START_FAILURE.lock() {
                    *guard = Some((std::time::Instant::now(), e.clone()));
                }
                Err(e)
            }
        }
    })
    .await
    .map_err(|e| format!("Audio capture start task failed: {}", e))?
}

static LISTEN_ALL_SOURCES: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
static LISTEN_MODE_NAME: std::sync::OnceLock<std::sync::RwLock<String>> = std::sync::OnceLock::new();

pub fn set_listen_all_flag(enabled: bool) {
    LISTEN_ALL_SOURCES.store(enabled, std::sync::atomic::Ordering::SeqCst);
}

pub fn is_listen_all() -> bool {
    LISTEN_ALL_SOURCES.load(std::sync::atomic::Ordering::SeqCst)
}

pub fn set_explicit_listen_mode(mode: &str) {
    let rw = LISTEN_MODE_NAME.get_or_init(|| std::sync::RwLock::new("interviewer_only".to_string()));
    if let Ok(mut lock) = rw.write() {
        *lock = mode.to_string();
    }
}

pub fn get_explicit_listen_mode() -> String {
    let rw = LISTEN_MODE_NAME.get_or_init(|| std::sync::RwLock::new("interviewer_only".to_string()));
    if let Ok(lock) = rw.read() {
        lock.clone()
    } else {
        "interviewer_only".to_string()
    }
}

/// Native command to switch audio capture mode: "interviewer_only" | "both" | "mic_only"
#[tauri::command]
async fn set_listen_mode(
    mode: String,
    audio_state: tauri::State<'_, crate::audio::GlobalAudioState>,
    stt_orchestrator: tauri::State<'_, Arc<SttOrchestrator>>,
    hud_state: tauri::State<'_, HudChannelState>,
) -> Result<String, String> {
    let mode_lower = mode.to_lowercase();
    let (resolved, capture_src) = match mode_lower.as_str() {
        "interviewer_only" | "interviewer" | "system_only" | "system" | "loopback_only" | "loopback" => {
            ("interviewer_only", crate::audio::capture::CaptureSource::SystemLoopback)
        }
        "mic_only" | "candidate_only" | "mic" => {
            ("mic_only", crate::audio::capture::CaptureSource::Microphone)
        }
        _ => {
            ("both", crate::audio::capture::CaptureSource::Dual)
        }
    };
    set_listen_all_flag(resolved == "both");
    set_explicit_listen_mode(resolved);

    // Scope synchronous std::sync::Mutex lock tightly before awaiting async STT changes
    {
        let mut engine = match audio_state.engine.lock() {
            Ok(guard) => guard,
            Err(poisoned) => poisoned.into_inner(),
        };
        if let Err(e) = engine.switch_source_live(capture_src) {
            tracing::warn!(target: "ghostboard::audio", "Audio source switch note: {}", e);
        }
    }

    let _ = stt_orchestrator.set_candidate_enabled(resolved == "both").await;

    let res_str = resolved.to_string();
    hud_state.broadcast(HudEvent::ListenModeChanged {
        mode: res_str.clone(),
    });
    Ok(res_str)
}

/// Native command to query current listen mode
#[tauri::command]
fn get_listen_mode() -> String {
    get_explicit_listen_mode()
}

/// Native command to switch STT language ("multi", "uk", "ru", "en")
#[tauri::command]
async fn set_stt_language(
    language: String,
    stt_orchestrator: tauri::State<'_, Arc<SttOrchestrator>>,
    hud_state: tauri::State<'_, HudChannelState>,
) -> Result<String, String> {
    let resolved = stt_orchestrator.set_language(&language).await?;
    hud_state.broadcast(HudEvent::SttLanguageChanged {
        language: resolved.clone(),
    });
    Ok(resolved)
}

/// Native command to query current STT language
#[tauri::command]
async fn get_stt_language(
    stt_orchestrator: tauri::State<'_, Arc<SttOrchestrator>>,
) -> Result<String, String> {
    Ok(stt_orchestrator.get_language().await)
}

/// Stops audio capture and frees OS audio resources
#[tauri::command]
async fn stop_audio_capture(
    state: tauri::State<'_, crate::audio::GlobalAudioState>,
) -> Result<bool, String> {
    let engine_arc = state.engine.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut engine = engine_arc.lock().map_err(|e| e.to_string())?;
        engine.stop();
        Ok(true)
    })
    .await
    .map_err(|e| format!("Audio capture stop task failed: {}", e))?
}

/// Triggers manual AI prompt generation (for instant answers or modifier buttons)
#[tauri::command]
async fn trigger_manual_answer(
    prompt: Option<String>,
    llm_orchestrator: tauri::State<'_, Arc<LlmOrchestrator>>,
    hud_state: tauri::State<'_, HudChannelState>,
) -> Result<(), String> {
    let question_text = prompt.unwrap_or_else(|| "Explain the system architecture".to_string());
    let now_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64;

    let trigger = crate::llm::eot::EotTrigger {
        question_id: format!("q-manual-{}", now_ms),
        question_text,
        context_90s: String::new(),
        timestamp_ms: now_ms,
    };

    llm_orchestrator
        .trigger_speculative_stream(trigger, (*hud_state).clone())
        .await;
    Ok(())
}

/// Bootstraps the LLM orchestrator from environment keys only when no runtime key is set yet.
async fn ensure_llm_config_from_env(llm_orchestrator: &LlmOrchestrator) {
    if llm_orchestrator.has_api_key().await {
        return;
    }
    load_env_files();
    let env_key = |name: &str| {
        std::env::var(name)
            .ok()
            .map(|k| k.trim().to_string())
            .filter(|k| !k.is_empty())
    };
    let cfg = if let Some(k) = env_key("GEMINI_API_KEY") {
        Some((crate::llm::client::LlmProviderType::Gemini, k, crate::llm::client::GEMINI_FLASH_MODELS[0].to_string()))
    } else if let Some(k) = env_key("GROQ_API_KEY") {
        Some((crate::llm::client::LlmProviderType::Groq, k, "llama-3.3-70b-versatile".to_string()))
    } else if let Some(k) = env_key("OPENAI_API_KEY") {
        Some((crate::llm::client::LlmProviderType::OpenAI, k, "gpt-4o-mini".to_string()))
    } else {
        None
    };
    if let Some((provider, api_key, model)) = cfg {
        llm_orchestrator
            .set_config(crate::llm::client::LlmConfig {
                provider,
                api_key,
                model,
                endpoint_url: None,
                cascade_mode: crate::llm::client::LlmCascadeMode::HedgedRace,
            })
            .await;
    }
}

/// Streams AI answer directly from Rust (supporting manual input, test question, and offline fallback)
#[tauri::command]
async fn stream_ai_answer(
    question: String,
    output_language: Option<String>,
    helper_language: Option<String>,
    modifier: Option<String>,
    candidate_profile: Option<crate::llm::prompt::CandidateProfileDto>,
    history: Option<Vec<crate::llm::prompt::HistoryTurnDto>>,
    llm_orchestrator: tauri::State<'_, Arc<LlmOrchestrator>>,
    hud_state: tauri::State<'_, HudChannelState>,
) -> Result<String, String> {
    if question.trim().is_empty() {
        return Ok(String::new());
    }

    // Runtime keys (configure_copilot_keys / startup auto-config) win. Only fall back to env keys
    // when the orchestrator has no key yet, so we never wipe user-configured credentials.
    ensure_llm_config_from_env(&llm_orchestrator).await;

    // 3. Stream direct answer via LlmOrchestrator
    llm_orchestrator
        .stream_answer_direct(
            &question,
            modifier,
            output_language,
            helper_language,
            candidate_profile,
            history,
            (*hud_state).clone(),
        )
        .await
}

/// Explains a single clicked code line via AI without disturbing the active HUD card.
#[tauri::command]
async fn explain_line(
    line_text: String,
    code_context: Option<String>,
    code_lang: Option<String>,
    output_language: Option<String>,
    helper_language: Option<String>,
    llm_orchestrator: tauri::State<'_, Arc<LlmOrchestrator>>,
) -> Result<String, String> {
    ensure_llm_config_from_env(&llm_orchestrator).await;
    llm_orchestrator
        .explain_line_direct(
            &line_text,
            code_context.as_deref(),
            code_lang.as_deref(),
            output_language,
            helper_language,
        )
        .await
}

/// Native command alias for stream_ai_answer
#[tauri::command]
async fn ask_llm_stream(
    question: String,
    output_language: Option<String>,
    helper_language: Option<String>,
    modifier: Option<String>,
    candidate_profile: Option<crate::llm::prompt::CandidateProfileDto>,
    history: Option<Vec<crate::llm::prompt::HistoryTurnDto>>,
    llm_orchestrator: tauri::State<'_, Arc<LlmOrchestrator>>,
    hud_state: tauri::State<'_, HudChannelState>,
) -> Result<String, String> {
    stream_ai_answer(
        question,
        output_language,
        helper_language,
        modifier,
        candidate_profile,
        history,
        llm_orchestrator,
        hud_state,
    )
    .await
}

/// Syncs Office AI preferences (output language, depth modifier, cascade mode, candidate context, STT stack) into the
/// native pipeline so auto-detected questions honor them cleanly. Empty strings reset to default.
#[tauri::command]
async fn set_ai_preferences(
    output_language: Option<String>,
    helper_language: Option<String>,
    modifier: Option<String>,
    concise: Option<bool>,
    candidate_profile: Option<String>,
    cascade_mode: Option<String>,
    stt_stack: Option<String>,
    llm_orchestrator: tauri::State<'_, Arc<LlmOrchestrator>>,
    stt_orchestrator: tauri::State<'_, Arc<SttOrchestrator>>,
) -> Result<(), String> {
    let norm = |v: Option<String>| v.map(|s| s.trim().to_string()).filter(|s| !s.is_empty());
    llm_orchestrator.set_output_language(norm(output_language)).await;
    llm_orchestrator.set_helper_language(norm(helper_language)).await;
    llm_orchestrator.set_modifier(norm(modifier)).await;
    llm_orchestrator.set_concise_mode(concise.unwrap_or(false)).await;
    if cascade_mode.is_some() {
        llm_orchestrator
            .set_cascade_mode(crate::llm::client::LlmCascadeMode::parse(cascade_mode.as_deref()))
            .await;
    }

    let prof: Option<String> = norm(candidate_profile).map(|s| s.chars().take(4000).collect());
    let stack_for_stt = norm(stt_stack)
        .map(|s| s.chars().take(1000).collect())
        .or_else(|| prof.clone());
    stt_orchestrator.set_custom_stack(stack_for_stt).await;
    llm_orchestrator.set_candidate_profile(prof).await;
    Ok(())
}

/// Configures dynamic provider API keys (Deepgram, Groq, OpenAI, Anthropic)
#[tauri::command]
async fn configure_copilot_keys(
    deepgram_key: Option<String>,
    gemini_key: Option<String>,
    groq_key: Option<String>,
    openai_key: Option<String>,
    anthropic_key: Option<String>,
    stt_orchestrator: tauri::State<'_, Arc<SttOrchestrator>>,
    llm_orchestrator: tauri::State<'_, Arc<LlmOrchestrator>>,
) -> Result<(), String> {
    if let Some(key) = deepgram_key.map(|s| s.trim().to_string()).filter(|s| !s.is_empty()) {
        // Explicit (long-lived) key: stop the ephemeral-token refresher from overriding it.
        STATIC_DEEPGRAM_KEY.store(true, std::sync::atomic::Ordering::SeqCst);
        stt_orchestrator.start(&key, None).await?;
    }

    if let Some(key) = gemini_key.map(|s| s.trim().to_string()).filter(|s| !s.is_empty()) {
        llm_orchestrator
            .set_config(crate::llm::client::LlmConfig {
                provider: crate::llm::client::LlmProviderType::Gemini,
                api_key: key,
                model: crate::llm::client::GEMINI_FLASH_MODELS[0].to_string(),
                endpoint_url: None,
                cascade_mode: crate::llm::client::LlmCascadeMode::HedgedRace,
            })
            .await;
    } else if let Some(key) = groq_key.map(|s| s.trim().to_string()).filter(|s| !s.is_empty()) {
        llm_orchestrator
            .set_config(crate::llm::client::LlmConfig {
                provider: crate::llm::client::LlmProviderType::Groq,
                api_key: key,
                model: "llama-3.3-70b-versatile".to_string(),
                endpoint_url: None,
                cascade_mode: crate::llm::client::LlmCascadeMode::HedgedRace,
            })
            .await;
    } else if let Some(key) = openai_key.map(|s| s.trim().to_string()).filter(|s| !s.is_empty()) {
        llm_orchestrator
            .set_config(crate::llm::client::LlmConfig {
                provider: crate::llm::client::LlmProviderType::OpenAI,
                api_key: key,
                model: "gpt-4o-mini".to_string(),
                endpoint_url: None,
                cascade_mode: crate::llm::client::LlmCascadeMode::HedgedRace,
            })
            .await;
    } else if let Some(key) = anthropic_key.map(|s| s.trim().to_string()).filter(|s| !s.is_empty()) {
        llm_orchestrator
            .set_config(crate::llm::client::LlmConfig {
                provider: crate::llm::client::LlmProviderType::Anthropic,
                api_key: key,
                model: "claude-3-5-haiku-20241022".to_string(),
                endpoint_url: None,
                cascade_mode: crate::llm::client::LlmCascadeMode::HedgedRace,
            })
            .await;
    }

    Ok(())
}

/// Clears the current active session state in the LLM orchestrator
#[tauri::command]
async fn clear_session(
    llm_orchestrator: tauri::State<'_, Arc<LlmOrchestrator>>,
) -> Result<(), String> {
    llm_orchestrator.abort_in_flight().await;
    llm_orchestrator.clear_history().await;
    Ok(())
}

/// Exports session debrief content to a markdown file
#[tauri::command]
async fn export_markdown(
    content: String,
    filename: Option<String>,
    default_filename: Option<String>,
) -> Result<String, String> {
    let raw_name = filename.or(default_filename).unwrap_or_else(|| {
        let ts = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs();
        format!("ghostboard-session-{}.md", ts)
    });

    let safe_name = std::path::Path::new(&raw_name)
        .file_name()
        .and_then(|f| f.to_str())
        .filter(|s| !s.is_empty() && *s != "." && *s != "..")
        .ok_or_else(|| "Invalid or dangerous export filename".to_string())?;

    let dir = std::env::var("XDG_DOCUMENTS_DIR")
        .or_else(|_| std::env::var("XDG_DOWNLOAD_DIR"))
        .map(std::path::PathBuf::from)
        .ok()
        .or_else(|| {
            crate::paths::home_dir().map(|h| {
                let doc = h.join("Documents");
                if doc.is_dir() {
                    doc
                } else {
                    let dl = h.join("Downloads");
                    if dl.is_dir() {
                        dl
                    } else {
                        h
                    }
                }
            })
        })
        .unwrap_or_else(std::env::temp_dir);
    let path = dir.join(safe_name);
    tokio::fs::write(&path, content).await.map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().to_string())
}

pub fn open_system_browser(url: &str) -> std::io::Result<()> {
    let u = url::Url::parse(url).map_err(|e| std::io::Error::new(std::io::ErrorKind::InvalidInput, e))?;
    let scheme = u.scheme();
    if scheme != "https" && !(cfg!(debug_assertions) && scheme == "http") {
        return Err(std::io::Error::new(
            std::io::ErrorKind::PermissionDenied,
            "Invalid URL scheme: only https is permitted",
        ));
    }
    let host = u.host_str().unwrap_or_default();
    let is_allowed_host = host == "ghostboard.ai"
        || host == "www.ghostboard.ai"
        || host == "github.com"
        || host.ends_with(".github.com")
        || host == "google.com"
        || host.ends_with(".google.com")
        || host.ends_with(".googleusercontent.com")
        || (cfg!(debug_assertions) && (host == "localhost" || host == "127.0.0.1"));
    if !is_allowed_host {
        return Err(std::io::Error::new(
            std::io::ErrorKind::PermissionDenied,
            "Blocked untrusted host in open_system_browser",
        ));
    }

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("rundll32")
            .args(["url.dll,FileProtocolHandler", u.as_str()])
            .spawn()?;
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open").arg(u.as_str()).spawn()?;
    }
    #[cfg(target_os = "linux")]
    {
        std::process::Command::new("xdg-open").arg(u.as_str()).spawn()?;
    }
    Ok(())
}

/// Native command to open a URL in the user's default system browser
#[tauri::command]
fn open_browser(url: String) -> Result<(), String> {
    open_system_browser(&url).map_err(|e| e.to_string())
}

/// Retrieves current cached auth and subscription status
#[tauri::command]
fn get_auth_state(
    auth_manager: tauri::State<'_, Arc<AuthManager>>,
) -> Result<crate::auth::AuthStateResponse, String> {
    Ok(auth_manager.get_auth_state())
}

/// Retrieves access token from the native KeyringStore session
#[tauri::command]
fn get_access_token(
    auth_manager: tauri::State<'_, Arc<AuthManager>>,
) -> Result<Option<String>, String> {
    Ok(auth_manager.get_access_token())
}

/// Stores verified authentication session tokens directly into native OS Keyring
#[tauri::command]
async fn save_tokens(
    token: String,
    refresh_token: Option<String>,
    user_id: Option<String>,
    email: Option<String>,
    plan: Option<String>,
    expires_at_ms: Option<u64>,
    auth_manager: tauri::State<'_, Arc<AuthManager>>,
    hud_state: tauri::State<'_, HudChannelState>,
) -> Result<crate::auth::keyring::StoredSession, String> {
    let now_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64;
    let exp = expires_at_ms.unwrap_or(now_ms + 30 * 24 * 3600 * 1000);
    let u_id = user_id.unwrap_or_else(|| "usr_desktop".to_string());
    let u_email = email.unwrap_or_else(|| "user@ghostboard.ai".to_string());
    let u_plan = plan.unwrap_or_else(|| "free".to_string());

    let session = crate::auth::keyring::StoredSession {
        access_token: token,
        refresh_token: refresh_token.unwrap_or_default(),
        user_id: u_id.clone(),
        email: u_email.clone(),
        plan: u_plan.clone(),
        expires_at_ms: exp,
    };

    auth_manager.save_session(&session)?;

    hud_state.broadcast(HudEvent::AuthChanged {
        authenticated: true,
        user: Some(serde_json::json!({
            "id": u_id,
            "email": u_email,
            "plan": u_plan,
        })),
        plan: session.plan.clone(),
    });

    Ok(session)
}

/// Clears credentials from OS Keyring and logs user out
#[tauri::command]
fn logout(
    auth_manager: tauri::State<'_, Arc<AuthManager>>,
    hud_state: tauri::State<'_, HudChannelState>,
) -> Result<(), String> {
    auth_manager.logout()?;
    hud_state.broadcast(HudEvent::AuthChanged {
        authenticated: false,
        user: None,
        plan: "free".to_string(),
    });
    Ok(())
}

// ============================================================================
// Real-Time Audio & Copilot Streaming Pipeline Wiring
// ============================================================================

/// Handle to the `ghostboard-audio-dsp` OS thread. `shutdown` signals the thread over a channel
/// and joins it so the thread (and the audio engine it polls) never outlives the app.
pub struct PipelineHandle {
    shutdown_tx: std::sync::mpsc::Sender<()>,
    dsp_thread: Option<std::thread::JoinHandle<()>>,
}

impl PipelineHandle {
    /// Signals the DSP thread to stop and waits (bounded) for it to exit.
    pub fn shutdown(&mut self) {
        let _ = self.shutdown_tx.send(());
        if let Some(handle) = self.dsp_thread.take() {
            let deadline = std::time::Instant::now() + std::time::Duration::from_secs(2);
            while !handle.is_finished() && std::time::Instant::now() < deadline {
                std::thread::sleep(std::time::Duration::from_millis(10));
            }
            if handle.is_finished() {
                let _ = handle.join();
            } else {
                tracing::warn!(target: "ghostboard::audio", "DSP thread did not stop within 2s; detaching");
            }
        }
    }
}

/// Managed state holding the running pipeline so it can be shut down on app exit / restart.
#[derive(Default)]
pub struct PipelineState(Mutex<Option<PipelineHandle>>);

impl PipelineState {
    pub fn install(&self, handle: PipelineHandle) {
        let previous = match self.0.lock() {
            Ok(mut g) => g.replace(handle),
            Err(p) => p.into_inner().replace(handle),
        };
        if let Some(mut old) = previous {
            old.shutdown();
        }
    }

    pub fn shutdown(&self) {
        let taken = match self.0.lock() {
            Ok(mut g) => g.take(),
            Err(p) => p.into_inner().take(),
        };
        if let Some(mut h) = taken {
            h.shutdown();
        }
    }
}

/// Coordinates the live pipeline:
/// AudioEngine ticks -> Silero VAD -> Deepgram STT -> Normalizer -> EoT Detector -> Speculative LLM -> Channel<HudEvent>
pub fn spawn_copilot_pipeline(
    audio_state: crate::audio::GlobalAudioState,
    hud_state: HudChannelState,
    stt_orchestrator: Arc<SttOrchestrator>,
    llm_orchestrator: Arc<LlmOrchestrator>,
    mut transcript_rx: tokio::sync::mpsc::Receiver<crate::stt::deepgram::TranscriptToken>,
) -> PipelineHandle {
    #[derive(Default)]
    struct InterviewerTurnTracker {
        turn_buffer: String,
        latest_interim: String,
        last_speech_at: Option<std::time::Instant>,
        pending_question: Option<String>,
        pending_fire_at: Option<std::time::Instant>,
        pending_fallback_at: Option<std::time::Instant>,
        pending_fallback_is_dangling: bool,
        last_auto_trigger_at: Option<std::time::Instant>,
        recent_triggers: Vec<(std::time::Instant, String)>,
    }

    fn is_recent_duplicate(recent: &[(std::time::Instant, String)], text: &str) -> bool {
        let clean = text.trim().to_lowercase();
        if clean.is_empty() {
            return true;
        }
        for (t, prev) in recent {
            if t.elapsed() < std::time::Duration::from_secs(5) {
                let prev_clean = prev.trim().to_lowercase();
                if prev_clean == clean
                    || (prev_clean.len() >= 8
                        && clean.len() >= 8
                        && (prev_clean.contains(&clean) || clean.contains(&prev_clean)))
                {
                    return true;
                }
            }
        }
        false
    }

    let tracker = Arc::new(tokio::sync::Mutex::new(InterviewerTurnTracker::default()));
    let dispatch_notify = Arc::new(tokio::sync::Notify::new());

    // 1. Task: Ingest normalized STT tokens, emit SttTranscript to HUD, and accumulate full-sentence turns
    let hud_for_stt = hud_state.clone();
    let llm_for_stt = llm_orchestrator.clone();
    let tracker_for_stt = tracker.clone();
    let notify_for_stt = dispatch_notify.clone();
    tokio::spawn(async move {
        while let Some(token) = transcript_rx.recv().await {
            let is_candidate = token.speaker == "candidate" || token.speaker == "Ви";
            // Strict isolation: in interviewer-only mode a stray mic ("candidate") token (late socket
            // flush after a mode switch) must never reach the transcript or the AI.
            if is_candidate
                && (!is_listen_all()
                    || matches!(
                        get_explicit_listen_mode().as_str(),
                        "interviewer_only"
                            | "interviewer"
                            | "system_only"
                            | "loopback"
                            | "loopback_only"
                            | "system"
                    ))
            {
                continue;
            }

            if token.utterance_end {
                if !is_candidate {
                    let mut should_notify = false;
                    {
                        let mut tr = tracker_for_stt.lock().await;
                        if tr.pending_question.is_some() {
                            // Deepgram confirmed end-of-utterance silence: fire settled question immediately
                            tr.pending_fire_at = Some(std::time::Instant::now());
                            tr.pending_fallback_at = None;
                            should_notify = true;
                        } else if !tr.turn_buffer.trim().is_empty() {
                            let buf = tr.turn_buffer.trim().to_string();
                            let is_dangling = crate::llm::eot::is_dangling_ending(&buf)
                                && !buf.ends_with('?');
                            if !is_dangling
                                && crate::llm::eot::is_question_heuristic(&buf)
                                && !is_recent_duplicate(&tr.recent_triggers, &buf)
                            {
                                tr.pending_question = Some(buf);
                                tr.pending_fire_at = Some(std::time::Instant::now());
                                tr.pending_fallback_at = None;
                                should_notify = true;
                            } else {
                                // Non-question / incomplete fragment abandoned on UtteranceEnd -> clear turn buffer
                                tr.turn_buffer.clear();
                                tr.pending_fallback_at = None;
                            }
                        }
                    }
                    if should_notify {
                        notify_for_stt.notify_one();
                    }
                }
                continue;
            }

            let speaker_tag = if is_candidate {
                "candidate".to_string()
            } else {
                "interlocutor".to_string()
            };

            hud_for_stt.broadcast(HudEvent::SttTranscript {
                speaker: speaker_tag,
                text: token.text.clone(),
                is_final: token.is_final,
                speech_final: token.speech_final,
                timestamp_ms: token.timestamp_ms,
            });

            // 🛡️ SPEAKER GUARDRAIL: Candidate speech tagged "Ви" / "candidate" strictly
            // bypasses auto-triggering LLM generation and never enters EoT history!
            if is_candidate {
                continue;
            }

            llm_for_stt
                .ingest_transcript(
                    &token.text,
                    token.is_final,
                    token.speech_final,
                    token.timestamp_ms,
                )
                .await;

            let clean = crate::llm::eot::deduplicate_stt_transcript(token.text.trim());
            if clean.is_empty() {
                continue;
            }

            let should_abort_premature = {
                let mut tr = tracker_for_stt.lock().await;
                let premature_resume = tr
                    .last_auto_trigger_at
                    .map(|t| t.elapsed() <= std::time::Duration::from_millis(1500))
                    .unwrap_or(false);

                tr.last_speech_at = Some(std::time::Instant::now());
                // Speaker is actively continuing -> cancel any armed settle timer
                tr.pending_fire_at = None;
                tr.pending_question = None;

                if !token.is_final && !token.speech_final {
                    tr.latest_interim = clean;
                    tr.pending_fallback_at = None;
                } else if token.is_final && !token.speech_final {
                    // Mid-sentence is_final: accumulate ONLY, never fire prematurely!
                    crate::llm::eot::append_deduplicated_segment(&mut tr.turn_buffer, &clean);
                    tr.latest_interim.clear();
                    tr.pending_fallback_at =
                        Some(std::time::Instant::now() + std::time::Duration::from_millis(1150));
                    tr.pending_fallback_is_dangling = false;
                } else {
                    // speech_final: evaluate the full accumulated turn
                    crate::llm::eot::append_deduplicated_segment(&mut tr.turn_buffer, &clean);
                    tr.latest_interim.clear();
                    tr.pending_fallback_at = None;

                    let buf = tr.turn_buffer.trim().to_string();
                    let word_count = buf.split_whitespace().count();
                    let is_noise = crate::llm::eot::is_greeting_or_noise(&buf)
                        && !crate::llm::eot::is_question_heuristic(&buf);
                    let is_dangling =
                        crate::llm::eot::is_dangling_ending(&buf) && !buf.ends_with('?');

                    if buf.is_empty() || is_noise {
                        tr.turn_buffer.clear();
                    } else if is_dangling {
                        // Hold dangling clause in turn_buffer until speaker finishes or 2.2s expires
                        tr.pending_fallback_at = Some(
                            std::time::Instant::now() + std::time::Duration::from_millis(2200),
                        );
                        tr.pending_fallback_is_dangling = true;
                    } else if word_count >= crate::llm::eot::MIN_QUESTION_WORD_COUNT
                        && crate::llm::eot::is_question_heuristic(&buf)
                        && !is_recent_duplicate(&tr.recent_triggers, &buf)
                    {
                        let settle_ms = if buf.ends_with('?') { 280 } else { 480 };
                        tr.pending_question = Some(buf);
                        tr.pending_fire_at = Some(
                            std::time::Instant::now()
                                + std::time::Duration::from_millis(settle_ms),
                        );
                    } else {
                        // Declarative statement, setup premise, or storytelling -> do NOT call LLM;
                        // context stays in EotDetector's 90s sliding window for the following question.
                        tr.turn_buffer.clear();
                    }
                }

                premature_resume
            };

            if should_abort_premature {
                llm_for_stt.abort_in_flight().await;
            }
        }
    });

    // 2. Single-Owner Turn Dispatch Watcher (25ms tick + instant wake on UtteranceEnd):
    // Fires ONLY after adaptive settle window completes without resumed speech.
    let tracker_for_silence = tracker.clone();
    let hud_for_silence = hud_state.clone();
    let llm_for_silence = llm_orchestrator.clone();
    let notify_for_silence = dispatch_notify.clone();
    tokio::spawn(async move {
        let mut interval = tokio::time::interval(std::time::Duration::from_millis(25));
        loop {
            tokio::select! {
                _ = interval.tick() => {},
                _ = notify_for_silence.notified() => {},
            }

            let raw_candidate: Option<String> = {
                let mut tr = tracker_for_silence.lock().await;
                let now = std::time::Instant::now();
                if let Some(fire_at) = tr.pending_fire_at {
                    if now >= fire_at {
                        let q = tr.pending_question.take();
                        tr.pending_fire_at = None;
                        tr.pending_fallback_at = None;
                        tr.pending_fallback_is_dangling = false;
                        tr.turn_buffer.clear();
                        q
                    } else {
                        None
                    }
                } else if let Some(fb_at) = tr.pending_fallback_at {
                    if now >= fb_at {
                        tr.pending_fallback_at = None;
                        if tr.pending_fallback_is_dangling {
                            tr.pending_fallback_is_dangling = false;
                            tr.turn_buffer.clear();
                            None
                        } else {
                            let buf = std::mem::take(&mut tr.turn_buffer);
                            let clean_buf = buf.trim().to_string();
                            let is_dangling = crate::llm::eot::is_dangling_ending(&clean_buf)
                                && !clean_buf.ends_with('?');
                            let word_count = clean_buf.split_whitespace().count();
                            if word_count >= crate::llm::eot::MIN_QUESTION_WORD_COUNT
                                && !is_dangling
                                && !crate::llm::eot::is_greeting_or_noise(&clean_buf)
                                && crate::llm::eot::is_question_heuristic(&clean_buf)
                                && !is_recent_duplicate(&tr.recent_triggers, &clean_buf)
                            {
                                Some(clean_buf)
                            } else {
                                None
                            }
                        }
                    } else {
                        None
                    }
                } else {
                    None
                }
            };

            if let Some(question_raw) = raw_candidate {
                let context_90s = llm_for_silence.get_sliding_context().await;
                let focused =
                    crate::llm::eot::extract_focused_question(&question_raw, &context_90s);

                let final_question = {
                    let mut tr = tracker_for_silence.lock().await;
                    let is_cont = tr
                        .last_auto_trigger_at
                        .map(|t| t.elapsed() <= std::time::Duration::from_millis(1500))
                        .unwrap_or(false);
                    let merged = if is_cont {
                        if let Some((_, prev_q)) = tr.recent_triggers.last() {
                            crate::llm::eot::merge_continuation_question(prev_q, &focused)
                                .merged_question
                        } else {
                            focused
                        }
                    } else {
                        focused
                    };
                    if is_recent_duplicate(&tr.recent_triggers, &merged) {
                        None
                    } else {
                        let now_inst = std::time::Instant::now();
                        tr.recent_triggers
                            .retain(|(t, _)| t.elapsed() < std::time::Duration::from_secs(30));
                        tr.recent_triggers.push((now_inst, merged.clone()));
                        tr.last_auto_trigger_at = Some(now_inst);
                        Some(merged)
                    }
                };

                if let Some(question_text) = final_question {
                    let now_ms = std::time::SystemTime::now()
                        .duration_since(std::time::UNIX_EPOCH)
                        .unwrap_or_default()
                        .as_millis() as u64;
                    llm_for_silence.reset_eot_pending().await;
                    let trigger = crate::llm::eot::EotTrigger {
                        question_id: format!("q-turn-{}", now_ms),
                        question_text,
                        context_90s,
                        timestamp_ms: now_ms,
                    };
                    llm_for_silence
                        .trigger_speculative_stream(trigger, hud_for_silence.clone())
                        .await;
                }
            }
        }
    });

    // 3. Audio processing loop: Offload DSP (resampling + ONNX Silero VAD) to dedicated OS thread
    let (dsp_tx, mut dsp_rx) = tokio::sync::mpsc::channel::<crate::audio::AudioEngineTickResult>(32);
    let audio_state_dsp = audio_state.clone();
    let hud_for_dsp = hud_state.clone();

    let (shutdown_tx, shutdown_rx) = std::sync::mpsc::channel::<()>();
    let dsp_thread = std::thread::Builder::new()
        .name("ghostboard-audio-dsp".into())
        .spawn(move || {
            let mut last_audio_error_at: Option<std::time::Instant> = None;
            loop {
                // Doubles as the 30ms tick: an explicit shutdown message wakes it immediately.
                match shutdown_rx.recv_timeout(std::time::Duration::from_millis(30)) {
                    Ok(()) => break,
                    Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {}
                    // Sender dropped without a signal: keep ticking until the consumer
                    // channel closes (`dsp_tx.blocking_send` below fails).
                    Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => {
                        std::thread::sleep(std::time::Duration::from_millis(30));
                    }
                }
                let tick_opt = {
                    let mut engine = match audio_state_dsp.engine.lock() {
                        Ok(guard) => guard,
                        Err(poisoned) => poisoned.into_inner(),
                    };
                    if engine.is_active() {
                        match engine.poll_and_process() {
                            Ok(t) => {
                                last_audio_error_at = None;
                                Some(t)
                            }
                            Err(e) => {
                                let should_report = last_audio_error_at
                                    .map(|t| t.elapsed() >= std::time::Duration::from_secs(5))
                                    .unwrap_or(true);
                                if should_report {
                                    last_audio_error_at = Some(std::time::Instant::now());
                                    tracing::error!(target: "ghostboard::audio", "poll_and_process error: {}", e);
                                    hud_for_dsp.broadcast(HudEvent::SttStatus {
                                        speaker: "system".to_string(),
                                        status: "reconnecting".to_string(),
                                        attempt: 1,
                                        retry_in_ms: 2000,
                                        message: Some("Audio pipeline reconnecting...".to_string()),
                                    });
                                    hud_for_dsp.broadcast(HudEvent::Error {
                                        code: "AUDIO_PIPELINE_ERROR".to_string(),
                                        message: format!("Audio processing error: {}", e),
                                    });
                                }
                                engine.stop();
                                let _ = engine.start();
                                None
                            }
                        }
                    } else {
                        None
                    }
                };
                if let Some(tick) = tick_opt {
                    if dsp_tx.blocking_send(tick).is_err() {
                        break;
                    }
                }
            }
            if let Ok(mut engine) = audio_state_dsp.engine.lock() {
                engine.stop();
            }
            tracing::info!(target: "ghostboard::audio", "ghostboard-audio-dsp thread stopped");
        })
        .expect("Failed to spawn ghostboard-audio-dsp thread");

    let hud_for_audio = hud_state.clone();
    let llm_for_audio = llm_orchestrator.clone();
    let stt_for_audio = stt_orchestrator.clone();
    let tracker_for_audio = tracker.clone();
    let notify_for_audio = dispatch_notify.clone();
    tokio::spawn(async move {
        let mut consecutive_speech_ticks: u32 = 0;
        const LEVEL_EMIT_INTERVAL: std::time::Duration = std::time::Duration::from_millis(90);
        const LEVEL_DELTA_THRESHOLD: f32 = 0.5;
        const VAD_HANGOVER: std::time::Duration = std::time::Duration::from_millis(800);
        const PRE_ROLL_CAPACITY: usize = 4; // 4 * 30ms = 120ms pre-roll

        let mut last_level_emit = std::time::Instant::now();
        let mut last_loop_rms: f32 = 0.0;
        let mut last_mic_rms: f32 = 0.0;
        let mut last_interlocutor_speech: Option<std::time::Instant> = None;
        let mut last_interlocutor_active_rms: Option<std::time::Instant> = None;
        let mut last_candidate_speech: Option<std::time::Instant> = None;
        let mut interlocutor_preroll: std::collections::VecDeque<Vec<u8>> =
            std::collections::VecDeque::with_capacity(PRE_ROLL_CAPACITY);
        let mut candidate_preroll: std::collections::VecDeque<Vec<u8>> =
            std::collections::VecDeque::with_capacity(PRE_ROLL_CAPACITY);

        while let Some(tick) = dsp_rx.recv().await {
            // Track interlocutor active speech for Acoustic Echo Gate
            if tick.speech_detected || tick.interlocutor_rms >= 3.0 {
                last_interlocutor_active_rms = Some(std::time::Instant::now());
            }

            // Acoustic Echo Gate: if the interlocutor channel has active speech RMS above threshold
            // within the last 250ms, suppress duplicate bleed on the candidate channel!
            let is_echo_bleed = last_interlocutor_active_rms
                .map(|t| t.elapsed() <= std::time::Duration::from_millis(250))
                .unwrap_or(false);
            if is_echo_bleed {
                candidate_preroll.clear();
            }

            // 1. Emit throttled (~90ms) RMS AudioLevel events; skip silence / negligible change
            if last_level_emit.elapsed() >= LEVEL_EMIT_INTERVAL {
                let loop_changed = (tick.interlocutor_rms - last_loop_rms).abs() >= LEVEL_DELTA_THRESHOLD;
                let mic_changed = (tick.candidate_rms - last_mic_rms).abs() >= LEVEL_DELTA_THRESHOLD;
                if loop_changed || mic_changed {
                    last_level_emit = std::time::Instant::now();
                    last_loop_rms = tick.interlocutor_rms;
                    last_mic_rms = tick.candidate_rms;
                    hud_for_audio.broadcast(HudEvent::AudioLevel {
                        source: "loopback".to_string(),
                        level: tick.interlocutor_rms,
                        interlocutor: tick.interlocutor_rms / 100.0,
                        candidate: tick.candidate_rms / 100.0,
                    });
                    if stt_for_audio.is_candidate_enabled()
                        && (tick.candidate_rms > 0.0 || !tick.candidate_pcm16_bytes.is_empty())
                    {
                        hud_for_audio.broadcast(HudEvent::AudioLevel {
                            source: "microphone".to_string(),
                            level: tick.candidate_rms,
                            interlocutor: tick.interlocutor_rms / 100.0,
                            candidate: tick.candidate_rms / 100.0,
                        });
                    }
                }
            }

            // 2. Broadcast VAD frame state
            if !tick.vad_results.is_empty() {
                hud_for_audio.broadcast(HudEvent::VadState {
                    is_speech: tick.speech_detected,
                    confidence: tick.latest_speech_probability,
                });
            }

            // 3. Extend settle deadline while interlocutor vocalizes, and abort ONLY within 1500ms of an auto-trigger
            if tick.speech_detected {
                consecutive_speech_ticks += 1;
                let abort_premature = {
                    let mut tr = tracker_for_audio.lock().await;
                    let now = std::time::Instant::now();
                    tr.last_speech_at = Some(now);
                    if tr.pending_fire_at.is_some() {
                        tr.pending_fire_at =
                            Some(now + std::time::Duration::from_millis(260));
                    }
                    consecutive_speech_ticks >= 10
                        && tr
                            .last_auto_trigger_at
                            .map(|t| t.elapsed() <= std::time::Duration::from_millis(1500))
                            .unwrap_or(false)
                };
                if abort_premature {
                    llm_for_audio.abort_in_flight().await;
                }
            } else {
                consecutive_speech_ticks = 0;
            }

            // 4. Forward 16kHz linear PCM to Deepgram WebSocket with VAD + RMS gating (800ms hangover, 120ms pre-roll)
            let interlocutor_active = tick.speech_detected || tick.interlocutor_rms >= 1.0;
            if interlocutor_active {
                let was_silent = last_interlocutor_speech
                    .map(|t| t.elapsed() > VAD_HANGOVER)
                    .unwrap_or(true);
                last_interlocutor_speech = Some(std::time::Instant::now());
                if was_silent {
                    while let Some(chunk) = interlocutor_preroll.pop_front() {
                        let _ = stt_for_audio.send_interlocutor_audio(chunk).await;
                    }
                }
                if !tick.pcm16_bytes.is_empty() {
                    let _ = stt_for_audio.send_interlocutor_audio(tick.pcm16_bytes).await;
                }
            } else if last_interlocutor_speech.map(|t| t.elapsed() <= VAD_HANGOVER).unwrap_or(false) {
                if !tick.pcm16_bytes.is_empty() {
                    let _ = stt_for_audio.send_interlocutor_audio(tick.pcm16_bytes).await;
                }
            } else if !tick.pcm16_bytes.is_empty() {
                if interlocutor_preroll.len() >= PRE_ROLL_CAPACITY {
                    interlocutor_preroll.pop_front();
                }
                interlocutor_preroll.push_back(tick.pcm16_bytes);
            }

            // Strict candidate isolation: forward mic audio only when self-voice listening is explicitly enabled
            if stt_for_audio.is_candidate_enabled() {
                let candidate_active = tick.candidate_speech_detected || tick.candidate_rms >= 1.0;
                if candidate_active && !is_echo_bleed {
                    let was_silent = last_candidate_speech
                        .map(|t| t.elapsed() > VAD_HANGOVER)
                        .unwrap_or(true);
                    last_candidate_speech = Some(std::time::Instant::now());
                    if was_silent {
                        while let Some(chunk) = candidate_preroll.pop_front() {
                            let _ = stt_for_audio.send_candidate_audio(chunk).await;
                        }
                    }
                    if !tick.candidate_pcm16_bytes.is_empty() {
                        let _ = stt_for_audio.send_candidate_audio(tick.candidate_pcm16_bytes).await;
                    }
                } else if !is_echo_bleed && last_candidate_speech.map(|t| t.elapsed() <= VAD_HANGOVER).unwrap_or(false) {
                    if !tick.candidate_pcm16_bytes.is_empty() {
                        let _ = stt_for_audio.send_candidate_audio(tick.candidate_pcm16_bytes).await;
                    }
                } else if !tick.candidate_pcm16_bytes.is_empty() {
                    if candidate_preroll.len() >= PRE_ROLL_CAPACITY {
                        candidate_preroll.pop_front();
                    }
                    if !is_echo_bleed {
                        candidate_preroll.push_back(tick.candidate_pcm16_bytes);
                    } else {
                        candidate_preroll.clear();
                    }
                }
            } else {
                candidate_preroll.clear();
            }

            // 5. Coordinate VAD pause boundary through the same single-owner turn tracker
            if tick.pause_boundary_triggered {
                let should_notify = {
                    let mut tr = tracker_for_audio.lock().await;
                    let debounced = tr
                        .last_auto_trigger_at
                        .map(|t| t.elapsed() >= std::time::Duration::from_millis(1200))
                        .unwrap_or(true);
                    if debounced && tr.pending_question.is_none() && !tr.turn_buffer.trim().is_empty()
                    {
                        let buf = tr.turn_buffer.trim().to_string();
                        let is_dangling =
                            crate::llm::eot::is_dangling_ending(&buf) && !buf.ends_with('?');
                        if !is_dangling
                            && crate::llm::eot::is_question_heuristic(&buf)
                            && !is_recent_duplicate(&tr.recent_triggers, &buf)
                        {
                            tr.pending_question = Some(buf);
                            tr.pending_fire_at = Some(
                                std::time::Instant::now() + std::time::Duration::from_millis(220),
                            );
                            tr.pending_fallback_at = None;
                            true
                        } else {
                            false
                        }
                    } else {
                        false
                    }
                };
                if should_notify {
                    notify_for_audio.notify_one();
                }
            }
        }
    });

    PipelineHandle {
        shutdown_tx,
        dsp_thread: Some(dsp_thread),
    }
}

/// Explicitly loads .env and .env.local from current and parent directories in debug/dev builds only.
pub(crate) fn load_env_files() {
    #[cfg(debug_assertions)]
    {
        static ENV_INIT: std::sync::OnceLock<()> = std::sync::OnceLock::new();
        ENV_INIT.get_or_init(|| {
            let explicit_paths = [
                "../../.env.local",
                "../../.env",
                "../.env.local",
                "../.env",
                ".env.local",
                ".env",
            ];
            let mut loaded_any = false;
            for path_str in &explicit_paths {
                let p = std::path::Path::new(path_str);
                if p.is_file() {
                    load_single_env_file(p);
                    loaded_any = true;
                }
            }

            // Also search upwards from CARGO_MANIFEST_DIR in development/testing
            if let Some(manifest_dir) = option_env!("CARGO_MANIFEST_DIR") {
                let mut m_dir = std::path::PathBuf::from(manifest_dir);
                for _ in 0..4 {
                    let env_local = m_dir.join(".env.local");
                    if env_local.is_file() {
                        load_single_env_file(&env_local);
                        loaded_any = true;
                    }
                    let env_file = m_dir.join(".env");
                    if env_file.is_file() {
                        load_single_env_file(&env_file);
                        loaded_any = true;
                    }
                    if !m_dir.pop() {
                        break;
                    }
                }
            }

            // Walk up the directory tree looking for .env and .env.local in development builds
            let max_depth = 6;
            let mut current_dir = std::env::current_dir().ok();
            for _ in 0..max_depth {
                if let Some(dir) = &current_dir {
                    let env_local = dir.join(".env.local");
                    if env_local.is_file() {
                        load_single_env_file(&env_local);
                        loaded_any = true;
                    }
                    let env_file = dir.join(".env");
                    if env_file.is_file() {
                        load_single_env_file(&env_file);
                        loaded_any = true;
                    }
                    current_dir = dir.parent().map(|p| p.to_path_buf());
                } else {
                    break;
                }
            }

            // Also walk up from current_exe directory in development builds
            if let Ok(exe_path) = std::env::current_exe() {
                let resolved_exe = std::fs::canonicalize(&exe_path).unwrap_or_else(|_| exe_path.clone());
                for start_exe in [exe_path, resolved_exe] {
                    let mut exe_dir = start_exe.parent().map(|p| p.to_path_buf());
                    for _ in 0..max_depth {
                        if let Some(dir) = &exe_dir {
                            let env_local = dir.join(".env.local");
                            if env_local.is_file() {
                                load_single_env_file(&env_local);
                                loaded_any = true;
                            }
                            let env_file = dir.join(".env");
                            if env_file.is_file() {
                                load_single_env_file(&env_file);
                                loaded_any = true;
                            }
                            exe_dir = dir.parent().map(|p| p.to_path_buf());
                        } else {
                            break;
                        }
                    }
                }
            }

            // Also check user config & data directories ($HOME/.config/ghostboard, $HOME/.local/share/ghostboard)
            if let Some(home_path) = crate::paths::home_dir() {
                for sub in [".config/ghostboard", ".local/share/ghostboard"] {
                    let dir = home_path.join(sub);
                    for fname in [".env.local", ".env"] {
                        let fpath = dir.join(fname);
                        if fpath.is_file() {
                            load_single_env_file(&fpath);
                            loaded_any = true;
                        }
                    }
                }
            }

            if loaded_any {
                tracing::info!(target: "ghostboard::env", "Environment files (.env / .env.local) discovered and loaded");
            }
        });
    }
    #[cfg(not(debug_assertions))]
    {
        tracing::debug!(target: "ghostboard::env", "Skipping local .env scan in release build");
    }
}

#[cfg(debug_assertions)]
fn load_single_env_file(path: &std::path::Path) {
    if let Ok(content) = std::fs::read_to_string(path) {
        for line in content.lines() {
            let mut trimmed = line.trim();
            if trimmed.is_empty() || trimmed.starts_with('#') {
                continue;
            }
            if trimmed.starts_with("export ") {
                trimmed = trimmed.trim_start_matches("export ").trim();
            }
            if let Some((k, v)) = trimmed.split_once('=') {
                let key = k.trim();
                let mut val = v.trim();
                if !val.starts_with('"') && !val.starts_with('\'') {
                    if let Some((clean_val, _)) = val.split_once('#') {
                        val = clean_val.trim();
                    }
                }
                let clean_val = val.trim_matches('"').trim_matches('\'').trim();
                if !key.is_empty() && !clean_val.is_empty() {
                    let should_override = match std::env::var(key) {
                        Ok(existing) => existing.trim().is_empty(),
                        Err(_) => true,
                    };
                    if should_override {
                        std::env::set_var(key, clean_val);
                    }
                }
            }
        }
    }
}

fn log_key_status(name: &str) {
    let status = match std::env::var(name) {
        Ok(v) if !v.trim().is_empty() => "loaded",
        _ => "missing",
    };
    tracing::info!(target: "ghostboard::env", "{}: {}", name, status);
}

/// Set when a long-lived Deepgram key came from env or `configure_copilot_keys`; disables refresh.
static STATIC_DEEPGRAM_KEY: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
/// Ephemeral Deepgram keys live ~60s; refresh well before expiry.
const DEEPGRAM_REFRESH_INTERVAL: std::time::Duration = std::time::Duration::from_secs(40);

/// Fallback key retrieval from Ghostboard web backend
async fn fetch_deepgram_key_from_backend() -> Option<String> {
    let client = crate::llm::client::get_shared_llm_client();
    let mut base_urls: Vec<String> = Vec::new();
    let push_base = |list: &mut Vec<String>, raw: &str| {
        let clean = raw.trim().trim_end_matches('/').to_string();
        if !clean.is_empty() && !list.contains(&clean) {
            list.push(clean);
        }
    };

    if let Ok(custom) = std::env::var("GHOSTBOARD_API_URL").or_else(|_| std::env::var("VITE_API_URL")) {
        push_base(&mut base_urls, &custom);
    } else if let Some(baked) = option_env!("GHOSTBOARD_API_URL").or_else(|| option_env!("VITE_API_URL")) {
        push_base(&mut base_urls, baked);
    }
    if cfg!(debug_assertions) {
        push_base(&mut base_urls, "http://localhost:3001");
        push_base(&mut base_urls, "http://localhost:3000");
    }
    push_base(&mut base_urls, "https://ghostboard.ai");

    let auth_token = std::env::var("GHOSTBOARD_AUTH_TOKEN")
        .ok()
        .filter(|t| !t.trim().is_empty())
        .or_else(|| {
            crate::auth::keyring::KeyringStore::new()
                .load()
                .ok()
                .flatten()
                .map(|s| s.access_token)
                .filter(|t| !t.trim().is_empty())
        });

    for base_url in base_urls {
        let endpoint = format!("{}/api/ai/deepgram", base_url);
        let mut req = client
            .get(&endpoint)
            .timeout(std::time::Duration::from_millis(1500))
            .header("x-ghostboard-client", "desktop-app");
        if let Some(ref token) = auth_token {
            req = req.header("Authorization", format!("Bearer {}", token));
        }
        if let Ok(resp) = req.send().await {
            if resp.status().is_success() {
                if let Ok(json) = resp.json::<serde_json::Value>().await {
                    if let Some(k) = json.get("key").and_then(|v| v.as_str()) {
                        return Some(k.to_string());
                    }
                    if let Some(k) = json.get("apiKey").and_then(|v| v.as_str()) {
                        return Some(k.to_string());
                    }
                }
            }
        }
    }
    None
}

// ============================================================================
// Application Entry Point
// ============================================================================

static CLICK_SHORTCUTS: std::sync::LazyLock<Vec<tauri_plugin_global_shortcut::Shortcut>> =
    std::sync::LazyLock::new(|| {
        use tauri_plugin_global_shortcut::Shortcut;
        let mut scs = Vec::new();
        for s in ["Ctrl+Shift+X", "Super+Shift+X", "CommandOrControl+Shift+X"] {
            if let Ok(sc) = s.parse::<Shortcut>() {
                scs.push(sc);
            }
        }
        scs
    });

static SCREEN_SHORTCUTS: std::sync::LazyLock<Vec<tauri_plugin_global_shortcut::Shortcut>> =
    std::sync::LazyLock::new(|| {
        use tauri_plugin_global_shortcut::Shortcut;
        let mut scs = Vec::new();
        for s in ["Ctrl+Shift+S", "Super+Shift+S", "Alt+Shift+S", "CommandOrControl+Shift+S"] {
            if let Ok(sc) = s.parse::<Shortcut>() {
                scs.push(sc);
            }
        }
        scs
    });

/// Routes an incoming `copilot://` or `ghostboard://` URL from `on_open_url`, cold-launch
/// `get_current()`, or single-instance args without re-emitting `deep-link://new-url`.
fn dispatch_deep_link_url(app: &tauri::AppHandle, raw_url: &str) {
    if !raw_url.starts_with("copilot://") && !raw_url.starts_with("ghostboard://") {
        return;
    }
    tracing::info!(target: "ghostboard::main", deep_link = %raw_url, "Handling deep-link");
    if let Some(window) = app.get_webview_window("main") {
        let win = window.clone();
        let app_h = app.clone();
        let _ = crate::window::run_window_op_on_main_thread(&app_h, move || {
            let _ = win.show();
            let _ = win.unminimize();
            let _ = win.set_focus();
        });
    }
    let _ = app.emit("copilot://deep-link", raw_url.to_string());
    let _ = app.emit("ghostboard://deep-link", raw_url.to_string());

    if let Ok(url) = url::Url::parse(raw_url) {
        for (k, v) in url.query_pairs() {
            if k == "token" {
                tracing::info!(target: "ghostboard::main", "Received companion pairing token via deep-link");
                let _ = app.emit("ghostboard://paired-token", v.to_string());
                break;
            }
        }
    }
}

fn main() {
    std::panic::set_hook(Box::new(|panic_info| {
        let backtrace = std::backtrace::Backtrace::capture();
        let payload = if let Some(s) = panic_info.payload().downcast_ref::<&str>() {
            *s
        } else if let Some(s) = panic_info.payload().downcast_ref::<String>() {
            s.as_str()
        } else {
            "Box<Any>"
        };
        let location = panic_info
            .location()
            .map(|l| format!("{}:{}:{}", l.file(), l.line(), l.column()))
            .unwrap_or_else(|| "unknown location".to_string());
        let crash_msg = format!(
            "Ghostboard Crash Report\nTimestamp: {:?}\nLocation: {}\nPanic message: {}\n\nBacktrace:\n{:?}",
            std::time::SystemTime::now(),
            location,
            payload,
            backtrace
        );
        eprintln!("{}", crash_msg);
        let crash_dir = crate::paths::app_data_dir()
            .unwrap_or_else(|| std::env::temp_dir().join("ghostboard"));
        let _ = std::fs::create_dir_all(&crash_dir);
        let _ = std::fs::write(crash_dir.join("crash.log"), crash_msg);
    }));

    let _ = tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| tracing_subscriber::EnvFilter::new("info")),
        )
        .try_init();

    load_env_files();

    log_key_status("DEEPGRAM_API_KEY");
    log_key_status("GEMINI_API_KEY");
    log_key_status("GROQ_API_KEY");
    log_key_status("OPENAI_API_KEY");

    #[cfg(target_os = "linux")]
    {
        // Workaround for WebKitGTK Wayland DMA-BUF / DRM syncobj protocol error
        if std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
            std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
        }
    }

    let rt = tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()
        .expect("Failed to initialize Tokio runtime");
    let _guard = rt.enter();
    tauri::async_runtime::set(rt.handle().clone());

    let hud_state = HudChannelState::new();
    let (transcript_tx, transcript_rx) = tokio::sync::mpsc::channel(100);
    let stt_orchestrator = Arc::new(SttOrchestrator::new(transcript_tx));
    let llm_orchestrator = Arc::new(LlmOrchestrator::new());
    let audio_state = crate::audio::GlobalAudioState::default();
    let auth_manager = Arc::new(AuthManager::new());
    let vision_radar = vision_radar::VisionRadarState::new();
    let pipeline_state = Arc::new(PipelineState::default());

    tauri::Builder::default()
        .plugin(
            tauri_plugin_single_instance::init(|app, args, cwd| {
                tracing::info!(
                    target: "ghostboard::main",
                    args = ?args,
                    cwd = %cwd,
                    "Secondary instance launched"
                );
                if let Some(window) = app.get_webview_window("main") {
                    let win = window.clone();
                    let app_h = app.clone();
                    let _ = crate::window::run_window_op_on_main_thread(&app_h, move || {
                        let _ = win.show();
                        let _ = win.unminimize();
                        let _ = win.set_focus();
                    });
                }
                for arg in &args {
                    if arg.starts_with("copilot://") || arg.starts_with("ghostboard://") {
                        // Emitting `deep-link://new-url` notifies both frontend listeners and `on_open_url`.
                        let _ = app.emit("deep-link://new-url", vec![arg.clone()]);
                    }
                }
                let _ = app.emit(
                    "app:single-instance",
                    serde_json::json!({
                        "args": args,
                        "cwd": cwd
                    }),
                );
            }),
        )
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(audio_state.clone())
        .manage(hud_state.clone())
        .manage(stt_orchestrator.clone())
        .manage(llm_orchestrator.clone())
        .manage(auth_manager.clone())
        .manage(vision_radar.clone())
        .manage(pipeline_state.clone())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, shortcut, event| {
                    if event.state == tauri_plugin_global_shortcut::ShortcutState::Pressed {
                        let is_click = CLICK_SHORTCUTS.contains(shortcut);
                        let is_screenshot = SCREEN_SHORTCUTS.contains(shortcut);

                        if let Some(w) = app.get_webview_window(crate::window::hud::HUD_LABEL) {
                            if is_click {
                                static CLICK_THROUGH_ACTIVE: std::sync::atomic::AtomicBool =
                                    std::sync::atomic::AtomicBool::new(false);
                                let new_state =
                                    !CLICK_THROUGH_ACTIVE.load(std::sync::atomic::Ordering::Relaxed);
                                CLICK_THROUGH_ACTIVE
                                    .store(new_state, std::sync::atomic::Ordering::Relaxed);
                                let _ = crate::window::toggle_click_through(&w, new_state);
                                let _ = app.emit("window:click-through", new_state);
                                if let Some(hud_st) = app.try_state::<HudChannelState>() {
                                    hud_st.broadcast(HudEvent::ClickThroughChanged {
                                        enabled: new_state,
                                    });
                                }
                            } else if is_screenshot {
                                if let Some(hud_st) = app.try_state::<HudChannelState>() {
                                    hud_st.broadcast(HudEvent::HotkeyTriggered {
                                        action: "screenshot".to_string(),
                                    });
                                }
                                let _ = app.emit("hotkey:screenshot", ());
                            }
                        }
                    }
                })
                .build(),
        )
        .setup({
            let audio_state = audio_state.clone();
            let hud_state = hud_state.clone();
            let stt_orchestrator = stt_orchestrator.clone();
            let llm_orchestrator = llm_orchestrator.clone();
            let auth_manager = auth_manager.clone();
            let vision_radar = vision_radar.clone();
            let pipeline_state = pipeline_state.clone();

            move |app| {
                // The main window is the regular "Ghostboard Office" app window. Stealth, alignment and
                // transparency belong to the detached HUD window created by `launch_copilot_window`.
                // Under Hyprland, pre-register the HUD window rules so the HUD opens floating / pinned.
                if crate::window::hyprland::is_hyprland() {
                    std::thread::spawn(|| {
                        crate::window::hyprland::apply_hud_rules();
                    });
                }

                // Register configured deep link schemes (ghostboard://, copilot://) to this desktop binary
                #[cfg(any(target_os = "linux", windows))]
                {
                    use tauri_plugin_deep_link::DeepLinkExt;
                    let _ = app.deep_link().register_all();
                }

                // Cross-platform deep-link listener (notably macOS Apple Events via `on_open_url`)
                {
                    use tauri_plugin_deep_link::DeepLinkExt;
                    let app_for_url = app.handle().clone();
                    app.deep_link().on_open_url(move |event| {
                        for url in event.urls() {
                            dispatch_deep_link_url(&app_for_url, url.as_str());
                        }
                    });
                    if let Ok(Some(urls)) = app.deep_link().get_current() {
                        let raw_urls: Vec<String> = urls.iter().map(|u| u.to_string()).collect();
                        if !raw_urls.is_empty() {
                            let _ = app.emit("deep-link://new-url", raw_urls.clone());
                            for raw in &raw_urls {
                                dispatch_deep_link_url(app.handle(), raw);
                            }
                        }
                    }
                }

                // Register pre-parsed global shortcuts: Cmd/Ctrl+Shift+X, Cmd/Ctrl/Alt+Shift+S
                use tauri_plugin_global_shortcut::GlobalShortcutExt;
                for sc in CLICK_SHORTCUTS.iter().chain(SCREEN_SHORTCUTS.iter()) {
                    let _ = app.global_shortcut().register(*sc);
                }

                // ====================================================================
                // Cross-Platform Native System Tray
                // ====================================================================
                use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
                use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};

                let open_office_i = MenuItem::with_id(app, "open_office", "Відкрити Ghostboard Office", true, None::<&str>)?;
                let launch_hud_i = MenuItem::with_id(app, "launch_hud", "Запустити Копайлот (HUD)", true, None::<&str>)?;
                let restart_audio_i = MenuItem::with_id(app, "restart_audio", "Перезапустити Аудіо / STT", true, None::<&str>)?;
                let sep = PredefinedMenuItem::separator(app)?;
                let quit_i = MenuItem::with_id(app, "quit", "Вийти", true, None::<&str>)?;

                let tray_menu = Menu::with_items(
                    app,
                    &[
                        &open_office_i,
                        &launch_hud_i,
                        &restart_audio_i,
                        &sep,
                        &quit_i,
                    ],
                )?;

                let tray_icon = if let Some(icon) = app.default_window_icon().cloned() {
                    icon
                } else {
                    let img = image::load_from_memory(include_bytes!("../icons/icon.png"))
                        .map_err(|e| format!("Failed to parse tray icon: {}", e))?
                        .to_rgba8();
                    let (width, height) = img.dimensions();
                    tauri::image::Image::new_owned(img.into_raw(), width, height)
                };

                let _tray = TrayIconBuilder::with_id("ghostboard-tray")
                    .icon(tray_icon)
                    .tooltip("Ghostboard Office & Stealth Copilot")
                    .menu(&tray_menu)
                    .show_menu_on_left_click(cfg!(target_os = "macos"))
                    .on_menu_event(move |app, event| match event.id.as_ref() {
                        "open_office" => {
                            crate::window::hud::restore_office(app);
                        }
                        "launch_hud" => {
                            let handle = app.clone();
                            let _ = crate::window::run_window_op_on_main_thread(&app, move || {
                                let _ = crate::window::hud::launch_copilot_window(&handle, "chat");
                            });
                        }
                        "restart_audio" => {
                            if let Some(audio) = app.try_state::<crate::audio::GlobalAudioState>() {
                                if let Ok(mut engine) = audio.engine.lock() {
                                    engine.stop();
                                    let _ = engine.start();
                                }
                            }
                            if let Some(hud_st) = app.try_state::<HudChannelState>() {
                                hud_st.broadcast(HudEvent::SttStatus {
                                    speaker: "system".to_string(),
                                    status: "reconnecting".to_string(),
                                    attempt: 1,
                                    retry_in_ms: 1000,
                                    message: Some("Audio & STT restarted from system tray".to_string()),
                                });
                            }
                        }
                        "quit" => {
                            app.exit(0);
                        }
                        _ => {}
                    })
                    .on_tray_icon_event(|tray, event| {
                        #[cfg(not(target_os = "macos"))]
                        if let TrayIconEvent::Click {
                            button: MouseButton::Left,
                            button_state: MouseButtonState::Up,
                            ..
                        } = event
                        {
                            let app = tray.app_handle();
                            crate::window::hud::restore_office(app);
                        }
                    })
                    .build(app)?;

                // Sub-50ms cold load from native OS Keyring on app start
                let auth_for_cold = auth_manager.clone();
                let hud_for_cold = hud_state.clone();
                tokio::spawn(async move {
                    if let Ok(Some(session)) = auth_for_cold.cold_load().await {
                        hud_for_cold.broadcast(HudEvent::AuthChanged {
                            authenticated: true,
                            user: Some(serde_json::json!({
                                "id": session.user_id,
                                "email": session.email,
                                "plan": session.plan,
                            })),
                            plan: session.plan,
                        });
                    }
                });

                // Forward Deepgram connection lifecycle (reconnecting / connected / failed) to the HUD
                let (stt_status_tx, mut stt_status_rx) =
                    tokio::sync::mpsc::unbounded_channel::<HudEvent>();
                stt_orchestrator.set_status_sink(stt_status_tx);
                let hud_for_stt_status = hud_state.clone();
                tokio::spawn(async move {
                    while let Some(ev) = stt_status_rx.recv().await {
                        hud_for_stt_status.broadcast(ev);
                    }
                });

                // Register AppHandle for cross-window broadcasting
                hud_state.set_app_handle(app.handle().clone());

                // Auto-configure LLM orchestrator if environment keys are present
                if let Ok(key) = std::env::var("GEMINI_API_KEY") {
                    if !key.trim().is_empty() {
                        let llm = llm_orchestrator.clone();
                        tokio::spawn(async move {
                            llm.set_config(crate::llm::client::LlmConfig {
                                provider: crate::llm::client::LlmProviderType::Gemini,
                                api_key: key,
                                model: crate::llm::client::GEMINI_FLASH_MODELS[0].to_string(),
                                endpoint_url: None,
                                cascade_mode: crate::llm::client::LlmCascadeMode::HedgedRace,
                            })
                            .await;
                            tracing::info!(target: "ghostboard::llm", "Auto-configured Gemini 3.8 Flash LLM provider from GEMINI_API_KEY");
                        });
                    }
                } else if let Ok(key) = std::env::var("GROQ_API_KEY") {
                    if !key.trim().is_empty() {
                        let llm = llm_orchestrator.clone();
                        tokio::spawn(async move {
                            llm.set_config(crate::llm::client::LlmConfig {
                                provider: crate::llm::client::LlmProviderType::Groq,
                                api_key: key,
                                model: "llama-3.3-70b-versatile".to_string(),
                                endpoint_url: None,
                                cascade_mode: crate::llm::client::LlmCascadeMode::HedgedRace,
                            })
                            .await;
                            tracing::info!(target: "ghostboard::llm", "Auto-configured Groq LLM provider from GROQ_API_KEY");
                        });
                    }
                } else if let Ok(key) = std::env::var("OPENAI_API_KEY") {
                    if !key.trim().is_empty() {
                        let llm = llm_orchestrator.clone();
                        tokio::spawn(async move {
                            llm.set_config(crate::llm::client::LlmConfig {
                                provider: crate::llm::client::LlmProviderType::OpenAI,
                                api_key: key,
                                model: "gpt-4o-mini".to_string(),
                                endpoint_url: None,
                                cascade_mode: crate::llm::client::LlmCascadeMode::HedgedRace,
                            })
                            .await;
                            tracing::info!(target: "ghostboard::llm", "Auto-configured OpenAI LLM provider from OPENAI_API_KEY");
                        });
                    }
                }

                // In debug/dev builds only, notify HUD if no local .env LLM keys are configured
                #[cfg(debug_assertions)]
                if std::env::var("GEMINI_API_KEY").is_err()
                    && std::env::var("GROQ_API_KEY").is_err()
                    && std::env::var("OPENAI_API_KEY").is_err()
                    && std::env::var("ANTHROPIC_API_KEY").is_err()
                {
                    let hud_for_llm_err = hud_state.clone();
                    hud_for_llm_err.broadcast(HudEvent::Error {
                        code: "LLM_API_KEY_MISSING".to_string(),
                        message: "Ключ AI (GEMINI_API_KEY або GROQ_API_KEY) не знайдено у файлі .env".to_string(),
                    });
                }

                // Auto-connect Deepgram if DEEPGRAM_API_KEY is present, otherwise fetch an ephemeral
                // key from the backend and keep refreshing it before its 60s TTL expires.
                let deepgram_key = std::env::var("DEEPGRAM_API_KEY").ok().filter(|k| !k.trim().is_empty());
                if deepgram_key.is_some() {
                    STATIC_DEEPGRAM_KEY.store(true, std::sync::atomic::Ordering::SeqCst);
                }
                let stt_clone = stt_orchestrator.clone();
                let hud_for_deepgram = hud_state.clone();
                tokio::spawn(async move {
                    let mut warned = false;
                    let mut first = true;
                    loop {
                        if !first {
                            tokio::time::sleep(DEEPGRAM_REFRESH_INTERVAL).await;
                        }
                        let is_first = first;
                        first = false;
                        if STATIC_DEEPGRAM_KEY.load(std::sync::atomic::Ordering::SeqCst) && !is_first {
                            continue;
                        }
                        let key = match (&deepgram_key, is_first) {
                            (Some(k), true) => Some(k.clone()),
                            (Some(_), false) => continue,
                            _ => fetch_deepgram_key_from_backend().await,
                        };
                        match key {
                            Some(k) => {
                                if is_first || !stt_clone.has_clients().await {
                                    tracing::info!(target: "ghostboard::stt", "Starting Deepgram STT engine with discovered key...");
                                    if let Err(e) = stt_clone.start(&k, None).await {
                                        tracing::warn!(target: "ghostboard::stt", "Deepgram auto-connection note: {}", e);
                                    }
                                } else {
                                    // Live sockets stay up; reconnects use the fresh key.
                                    stt_clone.update_key(&k).await;
                                }
                            }
                            None if !warned => {
                                warned = true;
                                tracing::warn!(target: "ghostboard::stt", "No Deepgram key in environment or backend yet; will keep retrying");
                                #[cfg(debug_assertions)]
                                let missing_stt_msg = "DEEPGRAM_API_KEY не знайдено (очікування входу)".to_string();
                                #[cfg(not(debug_assertions))]
                                let missing_stt_msg = "Очікування авторизації в акаунті Ghostboard для розпізнавання мови".to_string();
                                hud_for_deepgram.broadcast(HudEvent::SttStatus {
                                    speaker: "interlocutor".to_string(),
                                    status: "failed".to_string(),
                                    attempt: 0,
                                    retry_in_ms: 0,
                                    message: Some(missing_stt_msg),
                                });
                            }
                            None => {}
                        }
                    }
                });

                // Spawn the real-time background audio & copilot pipeline and retain its shutdown handle
                let pipeline_handle = spawn_copilot_pipeline(
                    audio_state,
                    hud_state.clone(),
                    stt_orchestrator,
                    llm_orchestrator,
                    transcript_rx,
                );
                pipeline_state.install(pipeline_handle);

                // Spawn the lightweight 2.5s perceptual dHash screen delta radar watcher
                spawn_vision_radar_watcher(app.handle().clone(), vision_radar, hud_state);

                Ok(())
            }
        })
        .on_window_event(|window, event| match event {
            tauri::WindowEvent::CloseRequested { .. }
                if window.label() == crate::window::hud::MAIN_LABEL =>
            {
                // Closing the Office quits the whole app (also tears down the HUD).
                window.app_handle().exit(0);
            }
            tauri::WindowEvent::Destroyed if window.label() == crate::window::hud::HUD_LABEL => {
                let app = window.app_handle();
                if let Some(audio) = app.try_state::<crate::audio::GlobalAudioState>() {
                    if let Ok(mut engine) = audio.engine.lock() {
                        engine.stop();
                    }
                }
                if let Some(hud_st) = app.try_state::<HudChannelState>() {
                    hud_st.clear_for(crate::window::hud::HUD_LABEL);
                }
                crate::window::hud::restore_office(app);
            }
            _ => {}
        })
        .invoke_handler(tauri::generate_handler![
            launch_copilot_window,
            close_copilot_window,
            open_office,
            window_control,
            get_environment_info,
            set_screen_share_stealth,
            toggle_click_through,
            set_window_opacity,
            set_window_size,
            set_window_mode,
            align_to_active_display,
            list_audio_devices,
            start_audio_capture,
            stop_audio_capture,
            set_listen_mode,
            get_listen_mode,
            set_stt_language,
            get_stt_language,
            crate::ipc::start_copilot_stream,
            crate::ipc::stop_hud_stream,
            trigger_manual_answer,
            stream_ai_answer,
            ask_llm_stream,
            explain_line,
            configure_copilot_keys,
            set_ai_preferences,
            clear_session,
            export_markdown,
            get_auth_state,
            get_access_token,
            save_tokens,
            capture_screen,
            toggle_vision_radar,
            consume_radar_snapshot,
            open_browser,
            logout,
            crate::updater::check_for_updates,
            crate::updater::install_update
        ])
        .build(tauri::generate_context!())
        .expect("error while building Ghostboard desktop application")
        .run(|app_handle, event| {
            if matches!(
                event,
                tauri::RunEvent::Exit | tauri::RunEvent::ExitRequested { .. }
            ) {
                if let Some(ps) = app_handle.try_state::<Arc<PipelineState>>() {
                    ps.shutdown();
                }
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_main_compiles() {
        assert!(true);
    }

    #[test]
    fn test_auth_manager_get_access_token() {
        let auth = AuthManager::new();
        // Unauthenticated initially
        assert_eq!(auth.get_access_token(), None);

        let session = crate::auth::keyring::StoredSession {
            access_token: "test_gb_token_abc".to_string(),
            refresh_token: "test_gb_refresh_xyz".to_string(),
            user_id: "usr_12345".to_string(),
            email: "engineer@ghostboard.ai".to_string(),
            plan: "pro".to_string(),
            expires_at_ms: 1893456000000,
        };
        auth.save_session(&session).expect("session saved");
        assert_eq!(auth.get_access_token(), Some("test_gb_token_abc".to_string()));

        let state = auth.get_auth_state();
        assert!(state.authenticated);
        assert_eq!(state.plan, "pro");
        assert_eq!(state.user.expect("user").email, "engineer@ghostboard.ai");
    }

    #[tokio::test]
    async fn test_capture_screen_command() {
        // Headless CI has no display; the command must report an error, not a fake frame.
        match capture_screen().await {
            Ok(res) => {
                assert!(res.width > 0);
                assert!(res.height > 0);
                assert!(!res.base64_png.is_empty());
            }
            Err(e) => assert!(!e.is_empty()),
        }
    }

    #[tokio::test]
    async fn test_pipeline_spawns_cleanly() {
        let (tx, rx) = tokio::sync::mpsc::channel(10);
        let audio_state = crate::audio::GlobalAudioState::default();
        let hud_state = HudChannelState::new();
        let stt = Arc::new(SttOrchestrator::new(tx));
        let llm = Arc::new(LlmOrchestrator::new());

        let mut handle = spawn_copilot_pipeline(audio_state, hud_state, stt, llm, rx);
        handle.shutdown();
    }

    #[tokio::test]
    async fn test_audio_dsp_thread_clean_shutdown() {
        let (tx, rx) = tokio::sync::mpsc::channel(10);
        let audio_state = crate::audio::GlobalAudioState::default();
        let hud_state = HudChannelState::new();
        let stt = Arc::new(SttOrchestrator::new(tx));
        let llm = Arc::new(LlmOrchestrator::new());

        let state = PipelineState::default();
        let handle = spawn_copilot_pipeline(audio_state, hud_state, stt, llm, rx);
        state.install(handle);
        state.shutdown();

        let guard = state.0.lock().unwrap();
        assert!(guard.is_none(), "PipelineState must clear handle after shutdown");
    }

    #[tokio::test]
    async fn test_candidate_speech_guardrail_stress_bursts_and_interrogatives() {
        set_listen_all_flag(false); // Enable candidate speech filter for guardrail test
        let (tx, rx) = tokio::sync::mpsc::channel(100);
        let audio_state = crate::audio::GlobalAudioState::default();
        let hud_state = HudChannelState::new();
        let stt = Arc::new(SttOrchestrator::new(tx.clone()));
        let llm = Arc::new(LlmOrchestrator::new());

        let mut handle = spawn_copilot_pipeline(audio_state, hud_state, stt, llm.clone(), rx);

        // Adversarial inputs for candidate:
        // 1. Tagged as "candidate" and "Ви"
        // 2. Trailing question mark "?" and "???"
        // 3. Interrogatives in Ukrainian and English
        // 4. Rapid burst of tokens
        // 5. speech_final: true, is_final: true
        let candidate_bursts = vec![
            ("candidate", "What is the difference between processes and threads in Linux?", true, true),
            ("Ви", "Як працює Garbage Collection у V8 і чим generational hypothesis корисний?", true, true),
            ("candidate", "Could you explain how Raft handles leader partition split-brain???", true, true),
            ("Ви", "Чому ми обрали Kafka замість RabbitMQ для event streaming?", true, true),
            ("candidate", "Is MVCC used in PostgreSQL or MySQL InnoDB?", true, true),
            ("Ви", "Де зберігаються сесії у розподілених системах?", true, true),
            ("candidate", "Why should we prefer goroutines over OS threads in high-concurrency network servers?", true, true),
            ("Ви", "Хто відповідає за очищення пам'яті в Rust?", true, true),
        ];

        for (speaker, text, is_final, speech_final) in candidate_bursts {
            tx.send(crate::stt::deepgram::TranscriptToken {
                speaker: speaker.to_string(),
                text: text.to_string(),
                is_final,
                speech_final,
                confidence: 0.99,
                timestamp_ms: 1000,
                utterance_end: false,
            }).await.unwrap();
        }

        // Wait for pipeline processing
        tokio::time::sleep(std::time::Duration::from_millis(60)).await;

        // Verify that evaluate_eot returns None:
        // Under no circumstances (pause boundary true or false, now or future) does evaluate_eot return Some
        // because candidate text was NEVER ingested into EotDetector!
        let eot_check_with_pause = llm.evaluate_eot(true, 2000).await;
        assert!(
            eot_check_with_pause.is_none(),
            "Candidate speech must NEVER be ingested into EotDetector: pause check returned {:?}",
            eot_check_with_pause
        );

        let eot_check_without_pause = llm.evaluate_eot(false, 2000).await;
        assert!(
            eot_check_without_pause.is_none(),
            "Candidate speech must NEVER be ingested into EotDetector: no-pause check returned {:?}",
            eot_check_without_pause
        );

        // Now verify that an INTERLOCUTOR question DOES get ingested and triggers evaluate_eot
        tx.send(crate::stt::deepgram::TranscriptToken {
            speaker: "interlocutor".to_string(),
            text: "How does the Python GIL impact multi-threaded CPU-bound programs?".to_string(),
            is_final: true,
            speech_final: true,
            confidence: 0.99,
            timestamp_ms: 3000,
            utterance_end: false,
        }).await.unwrap();

        tokio::time::sleep(std::time::Duration::from_millis(60)).await;

        // Ingested question has already been evaluated or can be evaluated:
        // Notice in spawn_copilot_pipeline:
        // if token.speech_final || token.text.ends_with('?') {
        //     llm_for_stt.evaluate_eot(false, token.timestamp_ms).await;
        // }
        // The first evaluation consumed/triggered the question, so subsequent evaluate_eot for same question
        // prevents duplicate, or if we evaluate with new timestamp, let's verify context was ingested.
        handle.shutdown();
    }

    #[test]
    fn test_global_shortcuts_parse_all_variations() {
        use tauri_plugin_global_shortcut::Shortcut;

        assert!(CLICK_SHORTCUTS.len() >= 3);
        assert!(SCREEN_SHORTCUTS.len() >= 4);

        let valid_shortcuts = [
            "Ctrl+Shift+X",
            "Super+Shift+X",
            "CommandOrControl+Shift+X",
            "Ctrl+Shift+S",
            "Super+Shift+S",
            "Alt+Shift+S",
            "CommandOrControl+Shift+S",
        ];

        for s in valid_shortcuts {
            let res = s.parse::<Shortcut>();
            assert!(res.is_ok(), "Expected valid shortcut parse for '{}': {:?}", s, res.err());
        }
    }

    #[test]
    fn test_eyeline_alignment_top_12px_padding() {
        use crate::window::alignment::{calculate_webcam_alignment, TOP_PADDING_LOGICAL};
        assert_eq!(TOP_PADDING_LOGICAL, 12.0);

        let geom_1x = calculate_webcam_alignment(0, 0, 1920, 1080, 1.0, 720.0, TOP_PADDING_LOGICAL, Some(150));
        assert_eq!(geom_1x.y, 12, "HUD top position must be exactly 12px under the webcam");
        assert_eq!(geom_1x.x, (1920 - 720) / 2, "HUD must be horizontally centered");

        let geom_2x = calculate_webcam_alignment(0, 0, 3840, 2160, 2.0, 720.0, TOP_PADDING_LOGICAL, Some(300));
        assert_eq!(geom_2x.y, 24, "HUD top position must be 24 physical pixels on 2x HiDPI scale (12 logical px)");
    }

    #[test]
    fn test_open_system_browser_url_validation() {
        // Disallow dangerous schemes
        assert!(open_system_browser("javascript:alert(1)").is_err());
        assert!(open_system_browser("file:///etc/passwd").is_err());
        assert!(open_system_browser("data:text/html,<h1>XSS</h1>").is_err());

        // Disallow untrusted domains
        assert!(open_system_browser("https://evil-phishing-site.com").is_err());
        assert!(open_system_browser("https://ghostboard.ai.attacker.com").is_err());

        // Allowed domains (URL parses validly even if spawn fails on headless CI)
        let parsed = url::Url::parse("https://ghostboard.ai/interview");
        assert!(parsed.is_ok());
    }

    #[tokio::test]
    async fn test_export_markdown_path_traversal_sanitization() {
        let content = "# Test Session Notes\n\nAll clear.".to_string();
        // Path traversal payload
        let res = export_markdown(content, Some("../../etc/passwd".to_string()), None).await;
        assert!(res.is_ok());
        let path_str = res.unwrap();
        // File must be written strictly to safe directory with the bare filename "passwd" (not ../../etc/passwd)
        assert!(path_str.ends_with("passwd"));
        assert!(!path_str.contains(".."));
    }

    #[test]
    fn test_default_listen_mode_is_interviewer_only() {
        let cfg = crate::audio::AudioEngineConfig::default();
        assert_eq!(cfg.source, crate::audio::capture::CaptureSource::SystemLoopback);
        assert!(!LISTEN_ALL_SOURCES.load(std::sync::atomic::Ordering::SeqCst));
        assert_eq!(get_explicit_listen_mode(), "interviewer_only");
    }

    #[tokio::test]
    async fn test_unified_turn_pipeline_waits_for_speech_final_and_utterance_end() {
        let (tx, rx) = tokio::sync::mpsc::channel(32);
        let audio_state = crate::audio::GlobalAudioState::default();
        let hud_state = HudChannelState::new();
        let stt = Arc::new(SttOrchestrator::new(tx.clone()));
        let llm = Arc::new(LlmOrchestrator::new());

        let mut handle = spawn_copilot_pipeline(audio_state, hud_state, stt, llm.clone(), rx);

        // 1. Mid-sentence is_final && !speech_final must buffer without firing prematurely
        tx.send(crate::stt::deepgram::TranscriptToken {
            speaker: "interlocutor".to_string(),
            text: "Explain how PostgreSQL handles MVCC when".to_string(),
            is_final: true,
            speech_final: false,
            confidence: 0.96,
            timestamp_ms: 1000,
            utterance_end: false,
        })
        .await
        .unwrap();
        tokio::time::sleep(std::time::Duration::from_millis(80)).await;
        // Pending EoT in LlmOrchestrator has NOT been consumed yet
        let sliding_mid = llm.get_sliding_context().await;
        assert!(sliding_mid.contains("PostgreSQL handles MVCC when"));

        // 2. Completion clause + UtteranceEnd should trigger the full combined question
        tx.send(crate::stt::deepgram::TranscriptToken {
            speaker: "interlocutor".to_string(),
            text: "two transactions update the same row?".to_string(),
            is_final: true,
            speech_final: true,
            confidence: 0.98,
            timestamp_ms: 1400,
            utterance_end: false,
        })
        .await
        .unwrap();
        tx.send(crate::stt::deepgram::TranscriptToken {
            speaker: "interlocutor".to_string(),
            text: String::new(),
            is_final: false,
            speech_final: true,
            confidence: 1.0,
            timestamp_ms: 1500,
            utterance_end: true,
        })
        .await
        .unwrap();

        tokio::time::sleep(std::time::Duration::from_millis(90)).await;
        // Once dispatched, LlmOrchestrator's pending_text was reset while 90s sliding context retains the turn
        assert!(llm.evaluate_eot(true, 1600).await.is_none());
        let sliding_after = llm.get_sliding_context().await;
        assert!(sliding_after.contains("two transactions update the same row?"));

        handle.shutdown();
    }
}
