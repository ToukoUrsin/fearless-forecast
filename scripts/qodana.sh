#!/bin/sh
# Runs JetBrains Qodana (Python Community linter, free) on the repo; results go to qodana-results/.
set -e
mkdir -p "$HOME/.local/bin"
command -v qodana >/dev/null || { curl -fsSL -o /tmp/q.tgz https://github.com/JetBrains/qodana-cli/releases/latest/download/qodana_linux_x86_64.tar.gz && tar -xzf /tmp/q.tgz -C "$HOME/.local/bin" qodana; }
export PATH="$HOME/.local/bin:$PATH"
qodana scan --ide QDPYC --results-dir qodana-results --print-problems
