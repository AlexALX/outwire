# Outwire (E2JS)

[![Outwire: Expression 2, Starfall and Wiremod in the browser](preview.png)](https://alexalx.github.io/outwire/)

**Try it:** [alexalx.github.io/outwire](https://alexalx.github.io/outwire/)

**About & ready blueprints:** [alexalx.github.io/outwire.html](https://alexalx.github.io/outwire.html)

**Wiremod's Expression 2 and StarfallEx outside of the game: write E2 and Starfall code, wire up circuits and boot a whole computer, right in the
browser.**

## Overview

Outwire is an emulator of [Wiremod](https://github.com/wiremod/wire) and its language **Expression 2 (E2)** from the game
**Garry's Mod**, rewritten in JavaScript. **Starfall** chips work beside them: they run the original Lua code of
[StarfallEx](https://github.com/thegrb93/StarfallEx), in a Lua that is compiled to WebAssembly. The original E2
compiler and components of Wiremod can run in it too, as a slower mode for comparisons.

Outwire has an editor for the code of both languages, a canvas for circuits of chips, screens, gates and drives, and it takes builds
from the game and back through AdvDupe2 files.

Its main goal is to run [ALX PC and ALX OS](https://github.com/AlexALX/wiremod_e2_os), a computer made of Expression 2 chips. Its
scripts run here exactly as they are in the game.

Everything happens in your browser: there is no server behind it, and your files stay on your computer.

![ALX PC as a circuit: motherboard, cards, drives, screens and keyboard](docs/images/circuit.png)

> **Note:** This is an emulator of Wiremod, not of Garry's Mod. There is no physics or damage, there are no vehicles, NPCs or
> other players, and not all functions of E2 and Starfall are available.

## Main Features

### Code editor

- **Write and run E2 and Starfall** with the colors of the game, a console, a chat, variables (E2) and a jump to the line of an error.
- **Suggestions, E2 Helper and Starfall Helper:** descriptions, arguments and costs of the functions while you type.
- **Many files in tabs,** with `#include`, saved in the browser, and import and export as `.txt` or `.zip`.
- **Codes from AdvDupe2 files:** take them out of all chips of a build, compare them with yours, change them and put them back.

### Circuits

- **A canvas for Wiremod:** E2 and Starfall chips, gates, screens, EGP, keyboards, buttons, hard drives, CD drives, radios, plugs and sockets.
- **Live values** on ports and wires while the circuit runs.
- **Scene and windows:** screens and buttons laid out as a device that you can use, without the wires.
- **Boards, slots and cables:** cards sit in a motherboard and are connected with cables.
- **Blueprints:** save circuits or parts of them, and share them as files.
- **Ready parts and devices of ALX PC,** from a single network card to the full computer.

### Starfall

- **The original StarfallEx:** its Lua files run unchanged, and Outwire plays the game around them.
- **Server and client:** each side has its own Lua, and they talk through net messages as in the game.
- **Screens and HUDs** draw with WebGL, on the cards, in the scene and in windows, and react to the mouse.
- **Wired to everything else:** Starfall chips share their wires with E2 chips, gates and screens.
- **An editor of its own** with the colors of StarfallEx, `--@include`, and warnings about functions that do nothing here.

What needs more of the game is not there, such as 3D models, physics and sounds from the Internet (`bass`). Starfall needs a browser
with WebAssembly and its exceptions, E2 and circuits work without them.

### Browsers

The oldest ones that work are Safari 15.4 (iPhone and iPad with iOS 15.4), Chrome and Edge 109, and Firefox 115. That is Windows 7 and Android 7 or
newer. Starfall and the original Wiremod may need a newer one, on an iPhone probably iOS 16.

### The original Lua code of Wiremod

E2 has two engines here. The usual one is the compiler and runtime in JavaScript, which is fast. The other one is Wiremod itself:

- **The original E2 compiler** and its functions, as unchanged Lua files that run in the same Lua as Starfall.
- **Original components too:** screens, EGP, keyboards, buttons, CD drive parts, DHDDs, plugs, radios and others. Gates and hydraulics
  stay in JavaScript.
- **A switch in the menu "View"** of the circuits page, for the whole circuit, and of the E2 editor, for its chip. What runs starts
  again, codes, wires and blueprints stay the same.

It shows whether a chip behaves as in Wiremod, but it is slow: about 5 to 13 times slower in calculations.

### Back and forth with the game

- **Open AdvDupe2 files as circuits,** also those of the old Advanced Duplicator. What only the game has gets a card with its wires too.
- **Export them again with your changes:** welds, props and places of the original build stay as they were.
- **New circuits as dupes:** what was built here can be pasted in the game.

### Ready to try

- **ALX PC:** install ALX OS from its disc on an empty hard drive.
- **CHIP-8 emulator** with SUPER-CHIP and XO-CHIP, and games to start at once.
- **Image readers** for BMP, PNG, GIF and JPG, and a **MIDI player**.
- **BMP reader in Starfall,** a chip and a screen from ALX PC.

They are in the window "Blueprints" of the circuits page.

### Under the hood

- **Close to the original:** a compiler and runtime that follow the Lua code of Wiremod, with its costs, limits and quirks. The E2 tests
  of Wiremod run here too, on a page of their own.
- **More than 1,100 functions of E2** and the gates of Wiremod.
- **JavaScript that behaves like Lua:** numbers, texts and tables of E2 work as in Lua, because scripts rely on it.
- **Real Lua for original code:** [Lua51 (GLua)](https://github.com/AlexALX/lua51_glua) is Lua 5.1 with the syntax of Garry's Mod as
  WebAssembly, a separate project that was made for this one. StarfallEx and the original code of Wiremod run in it.
- **Plain JavaScript around it:** no framework and nothing to install for the pages, ES modules that the browser loads as they are.
- **Phones and tablets** work too, with buttons for what needs a key on a computer.

## Run It Yourself

[Node.js](https://nodejs.org/) 24 or newer and git are needed.

```shell
npm run fetch       # brings the ALX PC examples and discs, sounds and tests from their repositories
npm run fetch-sf    # brings StarfallEx, its Lua interpreter and the Starfall chips of ALX PC
npm run fetch-wire  # brings the original E2 compiler and components of Wiremod, and the Lua interpreter
npm run fetch-all   # all three of them together
npm run serve       # starts the local server, another port: npm run serve 8081
```

Everything that is fetched is optional. Without `npm run fetch` the circuits and parts of ALX PC are not shown, without
`npm run fetch-sf` there are no Starfall chips, and without `npm run fetch-wire` there is no switch to the original E2.

Then open one of the pages:

| Page | Address |
| --- | --- |
| E2 editor | http://127.0.0.1:8080/editor.html |
| Starfall editor | http://127.0.0.1:8080/editor.html?language=starfall |
| Circuits | http://127.0.0.1:8080/nodes.html |
| Tests | http://127.0.0.1:8080/tests.html |

## For Developers

- [Use E2 or only the editor in your own project](docs/use_in_projects.md): chips in Node or on a page, highlighting of E2 code, the editor for Starfall codes
- [How Starfall runs here](docs/starfall.md) and [the mode with the original E2](docs/original_e2.md)
- [Commands, tests, build and deploy](docs/build_and_tests.md)
- [How the project is organized](AGENTS.md), with the rules for changes

The code was written with AI agents, under the direction of the author.

## License

Copyright (c) 2026 AlexALX. The project is licensed under [CC BY-NC-SA 4.0](LICENSE): it can be shared and changed for noncommercial
purposes, if the author is named and the result has the same license.

It contains code and sounds of other authors, which stay under their own licenses: Wiremod and Advanced Duplicator 2 (Apache 2.0),
StarfallEx (BSD 3-Clause), Lua (MIT), Rete.js (MIT), GeneralUser GS and others. They are listed in
[licenses/README.md](licenses/README.md).

This is an unofficial fan project. It is not affiliated with or endorsed by Facepunch Studios, Garry's Mod or the Wire Team.
