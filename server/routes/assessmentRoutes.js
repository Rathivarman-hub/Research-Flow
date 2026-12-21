import express from 'express';
import { scanProjectCodebase, getAssessmentsByProject } from '../controllers/assessmentController.js';
import { protect } from '../middleware/authMiddleware.js';
import { requireProjectAccess } from '../middleware/projectAccess.js';
import { uploadAssessmentZip } from '../middleware/uploadMiddleware.js';

const router = express.Router();

router.post('/scan/:projectId', protect, requireProjectAccess, uploadAssessmentZip.single('codebase'), scanProjectCodebase);
router.get('/project/:projectId', protect, requireProjectAccess, getAssessmentsByProject);

export default router;

