'use strict';

/**
 * Copies all content from a Strapi 3 Postgres database into this (empty)
 * Strapi 5 database. The Strapi 3 database is only read.
 *
 *   V3_DATABASE_URL=postgres://user:password@host:5432/thilo npm run migrate:v3
 */

const { Client } = require('pg');
const { createStrapi } = require('@strapi/strapi');

const PAGES = {
  'api::section.section': 'sections',
  'api::start-page.start-page': 'start_pages',
  'api::impressum-page.impressum-page': 'impressum_pages',
  'api::chapter.chapter': 'chapters', // after sections: chapters point to them
};
// Empty in every known Thilo database, so there is no migration for them
const UNSUPPORTED_TABLES = [
  'links',
  'tasks',
  'components_auswahl_auswahls',
  'components_target_targets',
];
const PUBLIC_ACTIONS = ['section', 'chapter', 'link', 'task']
  .flatMap((name) => [`api::${name}.${name}.find`, `api::${name}.${name}.findOne`])
  .concat('api::start-page.start-page.find', 'api::impressum-page.impressum-page.find');
const ADMIN_ROLES = ['strapi-super-admin', 'strapi-editor', 'strapi-author'];

const SYSTEM_COLUMNS = [
  'id', 'locale', 'published_at', 'created_at', 'updated_at', 'created_by', 'updated_by',
];

// Strapi 3 stored translations as separate entries linked to each other.
// Strapi 5 keeps them in one document, which holds each locale at most once.
function groupTranslations(rows, links) {
  const groupOf = new Map(rows.map((row) => [row.id, [row]]));
  for (const link of links) {
    // The column names differ per table, but it is always the row id and the two entries
    const [a, b] = Object.entries(link)
      .filter(([column]) => column !== 'id')
      .map(([, id]) => groupOf.get(id));
    if (!a || !b || a === b) continue;
    if (a.some((x) => b.some((y) => x.locale === y.locale))) continue;
    a.push(...b);
    for (const row of b) groupOf.set(row.id, a);
  }
  return [...new Set(groupOf.values())];
}

async function migrateLocales(strapi, v3) {
  const locales = strapi.plugin('i18n').service('locales');
  const { rows } = await v3.query('select code, name from i18n_locales order by id');
  for (const { code, name } of rows) {
    if (!(await locales.findByCode(code))) await locales.create({ code, name });
  }
  const { rows: [setting] } = await v3.query(
    "select value from core_store where key = 'plugin_i18n_default_locale'"
  );
  await locales.setDefaultLocale({ code: JSON.parse(setting.value) });
}

async function migrateAdmins(strapi, v3) {
  const { rows } = await v3.query(`
    select a.*, array_agg(r.code) filter (where r.code is not null) as roles
    from strapi_administrator a
    left join strapi_users_roles ur on ur.user_id = a.id
    left join strapi_role r on r.id = ur.role_id
    group by a.id order by a.id`);
  const roles = await strapi.db.query('admin::role').findMany({ where: { code: ADMIN_ROLES } });

  const newIds = new Map();
  for (const admin of rows) {
    // The password column already holds a bcrypt hash, so write it unchanged
    const created = await strapi.db.query('admin::user').create({
      data: {
        firstname: admin.firstname,
        lastname: admin.lastname,
        username: admin.username,
        email: admin.email.toLowerCase(),
        password: admin.password,
        isActive: Boolean(admin.isActive),
        blocked: Boolean(admin.blocked),
        preferedLanguage: admin.preferedLanguage,
        roles: roles.filter((role) => admin.roles?.includes(role.code)).map((role) => role.id),
      },
    });
    newIds.set(admin.id, created.id);
  }
  return newIds;
}

async function migrateApiUsers(strapi, v3) {
  const { rows } = await v3.query(`
    select u.*, r.type as role_type from "users-permissions_user" u
    left join "users-permissions_role" r on r.id = u.role`);
  for (const user of rows) {
    const role = await strapi.db.query('plugin::users-permissions.role')
      .findOne({ where: { type: user.role_type || 'authenticated' } });
    await strapi.db.query('plugin::users-permissions.user').create({
      data: {
        username: user.username,
        email: user.email,
        provider: user.provider,
        password: user.password,
        confirmed: user.confirmed,
        blocked: user.blocked,
        role: role?.id,
      },
    });
  }
  return rows.length;
}

// The columns have no time zone and hold UTC. A Date object would be written in
// the local time of the machine running this script.
const toUtc = (date) => date && date.toISOString();

// Dates and authors can't be set through the Strapi API. Raw queries only see the
// new rows if they run in the same transaction.
async function restoreHistory(strapi, trx, table, where, row, admins) {
  const updated = await strapi.db.connection(table).transacting(trx).where(where).update({
    created_at: toUtc(row.created_at),
    updated_at: toUtc(row.updated_at),
    created_by_id: admins.get(row.created_by) ?? null,
    updated_by_id: admins.get(row.updated_by) ?? null,
  });
  if (!updated) throw new Error(`No rows in ${table} for ${JSON.stringify(where)}`);
}

