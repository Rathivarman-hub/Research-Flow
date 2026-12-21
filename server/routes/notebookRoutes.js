import express from 'express';
import { uploadNotebookFile, getNotebooksByProject, deleteNotebookFile } from '../controllers/notebookController.js';
import { protect } from '../middleware/authMiddleware.js';
import { requireProjectAccess } from '../middleware/projectAccess.js';
import { uploadNotebookFile as notebookUpload } from '../middleware/uploadMiddleware.js';

const router = express.Router();

router.post('/upload/:projectId', protect, requireProjectAccess, notebookUpload.single('file'), uploadNotebookFile);
router.get('/project/:projectId', protect, requireProjectAccess, getNotebooksByProject);
router.delete('/:id', protect, deleteNotebookFile);

export default router;

