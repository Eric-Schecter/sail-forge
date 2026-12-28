# SailForge

**[Open the shipyard](https://eric-schecter.github.io/sail-forge/)** · [Run locally](#run-locally) · [Deploy](#deploy-your-own-shipyard)

Design a historical sailing ship from a sentence or a reference image. Watch the keel, frames and rigging come together in the shipyard, then take the finished vessel out to sea. Pick any editable part in the 3D view to refine the design and export a textured **GLB**.

> A three-masted galleon with crimson square sails, a navy blue hull and a gilded stern.

![A galleon takes shape on the slipway, spreads its crimson sails and launches into calm water](docs/media/generation.gif)

## Refit a ship in place

Click a sail to change its cut, then drag the sliders to change mast height and sail width. Here the mainmast goes from a single course to three square sails. **Save a copy** keeps the original in the history rail.

![Selecting the main sail, adding two upper sails, shortening the mast, narrowing the sails and saving a copy](docs/media/editing.gif)

_Both clips are sped-up screen recordings of the same ship in SailForge, using GLM-4.6V-Flash and Nova WebGPU. The interface is in Chinese and accepts English prompts._

## Try it

1. **Describe the ship.** Enter a brief at the bottom, or use **+** to attach a reference image. A side view makes the hull and mast spacing easier to read. Click **生成** to build.
2. **Inspect the result.** Drag to orbit, scroll to zoom and double-click to reset the camera. The right rail switches between the shipyard and five sea conditions, including sunset and night.
3. **Make a variant.** Click the hull, bow or sails for options specific to that part. Choose **保存副本** to keep both versions. The left rail stores designs in this browser.
4. **Keep the model.** Click a part and use the download icon to export a GLB with embedded textures. The animated sea and shipyard stay in the viewer.

The hosted demo opens with an example ship. You can edit it and export a GLB without spending an AI request. When you generate, the site sends your description and optional reference image through a Cloudflare Worker to Zhipu AI. Only upload images you have permission to share.

The demo allows **3 requests per minute and 10 per day per IP**, with **100 per day across the site**. Daily quotas reset at midnight in Beijing (UTC+8). An attempt counts once the Worker admits it, even if the model service then fails.

## How it works

GLM streams a structured design that describes hull proportions, gun decks, oars, sails and ornament. The browser validates the fields and uses them to build the mesh as they arrive. A seed varies the geometry within that design. The shipyard animation stages the assembly of those parts.

[**Nova Render**](https://github.com/Eric-Schecter/nova-render) handles the WebGPU view, water and motion. Three.js supplies geometry and GLB tooling. Use a desktop browser with WebGPU for the full scene. WebGL 2 offers a reduced preview. The generator is designed for historical illustration and 3D art.

## Run locally

Use Node.js 22.19 or newer and npm. Install dependencies and run the offline Worker tests from the repository root.

```sh
npm ci
npm run test:worker
```

### Browser inference with Qwen

```sh
npm run build:browser
npx --yes serve dist/browser
```

Open the local URL printed by the server. This edition needs WebGPU with `shader-f16`. On first generation the browser downloads about 1.6 GB of [Qwen3.5-2B](https://huggingface.co/onnx-community/Qwen3.5-2B-ONNX-OPT) files from Hugging Face and caches them when storage permits. Prompts and images stay on the device. The build uses npm and `tar` to retrieve and verify pinned runtime files.

### Local server with GLM

The local server calls GLM-4.6V-Flash using your Zhipu API key. On macOS or Linux, supply `ZHIPU_API_KEY` through the server environment. On Windows, run this once in PowerShell 7 to store the key under your Windows account. The folder name preserves compatibility with earlier builds.

```powershell
$folder = Join-Path $env:LOCALAPPDATA 'Pelagos-Shipyard'
New-Item -ItemType Directory -Path $folder -Force | Out-Null
$file = Join-Path $folder 'zhipu.dpapi'
if (-not (Test-Path -LiteralPath $file)) {
    Read-Host 'Zhipu API key' -AsSecureString | ConvertFrom-SecureString | Set-Content -LiteralPath $file -Encoding ascii
}
```

```sh
npm run build:glm
npm run start:glm
```

Open the loopback URL printed by the server. The key stays on the server.

## Deploy your own shipyard

The hosted edition uses a static frontend on GitHub Pages and a separate Worker. The browser needs no model download for this edition.

1. Set your Pages origin and repository path in [public-worker.mjs](cloudflare/public-worker.mjs). Pick your Worker name and quotas in [wrangler.public.jsonc](cloudflare/wrangler.public.jsonc). The quota counter uses a SQLite-backed Durable Object.
2. With Wrangler authenticated to your own Cloudflare account, deploy the Worker and enter the key at the secret prompt.

   ```sh
   npx wrangler deploy --config cloudflare/wrangler.public.jsonc
   npx wrangler secret put ZHIPU_API_KEY --config cloudflare/wrangler.public.jsonc
   ```

3. Set `SAILFORGE_WORKER_ORIGIN` to your Worker's HTTPS origin without a trailing slash. Run `npm run build:pages` and publish the contents of `dist/pages/` to the root of your `gh-pages` branch. In GitHub Pages settings, choose that branch and its root directory.

The Worker checks the browser origin and caps requests before calling the model. Its quota store keeps timestamps and keyed IP tags. Origin checks do not authenticate individual visitors. Keep credentials out of frontend builds, Git history and URLs.

## Credits

The build includes third-party notices for Nova's dependencies, Three.js, WordNet and the source datasets. The browser-inference edition also ships the runtime notices. Model weights are downloaded separately and remain subject to their respective licenses.