async function migrateFiles(strapi, trx, v3, admins) {
  const { rows } = await v3.query('select * from upload_file order by id');
  const newIds = new Map();
  for (const file of rows) {
    const { id, created_at, updated_at, created_by, updated_by, ...data } = file;
    const created = await strapi.db.query('plugin::upload.file').create({
      data: { ...data, size: Number(data.size), folderPath: '/' },
    });
    await restoreHistory(strapi, trx, 'files', { id: created.id }, file, admins);
    newIds.set(id, created.id);
  }
  return newIds;
}

async function readIcons(v3, table) {
  const { rows } = await v3.query(
    "select related_id, upload_file_id from upload_file_morph where related_type = $1 and field = 'icon'",
    [table]
  );
  return new Map(rows.map((row) => [row.related_id, row.upload_file_id]));
}

async function migrateContentType(strapi, trx, v3, uid, table, { admins, files, sections }) {
  const { rows } = await v3.query(`select * from ${table} order by id`);
  const { rows: links } = await v3.query(`select * from ${table}__localizations`);
  const icons = await readIcons(v3, table);
  const { attributes } = strapi.contentType(uid);
  const documentIds = new Map();

  for (const group of groupTranslations(rows, links)) {
    let documentId;
    for (const row of group) {
      const data = {};
      for (const [column, value] of Object.entries(row)) {
        if (SYSTEM_COLUMNS.includes(column) || !attributes[column]) continue;
        if (['relation', 'component', 'media'].includes(attributes[column].type)) continue;
        data[column] = value;
      }
      if (icons.has(row.id)) data.icon = files.get(icons.get(row.id));
      if (row.section) data.section = sections.get(row.section);

      const { locale } = row;
      if (documentId) await strapi.documents(uid).update({ documentId, locale, data });
      else ({ documentId } = await strapi.documents(uid).create({ locale, data }));
      if (row.published_at) await strapi.documents(uid).publish({ documentId, locale });
      documentIds.set(row.id, documentId);
    }

    // Restore history once the whole document exists: writing one locale
    // touches the shared fields, and thereby the dates, of the others
    for (const row of group) {
      const entry = { document_id: documentId, locale: row.locale };
      await restoreHistory(strapi, trx, table, entry, row, admins);
      await strapi.db.connection(table).transacting(trx).where(entry).whereNotNull('published_at')
        .update({ published_at: toUtc(row.published_at) });
    }
  }
  return documentIds;
}

async function grantPublicRead(strapi) {
  const role = await strapi.db.query('plugin::users-permissions.role')
    .findOne({ where: { type: 'public' }, populate: ['permissions'] });
  const existing = role.permissions.map((permission) => permission.action);
  for (const action of PUBLIC_ACTIONS.filter((name) => !existing.includes(name))) {
    await strapi.db.query('plugin::users-permissions.permission')
      .create({ data: { action, role: role.id } });
  }
}

async function assertMigratable(strapi, v3) {
  for (const uid of [...Object.keys(PAGES), 'plugin::upload.file', 'admin::user']) {
    if (await strapi.db.query(uid).count()) {
      throw new Error(`The target database already has entries in ${uid}. Use an empty database.`);
    }
  }
  for (const table of UNSUPPORTED_TABLES) {
    const { rows: [{ count }] } = await v3.query(`select count(*)::int from ${table}`);
    if (count) throw new Error(`"${table}" has ${count} rows, but this script does not migrate it.`);
  }
}

async function migrate(strapi, trx, v3) {
  await assertMigratable(strapi, v3);
  await migrateLocales(strapi, v3);
  const admins = await migrateAdmins(strapi, v3);
  const apiUsers = await migrateApiUsers(strapi, v3);
  const files = await migrateFiles(strapi, trx, v3, admins);
  console.log(`admins: ${admins.size}, API users: ${apiUsers}, files: ${files.size}`);

  let sections;
  for (const [uid, table] of Object.entries(PAGES)) {
    const ids = await migrateContentType(strapi, trx, v3, uid, table, { admins, files, sections });
    if (table === 'sections') sections = ids;
    console.log(`${table}: ${ids.size} entries in ${new Set(ids.values()).size} documents`);
  }
  await grantPublicRead(strapi);
}

async function main() {
  if (!process.env.V3_DATABASE_URL) throw new Error('V3_DATABASE_URL is not set.');

  const v3 = new Client({ connectionString: process.env.V3_DATABASE_URL });
  await v3.connect();
  await v3.query('set session characteristics as transaction read only');

  const strapi = await createStrapi().load();
  try {
    // All or nothing, so a failed run can simply be repeated
    await strapi.db.transaction(({ trx }) => migrate(strapi, trx, v3));
    console.log('Migration finished.');
  } finally {
    await v3.end();
    await strapi.destroy();
  }
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error.details?.errors ? JSON.stringify(error.details.errors, null, 2) : '', error);
    process.exit(1);
  }
);
