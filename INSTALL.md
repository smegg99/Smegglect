# Adding Smegglect to an app

## 1. Choose the integration

- **Nuxt** uses the module in `nuxt.config.ts`.
- **Vite** uses the plugin in `vite.config.*`.
- **Wails v3** uses a build tag and a local bridge. See the [Wails setup](https://github.com/smegg99/Smegglect/blob/main/GUIDE.md#wails).
- **Other bundlers** can import `mount()` behind a build-time development flag.

In a monorepo, install Smegglect in the package that serves the UI. Run the client setup from the project root.

## 2. Install

Use the package manager for your project.

| Lockfile | Command |
|---|---|
| `bun.lock` or `bun.lockb` | `bun add -d smegglect @modelcontextprotocol/sdk zod` |
| `pnpm-lock.yaml` | `pnpm add -D smegglect @modelcontextprotocol/sdk zod` |
| `yarn.lock` | `yarn add -D smegglect @modelcontextprotocol/sdk zod` |
| `package-lock.json`, or none | `npm install -D smegglect @modelcontextprotocol/sdk zod` |

`@modelcontextprotocol/sdk` and `zod` are optional dependencies for MCP. The overlay can also run on its own. Smegglect needs Node.js 20 or newer, and Vite 6 or newer for the plugin.

## 3. Configure

Use the `name` from `package.json` as the project id, reduced to letters, digits, `-` and `_` (at most 64;
`mount()` refuses anything else).

Vite, in `vite.config.*`, after the framework plugin:

```ts
import smegglect from 'smegglect/vite'

export default defineConfig({
  plugins: [
    // ...the existing plugins
    smegglect({ project: { id: 'my-app' }, bridge: true }),
  ],
})
```

Nuxt, in `nuxt.config.*`:

```ts
export default defineNuxtConfig({
  modules: ['smegglect/nuxt'],
  smegglect: { project: { id: 'my-app' }, bridge: true },
})
```

Both are active on the dev server only. Leave out `bridge: true` for copy and ZIP export only.

Any other setup, in the app's entry module:

```ts
if (import.meta.env.DEV) {
  const { mount } = await import('smegglect')
  mount({ project: { id: 'my-app' } })
}
```

Use the bundler's own build-time development flag. A runtime check alone (a URL parameter, `localStorage`)
would still ship the overlay in the production bundle.

## 4. Connect the agent

For Claude Code, run this command in the project root.

```sh
npx smegglect-bridge init
```

It adds the `smegglect` server to `.mcp.json` (other servers stay), installs the `/smegglect` skill to
`.claude/skills/smegglect/`, and adds `.smegglect/` to `.gitignore`. A Claude Code session that was already
running must be restarted to load the new tools.

For Codex, run the following command in the project. It uses the installed local CLI and writes the
repository skill to `.agents/skills/smegglect/SKILL.md`. Run both setup commands to enable both clients.

```sh
npx smegglect-bridge init --agent codex
```

Start Codex in the trusted project and invoke `$smegglect`. Project MCP settings live in
`.codex/config.toml`. If another server already uses the name `smegglect`, rename or remove its table
before rerunning setup. [Codex MCP](https://developers.openai.com/codex/mcp/)
and [repository skills](https://developers.openai.com/codex/skills/).

## 5. Check

Start the dev server. With `bridge: true` it prints the local bridge address. Open the app, click the
paw, and pick an element. From the project root, check the broker, connected page,
and source mapping with `npx smegglect-bridge doctor`. Add `--json` for machine-readable output.

Choose a preset or write a note, click **Add issue**, then **Issues** and **Send**. Open `/smegglect` in
Claude Code or `$smegglect` in Codex to claim the report.
