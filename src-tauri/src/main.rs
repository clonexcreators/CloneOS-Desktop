#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod assets;
mod modules;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    sync::Mutex,
    time::{Duration, Instant},
};
use tauri::{AppHandle, Emitter, Manager, State, Url};
use tauri_plugin_deep_link::DeepLinkExt;
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_shell::ShellExt;
use uuid::Uuid;

const API: &str = "https://api.clonex.wtf";
const RELEASE: &str = "https://assets.clonex.wtf/runtime/versions/2.0.0-rc.16/";
#[derive(Default)]
struct Login {
    pending: Option<(String, Instant)>,
    generation: u64,
    token: Option<String>,
    profile: Option<Value>,
}
#[derive(Default)]
struct Service {
    login: Mutex<Login>,
    http: reqwest::Client,
    grant: tauri::async_runtime::Mutex<Option<assets::Grant>>,
}

#[tauri::command]
fn begin_login(app: AppHandle, service: State<Service>) -> Result<(), String> {
    let nonce = Uuid::new_v4().to_string();
    let challenge = format!("{:x}", Sha256::digest(nonce.as_bytes()));
    let mut url = Url::parse("https://gm.clonex.wtf/desktop-auth").unwrap();
    url.query_pairs_mut().extend_pairs([
        ("app", "cloneos"),
        ("state", &nonce),
        ("challenge", &challenge),
        ("redirect", "cloneos://auth/callback"),
    ]);
    let mut state = service.login.lock().unwrap();
    state.generation += 1;
    state.pending = Some((nonce, Instant::now()));
    #[allow(deprecated)]
    if app.shell().open(url.as_str(), None).is_err() {
        state.pending = None;
        return Err("Couldn't open your default browser.".into());
    }
    Ok(())
}

#[tauri::command]
fn end_session(service: State<Service>) {
    let mut login = service.login.lock().unwrap();
    *login = Login {
        generation: login.generation + 1,
        ..Default::default()
    };
}

#[tauri::command]
fn session(service: State<Service>) -> Option<Value> {
    service.login.lock().unwrap().profile.clone()
}

fn callback(url: &Url) -> Option<(String, String)> {
    if url.scheme() != "cloneos"
        || url.host_str() != Some("auth")
        || url.path() != "/callback"
        || !url.username().is_empty()
        || url.password().is_some()
        || url.port().is_some()
        || url.fragment().is_some()
    {
        return None;
    }
    let mut state = None;
    let mut token = None;
    for (key, value) in url.query_pairs() {
        match key.as_ref() {
            "state" if state.is_none() => state = Some(value.into_owned()),
            "token" if token.is_none() => token = Some(value.into_owned()),
            "state" | "token" => return None,
            _ => (),
        }
    }
    Some((state?, token.filter(|s| !s.is_empty() && s.len() < 16384)?))
}

async fn accept(app: AppHandle, url: Url) {
    let Some((nonce, token)) = callback(&url) else {
        return;
    };
    let service = app.state::<Service>();
    let generation = {
        let mut login = service.login.lock().unwrap();
        if !login.pending.as_ref().is_some_and(|(expected, at)| {
            *expected == nonce && at.elapsed() < Duration::from_secs(600)
        }) {
            return;
        }
        login.pending = None;
        login.generation
    };
    let result = async {
        let response = service.http.get(format!("{API}/v1/session/me")).bearer_auth(&token)
            .timeout(Duration::from_secs(25)).send().await.ok()?.error_for_status().ok()?;
        let dto: Value = response.json().await.ok()?;
        if dto["authenticated"] != true { return None }
        let wallet = dto["wallet"].as_str().or_else(|| dto["walletAddress"].as_str()).or_else(|| dto["wallet_address"].as_str())?;
        let mut clones = Vec::new();
        for nft in dto["nfts"].as_array().into_iter().flatten() {
            let contract = nft["contract"].as_str().unwrap_or_default();
            let collection = nft["collection"].as_str().unwrap_or_default();
            let verified_collection = if contract.starts_with("0x") {
                contract.eq_ignore_ascii_case("0x49cf6f5d44e70224e2e23fdcdd2c053f30ada28b")
            } else { collection.eq_ignore_ascii_case("clonex") || collection.eq_ignore_ascii_case("clone x") };
            if !verified_collection { continue }
            let id = nft.get("tokenId").or(nft.get("token_id"));
            let tid = match id { Some(Value::String(s)) => s.clone(), Some(Value::Number(n)) => n.to_string(), _ => continue };
            if tid.is_empty() || !tid.bytes().all(|b| b.is_ascii_digit()) { continue }
            clones.push(json!({"token":tid,"name":nft.get("name").or(nft.get("displayName")),"ownership":nft["ownership"],"image":nft.get("image").or(nft.get("imageFull"))}));
        }
        Some(json!({"wallet":wallet,"clones":clones}))
    }.await;
    let mut login = service.login.lock().unwrap();
    if login.generation != generation {
        return;
    }
    match result {
        Some(profile) => {
            login.token = Some(token);
            login.profile = Some(profile);
            let _ = app.emit("session-changed", ());
        }
        None => {
            let _ = app.emit("login-failed", ());
        }
    }
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.set_focus();
    }
}

#[tauri::command]
async fn save_portrait(app: AppHandle, png: Vec<u8>) -> Result<bool, String> {
    if png.len() > 25_000_000 || !png.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Err("Invalid portrait.".into());
    }
    let name = format!("CloneOS-{}.png", &Uuid::new_v4().to_string()[..8]);
    tauri::async_runtime::spawn_blocking(move || {
        let Some(file) = app
            .dialog()
            .file()
            .set_file_name(&name)
            .add_filter("PNG image", &["png"])
            .blocking_save_file()
        else {
            return Ok(false);
        };
        let path = file
            .into_path()
            .map_err(|_| "This destination is unavailable.")?;
        if !path
            .extension()
            .is_some_and(|e| e.eq_ignore_ascii_case("png"))
        {
            return Err("Choose a PNG filename.".into());
        }
        std::fs::write(path, png).map_err(|_| "Couldn't write the portrait to that location.")?;
        Ok(true)
    })
    .await
    .map_err(|_| "The save dialog couldn't open.".to_string())?
}

fn main() {
    let builder = tauri::Builder::default();
    #[cfg(any(target_os = "windows", target_os = "linux"))]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _, _| {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.set_focus();
        }
    }));
    builder
        .manage(Service::default())
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let handle = app.handle().clone();
            app.deep_link().on_open_url(move |event| {
                for url in event.urls() {
                    tauri::async_runtime::spawn(accept(handle.clone(), url));
                }
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            begin_login,
            end_session,
            session,
            assets::runtime_asset,
            save_portrait,
            modules::models,
            modules::chat,
            modules::persona,
            modules::checkpoints,
            modules::queue_render,
            modules::render_status,
            modules::listen_once,
            modules::save_render
        ])
        .run(tauri::generate_context!())
        .expect("CloneOS could not launch");
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn callback_requires_registered_route_and_unambiguous_fields() {
        for url in [
            "emberos://auth/callback?token=x&state=y",
            "cloneos://wrong/callback?token=x&state=y",
            "cloneos://auth/callback?token=x&token=z&state=y",
            "cloneos://auth/callback?state=y",
        ] {
            assert!(callback(&Url::parse(url).unwrap()).is_none())
        }
        assert_eq!(
            callback(&Url::parse("cloneos://auth/callback?state=y&token=x").unwrap()),
            Some(("y".into(), "x".into()))
        );
    }
}
