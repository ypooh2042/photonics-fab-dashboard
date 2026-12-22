#!/usr/bin/env bash
# Gives a new worktree the node_modules the gates need. Orca runs it from
# orca.yaml; by hand, run it from anywhere inside the worktree.
#
# Orca puts worktrees beside each other and outside every checkout, so Node's
# upward resolution finds nothing and all six gates die on the first import.
#
# A FULL COPY AND NOT HARD LINKS. Linking takes 0.4 s against 3.6 s here, but a
# linked file is the same file, and the source may be the checkout the live site
# runs from. Three seconds buys a tree nobody else can be broken through.
#
# The source is any other worktree whose package-lock.json is byte-identical to
# this one's. When none is, the lockfile moved on this branch and npm ci is the
# only honest answer.
set -euo pipefail

here="$(git rev-parse --show-toplevel)"
common="$(git -C "$here" rev-parse --path-format=absolute --git-common-dir)"
if [ "$here" = "$(dirname "$common")" ]; then
  echo "setup-worktree: this is the main checkout, which the live site runs from; nothing to do" >&2
  exit 0
fi
cd "$here"

# The binary and not the directory: vitest leaves a node_modules holding only a
# cache, and that answers yes to -d.
if [ -x node_modules/.bin/next ]; then
  echo "setup-worktree: node_modules is already installed"
  exit 0
fi

# npm records what it actually installed in node_modules/.package-lock.json, and
# a lockfile newer than that is an install somebody has not finished.
while IFS= read -r other; do
  [ "$other" = "$here" ] && continue
  [ -x "$other/node_modules/.bin/next" ] || continue
  [ "$other/package-lock.json" -nt "$other/node_modules/.package-lock.json" ] && continue
  cmp -s package-lock.json "$other/package-lock.json" || continue
  # Into a side name first, so an interrupted copy is never mistaken for an install.
  rm -rf node_modules .node_modules.partial
  cp -a "$other/node_modules" .node_modules.partial
  # cp -a keeps the old date, and this tree's lockfile is as new as its checkout,
  # so without this the copy reads as unfinished to the next worktree that asks.
  touch .node_modules.partial/.package-lock.json
  mv .node_modules.partial node_modules
  echo "setup-worktree: copied node_modules from $other"
  exit 0
done < <(git worktree list --porcelain | sed -n 's/^worktree //p')

echo "setup-worktree: no worktree has this package-lock.json installed; running npm ci"
npm ci
