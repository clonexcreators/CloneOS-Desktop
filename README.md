# Clone OS

A voice-first, modular desktop experience for Windows and macOS centred on the active CloneX avatar.

## Get the desktop preview

[Open the guest portrait studio](https://clonexcreators.github.io/CloneOS-Desktop/) or [download the offline preview](https://github.com/clonexcreators/CloneOS-Desktop/releases/tag/v0.1.0-preview.1). The guest portrait studio works offline. Choose **Try the guide**, pick a pose and save a PNG. Choose **Connect wallet** to use GM universal login and bring an owned or delegated CloneX into the live V2 stage.

Wardrobe & Studio uses the verified collection to find compatible looks. A portrait captures the camera and animation time so **Same shot again** can frame the new outfit identically. Creator Studio connects to a local ComfyUI installation. Companion connects to Ollama and reads available GRO character profiles. Broadcast gives capture software a clean avatar window with optional microphone-driven mouth movement for supported live rigs.

The first public build is a preview. The Windows installer is unsigned and the Apple Silicon app is ad-hoc signed. See [BUILD.md](BUILD.md) for source builds, supported local services and verification.

## First playable experience

The blue-haired Phoenix guide says "Welcome to Clone OS." A guest can stay with the guide. A holder can use GM universal login and select an owned or delegated clone. Present thumbnails before fetching the selected V2 avatar. Voice and visible controls drive the same scripted choices.

Offer two portrait poses. Capture a portrait from the stage. For a holder, open Wardrobe, change an available garment and return to the same shot. Restore the captured camera, pose, expression and lighting while retaining the new outfit.

## Optional modules

- Wardrobe and Studio share the active avatar and scene.
- Creator Studio uses the current look or portrait for image and video generation.
- Companion and Assistant use a clone persona and optional models, tools and connections.
- Broadcast uses the avatar for performance and VTubing.

## Reference systems

The Project Phoenix Design skill (`project_phoenix_design.md`) guides the visual and interaction design across Clone OS. Open on the guide at portrait distance in a softly lit showroom. Keep the face clear of controls. As the holder enters Wardrobe, ease the camera back to show the outfit and preview changes on the avatar. For a portrait retake, return to the saved framing and lighting.

CloneX Runtime supplies V2 avatar assembly, assets and wardrobe swaps. Check the assembled traits and garment fit against V2. Use Phoenix Design to review the desktop camera, lighting, staging, controls and transitions. EmberOS is retired. Reuse individual assets or components when they directly support a CloneOS feature. For the first portrait, the most useful donor code keeps a clone on stage during wardrobe changes and saves the camera position, orbit target and field of view for retakes. Select portrait poses against the V2 rig; the legacy Studio pose library includes Genesis 8 poses. GM handles identity, and GRO supplies clone profiles.

CloneOS uses the GM desktop login with app ID `cloneos` and callback `cloneos://auth/callback`. Give the new desktop installer its own bundle identifier and app-data directory so it can coexist with earlier installations.
