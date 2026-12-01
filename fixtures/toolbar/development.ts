// fixtures/toolbar/development.ts
export default () => ({
  screen: () => document.querySelector('dialog[open]') ? 'settings-pl' : location.pathname,
  actions: [{
    id: 'open-input-settings-pl',
    label: 'Open input settings in Polish',
    async run() {
      if (!document.querySelector('dialog[open]')) document.querySelector<HTMLButtonElement>('#settings-pl')?.click()
      await new Promise(requestAnimationFrame)
    },
  }],
})
