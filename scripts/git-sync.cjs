'use strict';

const { execSync } = require('node:child_process');

function runGit(cmd, cwd = process.cwd()) {
  try {
    return execSync(cmd, { cwd, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
  } catch {
    return null;
  }
}

function sanitizeBranchName(rawBranch) {
  const cleaned = String(rawBranch || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-zA-Z0-9/_.-]+/g, '-')
    .replace(/\/+/g, '/')
    .replace(/-+/g, '-')
    .replace(/^\/+|\/+$/g, '')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'main';
}

function sanitizeRemoteName(slug) {
  const cleaned = String(slug || '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return cleaned ? `sync-${cleaned}` : 'origin';
}

function getCurrentBranch(cwd = process.cwd()) {
  const branch = runGit('git branch --show-current', cwd);
  if (branch) return branch;

  const status = runGit('git status', cwd);
  if (status && status.includes('On branch master')) return 'master';
  if (status && status.includes('On branch main')) return 'main';

  return 'main';
}

/**
 * Resolve the git remote to push to without overwriting primary origin when pushing
 * an external Figma file to a custom repository URL.
 */
function ensureTargetRemote(repoUrl, options = {}) {
  const cwd = options.cwd || process.cwd();
  const currentOrigin = runGit('git remote get-url origin', cwd);

  if (!repoUrl) {
    return { remoteName: 'origin', repoUrl: currentOrigin || 'origin' };
  }

  const normalizedIncoming = repoUrl.trim().replace(/\.git$/i, '').toLowerCase();
  const normalizedOrigin = (currentOrigin || '').trim().replace(/\.git$/i, '').toLowerCase();

  if (!currentOrigin) {
    runGit(`git remote add origin "${repoUrl.trim()}"`, cwd);
    return { remoteName: 'origin', repoUrl: repoUrl.trim() };
  }

  if (normalizedIncoming === normalizedOrigin || !options.isExternalFile) {
    if (currentOrigin.trim() !== repoUrl.trim()) {
      runGit(`git remote set-url origin "${repoUrl.trim()}"`, cwd);
      console.log(`[GitSync] Updated remote origin -> ${repoUrl}`);
    }
    return { remoteName: 'origin', repoUrl: repoUrl.trim() };
  }

  // External Figma file targeting a different GitHub repository: use a dedicated named remote
  const remoteName = sanitizeRemoteName(options.fileSlug || 'external');
  const existingUrl = runGit(`git remote get-url ${remoteName}`, cwd);
  if (!existingUrl) {
    runGit(`git remote add ${remoteName} "${repoUrl.trim()}"`, cwd);
    console.log(`[GitSync] Added remote "${remoteName}" -> ${repoUrl}`);
  } else if (existingUrl.trim() !== repoUrl.trim()) {
    runGit(`git remote set-url ${remoteName} "${repoUrl.trim()}"`, cwd);
    console.log(`[GitSync] Updated remote "${remoteName}" -> ${repoUrl}`);
  }
  return { remoteName, repoUrl: repoUrl.trim() };
}

function ensureRemoteOrigin(repoUrl, cwd = process.cwd()) {
  return ensureTargetRemote(repoUrl, { cwd, isExternalFile: false });
}

function ensureBranch(targetBranch, cwd = process.cwd()) {
  const current = getCurrentBranch(cwd);
  if (!targetBranch) return current;
  const safeBranch = sanitizeBranchName(targetBranch);
  if (safeBranch === current) return current;

  console.log(`[GitSync] Switching to file-specific branch "${safeBranch}" (from "${current}")...`);
  try {
    execSync(`git checkout -B "${safeBranch}"`, { cwd, stdio: 'inherit' });
    return safeBranch;
  } catch (err) {
    console.warn(`[GitSync] Could not switch to branch "${safeBranch}": ${err.message}. Staying on "${current}".`);
    return current;
  }
}

function hasGitChanges(cwd = process.cwd()) {
  const status = runGit('git status --porcelain', cwd);
  return Boolean(status && status.trim().length > 0);
}

function hasUnpushedCommits(remoteName, branch, cwd = process.cwd()) {
  const unpushed = runGit(`git log ${remoteName}/${branch}..HEAD --oneline`, cwd);
  if (unpushed === null) {
    return true;
  }
  return Boolean(unpushed && unpushed.trim().length > 0);
}

function commitAndPush(message = 'auto-sync: update components from Figma', options = {}) {
  const cwd = options.cwd || process.cwd();
  const repoUrl = options.repoUrl || null;
  const targetBranch = options.branch ? sanitizeBranchName(options.branch) : null;

  console.log(`[GitSync] Checking git status in ${cwd}...`);

  const remoteInfo = ensureTargetRemote(repoUrl, {
    cwd,
    isExternalFile: Boolean(options.isExternalFile),
    fileSlug: options.fileSlug
  });
  const remoteName = remoteInfo.remoteName;
  const effectiveRepoUrl = remoteInfo.repoUrl;

  const branch = targetBranch ? ensureBranch(targetBranch, cwd) : getCurrentBranch(cwd);
  const dirty = hasGitChanges(cwd);

  if (!dirty && !options.forcePush && !hasUnpushedCommits(remoteName, branch, cwd)) {
    console.log(`[GitSync] Working tree clean and up to date with ${remoteName}/${branch}.`);
    return {
      success: true,
      committed: false,
      pushed: false,
      branch,
      remoteName,
      repoUrl: effectiveRepoUrl,
      message: `Working tree clean — already up to date on GitHub (${branch})`
    };
  }

  try {
    let committed = false;
    let fullMessage = message;

    if (dirty) {
      console.log('[GitSync] Staging all changes (git add -A)...');
      execSync('git add -A', { cwd, stdio: 'inherit' });
      runGit('git rm --cached --ignore-unmatch .env', cwd);

      if (hasGitChanges(cwd)) {
        fullMessage = `${message} [${new Date().toISOString()}]`;
        console.log(`[GitSync] Committing on "${branch}": "${fullMessage}"...`);
        execSync(`git commit -m "${fullMessage.replace(/"/g, '\\"')}"`, { cwd, stdio: 'inherit' });
        committed = true;
      }
    }

    console.log(`[GitSync] Pushing to ${effectiveRepoUrl} (${remoteName}/${branch})...`);

    try {
      execSync(`git push -u ${remoteName} "${branch}"`, { cwd, stdio: 'inherit' });
      console.log(`[GitSync] ✅ Successfully pushed to ${remoteName}/${branch}`);
      return {
        success: true,
        committed,
        pushed: true,
        branch,
        remoteName,
        repoUrl: effectiveRepoUrl,
        message: committed ? fullMessage : `Pushed latest commits to ${branch}`
      };
    } catch (pushErr) {
      console.warn(`[GitSync] Push to ${remoteName}/${branch} failed, retrying with --force-with-lease...`);
      try {
        execSync(`git push -u ${remoteName} "${branch}" --force-with-lease`, { cwd, stdio: 'inherit' });
        console.log(`[GitSync] ✅ Successfully pushed to ${remoteName}/${branch}`);
        return {
          success: true,
          committed,
          pushed: true,
          branch,
          remoteName,
          repoUrl: effectiveRepoUrl,
          message: committed ? fullMessage : `Pushed latest commits to ${branch}`
        };
      } catch (retryErr) {
        console.error('[GitSync] Git push encountered an error:', retryErr.message);
        return {
          success: false,
          committed,
          pushed: false,
          branch,
          remoteName,
          repoUrl: effectiveRepoUrl,
          error: retryErr.message
        };
      }
    }
  } catch (error) {
    console.error('[GitSync] Git operation failed:', error.message);
    return {
      success: false,
      committed: false,
      pushed: false,
      branch,
      remoteName,
      repoUrl: effectiveRepoUrl,
      error: error.message
    };
  }
}

module.exports = {
  sanitizeBranchName,
  getCurrentBranch,
  ensureRemoteOrigin,
  ensureTargetRemote,
  ensureBranch,
  hasGitChanges,
  commitAndPush
};
