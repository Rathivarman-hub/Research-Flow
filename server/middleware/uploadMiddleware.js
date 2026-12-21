import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Ensure uploads directory exists
const uploadDir = path.join(__dirname, '../uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(
      null,
      file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname)
    );
  },
});

const createFilterError = (message) => {
  const err = new Error(message);
  err.status = 400;
  return err;
};

const AVATAR_EXTS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp']);
const ASSESSMENT_MIMES = new Set([
  'application/zip',
  'application/x-zip-compressed',
  'application/x-zip',
  'application/octet-stream',
]);
const REPRO_FILENAMES = new Set([
  'requirements.txt',
  'package.json',
  'package-lock.json',
  'environment.yml',
  'environment.yaml',
  'pyproject.toml',
  'pipfile',
]);
const REPRO_EXTS = new Set([
  '.ipynb',
  '.zip',
  '.yml',
  '.yaml',
  '.json',
  '.txt',
  '.toml',
  '.pdf',
  '.docx',
  '.tex',
  '.md',
  '.py',
  '.r',
  '.csv',
  '.xlsx',
  '.xls',
  '.parquet',
]);
const NOTEBOOK_MIME_MAP = {
  '.pdf': new Set(['application/pdf']),
  '.docx': new Set([
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/octet-stream',
  ]),
  '.csv': new Set([
    'text/csv',
    'application/csv',
    'application/vnd.ms-excel',
    'text/plain',
    'application/octet-stream',
  ]),
  '.xlsx': new Set([
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/octet-stream',
  ]),
  '.xls': new Set(['application/vnd.ms-excel', 'application/octet-stream']),
  '.ipynb': new Set([
    'application/x-ipynb+json',
    'application/json',
    'text/plain',
    'application/octet-stream',
  ]),
};

const avatarFileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();
  const isImageMime = Boolean(file.mimetype && file.mimetype.startsWith('image/'));
  if (AVATAR_EXTS.has(ext) && isImageMime) {
    return cb(null, true);
  }
  return cb(createFilterError('Only image files (.jpg, .jpeg, .png, .gif, .webp) are allowed for avatars'));
};

const assessmentFileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();
  if (ext === '.zip' && ASSESSMENT_MIMES.has(file.mimetype)) {
    return cb(null, true);
  }
  return cb(createFilterError('Only .zip archives are allowed for codebase assessment'));
};

const reproducibilityFileFilter = (req, file, cb) => {
  const base = path.basename(file.originalname).toLowerCase();
  const ext = path.extname(base).toLowerCase();
  const isSpecialManifest =
    base === 'dockerfile' ||
    base.startsWith('dockerfile.') ||
    base === '.env' ||
    base.startsWith('.env.') ||
    REPRO_FILENAMES.has(base);

  if (isSpecialManifest || REPRO_EXTS.has(ext)) {
    return cb(null, true);
  }
  return cb(
    createFilterError(
      'Only manifests (Dockerfile, requirements.txt, package.json, environment.yml, .env*), .ipynb, or .zip files are allowed'
    )
  );
};

const notebookFileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();
  const allowedMimes = NOTEBOOK_MIME_MAP[ext];
  if (allowedMimes && allowedMimes.has(file.mimetype)) {
    return cb(null, true);
  }
  return cb(createFilterError('Only .pdf, .docx, .csv, .xlsx, .xls, or .ipynb files are allowed in the notebook repository'));
};

const uploadAvatar = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
  fileFilter: avatarFileFilter,
});

const uploadAssessmentZip = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB limit
  fileFilter: assessmentFileFilter,
});

const uploadReproducibilityFiles = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024, files: 5 }, // 50MB per file, max 5 files
  fileFilter: reproducibilityFileFilter,
});

const uploadNotebookFile = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB limit
  fileFilter: notebookFileFilter,
});

export {
  uploadAvatar,
  uploadAssessmentZip,
  uploadReproducibilityFiles,
  uploadNotebookFile,
};
export default uploadNotebookFile;

