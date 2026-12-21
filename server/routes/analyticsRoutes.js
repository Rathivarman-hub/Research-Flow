import express from 'express';
import { getProjectAnalytics, getLeaderboard } from '../controllers/analyticsController.js';
import { protect } from '../middleware/authMiddleware.js';
import { requireProjectAccess } from '../middleware/projectAccess.js';

const router = express.Router();

router.get('/project/:projectId', protect, requireProjectAccess, getProjectAnalytics);
router.get('/leaderboard', protect, getLeaderboard);

export default router;

