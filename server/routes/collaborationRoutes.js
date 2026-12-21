import express from 'express';
import {
  getChatMessages,
  postChatMessage,
  getNotifications,
  markNotificationRead,
  getActivityLogs,
} from '../controllers/collaborationController.js';
import { protect } from '../middleware/authMiddleware.js';
import { requireProjectAccess } from '../middleware/projectAccess.js';

const router = express.Router();

router.get('/chat/:projectId', protect, requireProjectAccess, getChatMessages);
router.post('/chat/:projectId', protect, requireProjectAccess, postChatMessage);
router.get('/notifications', protect, getNotifications);
router.put('/notifications/:id/read', protect, markNotificationRead);
router.get('/activity/:projectId', protect, requireProjectAccess, getActivityLogs);

export default router;

