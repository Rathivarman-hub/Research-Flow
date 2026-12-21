import AdmZip from 'adm-zip';
import fs from 'fs';
import path from 'path';
import Project from '../models/Project.js';
import Report from '../models/Report.js';
import Repository from '../models/Repository.js';
import {
  getMaturityLevel,
  getProjectAssessmentReports,
  calculateHealthScore,
} from '../services/reportingService.js';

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

const SOURCE_EXTS = new Set([
  '.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs',
  '.py', '.ipynb', '.java', '.c', '.cpp', '.h', '.hpp',
  '.go', '.rs', '.rb', '.php', '.cs', '.r', '.jl',
  '.scala', '.swift', '.kt', '.sh', '.sql', '.html', '.css',
]);

const DOC_EXTS = new Set(['.md', '.rst', '.adoc']);

const MANIFEST_BASENAMES = new Set([
  'package.json',
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  'requirements.txt',
  'environment.yml',
  'environment.yaml',
  'pyproject.toml',
  'pipfile',
  'pipfile.lock',
  'setup.py',
  'setup.cfg',
  'pom.xml',
  'build.gradle',
  'go.mod',
  'cargo.toml',
  'gemfile',
  'composer.json',
  'docker-compose.yml',
  'docker-compose.yaml',
]);

const safeUnlink = (filePath) => {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch (err) {
    console.warn(`Failed to clean up temp file ${filePath}:`, err.message);
  }
};

const normalizeZipPath = (entryName) =>
  String(entryName || '')
    .replace(/\\/g, '/')
    .replace(/^(\.\/)+/, '')
    .replace(/^\/+/, '');

const isIgnoredPath = (normalizedPath) => {
  const lower = normalizedPath.toLowerCase();
  return IGNORED_PATH_SEGMENTS.some(
    (seg) => lower.startsWith(seg) || lower.includes(`/${seg}`)
  );
};

const isCiWorkflow = (lowerPath) => {
  const base = path.posix.basename(lowerPath);
  return (
    (lowerPath.includes('.github/workflows/') && (base.endsWith('.yml') || base.endsWith('.yaml'))) ||
    base === '.gitlab-ci.yml' ||
    lowerPath.includes('.circleci/config.yml') ||
    base === 'jenkinsfile' ||
    base === '.travis.yml' ||
    base === 'azure-pipelines.yml'
  );
};

const isTestPath = (lowerPath) => {
  const base = path.posix.basename(lowerPath);
  return (
    lowerPath.startsWith('test/') ||
    lowerPath.includes('/test/') ||
    lowerPath.startsWith('tests/') ||
    lowerPath.includes('/tests/') ||
    lowerPath.startsWith('__tests__/') ||
    lowerPath.includes('/__tests__/') ||
    /\.test\.[^.]+$/.test(base) ||
    /\.spec\.[^.]+$/.test(base) ||
    base.startsWith('test_') ||
    base.endsWith('_test.py') ||
    base.endsWith('_test.go') ||
    base.endsWith('_test.rb') ||
    base.endsWith('_test.rs')
  );
};

const isManifestOrRepro = (lowerPath) => {
  const base = path.posix.basename(lowerPath);
  return (
    MANIFEST_BASENAMES.has(base) ||
    base === 'dockerfile' ||
    base.startsWith('dockerfile.') ||
    base === '.env' ||
    base.startsWith('.env.') ||
    (base.startsWith('requirements') && base.endsWith('.txt'))
  );
};

const isDocPath = (lowerPath) => {
  const base = path.posix.basename(lowerPath);
  const ext = path.posix.extname(base);
  return (
    DOC_EXTS.has(ext) ||
    lowerPath.startsWith('docs/') ||
    lowerPath.includes('/docs/') ||
    lowerPath.startsWith('doc/') ||
    lowerPath.includes('/doc/') ||
    lowerPath.includes('swagger') ||
    lowerPath.includes('openapi')
  );
};

