# Where the furniture comes from

`models.json` is made from **Furniture Kit** 1.0 by **Kenney** (www.kenney.nl).

- Downloaded from https://opengameart.org/content/furniture-kit, where Kenney publishes the kit too. File: https://opengameart.org/sites/default/files/kenney_furniturePack.zip, SHA-256 `68afa4e6dc8a53942379fb47f1e84ec735d46b77bb1c1ceb968e245693dde067`.
- Kenney's own page for it: https://kenney.nl/assets/furniture-kit
- Licence: [Creative Commons Zero (CC0 1.0)](http://creativecommons.org/publicdomain/zero/1.0/), stated on the download page and in the kit's `License.txt`. Credit isn't required, but it's deserved.

The models were scaled to real sizes, given new colours and packed into one file by `scripts/make-furniture.ts`. To make it again, unzip the kit and run:

```bash
node scripts/make-furniture.ts <the kit's Models folder>
npm run lint:fix
```

| Furniture | Kenney's models |
| --- | --- |
| Sofa | loungeSofa |
| Armchair | loungeChair |
| Coffee table | tableCoffee |
| Television | cabinetTelevisionDoors, televisionModern |
| Bookcase | bookcaseOpen, books |
| Floor lamp | lampRoundFloor |
| Plant | pottedPlant |
| Table for six, table for four | table, chairCushion |
| Table for two | tableCoffeeSquare, chairCushion |
| Sideboard | cabinetTelevisionDoors |
| Fridge | kitchenFridge |
| Counter | kitchenCabinet |
| Drawers | kitchenCabinetDrawer 1 |
| Sink | kitchenSink |
| Stove | kitchenStoveElectric |
| Double bed | bedDouble |
| Single bed | bedSingle |
| Nightstand | cabinetBedDrawerTable, lampRoundTable |
| Wardrobe | bookcaseClosedDoors |
| Bathtub | bathtub |
| Shower | shower |
| Toilet | toilet |
| Washbasin | bathroomSink |
| Washer | washer |
| Dryer | dryer |
| Desk | desk, laptop, chairDesk |
