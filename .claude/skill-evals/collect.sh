#!/usr/bin/env bash
# Usage: collect.sh <sandbox-dir> <outputs-dir>
# Copies everything a run produced into its outputs/ folder, then deletes the sandbox.
set -eu
sandbox=$1; out=$2
mkdir -p "$out"
cp -R "$sandbox/." "$out/"
rm -rf "$sandbox"
parent=$(dirname "$sandbox"); rmdir "$parent" 2>/dev/null || true
