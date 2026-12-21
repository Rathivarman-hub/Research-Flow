import Repository from '../models/Repository.js';
import Project from '../models/Project.js';

const GITHUB_API_BASE = 'https://api.github.com';
const GITHUB_API_VERSION = '2022-11-28';
const FETCH_TIMEOUT_MS = 10000;
const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000;

const IGNORED_PATH_SEGMENTS = [
  'node_modules/',
  '.git/',
  'dist/',
  'build/',
  'vendor/',
  '__pycache__/',
  '.venv/',
  'venv/',
  'coverage/',
  '.next/',
  'out/',
];

const createHttpError = (status, message) => {
  const err = new Error(message);
  err.status = status;
  return err;
};

const isSafeGithubSegment = (segment) => /^[A-Za-z0-9_.-]+$/.test(segment);

// Parse HTTPS, HTTP, SSH, or bare github.com/owner/repo URLs
const parseGithubUrl = (rawUrl) => {
  if (!rawUrl || typeof rawUrl !== 'string') {
    throw createHttpError(400, 'Please provide a valid GitHub repository URL');
  }

  let input = rawUrl.trim();
  if (!input) {
    throw createHttpError(400, 'Please provide a valid GitHub repository URL');
  }

  let owner = '';
  let repo = '';

  const sshMatch = input.match(/^git@github\.com:([^/]+)\/([^/]+?)(?:\.git)?\/?$/i);
  if (sshMatch) {
    owner = sshMatch[1];
    repo = sshMatch[2];
  } else {
    if (/^(www\.)?github\.com\//i.test(input)) {
      input = `https://${input}`;
    } else if (/^ssh:\/\/git@github\.com\//i.test(input)) {
      input = input.replace(/^ssh:\/\/git@github\.com\//i, 'https://github.com/');
    }

    let parsed;
    try {
      parsed = new URL(input);
    } catch {
      throw createHttpError(400, 'Invalid GitHub repository URL format');
    }

    const host = parsed.hostname.toLowerCase();
    if (host !== 'github.com' && host !== 'www.github.com') {
      throw createHttpError(400, 'Only github.com repository URLs are supported');
    }

    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts.length < 2) {
      throw createHttpError(400, 'GitHub URL must include both owner and repository name');
    }

    owner = parts[0];
    repo = parts[1].replace(/\.git$/i, '');
  }

  if (!isSafeGithubSegment(owner) || !isSafeGithubSegment(repo) || owner === '.' || repo === '.') {
    throw createHttpError(400, 'Invalid GitHub owner or repository name');
  }

  return {
    owner,
    repo,
    repoName: `${owner}/${repo}`,
    canonicalUrl: `https://github.com/${owner}/${repo}`,
  };
};

const formatRateLimitReset = (resetHeader) => {
  const epochSeconds = Number(resetHeader);
  if (!Number.isFinite(epochSeconds) || epochSeconds <= 0) return null;
  return new Date(epochSeconds * 1000).toISOString();
};

const githubFetch = async (endpoint, { allow404 = false, allow409 = false } = {}) => {
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': GITHUB_API_VERSION,
    'User-Agent': 'ResearchFlow-App',
  };

  const token = process.env.GITHUB_TOKEN?.trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let response;
  try {
    response = await fetch(`${GITHUB_API_BASE}${endpoint}`, {
      headers,
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch (err) {
    throw createHttpError(502, `Failed to reach GitHub API: ${err.message || 'Network error'}`);
  }

  if (response.status === 404 && allow404) return null;
  if (response.status === 409 && allow409) return null;

  if (
    response.status === 429 ||
    (response.status === 403 && response.headers.get('x-ratelimit-remaining') === '0')
  ) {
    const resetAt = formatRateLimitReset(response.headers.get('x-ratelimit-reset'));
    const resetNote = resetAt ? ` Resets at ${resetAt}.` : '';
    throw createHttpError(
      429,
      `GitHub API rate limit exceeded.${resetNote} Configure GITHUB_TOKEN to increase the limit.`
    );
  }

  if (response.status === 403) {
    throw createHttpError(403, 'Repository is private or access is forbidden by GitHub');
  }

  if (response.status === 404) {
    throw createHttpError(404, 'GitHub repository not found or is private');
  }

  if (response.status >= 500) {
    throw createHttpError(502, `GitHub API returned an upstream error (${response.status})`);
  }

  if (!response.ok) {
    throw createHttpError(response.status, `GitHub API request failed (${response.status})`);
  }

  return response.json();
};

// Return ISO-8601 week label YYYY-Www in UTC
const getISOWeekKey = (dateInput) => {
  const date = new Date(dateInput);
  if (Number.isNaN(date.getTime())) return null;
  const utc = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((utc - yearStart) / 86400000) + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
};

const buildWeeklyContributions = (commits = [], weekCount = 8) => {
  const now = new Date();
  const buckets = [];
  const countsByWeek = new Map();

  for (let i = weekCount - 1; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i * 7));
    const key = getISOWeekKey(d);
    if (key && !countsByWeek.has(key)) {
      countsByWeek.set(key, 0);
      buckets.push(key);
    }
  }

  commits.forEach((c) => {
    const key = getISOWeekKey(c.date);
    if (key && countsByWeek.has(key)) {
      countsByWeek.set(key, countsByWeek.get(key) + 1);
    }
  });

  return buckets.map((week) => ({ week, commits: countsByWeek.get(week) || 0 }));
};

