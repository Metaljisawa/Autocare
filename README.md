# AutoCare

An offline car maintenance logbook for Windows 11. AutoCare keeps track of service history, upcoming maintenance and running costs for two cars, one diesel and one electric, and stores everything on your own computer.

There is no account, no server and no telemetry. The app blocks its own network requests.

> The interface is in French. This is a personal project: the app handles exactly two cars and cannot add another one yet. It starts with fictional example data. Replace the cars, maintenance intervals, warranties and lease in [`src/donnees/semence.ts`](src/donnees/semence.ts) before first launch. Example intervals are not manufacturer recommendations.

## Features

- **Logbook**: services, repairs, mileage readings, fuel, charging and other expenses, with invoices attached.
- **Maintenance reminders**: due dates by time and mileage, whichever comes first, with intervals you can edit or postpone.
- **Budget**: planned and actual spending per car and per category, with a monthly chart.
- **Projections**: expected costs over 12 months and 3 years, and how much to set aside each month.
- **Diesel and electric comparison**: cost per 100 km for both cars.
- **Tyre tracking**: fitting, rotation and tread depth for each pair, with an estimated replacement date.
- **Keep or replace**: how much repair work it would take before replacing a car costs less.
- **PDF export**: the full logbook, with or without costs.
- **Backup and restore**: the database and invoices in a single `.zip` file.
- **Excel import**: a one-time import of past services from a workbook with a specific layout.

AutoCare does not guess silently. Estimated mileage looks different from a real reading, every projected amount shows where it comes from, and unknown service history is never shown as up to date.

## Install

1. Download `AutoCare-x.y.z-installateur.exe` from the repository's Releases page.
2. Open it. The installer is not signed, so Windows may show a SmartScreen warning. Choose "More info", then "Run anyway".
3. On first launch, you can import an Excel service history or start entering data.

Installing a new version over an old one keeps your data. So does uninstalling.

## Your data

| What | Where |
| --- | --- |
| Database | `%APPDATA%\AutoCare\autocare.db` |
| Invoices | `%APPDATA%\AutoCare\pieces` |
| Copies made before a database upgrade | `%APPDATA%\AutoCare\copies-avant-migration` |
| Copies made before a restore | `%APPDATA%\AutoCare\copies-avant-restauration` |

To back up, open "Réglages" (Settings) and choose "Sauvegarder" (Back up). Keep the file somewhere other than this computer.

## Development

AutoCare is built with Electron, React, TypeScript and SQLite (`node:sqlite`). You need Node.js 24.

```sh
npm ci
npm run demarrer      # build and launch, with separate development data
npm run types         # type check
npm test              # calculation and database tests
npm run installateur  # build the installer (on Windows)
```

The code is organised in layers:

- `src/domaine`: pure calculations, such as due dates, mileage and projections
- `src/donnees`: SQLite, migrations, Excel import, attachments and backups
- `src/principal`: Electron main process and PDF export
- `src/interface`: React interface

Code, comments and commit messages are in French. The conventions are in [CLAUDE.md](CLAUDE.md).

## License

[MIT](LICENSE)
