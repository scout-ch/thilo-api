'use strict';

const slugify = require('slugify');
const { errors } = require('@strapi/utils');

const SECTION = 'api::section.section';
const CHAPTER = 'api::chapter.chapter';
const TASK = 'api::task.task';
const LINK = 'api::link.link';

// Relations arrive as a document id, an object, a list, or connect/set/disconnect
// instructions. Returns the target, null if removed, undefined if untouched.
function readRelation(value) {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (Array.isArray(value)) return value.length ? readRelation(value[0]) : null;
  if (typeof value !== 'object') {
    return typeof value === 'number' ? { id: value } : { documentId: value };
  }
  if (value.connect?.length) return readRelation(value.connect[0]);
  if (value.set) return readRelation(value.set);
  if (value.disconnect?.length) return null;
  if (value.documentId) return { documentId: value.documentId };
  if (value.id) return { id: value.id };
  return undefined;
}

async function findCurrent(strapi, { uid, params }, populate) {
  if (!params.documentId) return null;
  return strapi.documents(uid).findOne({
    documentId: params.documentId,
    locale: params.locale,
    populate,
  });
}

async function resolveSection(strapi, context) {
  const target = readRelation(context.params.data.section);
  if (target === null) return null;
  if (target === undefined) {
    return (await findCurrent(strapi, context, ['section']))?.section ?? null;
  }
  const where = target.documentId && context.params.locale
    ? { ...target, locale: context.params.locale }
    : target;
  return strapi.db.query(SECTION).findOne({ where });
}

const rules = {
  [SECTION]: async (strapi, { params: { data } }) => {
    if (data.menu_name) data.slug = slugify(data.menu_name);
  },

  [CHAPTER]: async (strapi, context) => {
    const { data } = context.params;
    if (!data.title) return;
    data.slug = slugify(data.title);
    const section = await resolveSection(strapi, context);
    if (section) data.slug_with_section = `${section.slug}#${data.slug}`;
  },

  [TASK]: async (strapi, { params: { data } }) => {
    if (data.title) data.Slug = slugify(data.title);
  },

  [LINK]: async (strapi, context) => {
    const { data } = context.params;
    const current = await findCurrent(strapi, context, ['chapter']);
    const chapter = readRelation(data.chapter);
    const hasChapter = Boolean(chapter === undefined ? current?.chapter : chapter);
    const hasLink = Boolean(data.Link === undefined ? current?.Link : data.Link);

    if (!hasLink && !hasChapter) {
      throw new errors.ValidationError('Bitte Link oder Kapitel auswählen.');
    }
    if (hasLink && hasChapter) {
      throw new errors.ValidationError('Nur Link oder Kapitel, nicht beides');
    }
  },
};

function registerContentRules(strapi) {
  strapi.documents.use(async (context, next) => {
    const rule = rules[context.uid];
    if (rule && ['create', 'update'].includes(context.action) && context.params.data) {
      await rule(strapi, context);
    }
    return next();
  });
}

module.exports = { registerContentRules, readRelation };
