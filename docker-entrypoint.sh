#!/bin/sh

if [ "$#" -gt 0 ]; then
    exec "$@"
fi

export AP_CONTAINER_TYPE="${AP_CONTAINER_TYPE:-WORKER_AND_APP}"
export AP_PORT="${AP_PORT:-80}"

echo "AP_CONTAINER_TYPE: $AP_CONTAINER_TYPE"
echo "AP_PORT: $AP_PORT"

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
CREDENTIAL_PROXY_SCRIPT="packages/server/credential-proxy/dist/src/bootstrap.js"

echo "Starting Activepieces (${AP_CONTAINER_TYPE} mode)"

case "$AP_CONTAINER_TYPE" in
    APP)
        exec node --enable-source-maps "$APP_SCRIPT"
        ;;
    WORKER)
        exec node --enable-source-maps "$WORKER_SCRIPT"
        ;;
    CREDENTIAL_PROXY)
        if [ -z "$AP_CREDENTIAL_PROXY_CA_CERT_FILE" ] && [ -z "$AP_CREDENTIAL_PROXY_CA_KEY_FILE" ]; then
            echo "Generating the credential proxy CA..."
            ca_dir=$(mktemp -d 2>/dev/null || mktemp -d -p /dev/shm) || {
                echo "No writable directory for the credential proxy CA. Mount a tmpfs on /tmp, or set AP_CREDENTIAL_PROXY_CA_CERT_FILE and AP_CREDENTIAL_PROXY_CA_KEY_FILE." >&2
                exit 1
            }
            (umask 077 && openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 3650 \
                -subj "/CN=Activepieces Egress CA" \
                -addext "basicConstraints=critical,CA:TRUE" \
                -addext "keyUsage=critical,keyCertSign,cRLSign" \
                -keyout "$ca_dir/ca.key" -out "$ca_dir/ca.pem" 2>/dev/null) || {
                echo "Failed to generate the credential proxy CA" >&2
                exit 1
            }
            export AP_CREDENTIAL_PROXY_CA_CERT_FILE="$ca_dir/ca.pem"
            export AP_CREDENTIAL_PROXY_CA_KEY_FILE="$ca_dir/ca.key"
        fi
        exec node --enable-source-maps "$CREDENTIAL_PROXY_SCRIPT"
        ;;
    WORKER_AND_APP)
        AP_CONTAINER_TYPE=APP node --enable-source-maps "$APP_SCRIPT" &
        app_pid=$!
        node --enable-source-maps "$WORKER_SCRIPT" &
        worker_pid=$!

        trap 'kill "$app_pid" "$worker_pid" 2>/dev/null' TERM INT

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
