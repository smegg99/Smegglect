# Smegglect guide

See [Installation](INSTALL.md) for project setup.

## Inspector

Click the paw to open the toolbar. Drag it to another edge to move the toolbar and inspector together.
The **Element** tab shows the selection, measurements and issue presets. The preset pane scrolls above
the issue form. **Issues** holds drafts, sent reports and saved layout checks. **History** records edits
and submissions.

### Workflow

1. Press Pick (Alt+Shift+P) and click an element, or Region (Alt+Shift+R) and drag.
   Shift-, Ctrl- or Cmd-click adds an element to a group. Measure (Alt+Shift+M) lets a
   click pick a margin, a padding or a gap instead; it goes with Pick, never with Region:
   turning one of those two on turns the other off. As in CAD, a region dragged to the
   right selects the elements fully inside it (solid, in the accent colour) and one
   dragged to the left the elements it touches (dashed, in the accent's opposite colour).
   The rectangle is not kept: one element becomes a plain selection and more become a
   group, as picking them would, so the selection stays on them when the page scrolls or
   a resize reflows it. A region that holds no element selects the one it is drawn on,
   such as a canvas. The agent gets each member's component and file.
2. The Element tab names the selection and shows its measurements. Choose an issue type
   from the preset tree, such as **Text clipped** or **Unnecessary ellipsis**.
   Types that compare two elements ask for B, the reference, on the page.
3. Write what is wrong in the note, paste a screenshot with Ctrl+V if it helps, and press
   Add issue (Ctrl+Enter): the Issues tab and key light up once, and the selection is
   cleared for the next pick. The same issue twice is refused; Undo (Alt+Shift+Z) takes
   the last change back.
4. The Issues tab lists everything by page. Send, Copy prompt or Download .zip
   freezes the issues into a report. New issues start the next report. After copying or
   downloading, Send stays available until the bridge receives that report.
5. The History tab shows what was added, edited, deleted, undone, copied and sent.

Escape steps back one level at a time. Opening an issue never navigates or scrolls your
app; only its Show on page key scrolls to it.

A reload of the page, as a dev server does after an edit, keeps the toolbar open or folded,
the tab the panel showed, the selection and a half-written note. When a hot update
re-renders the selected element, the selection moves onto the new one.

### Support

- [x] Plain HTML page with no framework (the compiled overlay brings its own Vue)
- [x] Vue 3 and Nuxt 4 hosts, with component-level ownership from Vue dev builds
- [x] Chromium 156 and Firefox 157 (Playwright 1.64.1 builds)
- [x] Wails v3.1.0 on Linux, WebKitGTK 6.0: dev server, packaged debug and release builds
- [x] Open shadow roots, teleported content, top-layer popovers, native modal dialogs
- [x] Views kept mounted behind `v-show`: their issues hide with them
- [x] App template file, line and column for instrumented Vue component calls in Vite and Nuxt dev
- [ ] Contents of closed shadow roots, cross-origin frames and canvas (select them whole
      and say which part in the note)
- [ ] Playwright WebKit (cannot launch on the development host)
- [ ] Windows and macOS WebViews (not tested)

## Prerequisites

To use it in an app:

- Node.js 20 or newer, for the Vite plugin, the Nuxt module and the `smegglect-bridge`
  command
- A browser or WebView with ES2022 modules, Shadow DOM and IndexedDB
- For the MCP server: the optional peer dependencies `@modelcontextprotocol/sdk` 1.32 and
  `zod` 4

To work on this repository:

- Bun 1.4, Node.js 22 (Playwright) and just
- Go 1.27 (`loc` from S99Locale through `tools/go.mod`, and the Wails fixture)
- Python 3 (the plain fixture's server and ZIP checks in tests)
- S99AB v2.0.0, installed from GitHub; the repository is private for now, so this needs
  SSH access to `github.com/smegg99/S99AB`
- For the Wails fixture: a C toolchain and the GTK 4 and WebKitGTK 6.0 development
  packages (`gtk4`, `webkitgtk-6.0` on Arch-based systems)

## Install

```sh
npm install -D smegglect
```

or `bun add -d smegglect`. `just pack` builds the same package as
`fixtures/pack/smegglect.tgz`, which installs the same way.

## Usage

### Vite

```ts
// vite.config.ts
import smegglect from 'smegglect/vite'

export default defineConfig({
  plugins: [
    vue(),
    smegglect({ project: { id: 'my-app' }, bridge: true }),
  ],
})
```

Active on the dev server. Add `debug: process.env.SMEGGLECT_DEBUG === '1'` to include it
in a build made with that variable. A `client` option names a module whose default export
returns extra mount options, such as a native save.

### Nuxt

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  modules: ['smegglect/nuxt'],
  smegglect: { project: { id: 'my-app' }, bridge: true },
})
```

A client-only plugin in `nuxt dev`, or in a build with `debug: true`. It adds Vue
component ownership, the route name as the screen and the route as context.

### Any page

```ts
if (import.meta.env.DEV) {
  const { mount } = await import('smegglect')
  mount({ project: { id: 'my-app' } })
}
```

Guard the import with a build-time flag; a URL or `localStorage` check alone would still
ship the overlay. `mount()` is idempotent per `instance` name, and `destroy()` releases
every listener, observer, frame and object URL it created.

An app that switches views without changing the URL (a shell's own view state) names the
view with `screen: () => view.value`. Each issue then belongs to the view it was made in
and is not drawn on another.

### Wails

The Go side owns saving and the bridge: see `fixtures/wails/services/export.go`,
`fixtures/wails/services/bridge.go` and the `debug_on.go` / `debug_off.go` build-tag pair.
The frontend passes the generated bindings through `bindingSave` and `bindingBridge` from
`smegglect/wails`, which never imports the Wails runtime:

```ts
import { bindingBridge, bindingSave } from 'smegglect/wails'