const isLicenseFile = (base) => base.startsWith('license') || base.startsWith('copying');
const isContributingOrChangelog = (base) =>
  base.startsWith('contributing') || base.startsWith('changelog') || base === 'history.md';

const createFailedReport = async (projectId, message, details = {}) => {
  return Report.create({
    project: projectId,
    type: 'Assessment',
    status: 'Failed',
    documentationScore: null,
    testingScore: null,
    gitScore: null,
    collaborationScore: null,
    overallScore: 0,
    details: {
      failureReason: message,
      evidenceSources: [],
      strengths: [],
      weaknesses: [message],
      recommendations: [
        'Upload a valid .zip archive containing source code, tests, documentation, or configuration files, or connect a non-empty public GitHub repository.',
      ],
      unmeasurable: ['Documentation', 'Testing', 'Git', 'Collaboration'],
      fileBreakdown: {
        totalFiles: 0,
        sourceFiles: 0,
        docFiles: 0,
        testFiles: 0,
        configFiles: 0,
        ciFiles: 0,
        otherFiles: 0,
      },
      ...details,
    },
  });
};

const analyzeZipArchive = (zipPath) => {
  const zip = new AdmZip(zipPath);
  const rawEntries = zip.getEntries();

  let gitFolderDetected = false;
  const docFiles = new Set();
  const testFiles = new Set();
  const scannedFiles = [];
  const fileBreakdown = {
    totalFiles: 0,
    sourceFiles: 0,
    docFiles: 0,
    testFiles: 0,
    configFiles: 0,
    ciFiles: 0,
    otherFiles: 0,
  };

  let readmeFound = false;
  let installGuideFound = false;
  let apiDocsFound = false;
  let licenseFound = false;
  let contributingFound = false;
  let ciFound = false;
  let testFrameworkDetected = 'None';
  let readableEvidenceCount = 0;

  for (const entry of rawEntries) {
    const normalized = normalizeZipPath(entry.entryName);
    if (!normalized) continue;

    const lower = normalized.toLowerCase();
    if (lower.startsWith('.git/') || lower.includes('/.git/')) {
      gitFolderDetected = true;
    }

    if (entry.isDirectory || isIgnoredPath(normalized)) continue;

    const base = path.posix.basename(lower);
    const ext = path.posix.extname(base);
    fileBreakdown.totalFiles += 1;
    if (scannedFiles.length < 200) {
      scannedFiles.push(normalized);
    }

    if (isCiWorkflow(lower)) {
      ciFound = true;
      fileBreakdown.ciFiles += 1;
      readableEvidenceCount += 1;
      continue;
    }

    if (isTestPath(lower)) {
      testFiles.add(normalized);
      fileBreakdown.testFiles += 1;
      readableEvidenceCount += 1;
      continue;
    }

    if (isLicenseFile(base)) {
      licenseFound = true;
      fileBreakdown.docFiles += 1;
      readableEvidenceCount += 1;
      continue;
    }

    if (isContributingOrChangelog(base)) {
      contributingFound = true;
      docFiles.add(normalized);
      fileBreakdown.docFiles += 1;
      readableEvidenceCount += 1;
      continue;
    }

    if (base.startsWith('readme')) {
      readmeFound = true;
      fileBreakdown.docFiles += 1;
      readableEvidenceCount += 1;
      try {
        const content = entry.getData().toString('utf8').toLowerCase();
        if (
          content.includes('install') ||
          content.includes('setup') ||
          content.includes('getting started')
        ) {
          installGuideFound = true;
        }
        if (
          content.includes('api') ||
          content.includes('endpoint') ||
          content.includes('reference')
        ) {
          apiDocsFound = true;
        }
      } catch {
        // Skip unreadable README bytes
      }
      continue;
    }

    if (isManifestOrRepro(lower)) {
      fileBreakdown.configFiles += 1;
      readableEvidenceCount += 1;

      if (base === 'package.json') {
        try {
          const pkg = JSON.parse(entry.getData().toString('utf8'));
          const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
          const testScript = String(pkg.scripts?.test || '').toLowerCase();
          if (deps.vitest || testScript.includes('vitest')) {
            testFrameworkDetected = 'Vitest';
          } else if (deps.jest || testScript.includes('jest')) {
            testFrameworkDetected = 'Jest';
          } else if (deps.mocha || testScript.includes('mocha')) {
            testFrameworkDetected = 'Mocha';
          } else if (
            testScript &&
            !testScript.includes('no test specified')
          ) {
            testFrameworkDetected = 'Custom NPM script';
          }
        } catch {
          // Malformed package.json ignored for assessment
        }
      } else if (
        (base.startsWith('requirements') && base.endsWith('.txt')) ||
        base === 'pyproject.toml' ||
        base === 'pipfile'
      ) {
        try {
          const content = entry.getData().toString('utf8').toLowerCase();
          if (content.includes('pytest')) {
            testFrameworkDetected = 'Pytest';
          } else if (content.includes('unittest') && testFrameworkDetected === 'None') {
            testFrameworkDetected = 'unittest';
          }
        } catch {
          // Skip unreadable manifest
        }
      }
      continue;
    }

    if (isDocPath(lower)) {
      docFiles.add(normalized);
      fileBreakdown.docFiles += 1;
      readableEvidenceCount += 1;
      if (base.includes('install') || base.includes('setup') || base.includes('getting-started')) {
        installGuideFound = true;
      }
      if (
        base.includes('api') ||
        base.includes('swagger') ||
        base.includes('openapi')
      ) {
        apiDocsFound = true;
      }
      continue;
    }

    if (SOURCE_EXTS.has(ext)) {
      fileBreakdown.sourceFiles += 1;
      readableEvidenceCount += 1;
    } else {
      fileBreakdown.otherFiles += 1;
    }
  }

  return {
    gitFolderDetected,
    docFiles,
    testFiles,
    scannedFiles,
    fileBreakdown,
    readmeFound,
    installGuideFound,
    apiDocsFound,
    licenseFound,
    contributingFound,
    ciFound,
    testFrameworkDetected,
    readableEvidenceCount,
  };
};

