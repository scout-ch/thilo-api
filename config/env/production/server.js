module.exports = () => ({
  // TLS ends at the reverse proxy. Without this, Strapi refuses to set the
  // secure admin session cookie and nobody can log in.
  proxy: { koa: true },
});
