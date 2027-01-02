#!/bin/sh

if [ "$#" -gt 0 ]; then
    exec "$@"
fi

export AP_CONTAINER_TYPE="${AP_CONTAINER_TYPE:-WORKER_AND_APP}"
export AP_PORT="${AP_PORT:-80}"

echo "AP_CONTAINER_TYPE: $AP_CONTAINER_TYPE"
echo "AP_PORT: $AP_PORT"

# In single-container MEMORY mode, match jwt-utils.ts by reusing or creating JWT_SECRET
# in settings.json so both APP and the auto-generated AP_WORKER_TOKEN share one secret.
if [ -z "$AP_WORKER_TOKEN" ] && [ -z "$AP_JWT_SECRET" ] && [ "$AP_REDIS_TYPE" = "MEMORY" ] && [ "$AP_CONTAINER_TYPE" = "WORKER_AND_APP" ]; then
    generated_jwt_secret=$(node -e "
        const fs = require('fs');
        const os = require('os');
        const path = require('path');
        const crypto = require('crypto');
        const configPath = process.env.AP_CONFIG_PATH || path.join(os.homedir(), '.activepieces');
        const settingsPath = path.join(configPath, 'settings.json');
        let settings = {};
        try {
            settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
        } catch (err) {
            if (err.code !== 'ENOENT') throw err;
        }
        if (!settings.JWT_SECRET) {
            fs.mkdirSync(configPath, { recursive: true });
            settings.JWT_SECRET = crypto.randomBytes(32).toString('base64');
            fs.writeFileSync(settingsPath, JSON.stringify(settings), { mode: 0o600 });
        }
        process.stdout.write(settings.JWT_SECRET);
    ") && export AP_JWT_SECRET="$generated_jwt_secret"
fi

# Auto-generate worker token if not set and JWT secret is available
if [ -z "$AP_WORKER_TOKEN" ] && [ -n "$AP_JWT_SECRET" ]; then
    echo "Auto-generating AP_WORKER_TOKEN..."
    export AP_WORKER_TOKEN=$(node -e "
        const jwt = require('jsonwebtoken');
        const crypto = require('crypto');
        const token = jwt.sign(
            { id: crypto.randomUUID(), type: 'WORKER' },
            process.env.AP_JWT_SECRET,
            { expiresIn: '100y', keyid: '1', algorithm: 'HS256', issuer: 'activepieces' }
        );
        process.stdout.write(token);
    ")
fi

APP_SCRIPT="packages/server/api/dist/src/bootstrap.js"
WORKER_SCRIPT="packages/server/worker/dist/src/bootstrap.js"

echo "Starting Activepieces (${AP_CONTAINER_TYPE} mode)"

case "$AP_CONTAINER_TYPE" in
    APP)
        exec node --enable-source-maps "$APP_SCRIPT"
        ;;
    WORKER)
        exec node --enable-source-maps "$WORKER_SCRIPT"
        ;;
    WORKER_AND_APP)
        AP_CONTAINER_TYPE=APP node --enable-source-maps "$APP_SCRIPT" &
        app_pid=$!
        node --enable-source-maps "$WORKER_SCRIPT" &
        worker_pid=$!

        # Stop the worker first and keep the app up until it exits: the worker finishes its
        # running flows and reports them to the app before the app goes down.
        stop_worker_then_app() {
            kill -TERM "$worker_pid" 2>/dev/null
            wait "$worker_pid" 2>/dev/null
            kill -TERM "$app_pid" 2>/dev/null
            wait "$app_pid" 2>/dev/null
            exit 0
        }
        trap stop_worker_then_app TERM INT

        while kill -0 "$app_pid" 2>/dev/null && kill -0 "$worker_pid" 2>/dev/null; do
            sleep 1
        done

        kill "$app_pid" "$worker_pid" 2>/dev/null
        exit 1
        ;;
    *)
        echo "Unknown AP_CONTAINER_TYPE: $AP_CONTAINER_TYPE" >&2
        exit 1
        ;;
esac