const shouldIgnorePath = (filePath) => {
  const normalized = filePath.replace(/\\/g, '/').toLowerCase();
  return IGNORED_PATH_SEGMENTS.some(
    (seg) => normalized.startsWith(seg) || normalized.includes(`/${seg}`)
  );
};

const isDocFile = (filePath) => {
  const lower = filePath.replace(/\\/g, '/').toLowerCase();
  const base = lower.split('/').pop() || '';
  return (
    base.startsWith('readme') ||
    base.startsWith('changelog') ||
    base.startsWith('contributing') ||
    lower.startsWith('docs/') ||
    lower.includes('/docs/') ||
    lower.startsWith('doc/') ||
    lower.includes('/doc/') ||
    lower.includes('swagger') ||
    lower.includes('openapi') ||
    base.endsWith('.md') ||
    base.endsWith('.rst') ||
    base.endsWith('.adoc')
  );
};

const isTestFile = (filePath) => {
  const lower = filePath.replace(/\\/g, '/').toLowerCase();
  const base = lower.split('/').pop() || '';
  return (
    lower.startsWith('test/') ||
    lower.includes('/test/') ||
    lower.startsWith('tests/') ||
    lower.includes('/tests/') ||
    lower.includes('/__tests__/') ||
    lower.startsWith('__tests__/') ||
    /\.test\.[^.]+$/.test(base) ||
    /\.spec\.[^.]+$/.test(base) ||
    base.startsWith('test_') ||
    base.endsWith('_test.py') ||
    base.endsWith('_test.go')
  );
};

const classifyFileTree = (treeEntries = []) => {
  const documentationFiles = [];
  const testFiles = [];
  let fileTreeCount = 0;

  treeEntries.forEach((entry) => {
    if (entry.type !== 'blob' || !entry.path || shouldIgnorePath(entry.path)) return;
    fileTreeCount += 1;
    if (isTestFile(entry.path)) {
      testFiles.push(entry.path);
    } else if (isDocFile(entry.path)) {
      documentationFiles.push(entry.path);
    }
  });

  return { fileTreeCount, documentationFiles, testFiles };
};

const computeCategoryBreakdown = (repo) => {
  const total = repo.fileTreeCount || 0;
  if (total === 0) {
    return { codeChanges: 0, testing: 0, documentation: 0 };
  }

  const testingCount = Array.isArray(repo.testFiles) ? repo.testFiles.length : 0;
  const docCount = Array.isArray(repo.documentationFiles) ? repo.documentationFiles.length : 0;
  const testing = Math.round((testingCount / total) * 100);
  const documentation = Math.round((docCount / total) * 100);
  const codeChanges = Math.max(0, 100 - testing - documentation);

  return { codeChanges, testing, documentation };
};

