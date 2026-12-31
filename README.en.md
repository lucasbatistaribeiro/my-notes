# My Notes

[Português](README.md) · **English**

[![Version](https://img.shields.io/github/v/release/lucasbatistaribeiro/my-notes?label=version)](https://github.com/lucasbatistaribeiro/my-notes/releases/latest)
[![License: Unlicense](https://img.shields.io/badge/license-Unlicense-blue)](LICENSE)

A free and open-source note-taking app for **Windows**. Your notes are plain Markdown files in a folder on your computer, with links between pages, canvases, timelines and databases.

**[Download for Windows](https://github.com/lucasbatistaribeiro/my-notes/releases/latest)** · [Features](docs/recursos.md) (in Portuguese) · [Report a problem](https://github.com/lucasbatistaribeiro/my-notes/issues)

> [!NOTE]
> The app's interface is only available in Brazilian Portuguese for now. The other documents in this repository are in Portuguese too.

![Canvas with biographies on cards, sticky notes, arrows and a group](docs/imagens/canvas.png)

## Why use it

- **Your notes are yours.** Each page is an `.md` file that opens in any editor. If you ever stop using the app, nothing stays locked inside it.
- **No account, no internet.** There is no login, and your notes are not sent to anyone.
- **Write without seeing code.** The file is Markdown, but you see formatted text.
- **Uses the folders you already have.** Any folder with `.md` files can become a vault.
- **Truly free.** The code is in the public domain: use it, change it and share it as you like.

## What you can do

| Pages | Timeline |
|---|---|
| ![Page with a cover, properties and text](docs/imagens/pagina.png) | ![Biographies in date order on a track in perspective](docs/imagens/timeline.png) |
| Covers, properties, tags, tables, tasks, images and `[[ ]]` links. The `/` menu inserts blocks, and the handle next to each line drags them. | Pages in date order, based on their properties. The mouse wheel moves through time. |

| Bases | Canvas |
|---|---|
| ![Base with six pages shown as cards](docs/imagens/base.png) | ![Cards connected by arrows](docs/imagens/canvas.png) |
| Your pages as a table or as cards, with filters, sorting and formulas. | An infinite board with pages, text, sticky notes, images, arrows and groups. |

### Highlights and comments

![Page with highlighted passages and a column of comments on the right](docs/imagens/anotacoes.png)

In **Anotações** (annotation) mode, you highlight in five colors and add comments without changing the text. The page's comments appear in a column on the right, with their dates, and can include `#tags` and links to other pages. In **Visualização** (view) mode, the page is read-only.

There is also:

- **Search** by name and in the text, with folder and tag filters
- **Backlinks**, outline, annotations and tags in the right panel
- **Multiple vaults** in a sidebar, each with its own name, color or image
- **Tabs**, history and a command palette
- **PDFs and images** opened inside the app
- **Trash** in each vault
- **Light and dark themes**, and page zoom
- **Automatic updates**, which can be turned off

The full list, with keyboard shortcuts, is in [Features](docs/recursos.md) (in Portuguese).

## Install

1. Download `my-notes-<version>-instalador.exe` from the [latest release](https://github.com/lucasbatistaribeiro/my-notes/releases/latest).
2. Run the file. It installs only for your user and does not ask for an administrator password.
3. Create your first **vault** (*cofre*). The app asks which folder holds all of them: one you already have, or a new one called `My Notes`. If you have Markdown notes somewhere else, the app copies or moves their folder there.

The installer is not digitally signed, so Windows may show a warning. Click "More info" and then "Run anyway". The SHA-256 checksum of each version is in its release notes, so you can verify the file.

> [!IMPORTANT]
> The app is new. Keep a backup of your notes.

The app is made for 64-bit Windows.

## Privacy

Everything stays on your computer. The app only uses the internet to:

- look for and download new versions, from this repository's releases;
- download the dictionary, if you turn on spell checking;
- open the links you click in your browser.

## Common questions

**Can I use it with OneDrive, Google Drive or Dropbox?**
Yes, as long as the vault folder is kept on the computer. The service syncs the files, not My Notes. Avoid editing the same page on two computers at the same time.

**Can I open the files in another program?**
Pages, yes: they are Markdown and open in any text editor. Canvases, timelines and bases are made for My Notes, and their format may change without following other apps.

**What happens to my notes if I uninstall?**
Nothing. Vaults are your own folders, and the uninstaller does not touch them.

## Run from source

You need Windows and [Node.js](https://nodejs.org/) 22 or newer.

```bash
git clone https://github.com/lucasbatistaribeiro/my-notes.git
cd my-notes
npm install
npm run dev
```

The app is built with Electron, React, TypeScript, CodeMirror, React Flow and SQLite.

| Document (in Portuguese) | Contents |
|---|---|
| [Recursos](docs/recursos.md) | Everything the app does, settings and shortcuts |
| [Arquitetura](docs/arquitetura.md) | How the app works inside, and the file formats |
| [Interface](docs/interface.md) | Design values, typography, palettes and components |
| [Desenvolvimento](docs/desenvolvimento.md) | Commands, tests, installer and measurements |
| [Releases](docs/releases.md) | How a version is published |
| [AGENTS.md](AGENTS.md) | Rules, stack and conventions, for people and AI assistants |

## Contributing

Problems, ideas and fixes are welcome, in Portuguese or English.

- **Found a problem?** Open an [issue](https://github.com/lucasbatistaribeiro/my-notes/issues) with the app version, what you did and what happened. Do not send personal notes.
- **Want to change the code?** For something big, open an issue first so we can agree on the approach. Then follow the [development guide](docs/desenvolvimento.md) and send a pull request.

By contributing, you agree to place your contribution in the public domain, like the rest of the project.

## Credits

The interface layout and the idea of vaults take [Obsidian](https://obsidian.md/) as a reference, and block-based writing takes [Notion](https://www.notion.com/). My Notes is an independent project, not affiliated with either of them.

Canvases use the open [JSON Canvas](https://jsoncanvas.org/) format. [obsidian-livesync](https://github.com/vrtmrz/obsidian-livesync) and [notion-clone](https://github.com/adityaphasu/notion-clone), both MIT, were studied along the way. The licenses of the components used are in the app itself, under Configurações (settings).

## License

Public domain, under [The Unlicense](LICENSE).
