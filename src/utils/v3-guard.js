'use strict';

// Strapi syncs the database schema on start and drops columns it doesn't know.
// The Strapi 3 tables have the same names, so starting against an old database
// would destroy content. Refuse before the sync runs.
async function assertNotV3Database(strapi) {
  // connection.schema is a new query builder on every access and must not be reused
  const hasTable = (name) => strapi.db.connection.schema.hasTable(name);
  const isV3 = (await hasTable('core_store')) && !(await hasTable('strapi_core_store_settings'));

  if (isV3) {
    throw new Error(
      'This database belongs to Strapi 3. Point DATABASE_NAME to a new, empty database ' +
        'and run "npm run migrate:v3" (see README.md).'
    );
  }
}

module.exports = { assertNotV3Database };