const computeRepoHealthScore = (repo) => {
  let score = 0;
  if (repo.readmePresent) score += 25;
  if (Array.isArray(repo.testFiles) && repo.testFiles.length > 0) score += 25;
  if (Array.isArray(repo.documentationFiles) && repo.documentationFiles.length > 1) score += 15;
  if (repo.license && String(repo.license).trim()) score += 15;
  if (repo.description && String(repo.description).trim()) score += 10;
  if (repo.pushedAt) {
    const pushedTime = new Date(repo.pushedAt).getTime();
    if (!Number.isNaN(pushedTime) && Date.now() - pushedTime <= NINETY_DAYS_MS) {
      score += 10;
    }
  }
  return Math.min(100, score);
};

// @desc    Connect a public GitHub repository to a project
// @route   POST /api/github/connect/:projectId
// @access  Private (project owner or member)
const connectGithubRepo = async (req, res) => {
  const { projectId } = req.params;
  const { repositoryUrl } = req.body;

  try {
    const project = req.project || (await Project.findById(projectId));
    if (!project) {
      return res.status(404).json({ success: false, message: 'Project not found' });
    }

    const { owner, repo, repoName, canonicalUrl } = parseGithubUrl(repositoryUrl);
    const repoPath = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

    const meta = await githubFetch(repoPath);
    const defaultBranch = meta.default_branch || 'main';
    const isMarkedEmpty = meta.size === 0;

    let emptyRepository = isMarkedEmpty;
    let branches = [];
    let commits = [];
    let contributors = [];
    let issues = [];
    let pullRequests = [];
    let readmePresent = false;
    let fileTreeCount = 0;
    let fileTreeTruncated = false;
    let documentationFiles = [];
    let testFiles = [];

    const [issuesRaw, pullsRaw, readmeRaw] = await Promise.all([
      githubFetch(`${repoPath}/issues?state=all&per_page=30`, { allow404: true, allow409: true }),
      githubFetch(`${repoPath}/pulls?state=all&per_page=30`, { allow404: true, allow409: true }),
      githubFetch(`${repoPath}/readme`, { allow404: true, allow409: true }),
    ]);

    readmePresent = Boolean(readmeRaw);

    if (Array.isArray(issuesRaw)) {
      issues = issuesRaw
        .filter((item) => !item.pull_request)
        .map((item) => ({
          id: item.id,
          number: item.number,
          title: item.title,
          state: item.state,
          author: item.user?.login || 'unknown',
          severity: 'Normal',
          url: item.html_url || '',
          createdAt: item.created_at ? new Date(item.created_at) : null,
          labels: Array.isArray(item.labels)
            ? item.labels.map((l) => (typeof l === 'string' ? l : l.name)).filter(Boolean)
            : [],
        }));
    }

    if (Array.isArray(pullsRaw)) {
      pullRequests = pullsRaw.map((pr) => ({
        id: pr.id,
        number: pr.number,
        title: pr.title,
        state: pr.merged_at ? 'merged' : pr.state,
        author: pr.user?.login || 'unknown',
        url: pr.html_url || '',
        date: pr.created_at ? new Date(pr.created_at) : null,
        createdAt: pr.created_at ? new Date(pr.created_at) : null,
        mergedAt: pr.merged_at ? new Date(pr.merged_at) : null,
      }));
    }

    if (!isMarkedEmpty) {
      const [branchesRaw, commitsRaw, contributorsRaw, treeRaw] = await Promise.all([
        githubFetch(`${repoPath}/branches?per_page=30`, { allow404: true, allow409: true }),
        githubFetch(`${repoPath}/commits?per_page=30`, { allow404: true, allow409: true }),
        githubFetch(`${repoPath}/contributors?per_page=10`, { allow404: true, allow409: true }),
        githubFetch(
          `${repoPath}/git/trees/${encodeURIComponent(defaultBranch)}?recursive=1`,
          { allow404: true, allow409: true }
        ),
      ]);

      if (commitsRaw === null || (Array.isArray(commitsRaw) && commitsRaw.length === 0)) {
        emptyRepository = true;
      }

      if (Array.isArray(branchesRaw)) {
        branches = branchesRaw.map((b) => b.name).filter(Boolean);
      }

      if (Array.isArray(commitsRaw)) {
        commits = commitsRaw.map((c) => ({
          sha: c.sha ? c.sha.slice(0, 7) : '',
          message: c.commit?.message ? c.commit.message.split('\n')[0] : '',
          author: c.commit?.author?.name || c.author?.login || 'unknown',
          date: c.commit?.author?.date ? new Date(c.commit.author.date) : null,
        }));
      }

      if (Array.isArray(contributorsRaw)) {
        contributors = contributorsRaw.map((c) => ({
          name: c.login || 'unknown',
          avatarUrl: c.avatar_url || '',
          contributions: c.contributions || 0,
        }));
      }

      if (treeRaw && Array.isArray(treeRaw.tree)) {
        const classified = classifyFileTree(treeRaw.tree);
        fileTreeCount = classified.fileTreeCount;
        fileTreeTruncated = Boolean(treeRaw.truncated);
        documentationFiles = classified.documentationFiles;
        testFiles = classified.testFiles;
      }
    }

    const weeklyContributions = buildWeeklyContributions(commits, 8);
    const license =
      meta.license && meta.license.spdx_id && meta.license.spdx_id !== 'NOASSERTION'
        ? meta.license.spdx_id
        : meta.license?.name || '';

    const repositoryPayload = {
      project: projectId,
      repoName,
      repoUrl: meta.html_url || canonicalUrl,
      owner,
      repo,
      description: meta.description || '',
      stars: meta.stargazers_count || 0,
      forks: meta.forks_count || 0,
      openIssuesCount: meta.open_issues_count || 0,
      defaultBranch,
      branches,
      license,
      pushedAt: meta.pushed_at ? new Date(meta.pushed_at) : null,
      emptyRepository,
      commits,
      contributors,
      weeklyContributions,
      issues,
      pullRequests,
      readmePresent,
      fileTreeCount,
      fileTreeTruncated,
      documentationFiles,
      testFiles,
      lastSyncedAt: new Date(),
    };

    const repository = await Repository.findOneAndUpdate(
      { project: projectId },
      repositoryPayload,
      { new: true, upsert: true, runValidators: true }
    );

    project.repositoryUrl = repository.repoUrl;
    await project.save();

    return res.status(200).json({
      success: true,
      message: emptyRepository
        ? 'Empty GitHub repository linked successfully'
        : 'GitHub repository synced successfully',
      data: repository,
    });
  } catch (error) {
    const status = error.status || 500;
    return res.status(status).json({
      success: false,
      message: error.message || 'Failed to connect GitHub repository',
    });
  }
};

