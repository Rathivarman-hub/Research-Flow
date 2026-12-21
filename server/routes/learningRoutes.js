import express from 'express';
import {
  getModules,
  getModuleById,
  submitQuiz,
  markComplete,
} from '../controllers/learningController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = express.Router();

router.get('/modules', protect, getModules);
router.get('/modules/:id', protect, getModuleById);
router.post('/modules/:id/quiz', protect, submitQuiz);
router.post('/modules/:id/complete', protect, markComplete);

export default router;
