#!/usr/bin/env bash
# Builds main and every open pull request into one static site for GitHub Pages:
#   /<repo>/            -> list of previews (phone friendly)
#   /<repo>/main/       -> main branch
#   /<repo>/pr-<n>/     -> head of open PR #n
# Every run rebuilds everything, so closed PRs disappear automatically.
set -euo pipefail

REPO="${GITHUB_REPOSITORY:?}"
REPO_NAME="${REPO#*/}"
OUT="${OUT_DIR:-$PWD/_site}"
WORK="${WORK_DIR:-$RUNNER_TEMP/previews}"
rm -rf "$OUT" "$WORK"; mkdir -p "$OUT" "$WORK"

# id<TAB>ref<TAB>label<TAB>title
targets="$WORK/targets.tsv"
printf 'main\tmain\tmain\tmain ブランチ\n' > "$targets"
gh api "repos/$REPO/pulls?state=open&per_page=100" \
  --jq '.[] | select(.head.repo.full_name == .base.repo.full_name)
        | ["pr-\(.number)", .head.ref, "#\(.number)", .title] | @tsv' >> "$targets"

results="$WORK/results.tsv"; : > "$results"
while IFS=$'\t' read -r id ref label title; do
  echo "::group::build $id ($ref)"
  dir="$WORK/src-$id"
  status=ok
  if git fetch --depth=1 origin "refs/heads/$ref" \
     && git worktree add --detach "$dir" FETCH_HEAD >/dev/null; then
    (
      cd "$dir"
      # Older branches still use a root-absolute default image URL; make it
      # relative to Vite's base so it resolves under /<repo>/<id>/.
      grep -rlE "= '/assets/" src 2>/dev/null | xargs -r sed -i "s#= '/assets/#= import.meta.env.BASE_URL + 'assets/#"
      npm ci --no-audit --no-fund --loglevel=error
      npx vite build --base="/$REPO_NAME/$id/" --outDir "$OUT/$id" --emptyOutDir
    ) || status=failed
  else
    status=failed
  fi
  sha=$(git -C "$dir" rev-parse --short HEAD 2>/dev/null || echo '-')
  printf '%s\t%s\t%s\t%s\t%s\t%s\n' "$id" "$ref" "$label" "$title" "$sha" "$status" >> "$results"
  git worktree remove --force "$dir" 2>/dev/null || true
  echo "::endgroup::"
done < "$targets"

node - "$results" "$OUT/index.html" <<'JS'
const fs = require('fs');
const [resultsPath, outPath] = process.argv.slice(2);
const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rows = fs.readFileSync(resultsPath, 'utf8').trim().split('\n').map((l) => l.split('\t'));
const when = new Date().toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' });
const items = rows.map(([id, ref, label, title, sha, status]) => {
  const head = `<span class="label">${esc(label)}</span> ${esc(title)}`;
  const meta = `<small>${esc(ref)} · ${esc(sha)}</small>`;
  return status === 'ok'
    ? `<li><a href="./${esc(id)}/">${head}<br>${meta}</a></li>`
    : `<li class="failed">${head}<br>${meta} <small>（ビルド失敗）</small></li>`;
}).join('\n');
fs.writeFileSync(outPath, `<!doctype html>
<html lang="ja"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>プレビュー一覧</title>
<style>
body{font-family:system-ui,sans-serif;margin:0;padding:16px;background:#111;color:#eee}
h1{font-size:1.2rem}ul{list-style:none;padding:0}
li{margin:0 0 10px;border-radius:10px;background:#222}
li a,li.failed{display:block;padding:14px;color:inherit;text-decoration:none}
li.failed{opacity:.5}.label{color:#f5b04c;font-weight:bold}small{color:#999}
</style></head><body>
<h1>プレビュー一覧</h1>
<ul>
${items}
</ul>
<p><small>更新: ${esc(when)}（日本時間）</small></p>
</body></html>
`);
JS
touch "$OUT/.nojekyll"
