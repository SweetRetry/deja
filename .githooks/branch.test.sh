#!/bin/sh
set -u

dir=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
failures=0

git -C "$tmp" init -b main >/dev/null 2>&1
git -C "$tmp" config user.email test@example.com
git -C "$tmp" config user.name test
printf 'x\n' >"$tmp/a"
git -C "$tmp" add a
git -C "$tmp" commit -m 'chore: init' >/dev/null 2>&1

check() {
  expect=$1
  name=$2
  shift 2
  if "$@" >"$tmp/out" 2>&1; then got=accept; else got=reject; fi
  if [ "$got" = "$expect" ]; then
    printf 'ok    %s (%s)\n' "$name" "$got"
  else
    failures=$((failures + 1))
    printf 'FAIL  %s: expected %s, got %s\n' "$name" "$expect" "$got"
    sed 's/^/      /' "$tmp/out"
  fi
}

check accept 'pre-commit on main' sh -c "cd '$tmp' && sh '$dir/pre-commit'"
check accept 'pre-push main to main' sh -c "cd '$tmp' && printf 'refs/heads/main 1 refs/heads/main 0\n' | DEJA_SKIP_VERIFY=1 sh '$dir/pre-push'"
check accept 'pre-push delete remote branch' sh -c "cd '$tmp' && printf '(delete) 0 refs/heads/feat 1\n' | DEJA_SKIP_VERIFY=1 sh '$dir/pre-push'"
check reject 'pre-push main to feature ref' sh -c "cd '$tmp' && printf 'refs/heads/main 1 refs/heads/feat 0\n' | DEJA_SKIP_VERIFY=1 sh '$dir/pre-push'"

git -C "$tmp" checkout -b feat/test >/dev/null 2>&1
check reject 'pre-commit on feature branch' sh -c "cd '$tmp' && sh '$dir/pre-commit'"
check reject 'pre-push from feature branch' sh -c "cd '$tmp' && printf 'refs/heads/feat/test 1 refs/heads/feat/test 0\n' | DEJA_SKIP_VERIFY=1 sh '$dir/pre-push'"

printf '\n%d case(s) failed\n' "$failures"
[ "$failures" -eq 0 ]