mount({
  project: { id: 'my-app' },
  save: bindingSave((name, data) => Service.Save(name, data)),
  bridge: { label: 'My App', via: bindingBridge(request => Service.Bridge(request)) },
})
```

Run the broker beside the app with its origin admitted:

```sh
npx smegglect-bridge serve --root . --origin wails://wails
```

## Measured layout review

To compare two controls, pick the one to change (A), choose **Match height**, then click the reference (B).
Use **Swap target and reference** to switch them. Pick a gap to enter a distance, or select several
controls on one axis to distribute them evenly.

While picking, cycle through the pointer's ancestors with `[` and `]` or Alt+wheel. Click to confirm.
Drag the selection handle or nudge it with arrow keys. Enter confirms a keyboard preview and Escape cancels.
Snapping a height to another control records that control as B. **Everywhere this component is used**
outlines visible instances when the provider can identify them. **Watch nearby controls** records other
geometry and lets you protect a neighbour's size.

**Pin reference** stores a descriptor, source and measurements on this project and browser origin. On
another screen choose the captured value or request a live reading. The latter requires the original view
at compatible capture conditions. In **Measurements**, open a width, height, padding or gap to inspect
computed values and matching CSS declarations. Opened explanations accompany the issue. In Vue dev builds
the source can include a template call site and literal density. A component or visual-only result indicates
the most specific mapping available for that selection.

The issue detail shows the agent result, measured verdict and human decision. For a 40 px reference, reducing both
controls to 32 px fails. A 39.5 px target passes at the default tolerance of 1 CSS px. Check again after editing, then **Accept** or **Reopen**. A reopened attempt carries the
note and original evidence. **Relink** previews candidates or lets you pick a replacement. Confirming changes
the locator. **Rebaseline** separately captures new measurements.

After accepting a measurable issue, choose **Keep as layout check**. Under **Issues → Layout checks**,
rename, enable, remove or rerun it. Checks are stored per project in this browser. Add a viewport and choose
the original relation, top alignment or vertical stacking. Open a second project view at that actual size
to check both in one run. Capture a baseline at the new width when prompted. Vite and Nuxt hot updates
rerun enabled checks in matching windows. **Report regression** sends a continuing failure once.

A development-only client module can return `actions` in its mount options. For example:

```ts
export default () => ({
  actions: [{
    id: 'open-input-settings-pl',
    label: 'Open input settings in Polish',
    async run(params, signal) {
      await openSettings({ language: 'pl', signal })
    },
  }],
})
```

Here `openSettings` is the host's function. Resolve when the controls are ready and honour the abort signal.
Choose the action in the issue form. The agent can request it with `check --reproduce` or the MCP
`check_issue` tool. A default live check only measures.

## Codex

```sh
npm install -D @modelcontextprotocol/sdk zod
npx smegglect-bridge init --agent codex
npx smegglect-bridge doctor
npx smegglect-bridge doctor --json
```

Open Codex in the trusted project and invoke `$smegglect`. The installed project skill uses the same broker,
work claims, evidence and reports as Claude Code. Each reopened attempt has its own claim. The diagnostic
reports the project, package, optional dependencies, client configuration, broker, live page, selected
source and observed agent activity. With the bridge disabled, copying and downloading remain available.

## Claude Code

Set it up once, in the project folder:

```sh
npm install -D @modelcontextprotocol/sdk zod
npx smegglect-bridge init
```

`init` adds the `smegglect` server to `.mcp.json` (other servers stay), installs the skill
to `.claude/skills/smegglect/SKILL.md`, adds `.smegglect/` to `.gitignore`, and prints the
plugin line. With `bridge: true` in the Vite plugin or the Nuxt module, the dev server
starts the broker when it starts listening and stops it when it closes.

Send a report from **Issues**, then run `/smegglect` in Claude Code from the project folder.
The overlay shows who claimed each issue, whether the page was checked, and which results are ready
for review. Turn off **Show the agent's status** in Settings to hide progress notifications.

## Showcase

`showcase/` is Tabby, a small bill splitter on Nuxt 4, S99AB and Vuetify 4 that starts
with a deliberately poor UI: a clipped title, cramped cards, buttons too small to tap, an
oval button, a dropdown that should be a button group. It runs with Smegglect and the
agent bridge on:

```sh
just showcase        # http://127.0.0.1:5280
```

Open Claude Code in `showcase/`, run `/smegglect`, and report what you see.

## Settings

Settings is the last tab. Appearance: the language (Auto follows the app's `locale`
option, else the browser; English, Polski), the theme and the accent colour. Toolbar:
labels under the keys, larger keys, the same size on the side edges (while one column
holds the captioned keys), animations, and the
Alt+Shift shortcuts. On the page: whether plates move out of the pointer's way. Agent:
whether the overlay shows the agent's progress (states, checks, toasts, History), and
"Only watch this page". Data: where drafts and history are kept, and clearing them.
Everything is remembered per project; a mount option fixes its setting instead.

## Keys

| Key | Action |
|---|---|
| Alt+Shift+S | unfold or fold the toolbar |
| Alt+Shift+P | pick elements |
| Alt+Shift+R | draw a region (turns Measure off) |
| Alt+Shift+M | show or hide measurements (leaves Region) |
| Alt+Shift+Z | undo the last add, edit or delete |
| Alt+Shift+Y | redo |
| Ctrl+Enter | add the issue being written |
| Ctrl+V | paste an image into the issue being written |
| Escape | step back one level; passed to the page when there is nothing to close |

Shortcuts are ignored while typing in text fields and during IME composition.

## Security and Captured Data

- Captured: tag, role, a bounded label, stable ids, allowlisted test attributes, cleaned
  class names, a structural path, rendered bounds, allowlisted computed properties,
  viewport and scroll, and the page's origin and path.
- Never captured: input, textarea or select values, query strings and fragments,
  arbitrary data attributes, HTML or application state.
- Secret-looking strings (JWTs, bearer tokens, API keys, long hex or base64 runs,
  `password=`-style pairs) are masked before storage and export.
- Images are attached by hand (chosen or pasted), stay in memory until approved, and are
  not redacted.
- Page text and agent results are shown as text, never as HTML, and are quoted as
  untrusted evidence in `task.md`.
- Drafts live in IndexedDB, which the host application can read. Shadow DOM is a styling
  boundary, not a security boundary.
- No telemetry. The only network requests go to the local bridge, when you turn it on.

The broker listens on 127.0.0.1 only, writes its address and a per-run token to
`.smegglect/bridge.json` (mode 0600), and accepts requests whose Host is its own loopback
address, whose Origin is admitted, and that carry the token. There is no wildcard CORS and
no file, shell or evaluation route. Any local process that can read `bridge.json` can call
it.

<details>
<summary><b>Agent bridge reference</b></summary>

The broker, the MCP server (`--root .` in `.mcp.json`), `smegglect-bridge wait` and the
page's source paths meet in the bridge root. The adapters look up the tree for the project's
Claude or Codex server configuration or the Wails frontend's parent, then use the local
installation or dev-server root. With the app in `frontend/`, running `init` in the project folder is enough;
the plugin and the module take `bridgeRoot` to choose another. A broker already running
for the project is reused, and a second dev server admits its own origins to it.

MCP tools:

- `next_work`: sent issues without an answer, each with its task, note, scope, target,
  source file and viewport. It claims them for the calling agent; `claim: false` only
  looks.
- `list_batches`, `get_batch`, `get_issue_evidence`, `get_attachment`
- `check_issue`: the open page finds the target again and measures it now. The answer says
  which page gave it, under which viewport, and for a target that is gone, what could have
  been it.
- `get_selection`: what is selected on the page.
- `report_result`: `in-progress`, `partial`, `blocked` or `needs-review`.

Every tool is also a command that prints the same JSON, for a session that started before
`init` wrote `.mcp.json`, or an agent without MCP: `smegglect-bridge work`, `batches`,
`batch`, `evidence`, `check`, `selection`, `attachment` and `report`. `smegglect-bridge
help` lists them with their options.

An agent silent for five minutes is gone: its claimed issues return to the queue and its
reports read Stalled. `bridge: { ..., observer: true }` makes a page that never answers
checks, for a second browser an automation opens on the same dev server.

</details>

<details>
<summary><b>Exported batch and entry points</b></summary>

`smegglect-<batch>.zip` holds `<batch>/batch.json` (schema `smegglect.batch`, version 1,
sorted keys), `<batch>/task.md`, `<batch>/followups.json` when there are follow-ups, and
`<batch>/attachments/<id>.<ext>` for approved images. `task.md` lists each issue with its
task sentence, scope, constraints, the note, A and B, and the captured evidence.

| Import | Runtime | Contents |
|---|---|---|
| `smegglect` | browser | `mount()`, `destroy()`, the bundled overlay |
| `smegglect/core` | any | batch model, validation, presets, geometry, redaction, task rendering, ZIP writer |
| `smegglect/dom` | browser | headless engine, owned host, storage, descriptors and resolution |
| `smegglect/vue` | browser | `vueSource()`, `routeContext()`, `routeScreen()`; no Vue import |
| `smegglect/wails` | browser | `bindingSave()`, `bindingBridge()` |
| `smegglect/vite` | Node | Vite plugin |
| `smegglect/nuxt` | Node | Nuxt module |
| `smegglect/bridge` | Node | broker and MCP server; the `smegglect-bridge` command |

</details>

## Development

```sh
just install          # bun install
just build            # the library and its type declarations in dist/
just showcase         # the showcase on http://127.0.0.1:5280
just lint             # ESLint
just typecheck        # vue-tsc
just i18n-check       # locale sources valid, generated bundles current
```

Run `just toolbar` to try the layout checks on the Input and Output controls at
`http://127.0.0.1:5283`. Open `/fields` for the Vuetify example. `just toolbar-test` runs the
integration tests in disposable projects. The Wails fixture also ships in this repository.
The broader test suite and its playground are local to the contributor checkout.

`VERSION` holds the version; `just set-version 0.1.1` writes it and `package.json`.
Locale sources live in `i18n/locales/{en,pl}`; `just i18n` regenerates the overlay
bundles.
