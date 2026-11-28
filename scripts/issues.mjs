#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";

const BASE_URL = (process.env.GITEA_BASE_URL || "http://83.143.112.6:3000").replace(/\/+$/, "");
const DEFAULT_OWNER = process.env.GITEA_DEFAULT_OWNER || "TinyTosha";
const DEFAULT_REPO = process.env.GITEA_DEFAULT_REPO || "Yoxium";
const TOKEN = process.env.GITEA_TOKEN || null;
const ATTACHMENT_DIR = process.env.GITEA_ATTACHMENT_DIR || "/tmp/gitea-attachments";

async function request(apiPath, options = {}) {
  const url = `${BASE_URL}${apiPath}`;
  const headers = { Accept: "application/json", ...options.headers };
  if (TOKEN) headers["Authorization"] = `token ${TOKEN}`;
  if (options.body) headers["Content-Type"] = "application/json";

  const res = await fetch(url, {
    method: options.method || "GET",
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`API error ${res.status}: ${text || res.statusText}`);
  }
  if (res.status === 204) return null;
  return await res.json();
}

async function downloadFile(fileUrl, localName) {
  try {
    await fs.mkdir(ATTACHMENT_DIR, { recursive: true });
    const headers = {};
    if (TOKEN) headers["Authorization"] = `token ${TOKEN}`;
    const res = await fetch(fileUrl, { headers });
    if (!res.ok) return null;

    const buf = Buffer.from(await res.arrayBuffer());
    const safeName = localName.replace(/[^a-zA-Z0-9._-]/g, "_");
    const localPath = path.join(ATTACHMENT_DIR, safeName);
    await fs.writeFile(localPath, buf);
    return { localPath, size: buf.length };
  } catch (err) {
    return null;
  }
}

function parseArgs(args) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const val = args[i + 1] && !args[i + 1].startsWith("--") ? args[++i] : true;
      flags[key] = val;
    } else {
      positional.push(arg);
    }
  }
  return { flags, positional };
}

