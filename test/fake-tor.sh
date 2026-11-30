#!/bin/sh
exec node "$(dirname "$0")/fake-tor.js" "$@"
