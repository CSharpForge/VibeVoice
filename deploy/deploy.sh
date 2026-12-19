#!/usr/bin/env bash
# Deploy Natuvella + LiveKit to the Docker server: lint/typecheck/tests, push, wait for the CI image
# (.github/workflows/image.yml), copy compose.yml + livekit.yaml to /opt/vibevoice, start, verify.
# Settings: deploy/app.conf. /opt/vibevoice/.env (secrets) must already exist; see README.
# Script: https://github.com/CSharpForge/app-deploy (--rollback, --status, SKIP_PRE_DEPLOY=1)
exec "${APP_DEPLOY:-$HOME/Desktop/Projects/app-deploy/deploy-app.sh}" "$@"