// @desc    Trigger deterministic Software Engineering Readiness Assessment
// @route   POST /api/assessments/scan/:projectId
// @access  Private (project owner or member)
const scanProjectCodebase = async (req, res) => {
  const { projectId } = req.params;
  const uploadedZipPath = req.file?.path || null;

  try {
    const project = req.project || (await Project.findById(projectId));
    if (!project) {
      return res.status(404).json({ success: false, message: 'Project not found' });
    }

    const repoDoc = await Repository.findOne({ project: projectId });
    const hasGithubEvidence = Boolean(
      repoDoc &&
        !repoDoc.emptyRepository &&
        ((repoDoc.commits?.length || 0) > 0 ||
          (repoDoc.fileTreeCount || 0) > 0 ||
          repoDoc.readmePresent ||
          (repoDoc.branches?.length || 0) > 0)
    );

    if (!req.file && !hasGithubEvidence) {
      return res.status(400).json({
        success: false,
        message:
          'No assessment evidence available. Upload a codebase .zip archive or connect a non-empty GitHub repository first.',
      });
    }

    const evidenceSources = [];
    let zipResult = null;

    if (req.file) {
      try {
        zipResult = analyzeZipArchive(req.file.path);
      } catch (zipErr) {
        if (!hasGithubEvidence) {
          const message = `Invalid or corrupt ZIP archive: ${zipErr.message}`;
          const failedReport = await createFailedReport(projectId, message, {
            evidenceSources: ['ZIP (corrupt)'],
          });
          return res.status(400).json({
            success: false,
            message,
            data: failedReport,
          });
        }
      }

      if (zipResult && zipResult.readableEvidenceCount > 0) {
        evidenceSources.push('ZIP');
      } else if (zipResult && !hasGithubEvidence) {
        const message =
          'Uploaded ZIP archive contains no readable source, documentation, test, CI, license, or configuration evidence.';
        const failedReport = await createFailedReport(projectId, message, {
          evidenceSources: ['ZIP (no readable evidence)'],
          fileBreakdown: zipResult.fileBreakdown,
        });
        return res.status(400).json({
          success: false,
          message,
          data: failedReport,
        });
      }
    }

    if (hasGithubEvidence) {
      evidenceSources.push('GitHub');
    }

    // Merge evidence deterministically
    const mergedDocFiles = new Set([
      ...(zipResult ? zipResult.docFiles : []),
      ...(hasGithubEvidence ? repoDoc.documentationFiles || [] : []),
    ]);
    const mergedTestFiles = new Set([
      ...(zipResult ? zipResult.testFiles : []),
      ...(hasGithubEvidence ? repoDoc.testFiles || [] : []),
    ]);

    const readmeFound = Boolean(
      (zipResult && zipResult.readmeFound) || (hasGithubEvidence && repoDoc.readmePresent)
    );
    const installGuideFound = Boolean(zipResult && zipResult.installGuideFound);
    const apiDocsFound = Boolean(
      (zipResult && zipResult.apiDocsFound) ||
        Array.from(mergedDocFiles).some((f) => {
          const lower = f.toLowerCase();
          return lower.includes('api') || lower.includes('swagger') || lower.includes('openapi');
        })
    );
    const licenseFound = Boolean(
      (zipResult && zipResult.licenseFound) ||
        (hasGithubEvidence && repoDoc.license && String(repoDoc.license).trim())
    );
    const contributingFound = Boolean(
      (zipResult && zipResult.contributingFound) ||
        Array.from(mergedDocFiles).some((f) => {
          const lower = path.posix.basename(f.toLowerCase());
          return lower.startsWith('contributing') || lower.startsWith('changelog');
        })
    );
    const ciFound = Boolean(zipResult && zipResult.ciFound);
    const testFrameworkDetected = zipResult?.testFrameworkDetected || 'None';
    const testFilesCount = mergedTestFiles.size;
    const extraDocCount = Array.from(mergedDocFiles).filter((f) => {
      const base = path.posix.basename(f.toLowerCase());
      return !base.startsWith('readme') && !isLicenseFile(base);
    }).length;
    const hasDescription = Boolean(
      (hasGithubEvidence && repoDoc.description && repoDoc.description.trim()) ||
        (project.description && project.description.trim())
    );

    const strengths = [];
    const weaknesses = [];
    const recommendations = [];
    const unmeasurable = [];

    // 1. Documentation (0-100)
    let documentationScore = null;
    if (zipResult?.readableEvidenceCount > 0 || hasGithubEvidence) {
      documentationScore = 0;
      if (readmeFound) {
        documentationScore += 30;
        strengths.push('README documentation is present.');
      } else {
        weaknesses.push('Missing README documentation.');
        recommendations.push('Add a comprehensive README.md covering overview, setup, and usage.');
      }
      if (installGuideFound) {
        documentationScore += 15;
        strengths.push('Installation/setup instructions detected.');
      } else {
        recommendations.push('Add clear installation and environment setup instructions.');
      }
      if (apiDocsFound) {
        documentationScore += 15;
        strengths.push('API/reference documentation detected.');
      } else {
        recommendations.push('Document public APIs, endpoints, or CLI arguments.');
      }
      if (extraDocCount >= 5) {
        documentationScore += 15;
        strengths.push(`Extensive supporting documentation (${extraDocCount} doc files).`);
      } else if (extraDocCount >= 3) {
        documentationScore += 10;
      } else if (extraDocCount >= 1) {
        documentationScore += 5;
      } else {
        recommendations.push('Add supplementary docs in a docs/ directory.');
      }
      if (licenseFound) {
        documentationScore += 10;
        strengths.push('Open-source/project license detected.');
      } else {
        weaknesses.push('No LICENSE file detected.');
        recommendations.push('Add a LICENSE file to clarify reuse permissions.');
      }
      if (contributingFound) {
        documentationScore += 5;
      } else {
        recommendations.push('Add CONTRIBUTING.md or CHANGELOG.md to guide collaborators.');
      }
      if (hasDescription) {
        documentationScore += 10;
      }
      documentationScore = Math.min(100, documentationScore);
    } else {
      unmeasurable.push('Documentation');
    }

    // 2. Testing (0-100)
    let testingScore = null;
    const hasFileTreeEvidence = Boolean(
      (zipResult && zipResult.readableEvidenceCount > 0) ||
        (hasGithubEvidence && (repoDoc.fileTreeCount || 0) > 0)
    );
    if (hasFileTreeEvidence) {
      testingScore = 0;
      if (testFilesCount > 0) {
        testingScore += 40 + Math.min(testFilesCount * 4, 20);
        strengths.push(`Automated test files detected (${testFilesCount}).`);
      } else {
        weaknesses.push('No automated test files detected.');
        recommendations.push('Add unit tests under tests/ (e.g., pytest or Jest).');
      }
      if (testFrameworkDetected !== 'None') {
        testingScore += 25;
        strengths.push(`Test framework configured (${testFrameworkDetected}).`);
      } else if (zipResult?.readableEvidenceCount > 0) {
        recommendations.push('Configure a test runner such as Jest, Vitest, Mocha, or Pytest.');
      }
      if (ciFound) {
        testingScore += 15;
        strengths.push('CI workflow configuration detected.');
      } else if (zipResult?.readableEvidenceCount > 0) {
        recommendations.push('Add a CI workflow (e.g., .github/workflows/) to automate tests.');
      }
      testingScore = Math.min(100, testingScore);
    } else {
      unmeasurable.push('Testing');
    }

    // 3. Git (0-100)
    let gitScore = null;
    const branchCount = hasGithubEvidence ? repoDoc.branches?.length || 0 : 0;
    const recentCommitsCount = hasGithubEvidence ? repoDoc.commits?.length || 0 : 0;
    const contributorsCount = hasGithubEvidence ? repoDoc.contributors?.length || 0 : 0;
    const pullRequestsCount = hasGithubEvidence ? repoDoc.pullRequests?.length || 0 : 0;
    const issuesCount = hasGithubEvidence ? repoDoc.issues?.length || 0 : 0;
    let gitRepoDetected = false;

    if (hasGithubEvidence) {
      gitRepoDetected = true;
      gitScore = 0;
      if (recentCommitsCount > 0) {
        gitScore += 25;
        strengths.push(`Active Git commit history synced (${recentCommitsCount} recent commits).`);
      } else {
        weaknesses.push('No commits found in connected GitHub repository.');
      }
      if (branchCount > 1) {
        gitScore += 15;
        strengths.push(`Multiple Git branches used (${branchCount}).`);
      } else if (branchCount === 1) {
        gitScore += 5;
        recommendations.push('Use feature branches instead of committing exclusively to one branch.');
      }
      if (contributorsCount > 1) {
        gitScore += 15;
      } else if (contributorsCount === 1) {
        gitScore += 5;
      }
      if (pullRequestsCount > 0) {
        gitScore += 15;
        strengths.push(`Pull request workflow observed (${pullRequestsCount} PRs).`);
      } else {
        recommendations.push('Adopt Pull Requests for code review before merging changes.');
      }
      if (issuesCount > 0) {
        gitScore += 10;
      } else {
        recommendations.push('Track bugs and tasks using GitHub Issues.');
      }
      if (
        repoDoc.pushedAt &&
        Date.now() - new Date(repoDoc.pushedAt).getTime() <= NINETY_DAYS_MS
      ) {
        gitScore += 20;
        strengths.push('Repository updated within the last 90 days.');
      } else {
        weaknesses.push('No repository push activity within the last 90 days.');
      }
      gitScore = Math.min(100, gitScore);
    } else if (zipResult && zipResult.gitFolderDetected) {
      gitRepoDetected = true;
      gitScore = 40;
      recommendations.push(
        'Connect the public GitHub repository for full commit, branch, PR, and issue scoring.'
      );
    } else {
      unmeasurable.push('Git');
      recommendations.push('Connect a GitHub repository to evaluate version control practices.');
    }

    // 4. Collaboration (0-100)
    const teamSize = Array.isArray(project.teamMembers) ? project.teamMembers.length : 1;
    let collaborationScore = 20;
    if (teamSize >= 2) {
      collaborationScore += 20;
      strengths.push(`Collaborative team workspace (${teamSize} members).`);
    } else {
      recommendations.push('Invite collaborators to review code and share research workflows.');
    }
    if (teamSize >= 4) collaborationScore += 15;
    if (teamSize >= 6) collaborationScore += 5;
    if (hasGithubEvidence && pullRequestsCount > 0) collaborationScore += 15;
    if (hasGithubEvidence && issuesCount > 0) collaborationScore += 15;
    if (hasGithubEvidence && contributorsCount > 1) {
      collaborationScore += 15;
      strengths.push(`Multiple repository contributors detected (${contributorsCount}).`);
    }
    collaborationScore = Math.min(100, collaborationScore);

    // Average only measured (non-null) categories
    const measuredScores = [
      documentationScore,
      testingScore,
      gitScore,
      collaborationScore,
    ].filter((s) => typeof s === 'number' && !Number.isNaN(s));

    const overallScore =
      measuredScores.length > 0
        ? Math.round(measuredScores.reduce((sum, s) => sum + s, 0) / measuredScores.length)
        : 0;

    const maturityLevel = getMaturityLevel(overallScore);
    const healthScore = calculateHealthScore({
      testingScore,
      documentationScore,
      gitScore,
    });

    const fileBreakdown = zipResult
      ? zipResult.fileBreakdown
      : {
          totalFiles: repoDoc.fileTreeCount || 0,
          sourceFiles: Math.max(
            0,
            (repoDoc.fileTreeCount || 0) - mergedDocFiles.size - mergedTestFiles.size
          ),
          docFiles: mergedDocFiles.size,
          testFiles: mergedTestFiles.size,
          configFiles: 0,
          ciFiles: 0,
          otherFiles: 0,
        };

    const details = {
      evidenceSources,
      readmeFound,
      apiDocsFound,
      installGuideFound,
      licenseFound,
      contributingFound,
      ciFound,
      testFilesCount,
      testFrameworkDetected,
      gitRepoDetected,
      branchCount,
      recentCommitsCount,
      contributorsCount,
      issuesCount,
      pullRequestsCount,
      extraDocCount,
      strengths,
      weaknesses,
      recommendations,
      unmeasurable,
      fileBreakdown,
      scannedFiles: zipResult ? zipResult.scannedFiles : [],
    };

    const report = await Report.create({
      project: projectId,
      type: 'Assessment',
      status: 'Completed',
      documentationScore,
      testingScore,
      gitScore,
      collaborationScore,
      overallScore,
      details,
    });

    project.maturityScore = overallScore;
    project.maturityLevel = maturityLevel;
    project.healthScore = healthScore;
    await project.save();

    return res.status(200).json({
      success: true,
      message: 'Codebase assessment completed successfully',
      data: report,
      project: {
        maturityScore: project.maturityScore,
        maturityLevel: project.maturityLevel,
        healthScore: project.healthScore,
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  } finally {
    safeUnlink(uploadedZipPath);
  }
};

// @desc    Get assessment history for a project
// @route   GET /api/assessments/project/:projectId
// @access  Private (project owner or member)
const getAssessmentsByProject = async (req, res) => {
  try {
    const reports = await getProjectAssessmentReports(req.params.projectId);
    return res.json({ success: true, data: reports });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

export {
  scanProjectCodebase,
  getAssessmentsByProject,
};
