#!/usr/bin/env bash
# Usage: prepare.sh <case-dir> <sandbox-dir>
# Copies a case's files/ into a fresh sandbox the run will work in.
set -eu
case_dir=$1; sandbox=$2
rm -rf "$sandbox"; mkdir -p "$sandbox"
if [ -d "$case_dir/files" ]; then cp -R "$case_dir/files/." "$sandbox/"; fi
echo "$sandbox"
