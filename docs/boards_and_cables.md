# Connectors, Cables and Boards

How things stand together on the canvas, and what ALX PC adds. The rules that most tasks need are in [AGENTS.md](../AGENTS.md).

- **`libs/alx_pc/` is an addition that nothing needs**, everything works as in Wiremod without it. The entities of Wiremod
  do not know about it: `entities/index.js` extends their classes (`extendPlug()`, `extendSocket()`), `CircuitWorld` has
  its `Cables`, and the windows use the rest. Only the files that the test lists may import it, and what it needs of the
  world or of the circuit comes as an argument.

## Connectors, Cables and Cords

- **A connector is at the left or the right edge of a card** (`node.connectorSide`): `static connectorSide` of the
  entity is the usual one, and the node keeps another one in `side`. Cards dock with opposite sides, a dropped plug or
  dish turns by itself, and `view.turnConnector()` turns all that stands together. This is only about the card: its
  position and the knob of its beam stay, so beams still hit it. A card that can stand at the left of another one has a
  fixed width there, in `nodes.css`, or it would lose its place when it shows something else.
- **Connectors with a type are an extension for ALX PC** (`config.connector` of plugs and sockets, `""` by default):
  SATA, HDMI, PCI... Without a type everything works as in Wiremod, and this has to stay so: the card has the usual connector
  (type `""` in `connector_shapes.js`, `"dish"` for Transferers and dishes, `"starfall"` for Starfall chips with their screens and HUDs) and ports at both edges. With one, the plug
  only fits into a socket of the same type (and key), what is plugged in changes the type together, the card shows a
  picture of its own, and all its ports are at the other edge (`ports-inward`), so ask
  `view._getPortDirection()` where a wire leaves a card. `CONNECTOR_TYPES` (`js/libs/alx_pc/`) also has the model and the
  colors that stand for a type in the dupes of ALX PC; the inspector shows them, the entities do not have them.
- **Cards that are linked can stand together** (`LinkDocks`, `js/ui/nodes/canvas/link_docks.js`): a card that is dropped beside its host is linked to it
  and moves with it, but the link stays when it is taken away. There are two kinds (`KINDS`), each with a connector of its own, and they never take each other:
  Satellite Dishes at a Transferer, and Starfall screens and HUDs at a chip. A host has as many of them as the user wants, each of them has one host.
- **Starfall cards get their connector from the user** ("Starfall Link" beside the extra outputs in the inspector): `static hasOptionalConnector` of the entity and
  `linkConnector` of the node, without it `connectorSide` is null. Only two cards with a connector click together. A link is never
  hidden: whoever makes one (a dupe, an old blueprint, the inspector, the code of a chip), `CircuitWorld` adds the missing connectors on "entity:linked", at the sides
  where the cards look at each other, or both at the left if one is above the other
  (`turnLinks()` does it again after the cards of a dupe have got their places). So taking a connector away (`setLinkConnector()`) takes its links away too, as with the wires of an extra output.
- **A socket takes a free plug that is near**, as in `ENT:Think()` of the original, also when it is the socket that is moved.
  Here both only click together when the dragged card is dropped (`PlugDocks.findHost()` and `findPlug()`), or a card would
  collect every plug on its way. The plug always comes to the socket.
- **A rope does not get longer than it is** (`ROPE_STRETCH`), as in the game, but only the mouse looks at that
  (`js/ui/nodes/canvas/card_drag.js`): the end in the hand stops there, and a socket that is dragged too far away loses its
  plug, which springs back a bit and goes in again when the socket is dropped near it (`drag.lost`). A plug does not click into
  a socket that its rope does not reach. While the mouse is on its way, such a plug and the line to its socket are red
  (`_showShortRopes()`). Undo, blueprints and turned cards can bring any distance. Of a cable that is selected alone, an end in
  a socket stays there unless the mouse holds it itself; both come out when the rope between two sockets is pulled. Each loose end of a cable
  that is held by its rope clicks into a socket of its own.
- **A cable is two plugs with a rope**, also an extension for ALX PC (`world.cables`, `js/libs/alx_pc/cables.js`), and
  nothing needs it. As in the game the rope is a constraint of the type "Rope" in `registry.world.constraints`, which E2
  sees and blueprints save in `constraints`; its length is in units of the world. There the player also needs 16 wires,
  here it works as if every output of one plug was wired to the same input of the other one, only a wire of the user counts
  more, and it brings cells from one socket to the other. Whoever makes or removes such a constraint makes or removes the
  cable. A plug has only one rope, and both plugs have the same type and ports. On the canvas a plug of a cable with the
  view "Minimal" and without wires is only the connector at the end of the rope (`isCableEnd` of `view.getCardBox()`): it is
  still a card, so it is dragged, docked, copied and undone like any other plug, but it goes together with its cable
  (`view.withCableEnds()`). Slots have no cables.
