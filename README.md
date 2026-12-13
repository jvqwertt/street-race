# Street Race

Online street racing in the browser. Sunny city streets, up to 8 friends per race.

## Play locally
```bash
npm install
npm start
```
Open http://localhost:3000, click **Create a race**, and share the link.

## Put it online (Render, free)
1. Push this folder to a GitHub repository.
2. On https://render.com, choose **New > Blueprint** and pick the repository (it reads `render.yaml`).
3. When it's live, open the `onrender.com` link and send it to your friends.

The free plan sleeps after about 15 minutes with nobody playing; the first visit then takes about a minute to wake it.

## Controls
W/↑ gas · S/↓ brake/reverse · A D/← → steer · Space drift · E (or Enter/Shift) use item. Phones get touch buttons.

## Arcade layer
- **Item boxes**: drive through one for a random item. Drivers at the back get stronger items.
- **Items**: Nitro, Homing rocket, Oil slick, Spike strip, Shockwave, Shield.
- **Energy cells**: each adds a little top speed and acceleration (max 10). You lose 3 when hit.
- **Drift turbo**: hold a drift to charge it (blue, orange, purple) and release for a boost.

## Race modes
- **Circuit**: 3 laps around downtown.
- **City sprint**: across town through checkpoints.
