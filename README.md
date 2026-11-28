# On Court

On Court is a responsive NBA player tracking app that monitors live game data and alerts you when your favorite players step onto the court.

## Features

- Search for players or browse team rosters
- Track up to five players at the same time
- View live scores, schedules, and player stats
- Install as a PWA and receive local notifications and sound alerts
- Save watchlists and settings locally in your browser

## Getting Started

Requires Node.js 18 or later.

```sh
npm install
npm run dev
```

To create and serve a production build:

```sh
npm run build
npm start
```

## Data

On Court uses publicly available ESPN data. Watchlists, settings, and activity history are stored in browser localStorage. Notifications are generated locally while the app is running; the operating system may throttle or suspend background refresh.

## License

This project is licensed under the MIT License.
