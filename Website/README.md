# AquaWatch on a laptop

Use Node.js 24 or newer. From this directory run `node server.mjs` and open http://localhost:8765/ in Chrome or Edge. Press Ctrl+C to stop the foreground server. The Windows launcher scripts use the installed Node runtime.

The source lives in `app/`, `lib/` and `public/`. The included `dist/` bundle lets the server run without a package download. To rebuild after making changes, run `npm install`, then `npm run build`. Run `npm test` to check parsing, storage and API behaviour.

## Arduino connection

Release the USB port by closing Arduino Serial Monitor, Serial Plotter and other connected tabs. Select **Connect Arduino** and grant access to the board. The browser reads one line per measurement at 115200 baud. A gap of more than 15 seconds marks the reading stale. Use **Try demo** to explore the display without an Arduino.

## Optional email

Create a local file called `.env` next to `server.mjs` and set `RESEND_API_KEY` and `ALERT_FROM` to your Resend API key and verified sender address. Restart the server. Only add recipients who agreed to receive alerts. Testing email uses the external service and shares the recipient address with it.

The dashboard has no account login. Anyone using this laptop can open it. Keep the `data/` folder, CSV exports containing private information, and the `.env` file out of Git. The local server creates its own SQLite database on first launch.
