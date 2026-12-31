use serde_json::{json, Value};
use std::time::Duration;
use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;

const COMFY: &str = "http://127.0.0.1:8188";
const OLLAMA: &str = "http://127.0.0.1:11434";
fn client() -> reqwest::Client {
    reqwest::Client::builder()
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(120))
        .build()
        .unwrap()
}
async fn json_response(request: reqwest::RequestBuilder) -> Result<Value, String> {
    let response = request.send().await.map_err(|_| {
        "Could not reach the local service. Check that it is running on this computer."
    })?;
    if !response.status().is_success() {
        return Err(format!(
            "The local service returned HTTP {}.",
            response.status().as_u16()
        ));
    }
    response
        .json()
        .await
        .map_err(|_| "The local service returned an unreadable response.".into())
}

#[tauri::command]
pub async fn models() -> Result<Vec<String>, String> {
    let body = json_response(client().get(format!("{OLLAMA}/api/tags"))).await?;
    Ok(body["models"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|x| x["name"].as_str().map(str::to_owned))
        .collect())
}
/// The personality text the API makes for every place a Clone appears starts like this.
const CLONE: &str = "You are playing ";

/// A Clone with a personality speaks as itself, in the same words the Clubhouse gets. CloneOS adds only its own rules.
fn system_text(avatar: &str, persona: &str) -> String {
    let rules = "You have no access to wallets, files or system actions.";
    if persona.starts_with(CLONE) {
        return format!(
            "{}\n\nYou are in CloneOS, on the desktop of the person you are talking to. Converse naturally. {rules}",
            persona.chars().take(16000).collect::<String>()
        );
    }
    let mut text = format!(
        "You are the companion for {} in CloneOS. Converse naturally. {rules}",
        avatar.chars().take(100).collect::<String>()
    );
    if !persona.trim().is_empty() {
        text.push_str("\n\nThe following is descriptive character background from GRO: ");
        text.extend(persona.chars().take(3000));
    }
    text
}

