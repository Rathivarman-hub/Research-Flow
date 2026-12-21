import AdmZip from 'adm-zip';
import fs from 'fs';
import path from 'path';
import Project from '../models/Project.js';
import Report from '../models/Report.js';

const MAX_ZIP_ENTRIES = 1000;
const MAX_ZIP_UNCOMPRESSED_BYTES = 50 * 1024 * 1024; // 50 MB
const NEAR_EMPTY_CHAR_LIMIT = 20;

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

const BINARY_EXTS = new Set([
  '.pdf', '.docx', '.doc', '.xlsx', '.xls', '.pptx', '.ppt',
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.ico',
  '.mp3', '.wav', '.mp4', '.avi', '.mov', '.mkv',
  '.exe', '.dll', '.so', '.dylib', '.bin', '.pkl', '.pickle',
  '.h5', '.hdf5', '.pt', '.pth', '.onnx', '.npy', '.npz',
  '.parquet', '.feather', '.tar', '.gz', '.bz2', '.7z', '.rar',
]);

const MANUSCRIPT_EXTS = new Set(['.pdf', '.docx', '.doc', '.tex']);
const SOURCE_EXTS = new Set(['.py', '.r', '.jl', '.ipynb', '.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs']);
const DATASET_EXTS = new Set(['.csv', '.tsv', '.xlsx', '.xls', '.parquet', '.feather', '.h5', '.hdf5']);

const PYTHON_STDLIB = new Set([
  'abc', 'argparse', 'array', 'asyncio', 'base64', 'binascii', 'bisect',
  'cmath', 'codecs', 'collections', 'concurrent', 'contextlib', 'copy', 'csv',
  'ctypes', 'dataclasses', 'datetime', 'decimal', 'difflib', 'email', 'enum',
  'errno', 'fnmatch', 'fractions', 'functools', 'gc', 'glob', 'gzip', 'hashlib',
  'heapq', 'hmac', 'html', 'http', 'importlib', 'inspect', 'io', 'itertools',
  'json', 'logging', 'math', 'mimetypes', 'multiprocessing', 'numbers',
  'operator', 'os', 'pathlib', 'pickle', 'platform', 'pprint', 'queue',
  'random', 're', 'secrets', 'shutil', 'signal', 'socket', 'sqlite3', 'ssl',
  'stat', 'statistics', 'string', 'struct', 'subprocess', 'sys', 'tarfile',
  'tempfile', 'textwrap', 'threading', 'time', 'timeit', 'traceback', 'types',
  'typing', 'unicodedata', 'unittest', 'urllib', 'uuid', 'warnings', 'weakref',
  'xml', 'zipfile', 'zlib', '__future__',
]);

const IMPORT_PACKAGE_ALIASES = {
  cv2: 'opencv-python',
  sklearn: 'scikit-learn',
  pil: 'pillow',
  yaml: 'pyyaml',
  bs4: 'beautifulsoup4',
  dotenv: 'python-dotenv',
  dateutil: 'python-dateutil',
  skimage: 'scikit-image',
};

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

const normalizePath = (rawPath) =>
  String(rawPath || '')
    .replace(/\\/g, '/')
    .replace(/^(\.\/)+/, '')
    .replace(/^\/+/, '');

const isZipSlipPath = (rawPath) => {
  const value = String(rawPath || '').replace(/\\/g, '/');
  if (value.startsWith('/') || /^[A-Za-z]:/.test(value)) return true;
  const segments = value.split('/');
  return segments.some((seg) => seg === '..');
};

const isIgnoredPath = (normalized) => {
  const lower = normalized.toLowerCase();
  return IGNORED_PATH_SEGMENTS.some(
    (seg) => lower.startsWith(seg) || lower.includes(`/${seg}`)
  );
};

const isBinaryBuffer = (buffer) => {
  const sampleSize = Math.min(buffer.length, 1024);
  for (let i = 0; i < sampleSize; i += 1) {
    if (buffer[i] === 0) return true;
  }
  return false;
};

const normalizePkgName = (name) =>
  String(name || '')
    .trim()
    .toLowerCase()
    .replace(/\[.*\]/, '')
    .replace(/_/g, '-');

