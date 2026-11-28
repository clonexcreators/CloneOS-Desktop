use crate::{Service, API, RELEASE};
use serde_json::{json, Value};
use std::time::{Duration, Instant};
use tauri::{ipc::Response, State, Url};

pub struct Grant {
    generation: u64,
    base: String,
    refresh: Instant,
}
fn asset_path(url: &str) -> Result<&str, String> {
    let path = url
        .strip_prefix(RELEASE)
        .filter(|s| s.starts_with("runtime/") || s.starts_with("assets/animations/"))
        .ok_or("Invalid release path.")?;
    if path.is_empty()
        || path.contains(['?', '#', '\\', ':'])
        || path.to_ascii_lowercase().contains("%2e")
        || path.to_ascii_lowercase().contains("%2f")
        || path.to_ascii_lowercase().contains("%5c")
        || path
            .split('/')
            .any(|x| x.is_empty() || x == ".." || x == ".")
    {
        return Err("Invalid asset path.".into());
    }
    Ok(path)
}
async fn base_for(service: &Service, rejected: Option<&str>) -> Result<(String, u64), String> {
    let mut cached = service.grant.lock().await;
    let (generation, token) = {
        let auth = service.login.lock().unwrap();
        (
            auth.generation,
            auth.token
                .clone()
                .ok_or("Connect your wallet for live V2 assembly.")?,
        )
    };
    if let Some(g) = cached.as_ref() {
        if g.generation == generation
            && Instant::now() < g.refresh
            && rejected != Some(g.base.as_str())
        {
            return Ok((g.base.clone(), generation));
        }
    }
    let response=service.http.post(format!("{API}/v1/runtime-assets/grant")).bearer_auth(token)
        .json(&json!({"base":RELEASE,"reason":if rejected.is_some(){"rejected"}else if cached.is_some(){"refresh"}else{"initial"}}))
        .timeout(Duration::from_secs(20)).send().await.map_err(|_|"Could not reach the asset service.")?;
    match response.status().as_u16() {
        200 => (),
        401 => {
            return Err("Your wallet session expired. Leave this session and sign in again.".into())
        }
        429 => return Err("Asset requests are rate limited. Wait a minute and retry.".into()),
        _ => return Err("The asset service declined this desktop session.".into()),
    }
    let body: Value = response
        .json()
        .await
        .map_err(|_| "Invalid asset response.")?;
    let base = body["base"]
        .as_str()
        .ok_or("Missing release grant.")?
        .trim_end_matches('/')
        .to_owned()
        + "/";
    let parsed = Url::parse(&base).map_err(|_| "Invalid release grant.")?;
    if parsed.origin().ascii_serialization() != "https://assets.clonex.wtf"
        || !parsed.path().starts_with("/s/")
        || !parsed.path().ends_with("/runtime/versions/2.0.0-rc.16/")
        || parsed.query().is_some()
        || parsed.fragment().is_some()
    {
        return Err("Unexpected release location.".into());
    }
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    let expires = body["expiresAt"].as_u64().ok_or("Missing grant expiry.")?;
    let refresh = body["refreshAfter"]
        .as_u64()
        .unwrap_or_else(|| expires.saturating_sub(120))
        .min(expires);
    let ttl = refresh
        .saturating_sub(body["issuedAt"].as_u64().unwrap_or(now))
        .clamp(1, 24000);
    *cached = Some(Grant {
        generation,
        base: base.clone(),
        refresh: Instant::now() + Duration::from_secs(ttl),
    });
    Ok((base, generation))
}

#[tauri::command]
pub async fn runtime_asset(url: String, service: State<'_, Service>) -> Result<Response, String> {
    let path = asset_path(&url)?;
    let mut rejected = None;
    for _ in 0..2 {
        let (base, generation) = base_for(&service, rejected.as_deref()).await?;
        let mut res = service
            .http
            .get(format!("{base}{path}"))
            .timeout(Duration::from_secs(60))
            .send()
            .await
            .map_err(|_| "Asset download interrupted.")?;
        if [403, 410].contains(&res.status().as_u16()) {
            rejected = Some(base);
            continue;
        }
        if !res.status().is_success() {
            return Err(format!(
                "Asset download failed (HTTP {}).",
                res.status().as_u16()
            ));
        }
        let mut bytes = Vec::new();
        while let Some(part) = res
            .chunk()
            .await
            .map_err(|_| "Asset download interrupted.")?
        {
            if bytes.len() + part.len() > 90 * 1024 * 1024 {
                return Err("Asset exceeds the desktop download limit.".into());
            }
            bytes.extend_from_slice(&part);
        }
        if service.login.lock().unwrap().generation != generation {
            return Err("The wallet session changed.".into());
        }
        return Ok(Response::new(bytes));
    }
    Err("The asset service could not authorize the selected file.".into())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn files_stay_inside_the_pinned_runtime() {
        for p in [
            "../x",
            "x?external",
            "//remote",
            "a/%2e%2e/file",
            "a%2Fb",
            "https://other",
        ] {
            assert!(asset_path(&format!("{RELEASE}runtime/{p}")).is_err())
        }
        assert_eq!(
            asset_path(&format!("{RELEASE}runtime/catalog/animations.json")).unwrap(),
            "runtime/catalog/animations.json"
        );
    }
}
