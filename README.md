## DucksManager

[Official website](https://ducksmanager.net)

DucksManager is a free and open-source website enabling comic book collectors to manage their Disney collection.

Most of the data comes from [Inducks](https://inducks.org), the Disney comics database. A local copy of it, the COA database, is refreshed every day.

### User-facing apps

- [Web](apps/web) ([ducksmanager.net](https://ducksmanager.net)): The DucksManager website.
- [What The Duck](apps/whattheduck) ([Google Play](https://play.google.com/store/apps/details?id=net.ducksmanager.whattheduck), [App Store](https://apps.apple.com/us/app/what-the-duck-ducksmanager/id6670758979)): The DucksManager mobile app. Users can browse their collection and add issues to it by photographing their covers.
- [EdgeCreator](apps/edgecreator) ([edgecreator.ducksmanager.net](https://edgecreator.ducksmanager.net)): Lets users upload photos of issue edges and turn them into models that generate edge pictures.
- [Dumili](apps/dumili) ([dumili.ducksmanager.net](https://dumili.ducksmanager.net)): Helps index issues on Inducks from page scans. It suggests story kinds and stories using panel detection, OCR and story search.
- [Quackinator](apps/quackinator) ([quackinator.ducksmanager.net](https://quackinator.ducksmanager.net)): Identifies the Disney comic story you are holding by asking a few questions that are answered by looking at the pages.
- [inducksql](apps/inducksql) ([inducksql.ducksmanager.net](https://inducksql.ducksmanager.net)): Exports the COA database to a SQLite file, and provides a viewer that queries it from the browser.

### Services

- [API](packages/api) is the DucksManager backend, a socket.io server used by Web, What The Duck, EdgeCreator and Dumili. A second socket.io server, story search, finds stories from cover and page pictures. The API also hosts the scripts that send notifications and emails and that create issues from subscriptions.
- [edges](apps/edges) serves the edge pictures that EdgeCreator generates.
- [kumiko](apps/kumiko) detects comic panels in a page. Dumili and Quackinator use it.
- [paddleocr](apps/paddleocr) reads the text of a page. Dumili and Quackinator use it.

### Scheduled jobs

These run from the [GitHub Actions workflows](.github/workflows).

- [coa-updater](apps/coa-updater) downloads the Inducks ISV files and imports them into the COA database.
- [outducks](apps/outducks) downloads the cover pictures listed in the COA database from Inducks and serves them.
- [cover-updater](apps/cover-updater) imports covers from the COA database into the cover info database and adds them to a Pastec index. What The Duck searches this index when a user photographs a cover.
- [stats-updater](apps/stats-updater) computes the issues to suggest to each user, based on the authors they prefer.
- [duck-estimator](apps/duck-estimator) estimates the value of issues by scraping comic resellers, and publishes the result to [duck-estimator-db](https://github.com/bperel/duck-estimator-db).
- [backup](packages/backup) dumps all the DucksManager databases.
- The [inducksql](apps/inducksql) exporter rebuilds the SQLite copy of the COA database.

### Shared packages

- [prisma-schemas](packages/prisma-schemas) holds the schemas and clients of the DM, COA, DM stats, cover info and EdgeCreator databases.
- [types](packages/types) holds the TypeScript types shared by the apps and the API.

### Architecture

#### Apps and services

Each box groups an app with its own API and storage. All the apps except inducksql also call the DucksManager API.

```mermaid
flowchart LR
    Web("Web")
    WTD("What The Duck")
    subgraph EdgeCreator
        EdgeCreatorApp("app") --> EdgeCreatorAPI("API")
    end
    subgraph Dumili
        DumiliApp("app") --> DumiliAPI("API") --> DumiliDB[("DB")]
    end
    subgraph Quackinator
        QuackinatorApp("app") --> QuackinatorAPI("API") --> QuackinatorIndex[("index")]
    end
    subgraph inducksql
        InducksqlViewer("viewer") --> CoaSqlite[("coa.sqlite")]
    end
    subgraph DMAPI["DucksManager API"]
        SocketIOServer("socket.io server") --> Pastec[("Pastec index")]
        StorySearch("story search") --> Covers[("Covers")]
    end
    subgraph edges
        EdgesServer("server") --> EdgePictures[("Edge pictures")]
    end
    DB[("DB server")]
    Kumiko("kumiko")
    PaddleOCR("paddleocr")

    Web & WTD --> DMAPI & edges
    EdgeCreator & Dumili --> SocketIOServer
    Dumili & Quackinator --> StorySearch
    Dumili --> QuackinatorAPI
    DumiliAPI & QuackinatorAPI --> Kumiko & PaddleOCR
    EdgeCreatorAPI --> EdgePictures
    SocketIOServer & StorySearch & EdgeCreatorAPI --> DB
```

#### Data pipeline

Every day, coa-updater refreshes the COA database from Inducks, then the other jobs rebuild what is derived from it.

```mermaid
flowchart LR
    ISV("Inducks ISV files") --> CoaUpdater("coa-updater") --> COA[("COA DB")]
    InducksCovers("Inducks covers") --> OutducksSync("outducks-sync")
    COA --> OutducksSync --> Covers[("Covers")]
    COA & Covers --> CoverUpdater("cover-updater") --> CoverInfo[("Cover info DB")] & Pastec[("Pastec index")]
    COA --> QuackinatorETL("Quackinator ETL") --> QuackinatorIndex[("Quackinator index")]
    COA --> InducksqlExporter("inducksql exporter") --> CoaSqlite[("coa.sqlite")]
    COA & DM[("DM DB")] --> StatsUpdater("stats-updater") --> DMStats[("DM stats DB")]
    COA --> DuckEstimator("duck-estimator") --> DuckEstimatorDB("duck-estimator-db repo")
```

#### Workflows

| Workflow | When | Runs |
| --- | --- | --- |
| [daily.yml](.github/workflows/daily.yml) | Every day at 01:00 UTC | coa-updater, Quackinator ETL, stats-updater, cover-updater, duck-estimator, the sprite names updater and the creation of issues from subscriptions |
| [backup.yml](.github/workflows/backup.yml) | After daily.yml | backup, which dumps all the DucksManager databases to an FTP server |
| [inducksql-export.yml](.github/workflows/inducksql-export.yml) | After daily.yml | inducksql exporter |
| [outducks-sync-daily.yml](.github/workflows/outducks-sync-daily.yml) | Every day at 00:00 UTC | outducks-sync |
| [db-restart-every-2-hours.yml](.github/workflows/db-restart-every-2-hours.yml) | Every 2 hours | Restarts the DB server |
| [notification-sender.yml](.github/workflows/notification-sender.yml) | Manually | Sends notifications to users |
| [pending-emails-sender.yml](.github/workflows/pending-emails-sender.yml) | Manually | Sends pending emails |
| [deploy.yml](.github/workflows/deploy.yml) | On push to master | Builds and deploys the packages that changed |
| [deploy-monitoring.yml](.github/workflows/deploy-monitoring.yml) | On push to master, when `monitoring/grafana` changes | Deploys the Grafana dashboards |

## Setup

### Prerequisites

- [mise](https://mise.jdx.dev/), which installs the pinned Node.js, PNPM and Bun versions from [mise.toml](mise.toml). Apps needing more tools add them in their own `mise.toml`
- [Docker](https://www.docker.com/)

```bash
mise install
pnpm install
pnpm dev:web   # or any other dev:* script from package.json
```
