# Agent Window Control

**"Open the report beside you."** That is all it takes. Agents in [Paseo](https://paseo.sh) chats can open files and arrange the panes of their workspace for you.

![An agent opens a document beside the chat and the README below it](assets/layout.gif)

<sub>A real chat, shown at twice the speed.</sub>

- **Ask in your own words.** "Put the diff at the bottom", "show me both versions side by side".
- **Files, diffs, pull requests, terminals and chats,** in a new split or an existing pane.
- **Your typing is not interrupted.** The focus stays where it is unless you ask for it to move.
- **Nothing gets lost.** Agents cannot close terminals, chats, browser tabs or tabs with unsaved changes.

It works for agents in Paseo chats, not for agents that run inside a terminal.

Everything it does, and its limits: [OVERVIEW.md](OVERVIEW.md).

## Install

Needs Paseo 0.22.4 or later.

```bash
paseo plugin install letmypeoplegosurfing/agent-layout
```

Plugins are trusted code: the server part runs without a sandbox on the machine of the Paseo daemon.

## Develop

```bash
git clone https://github.com/letmypeoplegosurfing/paseo-agent-layout
cd paseo-agent-layout
npm install
npm run typecheck
paseo plugin install "$PWD"
```

Run `paseo plugin reload paseo-agent-layout` after a change.
