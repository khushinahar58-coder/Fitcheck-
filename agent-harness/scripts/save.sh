#!/usr/bin/env bash
# Commits eval results and pushes them to GitHub.
# Test-page session logs (logs/) are deliberately NOT saved: they can hold what testers typed,
# and this repo is public. They stay on the tester's machine.
git add results
if git diff --cached --quiet; then
  echo "Nothing new to save."
  exit 0
fi
git commit -q -m "Save eval results" && git push -q && echo "Saved to GitHub."