// @desc    Get repository details
// @route   GET /api/github/details/:projectId
// @access  Private (project owner or member)
const getRepoDetails = async (req, res) => {
  const { projectId } = req.params;

  try {
    const repository = await Repository.findOne({ project: projectId });
    if (!repository) {
      return res.status(404).json({ success: false, message: 'No repository linked to this project' });
    }

    return res.json({ success: true, data: repository });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get repository analytics (PRs, issues, activity, breakdown, health score)
// @route   GET /api/github/analytics/:projectId
// @access  Private (project owner or member)
const getRepoAnalytics = async (req, res) => {
  const { projectId } = req.params;

  try {
    const repo = await Repository.findOne({ project: projectId });
    if (!repo) {
      return res.status(404).json({ success: false, message: 'No repository linked to this project' });
    }

    const categoryBreakdown = computeCategoryBreakdown(repo);
    const healthScore = computeRepoHealthScore(repo);

    return res.json({
      success: true,
      data: {
        repoName: repo.repoName,
        stars: repo.stars || 0,
        forks: repo.forks || 0,
        openIssuesCount: repo.openIssuesCount || 0,
        defaultBranch: repo.defaultBranch || '',
        branchesCount: Array.isArray(repo.branches) ? repo.branches.length : 0,
        license: repo.license || '',
        readmePresent: Boolean(repo.readmePresent),
        emptyRepository: Boolean(repo.emptyRepository),
        fileTreeCount: repo.fileTreeCount || 0,
        fileTreeTruncated: Boolean(repo.fileTreeTruncated),
        commitsCount: Array.isArray(repo.commits) ? repo.commits.length : 0,
        pullRequests: Array.isArray(repo.pullRequests) ? repo.pullRequests : [],
        issues: Array.isArray(repo.issues) ? repo.issues : [],
        weeklyContributions: Array.isArray(repo.weeklyContributions) ? repo.weeklyContributions : [],
        categoryBreakdown,
        healthScore,
        lastSyncedAt: repo.lastSyncedAt || null,
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

export {
  connectGithubRepo,
  getRepoDetails,
  getRepoAnalytics,
};
