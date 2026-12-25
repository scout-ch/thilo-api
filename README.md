# Thilo API - Backend of Thilo
Schweizer Pfadibüchlein Thilo, das Original.

The Thilo contains a lot of interesting and useful information about the Scouts and belongs on every Scout's bedside table and in his or her bag. Contents: The scout movement, the world we live in, scout techniques, first aid, nature and the environment, camp life, etc.

An headless CSM implemented using [Strapi](https://strapi.io/) serves as backend for the thilo project. Strapi provides an intuitive interface to manage the multi medial content and provides well defined REST endpoints to consume the data. 

## Big Picture
![Architecture](./documentation/TechStack.png)

## Components
### Frontend
[Astro Frontend](https://github.com/scout-ch/thilo/tree/master/src). It reads the content from this API at build time.

### Backend
[Strapi 5 Backend](https://github.com/scout-ch/thilo-api)

## Development
Requires Node.js 22 to 26.

1. Copy `.env.example` to `.env` and fill in the secrets
2. `npm ci`
3. `npm run dev`, then open http://localhost:1337/admin

Development uses a SQLite database in `.tmp/data-v5.db`. Uploads go to `public/uploads`, **unless Cloudinary credentials are set in `.env`: then they go to that Cloudinary account.**

Other scripts: `npm run build` builds the admin panel, `npm start` starts Strapi without watching for changes.

All environment variables are listed in [.env.example](./.env.example). Production (`NODE_ENV=production`) uses Postgres 14 or newer and always Cloudinary.

## Production
On every push to master, a GitHub action publishes the docker image. A variable set to `DOCKER-SECRET->NAME` is read from the docker secret `NAME`.

### Upgrading from Strapi 3
Strapi 5 can't open a Strapi 3 database. The content is copied to a new database and the old one is only read, so it remains available for a rollback. Strapi 5 refuses to start on a Strapi 3 database.

Do this **before** the new image is deployed:

1. Stop editing content in the old admin panel
2. Create an empty database, e.g. `thilo_v5`
3. Create the secrets `APP_KEYS`, `API_TOKEN_SALT`, `ADMIN_JWT_SECRET`, `TRANSFER_TOKEN_SALT`, `JWT_SECRET` and `ENCRYPTION_KEY` with new random values (names see [docker-compose.prod.yml](./docker-compose.prod.yml))
4. Run the migration once, with the same variables as the service plus the address of the old database:

       docker run --rm --env-file thilo.env \
         -e V3_DATABASE_URL=postgres://user:password@host:5432/thilo \
         ghcr.io/scout-ch/thilo-api/thilo_api:latest npm run migrate:v3

5. Deploy the backend with `DATABASE_NAME=thilo_v5`, then build and deploy the frontend version for Strapi 5

The migration copies sections, chapters, start page, imprint, languages, media library entries, API users and admin accounts (passwords stay valid). It stops if the target is not empty or if there are links or tasks, which it does not support. Not copied: custom permissions of the Editor and Author roles, and webhooks.

## Management
The admin panel is available at `/admin`.

## API
Content is available at `/api/<endpoint>`, for example

    /api/sections?locale=de&status=published&populate[icon]=true&populate[chapters]=true&sort=sorting:asc

- `locale`: `de`, `fr`, `it` or `en`
- `status`: `published` (default) or `draft`
- `populate`: relations and images are only included on request

Do not store numeric ids: they change whenever an entry is published. Use `documentId` instead.

## Endpoints
### Single Types
- start-page
- impressum-page

### Multi Types
**Sections**
=> auto generate slugs

- title: string
- content: markdown
- slug: string
- sorting: number
- icon: image
- menu_name: string

relations:

- chapters: relation to Chapter

**Chapters**

=> auto generate slugs

- title: string
- content: markdown
- responsible: Rolle[] (one of: AL, LL, C)
- slug: string
- sorting: number
- icon: image
- menu_name: string

relations:

- section
- tasks
- link

**Tasks**:

- title: string
- days: number (amount of days from the camp -/+) (-1000 means the beginning of the year)
- responsible: Rolle[] (one of: AL, LL, C)
- targets: string[] (the person/institution that receives the task)
- slug: string

relations:

- chapters: relation to Chapter

**Links**

- title: string
- link: url
- key: string

relations:

- chapters: relation to Chapter
