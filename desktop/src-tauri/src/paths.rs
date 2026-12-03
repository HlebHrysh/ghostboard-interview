//! Cross-platform user directory resolution (`HOME` on Unix, `USERPROFILE` on Windows).

use std::path::PathBuf;

fn non_empty_env(key: &str) -> Option<PathBuf> {
    std::env::var_os(key)
        .filter(|v| !v.is_empty())
        .map(PathBuf::from)
}

/// Pure resolver used by [`home_dir`] so the precedence rules are unit-testable.
/// Windows prefers `USERPROFILE`; every platform falls back to the other variable.
pub fn resolve_home(is_windows: bool, home: Option<PathBuf>, userprofile: Option<PathBuf>) -> Option<PathBuf> {
    if is_windows {
        userprofile.or(home)
    } else {
        home.or(userprofile)
    }
}

/// The current user's home directory, honouring `USERPROFILE` on Windows.
pub fn home_dir() -> Option<PathBuf> {
    resolve_home(cfg!(windows), non_empty_env("HOME"), non_empty_env("USERPROFILE"))
}

/// Per-user application data directory for crash logs etc.
/// Windows: `%LOCALAPPDATA%\ghostboard`, otherwise `~/.local/share/ghostboard`.
pub fn app_data_dir() -> Option<PathBuf> {
    if cfg!(windows) {
        if let Some(local) = non_empty_env("LOCALAPPDATA") {
            return Some(local.join("ghostboard"));
        }
    }
    home_dir().map(|h| h.join(".local/share/ghostboard"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn windows_prefers_userprofile() {
        let r = resolve_home(true, Some("/h".into()), Some("C:\\Users\\a".into()));
        assert_eq!(r, Some(PathBuf::from("C:\\Users\\a")));
    }

    #[test]
    fn windows_falls_back_to_home() {
        assert_eq!(resolve_home(true, Some("/h".into()), None), Some(PathBuf::from("/h")));
    }

    #[test]
    fn unix_prefers_home_then_userprofile() {
        assert_eq!(resolve_home(false, Some("/h".into()), Some("/u".into())), Some(PathBuf::from("/h")));
        assert_eq!(resolve_home(false, None, Some("/u".into())), Some(PathBuf::from("/u")));
        assert_eq!(resolve_home(false, None, None), None);
    }
}