#[tauri::command]
pub async fn chat(
    model: String,
    avatar: String,
    persona: String,
    messages: Vec<Value>,
) -> Result<String, String> {
    if model.len() > 200 || messages.len() > 32 {
        return Err("Conversation too long.".into());
    }
    let mut history = vec![json!({"role":"system","content":system_text(&avatar, &persona)})];
    for m in messages {
        let role = m["role"].as_str().unwrap_or("");
        let content = m["content"].as_str().unwrap_or("");
        if !["assistant", "user"].contains(&role) || content.len() > 32000 {
            return Err("Invalid conversation.".into());
        }
        history.push(json!({"role":role,"content":content}));
    }
    let data = json_response(
        client()
            .post(format!("{OLLAMA}/api/chat"))
            .json(&json!({"model":model,"messages":history,"stream":false})),
    )
    .await?;
    data["message"]["content"]
        .as_str()
        .filter(|s| !s.is_empty())
        .map(str::to_owned)
        .ok_or_else(|| "The model returned no reply.".into())
}
#[tauri::command]
pub async fn checkpoints() -> Result<Vec<String>, String> {
    let http = client();
    let body = json_response(
        http.get(format!("{COMFY}/object_info"))
            .timeout(Duration::from_secs(15)),
    )
    .await?;
    let names = |pointer: &str| -> Vec<String> {
        body.pointer(pointer)
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .filter_map(|x| x.as_str().map(str::to_owned))
            .collect()
    };
    let mut found = names("/CheckpointLoaderSimple/input/required/ckpt_name/0");
    let moss = [
        (
            "/UNETLoader/input/required/unet_name/0",
            "moss_image_base_bf16.safetensors",
        ),
        (
            "/CLIPLoader/input/required/clip_name/0",
            "qwen3.5_9b_int8_convrot.safetensors",
        ),
        (
            "/VAELoader/input/required/vae_name/0",
            "flux2-vae_small.safetensors",
        ),
    ];
    if moss
        .iter()
        .all(|(pointer, name)| names(pointer).iter().any(|n| n == name))
        && body.get("SkipLayerGuidanceDiTSimple").is_some()
    {
        found.insert(0, "MOSS Image".into())
    }
    Ok(found)
}
#[tauri::command]
pub async fn queue_render(workflow: Value, png: Vec<u8>) -> Result<String, String> {
    if !png.starts_with(b"\x89PNG\r\n\x1a\n") || png.len() > 25_000_000 {
        return Err("Invalid reference portrait.".into());
    }
    let mut graph = workflow
        .as_object()
        .cloned()
        .ok_or("Choose a ComfyUI workflow in API format.")?;
    let inputs: Vec<_> = graph
        .iter()
        .filter(|(_, n)| {
            n["class_type"] == "LoadImage" && n["inputs"]["image"] == "CLONEOS_PORTRAIT"
        })
        .map(|(k, _)| k.clone())
        .collect();
    if inputs.is_empty() {
        return Err("Set a LoadImage node’s image to CLONEOS_PORTRAIT.".into());
    }
    let file = reqwest::multipart::Part::bytes(png)
        .file_name(format!("cloneos-{}.png", uuid::Uuid::new_v4()))
        .mime_str("image/png")
        .unwrap();
    let http = client();
    let upload = json_response(
        http.post(format!("{COMFY}/upload/image"))
            .multipart(reqwest::multipart::Form::new().part("image", file)),
    )
    .await?;
    let name = upload["name"]
        .as_str()
        .ok_or("The reference upload failed.")?;
    for k in inputs {
        graph[&k]["inputs"]["image"] = json!(name)
    }
    let job = json_response(
        http.post(format!("{COMFY}/prompt"))
            .json(&json!({"prompt":graph})),
    )
    .await?;
    job["prompt_id"]
        .as_str()
        .map(str::to_owned)
        .ok_or_else(|| "ComfyUI could not queue that workflow.".into())
}
#[tauri::command]
pub async fn render_status(job: String) -> Result<Value, String> {
    uuid::Uuid::parse_str(&job).map_err(|_| "Invalid render ID.")?;
    let body = json_response(client().get(format!("{COMFY}/history/{job}"))).await?;
    let record = &body[&job];
    if record.is_null() {
        return Ok(json!({"status":"queued"}));
    }
    if record["status"]["status_str"] == "error" {
        return Err("The workflow failed. Check the execution error in ComfyUI.".into());
    }
    let mut files = vec![];
    for out in record["outputs"]
        .as_object()
        .into_iter()
        .flat_map(|m| m.values())
    {
        for key in ["images", "gifs", "videos"] {
            for item in out[key].as_array().into_iter().flatten() {
                if item["type"] == "output" && item["filename"].is_string() {
                    files.push(json!({"filename":item["filename"],"subfolder":item["subfolder"]}))
                }
            }
        }
    }
    Ok(json!({"status":"complete","files":files}))
}
#[tauri::command]
pub async fn save_render(
    app: AppHandle,
    filename: String,
    subfolder: String,
) -> Result<bool, String> {
    if filename.is_empty()
        || filename.contains(['/', '&', '\\'])
        || subfolder.split(['/', '\\']).any(|part| part == "..")
    {
        return Err("Invalid output file.".into());
    }
    let ext = std::path::Path::new(&filename)
        .extension()
        .and_then(|x| x.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if !["png", "jpg", "jpeg", "webp", "gif", "mp4", "webm", "mov"].contains(&ext.as_str()) {
        return Err("That output format is unsupported.".into());
    }
    let save_name = filename.clone();
    let target = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_file_name(&save_name)
            .add_filter("Rendered media", &[&ext])
            .blocking_save_file()
    })
    .await
    .map_err(|_| "The save dialog failed.")?;
    let Some(target) = target else {
        return Ok(false);
    };
    let path = target
        .into_path()
        .map_err(|_| "Choose a local destination.")?;
    let url = format!("{COMFY}/view");
    let mut response = client()
        .get(url)
        .query(&[
            ("filename", &filename[..]),
            ("subfolder", &subfolder),
            ("type", "output"),
        ])
        .send()
        .await
        .map_err(|_| "Unable to download this output.")?
        .error_for_status()
        .map_err(|_| "The output is unavailable.")?;
    let mut bytes = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|_| "Output download interrupted.")?
    {
        if bytes.len() + chunk.len() > 256 * 1024 * 1024 {
            return Err("For outputs over 256 MB, open the ComfyUI output directory.".into());
        }
        bytes.extend_from_slice(&chunk)
    }
    std::fs::write(path, bytes).map_err(|_| "Could not write the output.".to_string())?;
    Ok(true)
}

