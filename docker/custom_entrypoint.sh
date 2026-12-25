#!/bin/bash

# call docker secret expansion in env variables
source /docker/set_env_secrets.sh

# exec, so that Strapi receives the stop signal and can shut down cleanly
exec "$@"
