# Agent Layout

Lets agents in [Paseo](https://paseo.sh) chats open files and split panes in their own workspace.

![Agent Layout](assets/layout.png)

What it does, its settings and its limits are described in [OVERVIEW.md](OVERVIEW.md).

## Install

Needs Paseo 0.22.4 or later.

```bash
paseo plugin install github:letmypeoplegosurfing/paseo-agent-layout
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