#[tauri::command]
pub async fn listen_once() -> Result<String, String> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        tauri::async_runtime::spawn_blocking(|| {
            let out=std::process::Command::new("powershell.exe").creation_flags(0x08000000)
                .args(["-NoProfile","-NonInteractive","-Command",include_str!("listen.ps1")]).output()
                .map_err(|_|"Windows speech recognition is unavailable.")?;
            if !out.status.success(){return Err("Enable a default microphone and install Windows speech recognition for English, then retry.".into())}
            Ok(String::from_utf8_lossy(&out.stdout).trim().to_owned())
        }).await.map_err(|_|"Voice input stopped.".to_string())?
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("Use system voice control on this platform.".into())
    }
}

#[tauri::command]
pub async fn persona(
    token: String,
    service: tauri::State<'_, crate::Service>,
) -> Result<String, String> {
    if token.is_empty() || token.len() > 20 || !token.bytes().all(|b| b.is_ascii_digit()) {
        return Err("Invalid token ID.".into());
    }
    let bearer = service.login.lock().unwrap().token.clone();
    let get = |what: &str| {
        let req = service
            .http
            .get(format!(
                "{}/api/nft-profile/0x49cf6f5d44e70224e2e23fdcdd2c053f30ada28b/{token}/{what}",
                crate::API
            ))
            .timeout(Duration::from_secs(8));
        match &bearer {
            Some(t) => req.bearer_auth(t),
            None => req,
        }
    };
    // The Clone's own personality first. Without one, or on an older API, the GRO profile as before.
    if let Ok(res) = get("persona").send().await {
        if res.status().is_success() {
            if let Some(text) = res.json::<Value>().await.ok().and_then(|b| clone_text(&b)) {
                return Ok(text);
            }
        }
    }
    let req = get("profile");
    let response = req.send().await.map_err(|_| "GRO profile unavailable.")?;
    if response.status().as_u16() == 404 {
        return Ok(String::new());
    }
    let body: Value = response
        .error_for_status()
        .map_err(|_| "GRO profile unavailable.")?
        .json()
        .await
        .map_err(|_| "Invalid GRO profile.")?;
    Ok(profile_lines(body.get("profile").unwrap_or(&body)))
}

/// The ready-made personality in the API's answer, if this Clone has one that may be read.
fn clone_text(body: &Value) -> Option<String> {
    body["text"]
        .as_str()
        .filter(|t| t.starts_with(CLONE))
        .map(str::to_owned)
}

/// The older GRO profile as "field: value" lines. The API writes its fields in snake_case.
fn profile_lines(p: &Value) -> String {
    let mut lines = vec![];
    for key in [
        "name",
        "alias",
        "bio",
        "narrative_voice",
        "archetype",
        "personality_traits",
        "motivations",
    ] {
        let v = match &p[key] {
            Value::String(s) => s.clone(),
            Value::Array(a) => a
                .iter()
                .filter_map(Value::as_str)
                .collect::<Vec<_>>()
                .join(", "),
            _ => continue,
        };
        if !v.is_empty() {
            lines.push(format!(
                "{}: {}",
                key.replace('_', " "),
                v.chars().take(600).collect::<String>()
            ))
        }
    }
    lines.join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_clone_with_a_personality_speaks_as_itself() {
        let body = json!({"success":true,"persona":{},"text":"You are playing Clarke, CloneX #1651. Speak as this character."});
        let text = system_text("Clarke", &clone_text(&body).unwrap());
        assert!(text.starts_with("You are playing Clarke"));
        assert!(!text.contains("companion for"));
        assert!(text.ends_with("no access to wallets, files or system actions."));
    }

    #[test]
    fn without_one_the_older_profile_is_background() {
        assert_eq!(clone_text(&json!({"success":true,"persona":null,"text":null})), None);
        let lines = profile_lines(&json!({"name":"Nova","narrative_voice":"Calm.","personality_traits":["kind","dry"],"alias":null}));
        assert_eq!(lines, "name: Nova\nnarrative voice: Calm.\npersonality traits: kind, dry");
        let text = system_text("Nova", &lines);
        assert!(text.starts_with("You are the companion for Nova") && text.contains("Calm."));
    }
}
