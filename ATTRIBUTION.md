# Attribution & licensing

## Map data and geometry

The province graph (adjacencies, coasts, supply centers, home centers, starting
positions) is **factual data about the standard Diplomacy board** and is encoded
fresh in this project (`packages/shared/src/generated/standardMap.ts`).

The rendering geometry — province polygon outlines, unit anchor coordinates,
supply-center dot positions, and brief labels — was derived from the **jDip
standard map SVG**:

> Detailed Standard Map — background map by J. Fatula III, SVG by Zach DelProposto.
> Part of the jDip project. Licensed under the **GNU General Public License (GPL)**.
> Source: https://github.com/diplomacy/diplomacy (`diplomacy/maps/svg/standard.svg`)

The board is re-rendered from this geometry by our own React component
(`packages/client/src/board/BoardView.tsx`); the unit/arrow/highlight overlay is
fully decoupled from the base artwork, so the geometry can be swapped for a
different (e.g. CC-BY-SA) base map without touching game logic.

Because GPL map geometry is included, distributions of this project should comply
with the GPL with respect to that derived data.

## Diplomacy

*Diplomacy* is a game designed by Allan B. Calhamer. This project is an
independent, non-commercial turn resolver and is not affiliated with or endorsed
by the rights holders.
