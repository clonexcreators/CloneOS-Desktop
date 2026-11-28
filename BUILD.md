# Build CloneOS Desktop

The desktop shell uses Tauri 2, Rust, Vite and Three.js. Install Node 22+, Rust stable and the Tauri prerequisites for your operating system. Windows builds require the MSVC C++ tools and WebView2. macOS builds require Xcode command-line tools.

The live stage uses the separately maintained CloneX Runtime V2 packages. Build runtime-core, runtime-three and runtime-client in an authorized Runtime checkout. Put that checkout beside this project as `CloneX_Runtime`, or set `CLONEX_RUNTIME_DIR` to its root. The desktop app pins the asset release to `2.0.0-rc.16`.

```sh
npm ci
npm test
npm run build
cargo test --manifest-path src-tauri/Cargo.toml
```

Use `npx tauri dev` for the native development app. Run `npm run desktop -- --bundles nsis` on Windows or `npm run desktop -- --bundles app` on macOS. Installation registers the `cloneos://auth/callback` URL with the operating system.

## Verification

With the built frontend running in Vite preview, set `CLONEOS_URL` and run `node scripts/smoke.mjs` for the offline user journey. Set `CLONEOS_CDP` to a local QA WebView2 debugger URL to run against the Windows app. Use a dedicated QA process and profile.

`node scripts/holder-smoke.mjs` exercises verified-session UI using a delegated fixture and the actual release files in the local Runtime checkout. It tests assembly, rigged animation, clothing inventory, a real tech-suit swap and portrait alignment. Requests stay local. A separate GM sign-in with an owned or delegated wallet is necessary to verify the deployed session and download grants.

`node scripts/services-smoke.mjs` uses an isolated native QA session and running local services. It submits a real image job and a small MP4 encoding job. It requires Ollama with a chat model and a compatible ComfyUI image model.

## Local services

Companion uses Ollama at `127.0.0.1:11434` and reads the clone’s published GRO persona through the CloneX API when available. Chat history lasts for the session. Creator Studio uses ComfyUI at `127.0.0.1:8188`. Its built-in image workflows support standard checkpoints and the MOSS Image preset when the required model, encoder and VAE are installed. To use a custom video or image workflow, export its API-format JSON from ComfyUI, set a LoadImage node to `CLONEOS_PORTRAIT` and optionally set a text input to `CLONEOS_PROMPT`.

Broadcast provides a clean window for OBS or other window-capture software. An active live avatar can use a supported jaw or mouth control with microphone input. Voice controls use the system microphone after opt-in. Windows requires the English speech recognition component. Spoken input on macOS depends on WebKit and system permissions.
