# Clone OS

A voice-first, modular desktop experience for Windows and macOS centred on the active CloneX avatar.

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
