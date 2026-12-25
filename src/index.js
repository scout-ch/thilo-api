'use strict';

const { assertNotV3Database } = require('./utils/v3-guard');
const { registerContentRules } = require('./utils/content-rules');

module.exports = {
  async register({ strapi }) {
    await assertNotV3Database(strapi);
    registerContentRules(strapi);
  },
};
