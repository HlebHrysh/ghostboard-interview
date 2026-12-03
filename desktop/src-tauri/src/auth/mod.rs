//! Desktop auth state. The only supported login flow is the browser handshake
//! (`/api/auth/desktop-handshake` + `/api/auth/desktop-poll`, driven by the renderer) whose
//! resulting session is persisted via `save_session`. Legacy PKCE / device-code modules were
//! removed because the backend never exposed their routes.

pub mod keyring;

use self::keyring::{KeyringStore, StoredSession};
use serde::{Deserialize, Serialize};
use std::sync::RwLock;
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct UserProfile {
    pub id: String,
    pub email: String,
    pub plan: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct AuthStateResponse {
    pub authenticated: bool,
    pub user: Option<UserProfile>,
    pub plan: String,
}

pub struct AuthManager {
    keyring_store: KeyringStore,
    current_session: RwLock<Option<StoredSession>>,
}

impl AuthManager {
    pub fn new() -> Self {
        Self {
            keyring_store: KeyringStore::new(),
            current_session: RwLock::new(None),
        }
    }

    /// Sub-50ms cold load from native OS Keyring on application startup
    pub async fn cold_load(&self) -> Result<Option<StoredSession>, String> {
        let start = std::time::Instant::now();
        let loaded = self.keyring_store.load()?;
        let elapsed = start.elapsed();
        tracing::info!(target: "ghostboard::auth", elapsed = ?elapsed, "Cold load from OS Keyring completed");

        if let Some(session) = loaded {
            let now_ms = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis() as u64;

            // No refresh endpoint exists on the backend: an expired session is dropped and the
            // user re-authenticates through the browser handshake.
            if now_ms >= session.expires_at_ms {
                tracing::info!(target: "ghostboard::auth", "Stored session expired, clearing");
                let _ = self.keyring_store.clear();
                if let Ok(mut lock) = self.current_session.write() {
                    *lock = None;
                }
                return Ok(None);
            }

            if let Ok(mut lock) = self.current_session.write() {
                *lock = Some(session.clone());
            }
            return Ok(Some(session));
        }

        Ok(None)
    }

    /// Stores an externally authenticated session (e.g. from desktop-poll handshake or deep-link) in native OS Keyring
    pub fn save_session(&self, session: &StoredSession) -> Result<(), String> {
        self.keyring_store.save(session)?;
        if let Ok(mut lock) = self.current_session.write() {
            *lock = Some(session.clone());
        }
        Ok(())
    }

    pub fn get_auth_state(&self) -> AuthStateResponse {
        if let Ok(lock) = self.current_session.read() {
            if let Some(ref s) = *lock {
                return AuthStateResponse {
                    authenticated: true,
                    user: Some(UserProfile {
                        id: s.user_id.clone(),
                        email: s.email.clone(),
                        plan: s.plan.clone(),
                    }),
                    plan: s.plan.clone(),
                };
            }
        }

        AuthStateResponse {
            authenticated: false,
            user: None,
            plan: "free".to_string(),
        }
    }

    pub fn get_access_token(&self) -> Option<String> {
        if let Ok(lock) = self.current_session.read() {
            if let Some(ref s) = *lock {
                return Some(s.access_token.clone());
            }
        }
        None
    }

    pub fn logout(&self) -> Result<(), String> {
        self.keyring_store.clear()?;
        if let Ok(mut lock) = self.current_session.write() {
            *lock = None;
        }
        Ok(())
    }
}

impl Default for AuthManager {
    fn default() -> Self {
        Self::new()
    }
}
