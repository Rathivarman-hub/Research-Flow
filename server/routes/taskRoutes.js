import express from 'express';
import {
  createTask,
  getTasksByProject,
  updateTask,
  deleteTask,
  addTaskComment,
} from '../controllers/taskController.js';
import { protect } from '../middleware/authMiddleware.js';
import { requireProjectAccess } from '../middleware/projectAccess.js';

const router = express.Router();

router.post('/', protect, createTask);
router.get('/project/:projectId', protect, requireProjectAccess, getTasksByProject);
router.route('/:id')
  .put(protect, updateTask)
  .delete(protect, deleteTask);
router.post('/:id/comments', protect, addTaskComment);

export default router;