const isPlaceholderValue = (rawValue) => {
  const val = String(rawValue || '').trim().replace(/^["']|["']$/g, '').toLowerCase();
  if (!val) return true;
  return (
    val.startsWith('your_') ||
    val.startsWith('<') ||
    val.includes('placeholder') ||
    val.includes('changeme') ||
    val.includes('replace_me') ||
    val.includes('example') ||
    val === 'todo' ||
    /^x+$/.test(val)
  );
};

const isManifestFilename = (base) =>
  base === 'dockerfile' ||
  base.startsWith('dockerfile.') ||
  base === 'package.json' ||
  base === 'requirements.txt' ||
  (base.startsWith('requirements') && base.endsWith('.txt')) ||
  base === 'environment.yml' ||
  base === 'environment.yaml' ||
  base === '.env' ||
  base.startsWith('.env.');

const collectFilesFromUploads = (uploadedFiles, warnings) => {
  const items = [];
  const localPyModules = new Set();

  for (const file of uploadedFiles) {
    const originalName = normalizePath(file.originalname);
    const ext = path.posix.extname(originalName).toLowerCase();
    const rawBuffer = fs.readFileSync(file.path);

    if (ext === '.zip') {
      let zip;
      try {
        zip = new AdmZip(rawBuffer);
      } catch (err) {
        warnings.push(`Could not extract ZIP archive "${originalName}": ${err.message}`);
        continue;
      }

      const entries = zip.getEntries();
      if (entries.length > MAX_ZIP_ENTRIES) {
        warnings.push(
          `ZIP archive "${originalName}" exceeds ${MAX_ZIP_ENTRIES} entries limit; remaining entries were skipped.`
        );
      }

      let uncompressedTotal = 0;
      const cappedEntries = entries.slice(0, MAX_ZIP_ENTRIES);

      for (const entry of cappedEntries) {
        if (entry.isDirectory) continue;

        if (isZipSlipPath(entry.entryName)) {
          warnings.push(`Skipped unsafe ZIP entry path (zip-slip protection): "${entry.entryName}".`);
          continue;
        }

        const normalized = normalizePath(entry.entryName);
        if (!normalized || isIgnoredPath(normalized)) continue;

        const declaredSize = Number(entry.header?.size || 0);
        if (uncompressedTotal + declaredSize > MAX_ZIP_UNCOMPRESSED_BYTES) {
          warnings.push(
            `ZIP archive "${originalName}" exceeded 50 MB uncompressed cap; remaining entries were skipped.`
          );
          break;
        }

        let buffer;
        try {
          buffer = entry.getData();
        } catch {
          warnings.push(`Could not read entry "${normalized}" inside "${originalName}".`);
          continue;
        }

        uncompressedTotal += buffer.length;
        if (uncompressedTotal > MAX_ZIP_UNCOMPRESSED_BYTES) {
          warnings.push(
            `ZIP archive "${originalName}" exceeded 50 MB uncompressed cap; remaining entries were skipped.`
          );
          break;
        }

        items.push({ name: normalized, buffer });
        if (normalized.toLowerCase().endsWith('.py')) {
          localPyModules.add(path.posix.basename(normalized, '.py').toLowerCase());
        }
      }
    } else {
      items.push({ name: originalName, buffer: rawBuffer });
      if (originalName.toLowerCase().endsWith('.py')) {
        localPyModules.add(path.posix.basename(originalName, '.py').toLowerCase());
      }
    }
  }

  return { items, localPyModules };
};

const inspectNotebook = (name, content, declaredPythonDeps, declaredEnvKeys, localPyModules) => {
  const result = {
    fileName: name,
    valid: false,
    nbformat: null,
    totalCells: 0,
    codeCells: 0,
    markdownCells: 0,
    rawCells: 0,
    executedCells: 0,
    unexecutedCells: 0,
    missingOutputCells: 0,
    executionOrderIssues: [],
    hasCrossCellStateDependence: false,
    usesRandomness: false,
    hasFixedSeed: false,
    missingDependencies: [],
    missingEnvKeys: [],
    warnings: [],
  };

  let nb;
  try {
    nb = JSON.parse(content);
  } catch {
    result.warnings.push(`Notebook "${name}" contains invalid JSON.`);
    return result;
  }

  if (!nb || typeof nb !== 'object' || !Array.isArray(nb.cells)) {
    result.warnings.push(`Notebook "${name}" is missing a valid "cells" array.`);
    return result;
  }

  if (typeof nb.nbformat !== 'number') {
    result.warnings.push(`Notebook "${name}" is missing numeric "nbformat" field.`);
  } else {
    result.nbformat = nb.nbformat;
  }

  result.valid = true;
  result.totalCells = nb.cells.length;

  const execCounts = [];
  const seenCounts = new Set();
  const definedVars = new Set();
  const importedModules = new Set();
  const referencedEnvKeys = new Set();

  let prevExec = 0;

  nb.cells.forEach((cell, idx) => {
    const cellType = cell?.cell_type;
    const source = Array.isArray(cell?.source)
      ? cell.source.join('')
      : String(cell?.source || '');

    if (cellType === 'markdown') {
      result.markdownCells += 1;
      return;
    }
    if (cellType === 'raw') {
      result.rawCells += 1;
      return;
    }
    if (cellType !== 'code') return;

    result.codeCells += 1;
    const count = cell.execution_count;
    const hasOutputs = Array.isArray(cell.outputs) && cell.outputs.length > 0;

    if (typeof count === 'number') {
      result.executedCells += 1;
      execCounts.push(count);
      if (seenCounts.has(count)) {
        result.executionOrderIssues.push(`Duplicate execution_count ${count} at cell #${idx + 1}.`);
      }
      seenCounts.add(count);
      if (count <= prevExec) {
        result.executionOrderIssues.push(
          `Out-of-order execution_count ${count} after ${prevExec} at cell #${idx + 1}.`
        );
      } else if (prevExec > 0 && count > prevExec + 1) {
        result.executionOrderIssues.push(
          `Execution count gap between ${prevExec} and ${count} at cell #${idx + 1}.`
        );
      }
      prevExec = count;
      if (!hasOutputs && source.trim().length > 0) {
        result.missingOutputCells += 1;
      }
    } else if (source.trim().length > 0) {
      result.unexecutedCells += 1;
    }

    // Cross-cell variable dependence heuristic
    if (definedVars.size > 0) {
      for (const varName of definedVars) {
        const useRegex = new RegExp(`\\b${varName}\\b`);
        if (useRegex.test(source)) {
          result.hasCrossCellStateDependence = true;
          break;
        }
      }
    }

    const assignMatches = source.matchAll(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=(?!=)/gm);
    for (const match of assignMatches) {
      if (match[1] && match[1].length > 1) {
        definedVars.add(match[1]);
      }
    }

    // Randomness vs fixed seed detection
    if (
      /\brandom\./.test(source) ||
      /\bnumpy\.random\b/.test(source) ||
      /\bnp\.random\b/.test(source) ||
      /\bdefault_rng\b/.test(source) ||
      /\brandom_state\s*=/.test(source) ||
      /\btorch\.manual_seed\b/.test(source) ||
      /\btf\.random\.set_seed\b/.test(source)
    ) {
      result.usesRandomness = true;
    }
    if (
      /\brandom\.seed\s*\(\s*\d+/.test(source) ||
      /\b(?:np|numpy)\.random\.seed\s*\(\s*\d+/.test(source) ||
      /\bdefault_rng\s*\(\s*\d+/.test(source) ||
      /\brandom_state\s*=\s*\d+/.test(source) ||
      /\btorch\.manual_seed\s*\(\s*\d+/.test(source) ||
      /\btf\.random\.set_seed\s*\(\s*\d+/.test(source)
    ) {
      result.hasFixedSeed = true;
    }

    // Third-party Python imports extraction
    const importMatches = source.matchAll(/^\s*import\s+([A-Za-z_][A-Za-z0-9_.,\s]*)/gm);
    for (const m of importMatches) {
      m[1].split(',').forEach((part) => {
        const mod = part.trim().split(/\s+as\s+/)[0].split('.')[0].trim();
        if (mod) importedModules.add(mod);
      });
    }
    const fromMatches = source.matchAll(/^\s*from\s+([A-Za-z_][A-Za-z0-9_.]*)\s+import\b/gm);
    for (const m of fromMatches) {
      const mod = m[1].split('.')[0].trim();
      if (mod) importedModules.add(mod);
    }

    // Env variable references
    const envMatches = source.matchAll(
      /os\.(?:environ\.get|getenv)\s*\(\s*['"]([A-Za-z_][A-Za-z0-9_]*)['"]|os\.environ\s*\[\s*['"]([A-Za-z_][A-Za-z0-9_]*)['"]\s*\]/g
    );
    for (const m of envMatches) {
      const key = m[1] || m[2];
      if (key) referencedEnvKeys.add(key);
    }
  });

  // Cross-check imports against declared manifests
  for (const mod of importedModules) {
    const lower = mod.toLowerCase();
    if (PYTHON_STDLIB.has(lower) || localPyModules.has(lower)) continue;
    const candidate = normalizePkgName(IMPORT_PACKAGE_ALIASES[lower] || lower);
    if (
      !declaredPythonDeps.has(candidate) &&
      !declaredPythonDeps.has(normalizePkgName(lower))
    ) {
      result.missingDependencies.push(mod);
    }
  }

  // Cross-check env keys against declared .env keys
  for (const key of referencedEnvKeys) {
    if (!declaredEnvKeys.has(key)) {
      result.missingEnvKeys.push(key);
    }
  }

  if (result.executionOrderIssues.length > 0) {
    result.warnings.push(
      `Notebook "${name}" has ${result.executionOrderIssues.length} execution order issue(s).`
    );
  }
  if (result.usesRandomness && !result.hasFixedSeed) {
    result.warnings.push(
      `Notebook "${name}" uses randomness without a detected fixed seed.`
    );
  }
  if (result.missingDependencies.length > 0) {
    result.warnings.push(
      `Notebook "${name}" imports undeclared package(s): ${result.missingDependencies.join(', ')}.`
    );
  }
  if (result.missingEnvKeys.length > 0) {
    result.warnings.push(
      `Notebook "${name}" references env var(s) missing from .env*: ${result.missingEnvKeys.join(', ')}.`
    );
  }

  return result;
};

const parseEnvironmentYml = (content, declaredPythonDeps, unversionedDependencies) => {
  const lines = content.split('\n');
  let inDeps = false;
  let unpinnedCount = 0;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    if (/^dependencies\s*:/.test(trimmed)) {
      inDeps = true;
      continue;
    }

    if (inDeps && !rawLine.startsWith(' ') && !rawLine.startsWith('\t') && !trimmed.startsWith('-')) {
      inDeps = false;
      continue;
    }

    if (!inDeps || !trimmed.startsWith('-')) continue;
    const item = trimmed.slice(1).trim();
    if (!item || item === 'pip' || item.endsWith(':')) continue;

    const depToken = item.replace(/^['"]|['"]$/g, '');
    const pkgName = depToken.split(/[=<>!~]/)[0].trim();
    if (pkgName) {
      declaredPythonDeps.add(normalizePkgName(pkgName));
    }

    const hasExactPin =
      depToken.includes('==') ||
      (depToken.includes('=') && !depToken.includes('>=') && !depToken.includes('<=') && !depToken.includes('!=') && !depToken.includes('~='));

    if (!hasExactPin) {
      unversionedDependencies.push({ name: pkgName || depToken, version: depToken, type: 'Conda' });
      unpinnedCount += 1;
    }
  }

  return unpinnedCount;
};

// @desc    Analyze uploaded environment / dependency / notebook files for reproducibility rating
// @route   POST /api/reproducibility/check/:projectId
// @access  Private (project owner or member)
const checkReproducibility = async (req, res) => {
  const { projectId } = req.params;
  const uploadedFiles = Array.isArray(req.files) ? req.files : [];

  try {
    const project = req.project || (await Project.findById(projectId));
    if (!project) {
      return res.status(404).json({ success: false, message: 'Project not found' });
    }

    if (uploadedFiles.length === 0) {
      return res.status(400).json({
        success: false,
        message:
          'No files uploaded. Upload manifests (Dockerfile, requirements.txt, package.json, environment.yml, .env.example), Jupyter notebooks (.ipynb), or a .zip archive.',
      });
    }

    const warnings = [];
    const suggestions = [];
    const deductions = [];
    const addDeduction = (reason, points) => {
      deductions.push({ reason, points });
    };

    const { items, localPyModules } = collectFilesFromUploads(uploadedFiles, warnings);

    const reportDetails = {
      dockerFilePresent: false,
      packageJsonPresent: false,
      requirementsTxtPresent: false,
      environmentYmlPresent: false,
      envExamplePresent: false,
      manuscriptPresent: false,
      sourceCodePresent: false,
      datasetPresent: false,
      unversionedDependencies: [],
      missingEnvDeclarations: [],
      conflictingVersions: [],
      declaredEnvKeys: [],
      notebookReports: [],
      warnings,
      suggestions,
      deductions,
      readinessRating: 'Failed',
    };

    const declaredPythonDeps = new Set();
    const declaredEnvKeys = new Set();
    const notebooksToInspect = [];

    let score = 100;

    // First pass: classify files, parse manifests, queue notebooks
    for (const item of items) {
      const normalized = item.name;
      const lower = normalized.toLowerCase();
      const base = path.posix.basename(lower);
      const ext = path.posix.extname(base);

      // Pairing presence signals (even for binary PDF/DOCX/datasets)
      if (MANUSCRIPT_EXTS.has(ext) || base.includes('manuscript') || base.includes('paper')) {
        reportDetails.manuscriptPresent = true;
      }
      if (SOURCE_EXTS.has(ext)) {
        reportDetails.sourceCodePresent = true;
      }
      if (DATASET_EXTS.has(ext) || lower.startsWith('data/') || lower.includes('/data/')) {
        reportDetails.datasetPresent = true;
      }

      if (BINARY_EXTS.has(ext) || isBinaryBuffer(item.buffer)) {
        warnings.push(`Skipped binary/PDF file "${normalized}" from text inspection.`);
        continue;
      }

      const content = item.buffer.toString('utf8');
      if (!isManifestFilename(base) && ext !== '.ipynb' && content.trim().length < NEAR_EMPTY_CHAR_LIMIT) {
        warnings.push(`Skipped near-empty file "${normalized}" (<${NEAR_EMPTY_CHAR_LIMIT} characters).`);
        continue;
      }

      if (base === 'dockerfile' || base.startsWith('dockerfile.')) {
        reportDetails.dockerFilePresent = true;
        if (!/^\s*FROM\s+/im.test(content)) {
          const msg = `Dockerfile "${normalized}" is missing a "FROM" base image declaration.`;
          suggestions.push(msg);
          addDeduction(msg, 15);
          score -= 15;
        }
        if (!/^\s*WORKDIR\s+/im.test(content)) {
          const msg = `Dockerfile "${normalized}" is missing "WORKDIR" declaration.`;
          suggestions.push(msg);
          addDeduction(msg, 5);
          score -= 5;
        }
      } else if (base === 'package.json') {
        reportDetails.packageJsonPresent = true;
        try {
          const pkg = JSON.parse(content);
          const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
          let npmUnpinned = 0;

          Object.entries(deps).forEach(([depName, version]) => {
            const ver = String(version || '').trim();
            if (
              !ver ||
              ver.startsWith('^') ||
              ver.startsWith('~') ||
              ver.startsWith('>=') ||
              ver.startsWith('<=') ||
              ver.startsWith('>') ||
              ver.startsWith('<') ||
              ver === 'latest' ||
              ver === '*'
            ) {
              reportDetails.unversionedDependencies.push({
                name: depName,
                version: ver || 'any',
                type: 'NPM',
              });
              npmUnpinned += 1;
            }
          });

          if (npmUnpinned > 0) {
            const penalty = Math.min(npmUnpinned * 4, 15);
            const msg = `Pin ${npmUnpinned} NPM dependency version(s) in "${normalized}" (remove ^, ~, >=, <=, latest, *).`;
            suggestions.push(msg);
            addDeduction(msg, penalty);
            score -= penalty;
          }
        } catch {
          const msg = `Corrupted JSON structure in "${normalized}".`;
          suggestions.push(msg);
          addDeduction(msg, 10);
          score -= 10;
        }
      } else if (base === 'requirements.txt' || (base.startsWith('requirements') && base.endsWith('.txt'))) {
        reportDetails.requirementsTxtPresent = true;
        let pipUnpinned = 0;

        content.split('\n').forEach((line) => {
          const trimmed = line.split('#')[0].trim();
          if (!trimmed || trimmed.startsWith('-')) return;

          const pkgName = trimmed.split(/[=<>!~]/)[0].trim();
          if (pkgName) {
            declaredPythonDeps.add(normalizePkgName(pkgName));
          }

          // Only exact == counts as pinned (>=, <=, ~=, !=, bare names are unpinned)
          if (!trimmed.includes('==')) {
            reportDetails.unversionedDependencies.push({
              name: pkgName || trimmed,
              version: trimmed,
              type: 'Pip',
            });
            pipUnpinned += 1;
          }

          if (pkgName.toLowerCase() === 'tensorflow' && /==\s*1\./.test(trimmed)) {
            const conflict = 'TensorFlow 1.x is obsolete. Standardize on TensorFlow 2.x for modern runtimes.';
            reportDetails.conflictingVersions.push(conflict);
            suggestions.push(conflict);
            addDeduction(conflict, 10);
            score -= 10;
          }
        });

        if (pipUnpinned > 0) {
          const penalty = Math.min(pipUnpinned * 4, 15);
          const msg = `Pin ${pipUnpinned} Python package(s) in "${normalized}" using exact "==" specifiers.`;
          suggestions.push(msg);
          addDeduction(msg, penalty);
          score -= penalty;
        }
      } else if (base === 'environment.yml' || base === 'environment.yaml') {
        reportDetails.environmentYmlPresent = true;
        const condaUnpinned = parseEnvironmentYml(
          content,
          declaredPythonDeps,
          reportDetails.unversionedDependencies
        );
        if (condaUnpinned > 0) {
          const penalty = Math.min(condaUnpinned * 4, 15);
          const msg = `Pin ${condaUnpinned} Conda dependency version(s) in "${normalized}" with exact versions.`;
          suggestions.push(msg);
          addDeduction(msg, penalty);
          score -= penalty;
        }
      } else if (base === '.env' || base.startsWith('.env.')) {
        reportDetails.envExamplePresent = true;
        let exposedSecrets = 0;

        content.split('\n').forEach((line) => {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) return;
          const eqIdx = trimmed.indexOf('=');
          const key = trimmed.slice(0, eqIdx).trim();
          const value = trimmed.slice(eqIdx + 1).trim();
          if (key) {
            declaredEnvKeys.add(key);
          }

          const lowerKey = key.toLowerCase();
          if (
            (lowerKey.includes('key') ||
              lowerKey.includes('secret') ||
              lowerKey.includes('password') ||
              lowerKey.includes('token')) &&
            !isPlaceholderValue(value)
          ) {
            exposedSecrets += 1;
            const msg = `Sensitive parameter "${key}" has a non-placeholder value in "${normalized}".`;
            warnings.push(msg);
            suggestions.push(`Remove exposed secret value for "${key}" and use a placeholder in .env.example.`);
          }
        });

        if (exposedSecrets > 0) {
          addDeduction(`Exposed secret values in "${normalized}" (${exposedSecrets} key(s)).`, 10);
          score -= 10;
        }
      } else if (ext === '.ipynb') {
        notebooksToInspect.push({ name: normalized, content });
      }
    }

    reportDetails.declaredEnvKeys = Array.from(declaredEnvKeys);

    // Manifest gate: require at least one of Dockerfile, dependency manifest, or .env/.env.example
    const hasDependencyManifest =
      reportDetails.requirementsTxtPresent ||
      reportDetails.packageJsonPresent ||
      reportDetails.environmentYmlPresent;
    const hasAnyManifest =
      reportDetails.dockerFilePresent || hasDependencyManifest || reportDetails.envExamplePresent;

    if (!hasAnyManifest) {
      const failMessage =
        'Manifest gate failed: none of Dockerfile, dependency manifest (requirements.txt, package.json, environment.yml), or .env/.env.example were found.';
      warnings.push(failMessage);
      suggestions.push(
        'Include at least one environment manifest (Dockerfile, requirements.txt, package.json, environment.yml, or .env.example) to evaluate reproducibility.'
      );
      reportDetails.readinessRating = 'Failed';

      const failedReport = await Report.create({
        project: projectId,
        type: 'Reproducibility',
        status: 'Failed',
        overallScore: 0,
        reproducibilityReport: reportDetails,
      });

      return res.status(400).json({
        success: false,
        message: failMessage,
        data: failedReport,
      });
    }

    // Required manifest deductions
    if (!reportDetails.dockerFilePresent) {
      const msg = 'Missing Dockerfile for containerized environment reproducibility.';
      suggestions.push(msg);
      addDeduction(msg, 35);
      score -= 35;
    }
    if (!hasDependencyManifest) {
      const msg = 'Missing dependency manifest (requirements.txt, package.json, or environment.yml).';
      suggestions.push(msg);
      addDeduction(msg, 35);
      score -= 35;
    }
    if (!reportDetails.envExamplePresent) {
      const msg = 'Missing .env or .env.example documenting required environment variables.';
      suggestions.push(msg);
      addDeduction(msg, 30);
      score -= 30;
    }

    // Manuscript pairing checks
    if (reportDetails.manuscriptPresent && !reportDetails.sourceCodePresent) {
      const msg = 'Manuscript provided without accompanying source code or notebooks.';
      warnings.push(msg);
      suggestions.push('Include analysis scripts or Jupyter notebooks to accompany the manuscript.');
      addDeduction(msg, 25);
      score -= 25;
    }
    if (reportDetails.manuscriptPresent && !reportDetails.datasetPresent) {
      const msg = 'Manuscript provided without accompanying dataset files.';
      warnings.push(msg);
      suggestions.push('Include sample/processed datasets or document how to obtain them.');
      addDeduction(msg, 25);
      score -= 25;
    }

    // Second pass: deep .ipynb inspection against collected manifests & .env keys
    const missingEnvSet = new Set();
    for (const nbItem of notebooksToInspect) {
      const nbReport = inspectNotebook(
        nbItem.name,
        nbItem.content,
        declaredPythonDeps,
        declaredEnvKeys,
        localPyModules
      );
      reportDetails.notebookReports.push(nbReport);
      nbReport.warnings.forEach((w) => warnings.push(w));
      nbReport.missingEnvKeys.forEach((k) => missingEnvSet.add(k));
    }
    reportDetails.missingEnvDeclarations = Array.from(missingEnvSet);

    // Clamp score and compute readiness rating (High >=70, Medium 40-69, Low <40)
    score = Math.max(0, Math.min(100, score));
    if (score >= 70) {
      reportDetails.readinessRating = 'High';
    } else if (score >= 40) {
      reportDetails.readinessRating = 'Medium';
    } else {
      reportDetails.readinessRating = 'Low';
    }

    const report = await Report.create({
      project: projectId,
      type: 'Reproducibility',
      status: 'Completed',
      overallScore: score,
      reproducibilityReport: reportDetails,
    });

    return res.json({
      success: true,
      message: 'Reproducibility audit completed successfully',
      data: report,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  } finally {
    uploadedFiles.forEach((f) => safeUnlink(f.path));
  }
};

// @desc    Get reproducibility history for project
// @route   GET /api/reproducibility/project/:projectId
// @access  Private (project owner or member)
const getReproducibilityByProject = async (req, res) => {
  try {
    const reports = await Report.find({
      project: req.params.projectId,
      type: 'Reproducibility',
    }).sort({ createdAt: -1 });

    return res.json({ success: true, data: reports });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

export {
  checkReproducibility,
  getReproducibilityByProject,
};
