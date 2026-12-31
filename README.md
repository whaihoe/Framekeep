# Framekeep

[MIT License](LICENSE) · [Portfolio](https://wyho.dev) · [GitHub](https://github.com/whaihoe) · [LinkedIn](https://www.linkedin.com/in/whai-hoe-kwok/) · [Local ComfyUI setup](docs/local-comfyui.md) · [Roadmap](docs/0.2.md)

Framekeep is a local, node-based image editor for ComfyUI and Codex. Branch an edit, combine references with `@1` and `@2` or place a real screenshot on a device without asking a model to redraw the page.

[Watch the 15-second canvas demo](https://github.com/whaihoe/Framekeep/releases/download/v0.2.0/framekeep-15s.mp4) · [Open the guide](docs/guide.md) · [See the RTX 2060 results](docs/local-comfyui.md#windows-test)

![Straits Preserves PeaCoNut Butter homepage on desktop and phone](https://github.com/whaihoe/Framekeep/releases/download/v0.2.0/straits-peaconut-03.webp)

## How the mockups work

These Straits Preserves examples use original website captures. The scene and the screen stay separate, so you can change the device or the lighting without losing the type, product photos or layout.

1. **Build the scene.** Use a reference for the setting and ask for a device with blank glass.
2. **Place the page.** Mark the capture as **Screen** to keep it out of the generation guides. Fit it to the glass locally.
3. **Branch the result.** Paint **Keep** over details you want to preserve. Try another edit and follow the connections back to the originals.

| The garden story | Singapore Sling product page |
| --- | --- |
| ![Mobile story against a calamansi tree](https://github.com/whaihoe/Framekeep/releases/download/v0.2.0/straits-garden-03.webp) | ![Mobile product page beside two jars of marmalade](https://github.com/whaihoe/Framekeep/releases/download/v0.2.0/straits-singapore-sling-03.webp) |

## Run locally

Use Node.js 24 or later from the repository root.

```sh
npm ci
npm run dev
```

Open the local address Vite prints and import a PNG, JPEG or WebP. You can edit locally without an account. Projects are saved in SQLite under `.data/`. Keep the server on loopback and [back up your work](docs/guide.md#run-locally) before moving it.

## Choose a workflow

- [Make a portfolio mockup](docs/guide.md#make-a-portfolio-shot) with your own screenshots.
- [Connect Codex over MCP](docs/guide.md#connect-a-local-mcp-client) or [run FLUX.2 Klein locally](docs/local-comfyui.md).
- [Check what leaves your computer](docs/guide.md#optional-ai-connections) before enabling an external provider.
- [Contribute](CONTRIBUTING.md) or [explore the code](docs/guide.md#project-map). Run `npm run check` before opening a pull request.

The similarly named `framekeep-mcp` is a separate screen-recording tool.
