<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/smegg99/Smegglect/main/assets/smegglect.svg">
    <img src="https://raw.githubusercontent.com/smegg99/Smegglect/main/assets/smegglect-light.svg" alt="Smegglect" width="300">
  </picture>
</h1>

<p align="center">
  Inspect and report layout issues in a running web or Wails app.
</p>

<p align="center">
  <a href="https://lect.smegg.me/demo.mp4">
    <img src="https://raw.githubusercontent.com/smegg99/Smegglect/main/assets/demo.webp" alt="Reporting UI problems with Smegglect and handing them to Claude Code" width="860">
  </a>
</p>

<p align="center">
  <a href="https://lect.smegg.me/demo.mp4"><b>Watch the demo (MP4, 1:41)</b></a>
</p>

## Review a layout

Pick an element or drag a region. Smegglect records its size, position and, in supported Vue dev builds,
the template file and line. Add a note or choose a preset. For example, pick **Match height** on one
button and click the button it should match.

Open **Issues** to send the report to Claude Code or Codex, copy it, or download a ZIP. After an edit,
**Check layout** measures both buttons again. It flags a change to the reference button, even if their
heights now match. Accept the fix, reopen it with a note, or keep it as a layout check for future edits.

## Install

Smegglect requires Node.js 20 or newer. The plugin supports Vite 6 or newer and the module supports
Nuxt 3.15 or newer. For a Vite app with the local bridge, install the development dependencies:

```sh
npm install -D smegglect @modelcontextprotocol/sdk zod
```

```ts
// vite.config.ts
import { defineConfig } from "vite";
import smegglect from "smegglect/vite";

export default defineConfig({
  plugins: [smegglect({ project: { id: "my-app" }, bridge: true })],
});
```

Run the setup command for your client from the project root, then start the app's dev server.

| Client | Project setup | Command in the client |
|---|---|---|
| Claude Code | `npx smegglect-bridge init` | `/smegglect` |
| Codex | `npx smegglect-bridge init --agent codex` | `$smegglect` |

Click the paw to open the inspector. For copy and ZIP export alone, install just `smegglect` and
omit `bridge: true`. The Vite and Nuxt integrations exclude the overlay from production builds by default.

[Nuxt, plain HTML and Wails setup](https://github.com/smegg99/Smegglect/blob/main/INSTALL.md) |
[Measurements, saved checks and shortcuts](https://github.com/smegg99/Smegglect/blob/main/GUIDE.md)

Tested in Chromium, Firefox and Wails v3 on Linux with WebKitGTK. Windows and macOS WebViews are unverified.

## License

[GNU Affero General Public License v3.0 only](https://github.com/smegg99/Smegglect/blob/main/LICENSE).