- **A cord is a rope between a plug and a socket** (`isCord()`): a socket with a built-in cable that the mouse cannot take off,
  for a keyboard or a speaker. In ALX PC such a plug hangs on the keyboard itself and is wired to its chip, which would bring
  the wires out to the far end of the rope here. So the socket stands for the plug: its inputs go into those of the plug, the
  outputs of the plug come out of it, cells go through, and nothing else can be plugged in (`extendSocket()` and
  `extendPlug()` in `js/libs/alx_pc/connectors.js`). In a dupe of the game the socket goes away and its wires go to
  the plug, a note in the file brings it back (`dupe_notes.js`). Both have the same settings and are one thing (`view.withCableEnds()`), a loose plug moves with its socket, and the
  card of the socket has the cord where its connector would be. `world.cables.getOther()` is only for cables, `getPartner()`
  for both, and `getCordPlug()` is the plug of a socket.

## Boards and Slots

- **A board is only a surface for cards** (`world.boards`, `js/circuit/boards.js`): no entity, no node, and nothing that works
  knows about it. What the user puts down is on the topmost board that has its middle, and a smaller board lies on a bigger one
  (`BoardLayout` in `js/ui/nodes/boards/board_docks.js`). A plug in a socket belongs to the board of the socket.
- **A card belongs to its board until it is moved by itself** (`board` of a node and of a board, blueprints save it), or boards
  that are dropped half over each other would mix. Whoever moves something calls `BoardDocks.remember()` before and after it, and
  `lift()` for what leaves its board. A board that comes under others only takes cards that are on no board, and boards that are
  on none and completely in it, so new and pasted boards go to a free place (`findFreePlace()`). Without `board` a card belongs to what is below its middle.
- **The mouse only gets the strip with the name and the corner of a board**, and its traces, all the rest is like the empty
  canvas: a big one would be in the hand all the time otherwise. `view.selectedIds` has the ids of boards too, so ask `getSelected()` for all and
  `getSelectedEntities()` for those with a card. A copy has what stands on the board, Delete leaves it there and Shift+Delete does not. No
  `box-shadow` for boards: one of a big box with round corners makes the canvas several times slower in Firefox.
- **Wires on a board can look like traces of a PCB** (`wires` of a board, "curves" by default), if both cards stand directly on
  it. `routeTraces()` finds ways around the cards and the boards on it, and only goes under them if there is no other one. This
  takes up to 0.1 s for a motherboard, so `BoardTraces` does it once after everything has stood still for a moment, never while
  the mouse moves something: wires whose ends have moved are curves until then. The traces are drawn in the layer of their board,
  so boards above it cover them and they move along with it. Nothing of this is saved, the same board gets the same traces.
- **A board goes into a slot by the plug at its edge** (`BoardDocks`). A plug or a socket whose card comes near the left or the
  right edge of its board sticks to it and looks outwards. This is not saved: a card stands at an edge if it is flush with
  it and its connector looks there, so its width must not depend on what it shows (`.is-at-edge` in `nodes.css`), and whoever
  changes the size of cards calls `_holdEdges()` and `keep()`. A plug at an edge brings its board along into any socket, not only
  into slots, and cannot turn there. From then on the board moves with the socket (`getGroup()`), but it is still another board: a
  copy and Shift+Delete do not take it (`getContent()`). Cards and boards below it at the same edge make room (`makeRoom()`).
  Boards cover each other while they are moved, so ask a `BoardLayout` from before the move what stands where.
- **A board also sticks to the left or the right edge of the board that it lies on** (`findBoardPlace()`), so that the sockets at
  its edge look out of both. This is not saved either: it stands there if it is flush with it, and goes along when that one gets
  another size (`getBoardsAtRight()`). A board in a slot has one edge at the slot, so there the other one follows: it gets as wide as
  it has to be if little is missing (`fit()`), its corner sticks to the edge (`findWidth()`), and a slot that is dragged stops where
  the board in it ends at the edge. Several boards in the hand do not stick.