async function main() {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  let command = positional[0] || "list";

  // Support direct number call: `./scripts/issues.mjs 33` or `./scripts/issues.mjs #33`
  const directNumMatch = command.match(/^#?(\d+)$/);
  if (directNumMatch) {
    positional.unshift("get");
    positional[1] = directNumMatch[1];
    command = "get";
  }

  if (command === "help" || flags.help || flags.h) {
    console.log(`Usage: node scripts/issues.mjs <command> [args...] [flags...]

Commands:
  get <number> [owner] [repo]    Get full issue details, comments, and auto-download screenshots
                                 (Shortcut: node scripts/issues.mjs <number>)
  list [owner] [repo]            List issues (default: TinyTosha/Yoxium)
                                 Flags: --state open|closed|all, --q <search>, --limit <n>, --page <n>
  comments <number> [owner] [repo]
                                 Get comments for an issue
  comment <number> <body> [owner] [repo]
                                 Post comment to issue (requires GITEA_TOKEN)
  search <query> [owner] [repo]  Search issues by keyword
  labels [owner] [repo]          List repository labels

Environment Variables:
  GITEA_BASE_URL (default: http://83.143.112.6:3000)
  GITEA_DEFAULT_OWNER (default: TinyTosha)
  GITEA_DEFAULT_REPO (default: Yoxium)
  GITEA_TOKEN (optional, needed for posting comments)
  GITEA_ATTACHMENT_DIR (default: /tmp/gitea-attachments)
`);
    return;
  }

  try {
    if (command === "list") {
      const owner = positional[1] || flags.owner || DEFAULT_OWNER;
      const repo = positional[2] || flags.repo || DEFAULT_REPO;
      const state = flags.state || "open";
      const limit = flags.limit || 20;
      const page = flags.page || 1;
      const q = flags.q || "";

      const query = new URLSearchParams({ state, limit: String(limit), page: String(page) });
      if (q) query.set("q", q);

      const issues = await request(`/api/v1/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues?${query.toString()}`);
      if (!Array.isArray(issues) || issues.length === 0) {
        console.log(`No issues found for ${owner}/${repo} (state: ${state})`);
        return;
      }

      console.log(`=== Issues for ${owner}/${repo} (${issues.length} shown, state: ${state}) ===\n`);
      for (const it of issues) {
        const labels = (it.labels || []).map((l) => `[${l.name}]`).join(" ");
        const commentCount = it.comments > 0 ? ` (${it.comments} comments)` : "";
        const assetsCount = (it.assets || []).length > 0 ? ` [${it.assets.length} attachments]` : "";
        console.log(`#${it.number} [${it.state.toUpperCase()}] ${it.title} ${labels}${commentCount}${assetsCount}`);
        console.log(`   Author: @${it.user?.login || "unknown"} | Created: ${it.created_at?.slice(0, 10)} | URL: ${it.html_url}`);
        if (it.body) {
          const preview = it.body.replace(/[\r\n]+/g, " ").trim().slice(0, 140);
          console.log(`   > ${preview}${it.body.length > 140 ? "..." : ""}`);
        }
        console.log("");
      }
    } else if (command === "get") {
      let rawIndex = positional[1];
      if (!rawIndex) throw new Error("Missing issue index: node scripts/issues.mjs get <number>");
      const index = rawIndex.replace(/^#/, "");
      const owner = positional[2] || flags.owner || DEFAULT_OWNER;
      const repo = positional[3] || flags.repo || DEFAULT_REPO;

      const it = await request(`/api/v1/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${index}`);
      const labels = (it.labels || []).map((l) => l.name).join(", ") || "none";

      // 1. Fetch comments
      let comments = [];
      if (it.comments > 0) {
        try {
          comments = await request(`/api/v1/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${index}/comments`);
        } catch (_) {}
      }

      // 2. Find and download images & attachments
      const rawAssets = it.assets || [];
      const downloadedImages = [];

      for (let i = 0; i < rawAssets.length; i++) {
        const a = rawAssets[i];
        const dl = await downloadFile(a.browser_download_url, `issue_${it.number}_${a.name}`);
        if (dl) {
          downloadedImages.push({ name: a.name, localPath: dl.localPath, size: dl.size, url: a.browser_download_url });
        }
      }

      // Look for markdown attachments: /attachments/<uuid> or attachments/<uuid>
      const attachmentRegex = /(?:\/)?attachments\/([a-zA-Z0-9_-]+)/g;
      const allText = `${it.body || ""} ${comments.map((c) => c.body || "").join(" ")}`;
      let match;
      while ((match = attachmentRegex.exec(allText)) !== null) {
        const uuid = match[1];
        if (!downloadedImages.some((d) => d.url.includes(uuid))) {
          const fullUrl = `${BASE_URL}/attachments/${uuid}`;
          const dl = await downloadFile(fullUrl, `issue_${it.number}_attachment_${uuid.slice(0, 8)}.png`);
          if (dl) {
            downloadedImages.push({ name: `attachment_${uuid.slice(0, 8)}.png`, localPath: dl.localPath, size: dl.size, url: fullUrl });
          }
        }
      }

      console.log(`=======================================================`);
      console.log(`Issue #${it.number}: ${it.title}`);
      console.log(`Repository: ${owner}/${repo}`);
      console.log(`State: ${it.state.toUpperCase()} | Comments: ${it.comments}`);
      console.log(`Author: @${it.user?.login || "unknown"} | Created: ${it.created_at}`);
      console.log(`Labels: ${labels}`);
      console.log(`URL: ${it.html_url}`);
      console.log(`-------------------------------------------------------`);
      console.log(`### Description:`);
      console.log(it.body ? it.body.trim() : "*(no description)*");

      if (comments.length > 0) {
        console.log(`\n-------------------------------------------------------`);
        console.log(`### Comments (${comments.length}):`);
        for (const [i, c] of comments.entries()) {
          console.log(`\n**Comment #${i + 1} by @${c.user?.login || "unknown"}** (${c.created_at}):`);
          console.log(c.body ? c.body.trim() : "");
        }
      }

      if (downloadedImages.length > 0) {
        console.log(`\n-------------------------------------------------------`);
        console.log(`### Attached Images & Screenshots (${downloadedImages.length}):`);
        for (const img of downloadedImages) {
          console.log(`- ${img.name} (${(img.size / 1024).toFixed(1)} KB)`);
          console.log(`  Local Path: ${img.localPath}`);
          console.log(`  Original URL: ${img.url}`);
        }
        console.log(`\n[Tip for AI: inspect any image above visually using the Read tool with its Local Path]`);
      }
      console.log(`=======================================================`);
    } else if (command === "comments") {
      let rawIndex = positional[1];
      if (!rawIndex) throw new Error("Missing issue index: node scripts/issues.mjs comments <number>");
      const index = rawIndex.replace(/^#/, "");
      const owner = positional[2] || flags.owner || DEFAULT_OWNER;
      const repo = positional[3] || flags.repo || DEFAULT_REPO;

      const comments = await request(`/api/v1/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${index}/comments`);
      if (!Array.isArray(comments) || comments.length === 0) {
        console.log(`No comments on issue #${index}`);
        return;
      }

      console.log(`=== Comments on issue #${index} (${comments.length}) ===\n`);
      for (const [i, c] of comments.entries()) {
        console.log(`--- #${i + 1} @${c.user?.login || "unknown"} at ${c.created_at} ---`);
        console.log(c.body);
        console.log("");
      }
    } else if (command === "search") {
      const q = positional[1] || flags.q;
      if (!q) throw new Error("Missing search query: node scripts/issues.mjs search <query>");
      const owner = positional[2] || flags.owner || DEFAULT_OWNER;
      const repo = positional[3] || flags.repo || DEFAULT_REPO;

      const state = flags.state || "all";
      const url = `/api/v1/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues?q=${encodeURIComponent(q)}&state=${state}`;
      const issues = await request(url);
      const list = Array.isArray(issues) ? issues : issues.data || [];
      console.log(`=== Found ${list.length} issues matching "${q}" in ${owner}/${repo} ===\n`);
      for (const it of list) {
        console.log(`#${it.number} [${it.state?.toUpperCase()}]: ${it.title}`);
        console.log(`  URL: ${it.html_url}`);
      }
    } else if (command === "labels") {
      const owner = positional[1] || flags.owner || DEFAULT_OWNER;
      const repo = positional[2] || flags.repo || DEFAULT_REPO;
      const labels = await request(`/api/v1/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/labels`);
      console.log(`=== Labels for ${owner}/${repo} ===\n`);
      for (const l of labels) {
        console.log(`- [${l.id}] ${l.name} (#${l.color})${l.description ? " : " + l.description : ""}`);
      }
    } else if (command === "comment") {
      let rawIndex = positional[1];
      const body = positional[2];
      if (!rawIndex || !body) throw new Error("Usage: node scripts/issues.mjs comment <number> <body>");
      const index = rawIndex.replace(/^#/, "");
      const owner = positional[3] || flags.owner || DEFAULT_OWNER;
      const repo = positional[4] || flags.repo || DEFAULT_REPO;
      if (!TOKEN) throw new Error("GITEA_TOKEN environment variable is required to create comments");

      const res = await request(`/api/v1/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${index}/comments`, {
        method: "POST",
        body: { body },
      });
      console.log(`Comment created: ${res.html_url}`);
    } else {
      console.error(`Unknown command: ${command}. Run "node scripts/issues.mjs help" for usage.`);
      process.exit(1);
    }
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  }
}

main();
