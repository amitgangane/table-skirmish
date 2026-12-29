# Table Skirmish

Toy soldiers fight across a real desk, rebuilt in 3D from a 19-second phone video.

![Toy soldiers on a laptop facing a toy tank](preview.jpg)

**Play it: https://table-skirmish.vercel.app**

- Two maps: an office desk (3D, from a video) and a wooden table (from one photo)
- Five weapons, plus grenades, airstrikes and exploding barrels
- Four modes: team battle, capture the flag, survival and tank hunt
- Touch, or keyboard and mouse

## Run it

It is a static site: no build step, no server, no keys.

```
npx serve .
```

## Files

| Path | What it is |
| --- | --- |
| `index.html` | Page, menus and buttons |
| `game.js` | The whole game |
| `desk/` | Office desk map |
| `map.json`, `table.jpg`, `props.webp` | Wooden table map |
| `soldier/` | Soldier model and textures |
| `lib/` | three.js 0.187.0 and the Barlow Semi Condensed font |
| `manifest.webmanifest`, `sw.js`, `icons/` | Makes it installable and playable offline |

## Credits

- Soldier model: ["Polish soldier"](https://sketchfab.com/3d-models/polish-soldier-fb96a663fc4a4246a57ca85de3228c00) by [buh](https://sketchfab.com/inobi_ll), [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/). Simplified, recoloured and animated.
- [three.js](https://threejs.org), MIT licence (`lib/THREE-LICENSE.txt`)
- [Barlow](https://github.com/jpt/barlow) font, SIL Open Font License (`lib/fonts/OFL-LICENSE.txt`)
- Inspired by [Desk Battle](https://desk-battle.vercel.app) by Amir Mušić and the original idea by Igor Sanz
- Built with Claude
