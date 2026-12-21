import express from 'express';
import { connectGithubRepo, getRepoDetails, getRepoAnalytics } from '../controllers/githubController.js';
import { protect } from '../middleware/authMiddleware.js';
import { requireProjectAccess } from '../middleware/projectAccess.js';

const router = express.Router();

router.post('/connect/:projectId', protect, requireProjectAccess, connectGithubRepo);
router.get('/details/:projectId', protect, requireProjectAccess, getRepoDetails);
router.get('/analytics/:projectId', protect, requireProjectAccess, getRepoAnalytics);

export default router;

