const path = require('path');

// Local development. Production uses Postgres, see env/production/database.js
module.exports = ({ env }) => ({
  connection: {
    client: 'sqlite',
    connection: {
      // not data.db: that is the file name the Strapi 3 version used
      filename: path.join(__dirname, '..', env('DATABASE_FILENAME', '.tmp/data-v5.db')),
    },
    useNullAsDefault: true,
  },
});
