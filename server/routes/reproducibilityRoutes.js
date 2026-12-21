import express from 'express';
import { checkReproducibility, getReproducibilityByProject } from '../controllers/reproducibilityController.js';
import { protect } from '../middleware/authMiddleware.js';
import { requireProjectAccess } from '../middleware/projectAccess.js';
import { uploadReproducibilityFiles } from '../middleware/uploadMiddleware.js';

const router = express.Router();

router.post('/check/:projectId', protect, requireProjectAccess, uploadReproducibilityFiles.array('files', 5), checkReproducibility);
router.get('/project/:projectId', protect, requireProjectAccess, getReproducibilityByProject);

export default router;

